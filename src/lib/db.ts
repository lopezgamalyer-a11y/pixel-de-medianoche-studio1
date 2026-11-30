import {
  createDefaultProviders,
  DEFAULT_LOCAL_CREDENTIALS,
  todayIsoDate,
} from "@/lib/constants";
import { createDemoSeries } from "@/lib/demo-data";
import type {
  LocalCredentials,
  PixelArchiveV1,
  PublishQueueItem,
  SeriesProject,
  VisualProvider,
} from "@/types/studio";

const DB_NAME = "pixel-de-medianoche-studio-db";
const DB_VERSION = 1;

const STORE_PROJECTS = "projects";
const STORE_PROVIDERS = "providers";
const STORE_QUEUE = "publishQueue";
const STORE_KV = "kv";

const CREDENTIALS_LS_KEY = "pdm_local_credentials_v1";

function openStudioDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB no disponible en este entorno."));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_PROVIDERS)) {
        db.createObjectStore(STORE_PROVIDERS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openStudioDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function putToStore<T>(storeName: string, value: T): Promise<void> {
  const db = await openStudioDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    const req = store.put(value);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function deleteFromStore(storeName: string, id: string): Promise<void> {
  const db = await openStudioDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function loadAllProjects(): Promise<SeriesProject[]> {
  try {
    const list = await getAllFromStore<SeriesProject>(STORE_PROJECTS);
    if (list.length === 0) {
      const demo = createDemoSeries();
      await putToStore(STORE_PROJECTS, demo);
      return [demo];
    }
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [createDemoSeries()];
  }
}

export async function saveProject(project: SeriesProject): Promise<void> {
  const updated: SeriesProject = { ...project, updatedAt: Date.now() };
  await putToStore(STORE_PROJECTS, updated);
}

export async function deleteProject(projectId: string): Promise<void> {
  await deleteFromStore(STORE_PROJECTS, projectId);
}

export async function loadProviders(): Promise<VisualProvider[]> {
  try {
    let list = await getAllFromStore<VisualProvider>(STORE_PROVIDERS);
    if (list.length === 0) {
      list = createDefaultProviders();
      for (const p of list) {
        await putToStore(STORE_PROVIDERS, p);
      }
      return list;
    }
    const today = todayIsoDate();
    const refreshed: VisualProvider[] = [];
    for (const p of list) {
      if (p.lastResetDate !== today) {
        const next = { ...p, usedToday: 0, lastResetDate: today };
        await putToStore(STORE_PROVIDERS, next);
        refreshed.push(next);
      } else {
        refreshed.push(p);
      }
    }
    return refreshed;
  } catch {
    return createDefaultProviders();
  }
}

export async function saveProvider(provider: VisualProvider): Promise<void> {
  await putToStore(STORE_PROVIDERS, provider);
}

export async function deleteProvider(providerId: string): Promise<void> {
  await deleteFromStore(STORE_PROVIDERS, providerId);
}

export async function loadPublishQueue(): Promise<PublishQueueItem[]> {
  try {
    const list = await getAllFromStore<PublishQueueItem>(STORE_QUEUE);
    return list.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function savePublishQueueItem(item: PublishQueueItem): Promise<void> {
  await putToStore(STORE_QUEUE, item);
}

export async function deletePublishQueueItem(id: string): Promise<void> {
  await deleteFromStore(STORE_QUEUE, id);
}

export function loadLocalCredentials(): LocalCredentials {
  if (typeof window === "undefined") return { ...DEFAULT_LOCAL_CREDENTIALS };
  try {
    const raw = window.localStorage.getItem(CREDENTIALS_LS_KEY);
    if (!raw) return { ...DEFAULT_LOCAL_CREDENTIALS };
    return { ...DEFAULT_LOCAL_CREDENTIALS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_LOCAL_CREDENTIALS };
  }
}

export function saveLocalCredentials(creds: LocalCredentials): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CREDENTIALS_LS_KEY, JSON.stringify(creds));
  } catch {
    // ignore quota issues
  }
}

export function serializePixelArchive(project: SeriesProject): string {
  const archive: PixelArchiveV1 = {
    signature: "PIXEL_MEDIANOCHE_STUDIO_V1",
    exportedAt: new Date().toISOString(),
    project,
  };
  return JSON.stringify(archive, null, 2);
}

export function parsePixelArchive(rawText: string): SeriesProject {
  const parsed = JSON.parse(rawText) as Partial<PixelArchiveV1>;
  if (
    parsed.signature !== "PIXEL_MEDIANOCHE_STUDIO_V1" ||
    !parsed.project ||
    !parsed.project.id ||
    !Array.isArray(parsed.project.chapters)
  ) {
    throw new Error("Archivo .pixel inválido o versión no compatible.");
  }
  return {
    ...parsed.project,
    updatedAt: Date.now(),
  };
}

export function downloadPixelFile(project: SeriesProject): void {
  const json = serializePixelArchive(project);
  const blob = new Blob([json], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const safeSlug = project.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/(^-|-$)/g, "") || "serie-noir";
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeSlug}.pixel`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
