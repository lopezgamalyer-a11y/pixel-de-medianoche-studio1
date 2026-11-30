"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  Layers,
  ListChecks,
  Pause,
  Play,
  Plus,
  Send,
  Shield,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
} from "lucide-react";
import {
  CAMERA_MOVES,
  SUBTITLE_STYLES,
  VFX_LAYERS,
} from "@/lib/constants";
import { mixChapterAudioWithDucking } from "@/lib/audio-engine";
import { exportOfflineMobileVideo, renderNoirFrame } from "@/lib/canvas-renderer";
import type {
  CameraMoveId,
  Chapter,
  LocalCredentials,
  PublishPlatformId,
  PublishQueueItem,
  PublishStatus,
  SafeZonePreset,
  SeriesProject,
} from "@/types/studio";

interface EditorPublishTabProps {
  project: SeriesProject;
  chapter: Chapter;
  publishQueue: PublishQueueItem[];
  credentials: LocalCredentials;
  backendOnline: boolean;
  ffmpegAvailable: boolean;
  onUpdateChapter: (updated: Chapter) => void;
  onSaveQueueItem: (item: PublishQueueItem) => void;
  onDeleteQueueItem: (id: string) => void;
  onNotify: (msg: string, tone?: "gold" | "crimson" | "steel") => void;
}

const PLATFORMS: { id: PublishPlatformId; label: string; uploadUrl: string }[] = [
  { id: "shorts", label: "YouTube Shorts", uploadUrl: "https://studio.youtube.com" },
  { id: "tiktok", label: "TikTok", uploadUrl: "https://www.tiktok.com/creator-center/upload" },
  { id: "reels", label: "Instagram Reels", uploadUrl: "https://www.instagram.com" },
  { id: "fbReels", label: "FB Reels", uploadUrl: "https://business.facebook.com/latest/reels_composer" },
];

