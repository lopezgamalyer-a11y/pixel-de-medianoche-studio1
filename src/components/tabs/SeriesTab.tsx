"use client";

import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  Clapperboard,
  Download,
  Film,
  FolderPlus,
  QrCode,
  RefreshCw,
  Send,
  Smartphone,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  CheckCircle2,
  Sparkles,
} from "lucide-react";
import { downloadPixelFile, parsePixelArchive, serializePixelArchive } from "@/lib/db";
import type { ProjectFormat, SeriesProject } from "@/types/studio";

interface LocalBackendHealth {
  online: boolean;
  lanIp?: string;
  wsSyncUrl?: string;
  ffmpegAvailable?: boolean;
  edgeTtsAvailable?: boolean;
  connectedPeers?: number;
}

interface SeriesTabProps {
  projects: SeriesProject[];
  activeProject: SeriesProject;
  onSelectProject: (projectId: string) => void;
  onSelectChapter: (chapterId: string) => void;
  onCreateProject: (title: string, format: ProjectFormat) => void;
  onDeleteProject: (projectId: string) => void;
  onImportProject: (project: SeriesProject) => void;
  backendHealth: LocalBackendHealth;
  localBackendUrl: string;
  onNotify: (msg: string, tone?: "gold" | "crimson" | "steel") => void;
  onGoToTab: (tab: "lore" | "visual" | "voice" | "editor") => void;
  initialSyncParams?: { wsUrl: string; room: string } | null;
}

