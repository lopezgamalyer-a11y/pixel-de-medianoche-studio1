"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Clapperboard,
  Download,
  Film,
  Mic,
  Palette,
  Server,
  Sparkles,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import {
  DEFAULT_LOCAL_CREDENTIALS,
  createDefaultProviders,
} from "@/lib/constants";
import {
  deleteProject,
  deleteProvider,
  deletePublishQueueItem,
  loadAllProjects,
  loadLocalCredentials,
  loadProviders,
  loadPublishQueue,
  saveLocalCredentials,
  saveProject,
  saveProvider,
  savePublishQueueItem,
} from "@/lib/db";
import {
  createDemoSeries,
  createQuickTrailerSeries,
  createSixChapterSeries,
} from "@/lib/demo-data";
import type {
  Chapter,
  LocalCredentials,
  ProjectFormat,
  PublishQueueItem,
  SeriesProject,
  StudioTabId,
  VisualProvider,
} from "@/types/studio";
import { SeriesTab } from "@/components/tabs/SeriesTab";
import { LoreDirectorTab } from "@/components/tabs/LoreDirectorTab";
import { VisualFactoryTab } from "@/components/tabs/VisualFactoryTab";
import { VoiceSoundTab } from "@/components/tabs/VoiceSoundTab";
import { EditorPublishTab } from "@/components/tabs/EditorPublishTab";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface BackendHealth {
  online: boolean;
  lanIp?: string;
  wsSyncUrl?: string;
  ffmpegAvailable?: boolean;
  edgeTtsAvailable?: boolean;
  connectedPeers?: number;
}

const NAV_ITEMS: {
  id: StudioTabId;
  label: string;
  mobileLabel: string;
  step: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "series", label: "Mis Series", mobileLabel: "Series", step: "01", icon: Film },
  { id: "lore", label: "Lore & Director IA", mobileLabel: "Director", step: "02", icon: Sparkles },
  { id: "visual", label: "Fábrica Visual", mobileLabel: "Visual", step: "03", icon: Palette },
  { id: "voice", label: "Voz y Sonido", mobileLabel: "Voz", step: "04", icon: Mic },
  { id: "editor", label: "Editor 9:16", mobileLabel: "Editor", step: "05", icon: Clapperboard },
];