async function ensureDataUrl(url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  if (url.startsWith("data:")) return url;
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ""));
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export function EditorPublishTab({
  project,
  chapter,
  publishQueue,
  credentials,
  backendOnline,
  ffmpegAvailable,
  onUpdateChapter,
  onSaveQueueItem,
  onDeleteQueueItem,
  onNotify,
}: EditorPublishTabProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [safeZone, setSafeZone] = useState<SafeZonePreset>("universal");
  const [exportingMode, setExportingMode] = useState<"pc" | "mobile" | null>(null);
  const [exportProgress, setExportProgress] = useState(0);

  // Publishing Panel state
  const [activePlatform, setActivePlatform] = useState<PublishPlatformId>("shorts");
  const [copiedPlatform, setCopiedPlatform] = useState<PublishPlatformId | null>(null);

  const totalDurationSec = useMemo(
    () => Math.max(2, chapter.scenes.reduce((sum, s) => sum + Math.max(1, s.durationSec), 0)),
    [chapter.scenes]
  );

  // Determine active scene at current playhead
  let activeScene = chapter.scenes[chapter.scenes.length - 1];
  let sceneElapsedSec = 0;
  let sceneProgress = 1;
  {
    let acc = 0;
    for (const sc of chapter.scenes) {
      const dur = Math.max(1, sc.durationSec);
      if (playheadSec < acc + dur) {
        activeScene = sc;
        sceneElapsedSec = playheadSec - acc;
        sceneProgress = Math.min(1, sceneElapsedSec / dur);
        break;
      }
      acc += dur;
    }
  }

  // Preload scene images into cache
  useEffect(() => {
    chapter.scenes.forEach((sc) => {
      if (!sc.imageUrl) return;
      const existing = imageCacheRef.current.get(sc.imageUrl);
      if (!existing) {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = sc.imageUrl;
        imageCacheRef.current.set(sc.imageUrl, img);
      }
    });
  }, [chapter.scenes]);

  // Draw frame loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const draw = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;

      if (isPlaying) {
        setPlayheadSec((prev) => {
          const next = prev + dt;
          if (next >= totalDurationSec) {
            setIsPlaying(false);
            if (audioElRef.current) {
              audioElRef.current.pause();
              audioElRef.current.currentTime = 0;
            }
            return 0;
          }
          return next;
        });
      }

      const canvas = canvasRef.current;
      if (canvas && activeScene) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const img = activeScene.imageUrl
            ? imageCacheRef.current.get(activeScene.imageUrl) || null
            : null;

          renderNoirFrame(ctx, canvas.width, canvas.height, {
            scene: activeScene,
            image: img,
            globalTimeSec: playheadSec,
            sceneElapsedSec,
            sceneProgress,
            vfx: chapter.vfx,
            subtitleStyle: chapter.subtitleStyle,
            safeZone,
            isExport: false,
          });
        }
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    playheadSec,
    activeScene,
    sceneElapsedSec,
    sceneProgress,
    chapter.vfx,
    chapter.subtitleStyle,
    safeZone,
    totalDurationSec,
  ]);

  const togglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      audioElRef.current?.pause();
    } else {
      if (playheadSec >= totalDurationSec - 0.1) setPlayheadSec(0);
      setIsPlaying(true);
      if (audioElRef.current && chapter.audio.processedDataUrl) {
        audioElRef.current.currentTime = playheadSec;
        audioElRef.current.play().catch(() => {});
      }
    }
  };

  const jumpToScene = (index: number) => {
    let t = 0;
    for (let i = 0; i < index; i++) {
      t += Math.max(1, chapter.scenes[i].durationSec);
    }
    setPlayheadSec(t);
    if (audioElRef.current) {
      audioElRef.current.currentTime = t;
    }
  };

  const setSceneCamera = (move: CameraMoveId) => {
    if (!activeScene) return;
    const nextScenes = chapter.scenes.map((sc) =>
      sc.id === activeScene.id ? { ...sc, cameraMove: move } : sc
    );
    onUpdateChapter({ ...chapter, scenes: nextScenes });
  };

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportPcFfmpeg = async () => {
    setExportingMode("pc");
    setExportProgress(12);
    try {
      const mixed = await mixChapterAudioWithDucking({
        voiceDataUrl: chapter.audio.processedDataUrl,
        scenes: chapter.scenes,
        ducking: chapter.audio.ducking,
      });
      setExportProgress(38);

      const resolvedScenes = await Promise.all(
        chapter.scenes.map(async (sc) => ({
          ...sc,
          imageUrl: await ensureDataUrl(sc.imageUrl),
        }))
      );
      setExportProgress(55);

      const endpoint = `${credentials.localBackendUrl.replace(/\/$/, "")}/api/export-mp4`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenes: resolvedScenes,
          vfx: chapter.vfx,
          subtitleStyle: chapter.subtitleStyle,
          mixedAudioDataUrl: mixed.mixedDataUrl,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(
          errData.error ||
            "No se pudo conectar con FFmpeg en PC. Usa el Respaldo Offline Móvil o ejecuta npm run backend."
        );
      }

      setExportProgress(92);
      const mp4Blob = await res.blob();
      const slug = `${project.title}-${chapter.title}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, "-")
        .slice(0, 48);
      triggerDownload(mp4Blob, `${slug}-1080x1920.mp4`);
      setExportProgress(100);
      onNotify("MP4 1080×1920 renderizado con FFmpeg en PC y descargado.", "gold");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Error exportando con FFmpeg PC.",
        "crimson"
      );
    } finally {
      setTimeout(() => {
        setExportingMode(null);
        setExportProgress(0);
      }, 600);
    }
  };

  const handleExportMobileOffline = async () => {
    setExportingMode("mobile");
    setExportProgress(5);
    try {
      const mixed = await mixChapterAudioWithDucking({
        voiceDataUrl: chapter.audio.processedDataUrl,
        scenes: chapter.scenes,
        ducking: chapter.audio.ducking,
      });

      const { blob, extension } = await exportOfflineMobileVideo({
        scenes: chapter.scenes,
        vfx: chapter.vfx,
        subtitleStyle: chapter.subtitleStyle,
        mixedAudioDataUrl: mixed.mixedDataUrl,
        onProgress: (pct) => setExportProgress(pct),
      });

      const slug = `${project.title}-${chapter.title}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, "-")
        .slice(0, 48);
      triggerDownload(blob, `${slug}-1080x1920-offline.${extension}`);
      onNotify(
        `Video 1080×1920 exportado 100% offline en navegador (.${extension}).`,
        "gold"
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : "Tu navegador móvil no soportó grabación offline; usa FFmpeg en PC.",
        "crimson"
      );
    } finally {
      setTimeout(() => {
        setExportingMode(null);
        setExportProgress(0);
      }, 600);
    }
  };

  const currentCopy = chapter.publishCopy[activePlatform];

  const updateCurrentCopy = (field: keyof typeof currentCopy, value: string) => {
    onUpdateChapter({
      ...chapter,
      publishCopy: {
        ...chapter.publishCopy,
        [activePlatform]: {
          ...currentCopy,
          [field]: value,
        },
      },
    });
  };

  const handleOneTapCopy = async (platformId: PublishPlatformId) => {
    const copy = chapter.publishCopy[platformId];
    const bundle = `${copy.title}\n\n${copy.description}\n\n${copy.hashtags}\n\n[Comentario Fijado]\n${copy.pinnedComment}`;
    try {
      await navigator.clipboard.writeText(bundle);
      setCopiedPlatform(platformId);
      setTimeout(() => setCopiedPlatform(null), 1800);
      onNotify(`Paquete listo para ${PLATFORMS.find((p) => p.id === platformId)?.label} copiado en 1 toque.`, "gold");
    } catch {
      onNotify("No se pudo acceder al portapapeles.", "crimson");
    }
  };

  const handleAddToQueue = () => {
    const item: PublishQueueItem = {
      id: `pub-${Date.now()}`,
      projectId: project.id,
      projectTitle: project.title,
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      platforms: {
        shorts: true,
        tiktok: true,
        reels: true,
        fbReels: true,
      },
      status: "renderizado",
      scheduledAt: new Date(Date.now() + 3600 * 1000 * 12).toISOString().slice(0, 16),
      createdAt: Date.now(),
    };
    onSaveQueueItem(item);
    onNotify(`"${chapter.title}" añadido a la Cola de Publicación (4 plataformas).`, "gold");
  };

  return (
    <div className="space-y-6">
      {chapter.audio.processedDataUrl && (
        <audio ref={audioElRef} src={chapter.audio.processedDataUrl} className="hidden" />
      )}

      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#FFD400]">
            Sala de Montaje 1080×1920 · 6 Cámaras 35mm · 7 VFX · Cola Multiplataforma
          </p>
          <h1 className="font-display text-3xl font-bold uppercase tracking-wide sm:text-4xl">
            Editor 9:16 y Publicación
          </h1>
        </div>
        <span className="font-mono text-xs text-[#98A0B0]">
          {chapter.title} · <span className="text-[#FFD400]">{totalDurationSec}s total</span>
        </span>
      </div>

      {/* Main Cutting Room Grid */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* LEFT: 9:16 Stage + Scrubber + Export */}
        <div className="space-y-4 xl:col-span-5">
          <div className="noir-surface flex flex-col items-center rounded-xl p-4">
            {/* Safe Zone Switcher */}
            <div className="mb-3 flex w-full flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#98A0B0]">
                <Shield className="h-3.5 w-3.5 text-[#FFD400]" />
                Safe Zones
              </span>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: "none", label: "Off" },
                    { id: "tiktok", label: "TikTok" },
                    { id: "shorts", label: "Shorts" },
                    { id: "reels", label: "Reels" },
                    { id: "universal", label: "Todas" },
                  ] as { id: SafeZonePreset; label: string }[]
                ).map((z) => (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => setSafeZone(z.id)}
                    className={`rounded px-2 py-1 font-mono text-[10px] font-semibold transition ${
                      safeZone === z.id
                        ? "bg-[#FFD400] text-[#08090C]"
                        : "bg-[#08090C] text-[#98A0B0] hover:text-[#F2EFE9]"
                    }`}
                  >
                    {z.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 9:16 Preview Canvas */}
            <div className="relative aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-xl border border-white/15 bg-[#08090C] shadow-2xl">
              <canvas
                ref={canvasRef}
                width={540}
                height={960}
                className="h-full w-full object-contain"
              />
            </div>

            {/* Playback & Scrubber */}
            <div className="mt-4 w-full space-y-2.5">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FFD400] text-[#08090C] transition hover:brightness-110"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
                </button>

                <input
                  type="range"
                  min={0}
                  max={totalDurationSec}
                  step={0.05}
                  value={playheadSec}
                  onChange={(e) => {
                    const t = Number(e.target.value);
                    setPlayheadSec(t);
                    if (audioElRef.current) audioElRef.current.currentTime = t;
                  }}
                  className="noir-range flex-1"
                />

                <span className="font-mono text-xs text-[#FFD400]">
                  {playheadSec.toFixed(1)}s / {totalDurationSec}s
                </span>
              </div>

              {/* Scene Timeline Strip */}
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {chapter.scenes.map((sc, idx) => {
                  const isActive = activeScene?.id === sc.id;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => jumpToScene(idx)}
                      className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-left font-mono text-[10px] transition ${
                        isActive
                          ? "border-[#FFD400] bg-[#FFD400]/15 text-[#FFD400]"
                          : "border-white/8 bg-[#08090C] text-[#98A0B0] hover:text-[#F2EFE9]"
                      }`}
                    >
                      <div className="font-bold">
                        {sc.role === "hook"
                          ? "GANCHO"
                          : sc.role === "cliffhanger"
                            ? "CTA"
                            : `ESC ${idx + 1}`}
                      </div>
                      <div>{sc.durationSec}s</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Dual Export MP4 1080x1920 Box */}
          <div className="noir-surface space-y-3 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clapperboard className="h-4 w-4 text-[#FFD400]" />
                <h2 className="font-display text-lg font-bold uppercase tracking-wide">
                  Exportación MP4 1080×1920
                </h2>
              </div>
              <span className="font-mono text-[10px] text-[#98A0B0]">30fps · 9:16</span>
            </div>

            {exportingMode && (
              <div className="space-y-1">
                <div className="flex justify-between font-mono text-[10px] text-[#FFD400]">
                  <span>
                    {exportingMode === "pc"
                      ? "Renderizando FFmpeg 1080×1920 en PC…"
                      : "Renderizando respaldo offline móvil…"}
                  </span>
                  <span>{exportProgress}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#08090C]">
                  <div
                    className="h-full bg-[#FFD400] transition-all"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={Boolean(exportingMode)}
                onClick={handleExportPcFfmpeg}
                className="flex min-h-[52px] flex-col items-start justify-center rounded-xl bg-[#FFD400] px-3.5 py-2 text-left text-[#08090C] transition hover:brightness-110 disabled:opacity-50"
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase">
                  <Download className="h-4 w-4" />
                  MP4 PC (FFmpeg)
                </span>
                <span className="font-mono text-[10px] opacity-80">
                  {backendOnline && ffmpegAvailable
                    ? "FFmpeg listo · H.264 + AAC"
                    : "Requiere npm run backend"}
                </span>
              </button>

              <button
                type="button"
                disabled={Boolean(exportingMode)}
                onClick={handleExportMobileOffline}
                className="flex min-h-[52px] flex-col items-start justify-center rounded-xl border border-[#2B4C7E] bg-[#2B4C7E]/30 px-3.5 py-2 text-left text-[#F2EFE9] transition hover:bg-[#2B4C7E]/50 disabled:opacity-50"
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase">
                  <Smartphone className="h-4 w-4 text-[#FFD400]" />
                  Respaldo Offline Móvil
                </span>
                <span className="font-mono text-[10px] text-[#98A0B0]">
                  100% navegador sin PC
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT: 6 Cameras 35mm + 7 VFX Layers + 3 Subtitles + Publish Panel */}
        <div className="space-y-4 xl:col-span-7">
          {/* 6 35mm Camera Movements */}
          <section className="noir-surface rounded-xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Camera className="h-4 w-4 text-[#FFD400]" />
                <h2 className="font-display text-lg font-bold uppercase tracking-wide">
                  6 Movimientos de Cámara 35mm (Escena #{(activeScene?.order ?? 0) + 1})
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {CAMERA_MOVES.map((m) => {
                const selected = activeScene?.cameraMove === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSceneCamera(m.id)}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      selected
                        ? "border-[#FFD400] bg-[#FFD400]/12 text-[#FFD400]"
                        : "border-white/8 bg-[#08090C] text-[#F2EFE9] hover:border-white/25"
                    }`}
                  >
                    <div className="text-xs font-bold">{m.label}</div>
                    <div className="mt-0.5 line-clamp-1 text-[10px] text-[#98A0B0]">
                      {m.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 7 VFX Layers */}
          <section className="noir-surface rounded-xl p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-[#FFD400]" />
                <h2 className="font-display text-lg font-bold uppercase tracking-wide">
                  7 Capas VFX Noir
                </h2>
              </div>

              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[10px] text-[#FFD400]">
                  <input
                    type="checkbox"
                    checked={chapter.vfx.showHookStamp}
                    onChange={(e) =>
                      onUpdateChapter({
                        ...chapter,
                        vfx: { ...chapter.vfx, showHookStamp: e.target.checked },
                      })
                    }
                    className="accent-[#FFD400]"
                  />
                  Sello 0-2s
                </label>

                <div className="flex items-center gap-2 font-mono text-[10px] text-[#98A0B0]">
                  <span>Intensidad {Math.round(chapter.vfx.intensity * 100)}%</span>
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={chapter.vfx.intensity}
                    onChange={(e) =>
                      onUpdateChapter({
                        ...chapter,
                        vfx: { ...chapter.vfx, intensity: Number(e.target.value) },
                      })
                    }
                    className="noir-range w-20"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {VFX_LAYERS.map((layer) => {
                const enabled = chapter.vfx[layer.key];
                return (
                  <button
                    key={layer.key}
                    type="button"
                    onClick={() =>
                      onUpdateChapter({
                        ...chapter,
                        vfx: { ...chapter.vfx, [layer.key]: !enabled },
                      })
                    }
                    className={`rounded-lg border p-2.5 text-left transition ${
                      enabled
                        ? "border-[#FFD400]/80 bg-[#FFD400]/10 text-[#F2EFE9]"
                        : "border-white/8 bg-[#08090C] text-[#98A0B0] hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold">{layer.label}</span>
                      <span
                        className={`h-2 w-2 rounded-full ${
                          enabled ? "bg-[#FFD400]" : "bg-white/15"
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3 Official Subtitle Styles */}
          <section className="noir-surface rounded-xl p-4">
            <div className="mb-3 flex items-center gap-2">
              <Type className="h-4 w-4 text-[#FFD400]" />
              <h2 className="font-display text-lg font-bold uppercase tracking-wide">
                Estilos de Subtítulos
              </h2>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              {SUBTITLE_STYLES.map((st) => {
                const selected = chapter.subtitleStyle === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onUpdateChapter({ ...chapter, subtitleStyle: st.id })}
                    className={`rounded-xl border p-3 text-left transition ${
                      selected
                        ? "border-[#FFD400] bg-[#191D29]"
                        : "border-white/8 bg-[#08090C] hover:border-white/20"
                    }`}
                  >
                    <div className={`text-base font-bold ${st.previewClass}`}>{st.label}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-[#98A0B0]">{st.color}</div>
                    <p className="mt-1 text-[11px] text-[#98A0B0]">{st.description}</p>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* RAPID PUBLISHING PANEL + QUEUE */}
      <section className="grid gap-6 lg:grid-cols-12">
        {/* 1-Tap Copy & Platform Copy Editor */}
        <div className="noir-surface space-y-4 rounded-xl p-4 sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Send className="h-5 w-5 text-[#FFD400]" />
              <h2 className="font-display text-xl font-bold uppercase tracking-wide">
                Publicación Rápida (Copia en 1 Toque)
              </h2>
            </div>

            <button
              type="button"
              onClick={handleAddToQueue}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B4C7E] px-3 py-1.5 text-xs font-bold uppercase text-[#F2EFE9] hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" />
              Enviar a Cola
            </button>
          </div>

          {/* 4 Platform Tabs */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {PLATFORMS.map((plat) => (
              <button
                key={plat.id}
                type="button"
                onClick={() => setActivePlatform(plat.id)}
                className={`rounded-lg border px-2.5 py-2 text-xs font-bold transition ${
                  activePlatform === plat.id
                    ? "border-[#FFD400] bg-[#FFD400] text-[#08090C]"
                    : "border-white/8 bg-[#08090C] text-[#98A0B0] hover:text-[#F2EFE9]"
                }`}
              >
                {plat.label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            <label className="block">
              <span className="mb-1 block font-mono text-[10px] uppercase text-[#98A0B0]">
                Título Optimizado
              </span>
              <input
                type="text"
                value={currentCopy.title}
                onChange={(e) => updateCurrentCopy("title", e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 text-xs text-[#F2EFE9] focus:border-[#FFD400] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1 block font-mono text-[10px] uppercase text-[#98A0B0]">
                Descripción + Gancho
              </span>
              <textarea
                rows={2}
                value={currentCopy.description}
                onChange={(e) => updateCurrentCopy("description", e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#08090C] p-2.5 text-xs text-[#F2EFE9] focus:border-[#FFD400] focus:outline-none"
              />
            </label>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block font-mono text-[10px] uppercase text-[#98A0B0]">
                  Hashtags
                </span>
                <input
                  type="text"
                  value={currentCopy.hashtags}
                  onChange={(e) => updateCurrentCopy("hashtags", e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 font-mono text-[11px] text-[#FFD400]"
                />
              </label>

              <label className="block">
                <span className="mb-1 block font-mono text-[10px] uppercase text-[#98A0B0]">
                  Comentario Fijado (Retención)
                </span>
                <input
                  type="text"
                  value={currentCopy.pinnedComment}
                  onChange={(e) => updateCurrentCopy("pinnedComment", e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 text-xs text-[#F2EFE9]"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleOneTapCopy(activePlatform)}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#FFD400] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#08090C] hover:brightness-110"
            >
              {copiedPlatform === activePlatform ? (
                <Check className="h-4 w-4" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              Copiar Todo en 1 Toque ({PLATFORMS.find((p) => p.id === activePlatform)?.label})
            </button>

            <a
              href={PLATFORMS.find((p) => p.id === activePlatform)?.uploadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#08090C] px-3.5 py-2 text-xs font-semibold text-[#F2EFE9] hover:border-[#FFD400]"
            >
              Subir
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* Persistent Publish Queue */}
        <div className="noir-surface space-y-3 rounded-xl p-4 sm:p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ListChecks className="h-5 w-5 text-[#FFD400]" />
              <h2 className="font-display text-xl font-bold uppercase tracking-wide">
                Cola de Publicación ({publishQueue.length})
              </h2>
            </div>
            <Sparkles className="h-4 w-4 text-[#2B4C7E]" />
          </div>

          {publishQueue.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-[#08090C]/60 p-6 text-center text-xs text-[#98A0B0]">
              Aún no hay entregas en cola. Pulsa <strong className="text-[#F2EFE9]">Enviar a Cola</strong> para llevar el control por Shorts, TikTok, Reels y FB Reels.
            </div>
          ) : (
            <div className="space-y-2.5">
              {publishQueue.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-white/8 bg-[#08090C] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-[#F2EFE9]">
                        {item.chapterTitle}
                      </div>
                      <div className="truncate font-mono text-[10px] text-[#98A0B0]">
                        {item.projectTitle}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <select
                        value={item.status}
                        onChange={(e) =>
                          onSaveQueueItem({
                            ...item,
                            status: e.target.value as PublishStatus,
                          })
                        }
                        className="rounded border border-white/10 bg-[#12141B] px-2 py-0.5 font-mono text-[10px] uppercase text-[#FFD400]"
                      >
                        <option value="borrador">Borrador</option>
                        <option value="renderizado">Renderizado</option>
                        <option value="programado">Programado</option>
                        <option value="publicado">Publicado</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => onDeleteQueueItem(item.id)}
                        className="rounded p-1 text-[#98A0B0] hover:bg-[#D92638]/20 hover:text-[#D92638]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {PLATFORMS.map((p) => {
                      const done = item.platforms[p.id];
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            onSaveQueueItem({
                              ...item,
                              platforms: {
                                ...item.platforms,
                                [p.id]: !done,
                              },
                            })
                          }
                          className={`rounded px-2 py-0.5 font-mono text-[10px] transition ${
                            done
                              ? "bg-[#2B4C7E]/50 text-[#F2EFE9]"
                              : "bg-white/5 text-[#98A0B0] line-through"
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