export function SeriesTab({
  projects,
  activeProject,
  onSelectProject,
  onSelectChapter,
  onCreateProject,
  onDeleteProject,
  onImportProject,
  backendHealth,
  localBackendUrl,
  onNotify,
  onGoToTab,
  initialSyncParams,
}: SeriesTabProps) {
  const [newTitle, setNewTitle] = useState("");
  const [newFormat, setNewFormat] = useState<ProjectFormat>("series-6");
  const [showQrPanel, setShowQrPanel] = useState(Boolean(initialSyncParams));
  const [roomId, setRoomId] = useState(
    () => initialSyncParams?.room || `NOIR-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
  );
  const [customWsUrl, setCustomWsUrl] = useState<string | null>(
    () => initialSyncParams?.wsUrl ?? null
  );
  const wsUrlInput = customWsUrl ?? backendHealth.wsSyncUrl ?? "ws://localhost:4789/sync";
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [wsConnected, setWsConnected] = useState(false);
  const [wsPeers, setWsPeers] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!showQrPanel) return;
    const origin =
      typeof window !== "undefined"
        ? backendHealth.lanIp && window.location.hostname === "localhost"
          ? `${window.location.protocol}//${backendHealth.lanIp}:${window.location.port || "3000"}`
          : window.location.origin
        : "http://localhost:3000";

    const pairingUrl = `${origin}/?sync=${encodeURIComponent(wsUrlInput)}&room=${encodeURIComponent(
      roomId
    )}`;

    QRCode.toDataURL(pairingUrl, {
      width: 240,
      margin: 2,
      color: {
        dark: "#FFD400",
        light: "#08090C",
      },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [showQrPanel, wsUrlInput, roomId, backendHealth.lanIp]);

  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  const connectWifiSync = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    try {
      const ws = new WebSocket(wsUrlInput);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        ws.send(JSON.stringify({ type: "join", room: roomId }));
        onNotify(`Sala Wi-Fi ${roomId} conectada. Escanea el QR en tu teléfono.`, "gold");
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data));
          if (msg.type === "room_status") {
            setWsPeers(Number(msg.peers || 1));
          } else if (msg.type === "push_project" && msg.archive) {
            const imported = parsePixelArchive(String(msg.archive));
            onImportProject(imported);
            onNotify(`Serie "${imported.title}" sincronizada vía Wi-Fi Local.`, "gold");
          } else if (msg.type === "request_project") {
            ws.send(
              JSON.stringify({
                type: "push_project",
                archive: serializePixelArchive(activeProject),
              })
            );
            onNotify(`Serie "${activeProject.title}" enviada al dispositivo par.`, "steel");
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        setWsConnected(false);
        onNotify(
          `No se pudo abrir ${wsUrlInput}. Ejecuta "npm run backend" en tu PC en la misma red Wi-Fi.`,
          "crimson"
        );
      };

      ws.onclose = () => {
        setWsConnected(false);
        setWsPeers(0);
      };
    } catch {
      onNotify("URL de WebSocket inválida.", "crimson");
    }
  };

  const pushActiveViaWifi = () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      onNotify("Conecta primero la sala Wi-Fi para enviar la serie.", "crimson");
      return;
    }
    wsRef.current.send(
      JSON.stringify({
        type: "push_project",
        archive: serializePixelArchive(activeProject),
      })
    );
    onNotify(`Enviado "${activeProject.title}" (.pixel) a los dispositivos conectados.`, "gold");
  };

  const requestFromPeer = () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      onNotify("Conecta primero la sala Wi-Fi para recibir desde el otro dispositivo.", "crimson");
      return;
    }
    wsRef.current.send(JSON.stringify({ type: "request_project" }));
    onNotify("Solicitando proyecto activo al dispositivo conectado…", "steel");
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parsePixelArchive(text);
      onImportProject(imported);
      onNotify(`Archivo .pixel importado: "${imported.title}".`, "gold");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error importando archivo .pixel.", "crimson");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim() || (newFormat === "series-6" ? "Expediente 00:00" : "Tráiler Nocturno");
    onCreateProject(title, newFormat);
    setNewTitle("");
  };

  return (
    <div className="space-y-6">
      {/* Header + Quick .pixel & Wi-Fi Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#FFD400]">
            Archivo Local IndexedDB · Local-First
          </p>
          <h1 className="font-display text-3xl font-bold uppercase tracking-wide text-[#F2EFE9] sm:text-4xl">
            Mis Series Noir
          </h1>
          <p className="mt-1 text-sm text-[#98A0B0]">
            Organiza tus series de 6 capítulos (~2 min) o tráilers rápidos (25-45s), respalda en{" "}
            <span className="font-mono text-[#F2EFE9]">.pixel</span> o sincroniza PC ↔ Móvil por QR.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              downloadPixelFile(activeProject);
              onNotify(`Respaldo "${activeProject.title}.pixel" descargado.`, "gold");
            }}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-white/10 bg-[#12141B] px-3.5 py-2 text-xs font-semibold text-[#F2EFE9] transition hover:border-[#FFD400]/50 hover:text-[#FFD400]"
          >
            <Download className="h-4 w-4 text-[#FFD400]" />
            Exportar .pixel
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-white/10 bg-[#12141B] px-3.5 py-2 text-xs font-semibold text-[#F2EFE9] transition hover:border-[#2B4C7E] hover:text-white"
          >
            <Upload className="h-4 w-4 text-[#2B4C7E]" />
            Importar .pixel
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pixel,.json"
            onChange={handleImportFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => setShowQrPanel((v) => !v)}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold uppercase tracking-wider transition ${
              showQrPanel
                ? "bg-[#FFD400] text-[#08090C]"
                : "border border-[#2B4C7E]/70 bg-[#2B4C7E]/25 text-[#F2EFE9] hover:bg-[#2B4C7E]/40"
            }`}
          >
            <QrCode className="h-4 w-4" />
            Sync Wi-Fi QR
          </button>
        </div>
      </div>

      {/* Wi-Fi Local QR Sync Panel */}
      {showQrPanel && (
        <section className="noir-surface rounded-xl p-5">
          <div className="flex flex-col gap-5 md:flex-row md:items-center">
            <div className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-[#08090C] p-3">
              {qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrDataUrl}
                  alt="Código QR de sincronización Wi-Fi Local"
                  className="h-44 w-44 rounded-lg"
                />
              ) : (
                <div className="flex h-44 w-44 items-center justify-center text-xs text-[#98A0B0]">
                  Generando QR…
                </div>
              )}
              <span className="mt-2 font-mono text-[11px] text-[#FFD400]">SALA: {roomId}</span>
            </div>

            <div className="flex-1 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-5 w-5 text-[#FFD400]" />
                  <h2 className="font-display text-xl font-bold uppercase tracking-wide">
                    Sincronización Wi-Fi Local (PC ↔ iPhone / Android)
                  </h2>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] ${
                    wsConnected
                      ? "bg-[#FFD400]/15 text-[#FFD400]"
                      : "bg-white/5 text-[#98A0B0]"
                  }`}
                >
                  {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                  {wsConnected ? `Conectado (${wsPeers} disp.)` : "Desconectado"}
                </span>
              </div>

              <p className="text-xs leading-relaxed text-[#98A0B0]">
                Ejecuta <code className="rounded bg-[#08090C] px-1.5 py-0.5 font-mono text-[#F2EFE9]">npm run backend</code>{" "}
                en tu PC ({localBackendUrl}), conecta esta sala y escanea el QR con tu teléfono en la misma red Wi-Fi para transferir series completas sin subir nada a la nube.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#98A0B0]">
                    WebSocket LAN
                  </span>
                  <input
                    type="text"
                    value={wsUrlInput}
                    onChange={(e) => setCustomWsUrl(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 font-mono text-xs text-[#F2EFE9] focus:border-[#FFD400] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#98A0B0]">
                    Código de Sala
                  </span>
                  <input
                    type="text"
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value.toUpperCase())}
                    className="w-full rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 font-mono text-xs text-[#F2EFE9] focus:border-[#FFD400] focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={connectWifiSync}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#FFD400] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#08090C] transition hover:brightness-110"
                >
                  <Wifi className="h-4 w-4" />
                  {wsConnected ? "Reconectar Sala" : "Abrir Sala Wi-Fi"}
                </button>
                <button
                  type="button"
                  onClick={pushActiveViaWifi}
                  disabled={!wsConnected}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/10 bg-[#2B4C7E]/40 px-3.5 py-2 text-xs font-semibold text-[#F2EFE9] transition hover:bg-[#2B4C7E]/70 disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                  Enviar Serie Activa
                </button>
                <button
                  type="button"
                  onClick={requestFromPeer}
                  disabled={!wsConnected}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/10 bg-[#08090C] px-3.5 py-2 text-xs font-semibold text-[#F2EFE9] transition hover:border-[#FFD400]/50 disabled:opacity-40"
                >
                  <RefreshCw className="h-4 w-4" />
                  Pedir Serie del Par
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Create New Series / Trailer Bar */}
      <form onSubmit={handleCreate} className="noir-surface rounded-xl p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2">
          <FolderPlus className="h-4 w-4 text-[#FFD400]" />
          <h2 className="font-display text-lg font-bold uppercase tracking-wide">
            Nueva Producción Vertical 9:16
          </h2>
        </div>

        <div className="grid gap-3 md:grid-cols-[1fr_auto_auto]">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Título de la serie o tráiler (ej. El Elevador del Piso 13)…"
            className="min-h-[44px] rounded-lg border border-white/10 bg-[#08090C] px-3.5 py-2 text-sm text-[#F2EFE9] placeholder:text-[#98A0B0]/60 focus:border-[#FFD400] focus:outline-none"
          />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setNewFormat("series-6")}
              className={`min-h-[44px] rounded-lg border px-3 py-2 text-left transition ${
                newFormat === "series-6"
                  ? "border-[#FFD400] bg-[#FFD400]/12 text-[#FFD400]"
                  : "border-white/10 bg-[#08090C] text-[#98A0B0] hover:text-[#F2EFE9]"
              }`}
            >
              <div className="text-xs font-bold">Serie 6 Capítulos</div>
              <div className="font-mono text-[10px] opacity-80">~2 min por cap.</div>
            </button>

            <button
              type="button"
              onClick={() => setNewFormat("trailer")}
              className={`min-h-[44px] rounded-lg border px-3 py-2 text-left transition ${
                newFormat === "trailer"
                  ? "border-[#D92638] bg-[#D92638]/15 text-[#F2EFE9]"
                  : "border-white/10 bg-[#08090C] text-[#98A0B0] hover:text-[#F2EFE9]"
              }`}
            >
              <div className="text-xs font-bold">Tráiler Rápido</div>
              <div className="font-mono text-[10px] opacity-80">25 – 45 seg</div>
            </button>
          </div>

          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#FFD400] px-5 py-2 text-xs font-bold uppercase tracking-wider text-[#08090C] transition hover:brightness-110"
          >
            <Sparkles className="h-4 w-4" />
            Crear
          </button>
        </div>
      </form>

      {/* Main Split: Series Grid + Active Series Chapters */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Saved Series List */}
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold uppercase tracking-wide text-[#F2EFE9]">
              Catálogo en Dispositivo ({projects.length})
            </h2>
            <span className="font-mono text-[11px] text-[#98A0B0]">Guardado automático</span>
          </div>

          <div className="space-y-3">
            {projects.map((proj) => {
              const isSelected = proj.id === activeProject.id;
              const totalScenes = proj.chapters.reduce((acc, c) => acc + c.scenes.length, 0);
              const totalVisuals = proj.chapters.reduce(
                (acc, c) => acc + c.scenes.filter((s) => Boolean(s.imageUrl)).length,
                0
              );

              return (
                <div
                  key={proj.id}
                  onClick={() => onSelectProject(proj.id)}
                  className={`group cursor-pointer rounded-xl border p-3.5 transition ${
                    isSelected
                      ? "border-[#FFD400]/70 bg-[#171B26]"
                      : "border-white/8 bg-[#12141B] hover:border-white/20"
                  }`}
                >
                  <div className="flex gap-3.5">
                    <div className="relative h-24 w-16 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#08090C]">
                      {proj.coverImage || proj.chapters[0]?.scenes[0]?.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={proj.coverImage || proj.chapters[0]?.scenes[0]?.imageUrl}
                          alt={proj.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-[#0D111A]">
                          <Film className="h-6 w-6 text-[#2B4C7E]" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                            proj.format === "series-6"
                              ? "bg-[#2B4C7E]/40 text-[#F2EFE9]"
                              : "bg-[#D92638]/25 text-[#F2EFE9]"
                          }`}
                        >
                          {proj.format === "series-6" ? "6 Capítulos · ~2m" : "Tráiler · 25-45s"}
                        </span>

                        {projects.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteProject(proj.id);
                            }}
                            title="Eliminar serie"
                            className="rounded p-1 text-[#98A0B0] transition hover:bg-[#D92638]/20 hover:text-[#D92638]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <h3 className="mt-1 truncate font-display text-lg font-bold uppercase tracking-wide text-[#F2EFE9]">
                        {proj.title}
                      </h3>

                      <p className="mt-0.5 line-clamp-2 text-xs text-[#98A0B0]">
                        {proj.lore.synopsis}
                      </p>

                      <div className="mt-2 flex items-center gap-3 font-mono text-[10px] text-[#98A0B0]">
                        <span>{proj.chapters.length} cap.</span>
                        <span>·</span>
                        <span>
                          {totalVisuals}/{totalScenes} paneles
                        </span>
                        {isSelected && (
                          <span className="ml-auto inline-flex items-center gap-1 text-[#FFD400]">
                            <CheckCircle2 className="h-3 w-3" /> Activa
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Active Series Chapter Breakdown */}
        <div className="noir-surface rounded-xl p-4 sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-4">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-widest text-[#FFD400]">
                Serie Activa
              </span>
              <h2 className="font-display text-2xl font-bold uppercase tracking-wide text-[#F2EFE9]">
                {activeProject.title}
              </h2>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onGoToTab("lore")}
                className="rounded-lg bg-[#FFD400] px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-[#08090C] transition hover:brightness-110"
              >
                Abrir Director IA →
              </button>
            </div>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {activeProject.chapters.map((ch) => {
              const isCurrent = ch.id === activeProject.activeChapterId;
              const framesReady = ch.scenes.filter((s) => Boolean(s.imageUrl)).length;
              const hasVoice = Boolean(ch.audio.processedDataUrl);
              const totalSec = ch.scenes.reduce((sum, s) => sum + s.durationSec, 0);

              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onSelectChapter(ch.id)}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                    isCurrent
                      ? "border-[#FFD400] bg-[#FFD400]/8"
                      : "border-white/8 bg-[#08090C]/70 hover:border-white/20"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[#98A0B0]">
                        {ch.arcLabel}
                      </span>
                      <span className="font-mono text-[10px] text-[#FFD400]">{totalSec}s</span>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <Clapperboard className="h-4 w-4 shrink-0 text-[#FFD400]" />
                      <span className="truncate font-semibold text-sm text-[#F2EFE9]">
                        {ch.title}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 font-mono text-[10px]">
                    <span className="rounded bg-white/5 px-2 py-0.5 text-[#F2EFE9]">
                      {ch.scenes.length} escenas
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 ${
                        framesReady > 0
                          ? "bg-[#2B4C7E]/40 text-[#F2EFE9]"
                          : "bg-white/5 text-[#98A0B0]"
                      }`}
                    >
                      {framesReady}/{ch.scenes.length} arte
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 ${
                        hasVoice
                          ? "bg-[#FFD400]/20 text-[#FFD400]"
                          : "bg-white/5 text-[#98A0B0]"
                      }`}
                    >
                      {hasVoice ? "Voz lista" : "Sin voz"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