export function StudioShell() {
  const [activeTab, setActiveTab] = useState<StudioTabId>("series");
  const [projects, setProjects] = useState<SeriesProject[]>(() => [createDemoSeries()]);
  const [activeProjectId, setActiveProjectId] = useState<string>("series-demo-subte-b");
  const [providers, setProviders] = useState<VisualProvider[]>(() => createDefaultProviders());
  const [publishQueue, setPublishQueue] = useState<PublishQueueItem[]>([]);
  const [credentials, setCredentials] = useState<LocalCredentials>(DEFAULT_LOCAL_CREDENTIALS);

  const [backendHealth, setBackendHealth] = useState<BackendHealth>({ online: false });
  const [showBackendModal, setShowBackendModal] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [toast, setToast] = useState<{ msg: string; tone: "gold" | "crimson" | "steel" } | null>(
    null
  );
  const [initialSyncParams, setInitialSyncParams] = useState<{
    wsUrl: string;
    room: string;
  } | null>(null);

  const notify = useCallback((msg: string, tone: "gold" | "crimson" | "steel" = "gold") => {
    setToast({ msg, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  // Register PWA Service Worker & install prompt + parse QR ?sync=...
  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    };
  }, []);

  const checkLocalBackend = useCallback(async (baseUrl: string) => {
    try {
      const res = await fetch(`${baseUrl.replace(/\/$/, "")}/health`, {
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) throw new Error("offline");
      const data = await res.json();
      setBackendHealth({
        online: true,
        lanIp: data.lanIp,
        wsSyncUrl: data.wsSyncUrl,
        ffmpegAvailable: Boolean(data.ffmpegAvailable),
        edgeTtsAvailable: Boolean(data.edgeTtsAvailable),
        connectedPeers: Number(data.connectedPeers || 0),
      });
    } catch {
      setBackendHealth({ online: false });
    }
  }, []);

  // Load IndexedDB state + URL ?sync params + local backend probe asynchronously
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [loadedProjects, loadedProviders, loadedQueue] = await Promise.all([
        loadAllProjects(),
        loadProviders(),
        loadPublishQueue(),
      ]);
      const loadedCreds = loadLocalCredentials();
      if (!mounted) return;
      setProjects(loadedProjects);
      setActiveProjectId(loadedProjects[0]?.id || "");
      setProviders(loadedProviders);
      setPublishQueue(loadedQueue);
      setCredentials(loadedCreds);

      const params = new URLSearchParams(window.location.search);
      const syncWs = params.get("sync");
      const room = params.get("room");
      if (syncWs && room) {
        setInitialSyncParams({ wsUrl: syncWs, room });
        setActiveTab("series");
      }

      await checkLocalBackend(loadedCreds.localBackendUrl);
    })();
    return () => {
      mounted = false;
    };
  }, [checkLocalBackend]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  const activeChapter = useMemo(() => {
    if (!activeProject) return null;
    return (
      activeProject.chapters.find((c) => c.id === activeProject.activeChapterId) ||
      activeProject.chapters[0]
    );
  }, [activeProject]);

  const handleUpdateProject = useCallback((updated: SeriesProject) => {
    const stamped = { ...updated, updatedAt: Date.now() };
    setProjects((prev) => prev.map((p) => (p.id === stamped.id ? stamped : p)));
    saveProject(stamped).catch(() => {});
  }, []);

  const handleUpdateChapter = useCallback(
    (updatedChapter: Chapter) => {
      if (!activeProject) return;
      const stampedChapter = { ...updatedChapter, updatedAt: Date.now() };
      const nextProject: SeriesProject = {
        ...activeProject,
        chapters: activeProject.chapters.map((c) =>
          c.id === stampedChapter.id ? stampedChapter : c
        ),
        coverImage:
          activeProject.coverImage || stampedChapter.scenes.find((s) => s.imageUrl)?.imageUrl,
      };
      handleUpdateProject(nextProject);
    },
    [activeProject, handleUpdateProject]
  );

  const handleCreateProject = useCallback(
    (title: string, format: ProjectFormat) => {
      const created =
        format === "series-6"
          ? createSixChapterSeries(title)
          : createQuickTrailerSeries(title);
      setProjects((prev) => [created, ...prev]);
      setActiveProjectId(created.id);
      saveProject(created).catch(() => {});
      notify(
        `${format === "series-6" ? "Serie 6 Capítulos" : "Tráiler Rápido"} "${created.title}" creada en IndexedDB.`,
        "gold"
      );
    },
    [notify]
  );

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      setProjects((prev) => {
        const next = prev.filter((p) => p.id !== projectId);
        if (projectId === activeProjectId && next[0]) {
          setActiveProjectId(next[0].id);
        }
        return next;
      });
      deleteProject(projectId).catch(() => {});
      notify("Serie eliminada del almacenamiento local.", "steel");
    },
    [activeProjectId, notify]
  );

  const handleImportProject = useCallback((imported: SeriesProject) => {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === imported.id);
      return exists
        ? prev.map((p) => (p.id === imported.id ? imported : p))
        : [imported, ...prev];
    });
    setActiveProjectId(imported.id);
    saveProject(imported).catch(() => {});
  }, []);

  const handleUpdateCredentials = useCallback((next: LocalCredentials) => {
    setCredentials(next);
    saveLocalCredentials(next);
  }, []);

  const handleUpdateProvider = useCallback((provider: VisualProvider) => {
    setProviders((prev) => prev.map((p) => (p.id === provider.id ? provider : p)));
    saveProvider(provider).catch(() => {});
  }, []);

  const handleAddProvider = useCallback((provider: VisualProvider) => {
    setProviders((prev) => [...prev, provider]);
    saveProvider(provider).catch(() => {});
  }, []);

  const handleDeleteProvider = useCallback((id: string) => {
    setProviders((prev) => prev.filter((p) => p.id !== id));
    deleteProvider(id).catch(() => {});
  }, []);

  const handleSaveQueueItem = useCallback((item: PublishQueueItem) => {
    setPublishQueue((prev) => {
      const exists = prev.some((q) => q.id === item.id);
      return exists ? prev.map((q) => (q.id === item.id ? item : q)) : [item, ...prev];
    });
    savePublishQueueItem(item).catch(() => {});
  }, []);

  const handleDeleteQueueItem = useCallback((id: string) => {
    setPublishQueue((prev) => prev.filter((q) => q.id !== id));
    deletePublishQueueItem(id).catch(() => {});
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  if (!activeProject || !activeChapter) {
    return null;
  }

  return (
    <div className="flex min-h-screen bg-[#08090C] text-[#F2EFE9]">
      {/* DESKTOP SIDEBAR (>= lg) */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-white/8 lg:bg-[#0B0D12]">
        <div className="flex items-center gap-3 border-b border-white/8 px-5 py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/icon-192.png"
            alt="Pixel de Medianoche Studio"
            className="h-10 w-10 rounded-lg border border-white/10"
          />
          <div className="min-w-0">
            <div className="truncate font-display text-lg font-bold uppercase leading-none tracking-wider text-[#F2EFE9]">
              Pixel de Medianoche
            </div>
            <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.22em] text-[#FFD400]">
              Studio · 9:16 Noir
            </div>
          </div>
        </div>

        {/* Active Series & Chapter Pill */}
        <div className="border-b border-white/8 px-4 py-3.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#98A0B0]">
            Producción Activa
          </div>
          <div className="mt-1 truncate text-xs font-bold text-[#F2EFE9]">
            {activeProject.title}
          </div>
          <select
            value={activeChapter.id}
            onChange={(e) =>
              handleUpdateProject({ ...activeProject, activeChapterId: e.target.value })
            }
            className="mt-2 w-full rounded-lg border border-white/10 bg-[#12141B] px-2.5 py-1.5 font-mono text-[11px] text-[#FFD400] focus:border-[#FFD400] focus:outline-none"
          >
            {activeProject.chapters.map((ch) => (
              <option key={ch.id} value={ch.id} className="bg-[#12141B] text-[#F2EFE9]">
                {ch.title}
              </option>
            ))}
          </select>
        </div>

        {/* 5-Tab Desktop Nav */}
        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Navegación principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left text-sm font-semibold transition ${
                  active
                    ? "bg-[#FFD400] text-[#08090C]"
                    : "text-[#98A0B0] hover:bg-[#12141B] hover:text-[#F2EFE9]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1 truncate">{item.label}</span>
                <span
                  className={`font-mono text-[10px] ${
                    active ? "text-[#08090C]/75" : "text-[#98A0B0]/60"
                  }`}
                >
                  {item.step}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Local Companion Status & PWA Install */}
        <div className="space-y-2 border-t border-white/8 p-4">
          <button
            type="button"
            onClick={() => setShowBackendModal(true)}
            className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-[#12141B] px-3 py-2.5 text-left transition hover:border-[#FFD400]/50"
          >
            <div className="flex items-center gap-2">
              {backendHealth.online ? (
                <Wifi className="h-4 w-4 text-[#FFD400]" />
              ) : (
                <WifiOff className="h-4 w-4 text-[#98A0B0]" />
              )}
              <div>
                <div className="text-[11px] font-bold text-[#F2EFE9]">
                  {backendHealth.online ? "PC Bridge Activo" : "Modo Offline PWA"}
                </div>
                <div className="font-mono text-[9px] text-[#98A0B0]">
                  {backendHealth.online
                    ? `FFmpeg:${backendHealth.ffmpegAvailable ? "OK" : "NO"} · Edge:${backendHealth.edgeTtsAvailable ? "OK" : "NO"}`
                    : "Configurar localhost:4789"}
                </div>
              </div>
            </div>
            <Server className="h-3.5 w-3.5 text-[#98A0B0]" />
          </button>

          {installPrompt && (
            <button
              type="button"
              onClick={handleInstallPwa}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#FFD400]/40 bg-[#FFD400]/10 py-2 text-xs font-bold text-[#FFD400]"
            >
              <Download className="h-3.5 w-3.5" />
              Instalar App PWA
            </button>
          )}
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <div className="flex min-h-screen flex-1 flex-col lg:pl-64">
        {/* MOBILE TOP BAR (< lg) */}
        <header className="pt-safe sticky top-0 z-20 flex items-center justify-between border-b border-white/8 bg-[#08090C]/92 px-4 py-2.5 backdrop-blur-md lg:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icons/icon-192.png"
              alt="Logo"
              className="h-8 w-8 shrink-0 rounded-md border border-white/10"
            />
            <div className="min-w-0">
              <div className="truncate font-display text-sm font-bold uppercase tracking-wider text-[#F2EFE9]">
                Pixel de Medianoche
              </div>
              <div className="truncate font-mono text-[10px] text-[#FFD400]">
                {activeChapter.title}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {installPrompt && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="rounded-lg bg-[#FFD400] px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-[#08090C]"
              >
                Instalar
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowBackendModal(true)}
              aria-label="Estado de Backend Local"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${
                backendHealth.online
                  ? "border-[#FFD400]/60 bg-[#FFD400]/15 text-[#FFD400]"
                  : "border-white/10 bg-[#12141B] text-[#98A0B0]"
              }`}
            >
              {backendHealth.online ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* WORKSPACE VIEWPORT */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-5 sm:px-6 lg:pb-12 lg:pt-8">
          {activeTab === "series" && (
            <SeriesTab
              projects={projects}
              activeProject={activeProject}
              onSelectProject={(id) => setActiveProjectId(id)}
              onSelectChapter={(chId) =>
                handleUpdateProject({ ...activeProject, activeChapterId: chId })
              }
              onCreateProject={handleCreateProject}
              onDeleteProject={handleDeleteProject}
              onImportProject={handleImportProject}
              backendHealth={backendHealth}
              localBackendUrl={credentials.localBackendUrl}
              onNotify={notify}
              onGoToTab={(t) => setActiveTab(t)}
              initialSyncParams={initialSyncParams}
            />
          )}

          {activeTab === "lore" && (
            <LoreDirectorTab
              project={activeProject}
              chapter={activeChapter}
              credentials={credentials}
              onUpdateProject={handleUpdateProject}
              onUpdateChapter={handleUpdateChapter}
              onUpdateCredentials={handleUpdateCredentials}
              onNotify={notify}
              onGoToVisual={() => setActiveTab("visual")}
            />
          )}

          {activeTab === "visual" && (
            <VisualFactoryTab
              project={activeProject}
              chapter={activeChapter}
              providers={providers}
              credentials={credentials}
              onUpdateChapter={handleUpdateChapter}
              onUpdateProvider={handleUpdateProvider}
              onAddProvider={handleAddProvider}
              onDeleteProvider={handleDeleteProvider}
              onUpdateCredentials={handleUpdateCredentials}
              onNotify={notify}
              onGoToVoice={() => setActiveTab("voice")}
            />
          )}

          {activeTab === "voice" && (
            <VoiceSoundTab
              chapter={activeChapter}
              credentials={credentials}
              backendOnline={backendHealth.online}
              onUpdateChapter={handleUpdateChapter}
              onUpdateCredentials={handleUpdateCredentials}
              onNotify={notify}
              onGoToEditor={() => setActiveTab("editor")}
            />
          )}

          {activeTab === "editor" && (
            <EditorPublishTab
              project={activeProject}
              chapter={activeChapter}
              publishQueue={publishQueue}
              credentials={credentials}
              backendOnline={backendHealth.online}
              ffmpegAvailable={Boolean(backendHealth.ffmpegAvailable)}
              onUpdateChapter={handleUpdateChapter}
              onSaveQueueItem={handleSaveQueueItem}
              onDeleteQueueItem={handleDeleteQueueItem}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* MOBILE BOTTOM 5-TAB BAR (< lg) */}
      <nav
        aria-label="Barra inferior de estudio"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0B0D12]/95 px-1 pt-1.5 backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 transition ${
                  active ? "text-[#FFD400]" : "text-[#98A0B0]"
                }`}
              >
                <span
                  className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                    active ? "bg-[#FFD400]/16" : ""
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="font-mono text-[10px] font-semibold tracking-tight">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* LOCAL COMPANION BACKEND CONFIG MODAL */}
      {showBackendModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowBackendModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="noir-surface w-full max-w-md space-y-4 rounded-2xl p-5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Server className="h-5 w-5 text-[#FFD400]" />
                <h2 className="font-display text-xl font-bold uppercase tracking-wide">
                  Backend Local Node.js (PC)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowBackendModal(false)}
                className="rounded-lg p-1 text-[#98A0B0] hover:text-[#F2EFE9]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#98A0B0]">
              El backend local habilita exportación <strong className="text-[#F2EFE9]">FFmpeg MP4 1080×1920</strong>,{" "}
              <strong className="text-[#F2EFE9]">edge-tts</strong> gratuito (Jorge / Alonso Neural) y{" "}
              <strong className="text-[#F2EFE9]">Sincronización Wi-Fi QR</strong>. Ejecuta en tu PC:
            </p>

            <pre className="overflow-x-auto rounded-lg border border-white/10 bg-[#08090C] p-3 font-mono text-[11px] text-[#FFD400]">
              npm run backend
            </pre>

            <label className="block">
              <span className="mb-1 block font-mono text-[10px] uppercase text-[#98A0B0]">
                URL del Backend Local (ej. http://localhost:4789 o http://192.168.1.X:4789)
              </span>
              <input
                type="url"
                value={credentials.localBackendUrl}
                onChange={(e) =>
                  handleUpdateCredentials({
                    ...credentials,
                    localBackendUrl: e.target.value,
                  })
                }
                className="w-full rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 font-mono text-xs text-[#F2EFE9]"
              />
            </label>

            <div className="rounded-lg border border-white/8 bg-[#08090C] p-3 font-mono text-[11px]">
              <div className="flex justify-between">
                <span className="text-[#98A0B0]">Estado:</span>
                <span className={backendHealth.online ? "text-[#FFD400]" : "text-[#D92638]"}>
                  {backendHealth.online ? "CONECTADO" : "OFFLINE"}
                </span>
              </div>
              {backendHealth.online && (
                <>
                  <div className="mt-1 flex justify-between">
                    <span className="text-[#98A0B0]">IP LAN Wi-Fi:</span>
                    <span className="text-[#F2EFE9]">{backendHealth.lanIp}</span>
                  </div>
                  <div className="mt-1 flex justify-between">
                    <span className="text-[#98A0B0]">FFmpeg / edge-tts:</span>
                    <span className="text-[#F2EFE9]">
                      {backendHealth.ffmpegAvailable ? "FFmpeg OK" : "Sin FFmpeg"} ·{" "}
                      {backendHealth.edgeTtsAvailable ? "edge-tts OK" : "Sin edge-tts"}
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => checkLocalBackend(credentials.localBackendUrl)}
                className="rounded-lg bg-[#FFD400] px-4 py-2 text-xs font-bold uppercase text-[#08090C]"
              >
                Probar Conexión
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOAST NOTIFICATION */}
      {toast && (
        <div className="fixed bottom-20 left-4 right-4 z-50 mx-auto max-w-md lg:bottom-6 lg:left-auto lg:right-6">
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold shadow-2xl ${
              toast.tone === "crimson"
                ? "border-[#D92638]/70 bg-[#1B0D11] text-[#F2EFE9]"
                : toast.tone === "steel"
                  ? "border-[#2B4C7E]/80 bg-[#0E1624] text-[#F2EFE9]"
                  : "border-[#FFD400]/70 bg-[#17160F] text-[#FFD400]"
            }`}
          >
            <span>{toast.msg}</span>
            <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
