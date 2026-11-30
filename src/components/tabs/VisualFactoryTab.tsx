"use client";

import React, { useState } from "react";
import {
  ArrowRightLeft,
  Check,
  Copy,
  ExternalLink,
  ImagePlus,
  KeyRound,
  Lock,
  Paintbrush,
  Plus,
  RefreshCcw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { NOIR_STYLE_LOCK, todayIsoDate } from "@/lib/constants";
import { buildMasterVisualPrompt } from "@/lib/script-director";
import { generateOfflineNoirStoryboard } from "@/lib/canvas-renderer";
import type {
  Chapter,
  LocalCredentials,
  Scene,
  SeriesProject,
  VisualProvider,
  VisualProviderMode,
} from "@/types/studio";

interface VisualFactoryTabProps {
  project: SeriesProject;
  chapter: Chapter;
  providers: VisualProvider[];
  credentials: LocalCredentials;
  onUpdateChapter: (updated: Chapter) => void;
  onUpdateProvider: (provider: VisualProvider) => void;
  onAddProvider: (provider: VisualProvider) => void;
  onDeleteProvider: (providerId: string) => void;
  onUpdateCredentials: (next: LocalCredentials) => void;
  onNotify: (msg: string, tone?: "gold" | "crimson" | "steel") => void;
  onGoToVoice: () => void;
}

export function VisualFactoryTab({
  project,
  chapter,
  providers,
  credentials,
  onUpdateChapter,
  onUpdateProvider,
  onAddProvider,
  onDeleteProvider,
  onUpdateCredentials,
  onNotify,
  onGoToVoice,
}: VisualFactoryTabProps) {
  const [activeProviderId, setActiveProviderId] = useState<string>(
    providers[0]?.id || "pollinations"
  );
  const [generatingSceneId, setGeneratingSceneId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showAddAi, setShowAddAi] = useState(false);
  const [showApiKeys, setShowApiKeys] = useState(false);

  // Add custom AI form
  const [customName, setCustomName] = useState("");
  const [customQuota, setCustomQuota] = useState(30);
  const [customUrl, setCustomUrl] = useState("https://");
  const [customMode, setCustomMode] = useState<VisualProviderMode>("web-relay");
  const [customEndpoint, setCustomEndpoint] = useState("");

  const activeProvider =
    providers.find((p) => p.id === activeProviderId) || providers[0];

  const passBatonToNext = () => {
    const currentIdx = providers.findIndex((p) => p.id === activeProvider?.id);
    for (let offset = 1; offset <= providers.length; offset++) {
      const candidate = providers[(currentIdx + offset) % providers.length];
      if (candidate && candidate.enabled && candidate.usedToday < candidate.dailyQuota) {
        setActiveProviderId(candidate.id);
        onNotify(
          `Posta cambiada a ${candidate.name} (${candidate.dailyQuota - candidate.usedToday} restantes hoy).`,
          "gold"
        );
        return candidate;
      }
    }
    onNotify("Todas las IAs agotaron su cuota configurada hoy. Puedes resetear o agregar otra IA.", "crimson");
    return null;
  };

  const incrementProviderQuota = (provider: VisualProvider) => {
    const updated: VisualProvider = {
      ...provider,
      usedToday: provider.usedToday + 1,
      lastResetDate: todayIsoDate(),
    };
    onUpdateProvider(updated);
    if (updated.usedToday >= updated.dailyQuota) {
      onNotify(`${provider.name} alcanzó su cuota diaria. Cambiando posta automáticamente…`, "steel");
      setTimeout(() => passBatonToNext(), 200);
    }
  };

  const updateSceneImage = (sceneId: string, imageUrl: string, providerName: string) => {
    const nextScenes = chapter.scenes.map((s) =>
      s.id === sceneId ? { ...s, imageUrl, imageProvider: providerName } : s
    );
    onUpdateChapter({ ...chapter, scenes: nextScenes });
  };

  const handleCopyPrompt = async (scene: Scene) => {
    const masterPrompt = buildMasterVisualPrompt(scene, project.cast, project.lore);
    try {
      await navigator.clipboard.writeText(masterPrompt);
      setCopiedId(scene.id);
      setTimeout(() => setCopiedId(null), 1800);
      onNotify("Prompt Maestro copiado con candado noir 90s y elenco fijo.", "gold");
    } catch {
      onNotify("No se pudo copiar automáticamente; selecciona el texto manualmente.", "crimson");
    }
  };

  const handleLocalUpload = (sceneId: string, file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      updateSceneImage(sceneId, String(reader.result || ""), "Imagen Local");
      onNotify("Imagen 9:16 cargada en escena y guardada en IndexedDB.", "gold");
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateScene = async (scene: Scene) => {
    if (!activeProvider) return;
    const masterPrompt = buildMasterVisualPrompt(scene, project.cast, project.lore);

    if (activeProvider.usedToday >= activeProvider.dailyQuota) {
      const next = passBatonToNext();
      if (!next) return;
    }

    if (activeProvider.mode === "web-relay") {
      try {
        await navigator.clipboard.writeText(masterPrompt);
      } catch {
        // ignore
      }
      incrementProviderQuota(activeProvider);
      window.open(activeProvider.launchUrl, "_blank", "noopener,noreferrer");
      onNotify(
        `Prompt Maestro copiado. Se abrió ${activeProvider.name}; cuando descargues la imagen, súbela aquí en "Subir Local".`,
        "gold"
      );
      return;
    }

    setGeneratingSceneId(scene.id);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (credentials.cloudflareAccountId) {
        headers["x-cf-account-id"] = credentials.cloudflareAccountId;
      }
      if (credentials.cloudflareApiToken) {
        headers["x-cf-api-token"] = credentials.cloudflareApiToken;
      }
      if (credentials.leonardoApiKey) {
        headers["x-leonardo-key"] = credentials.leonardoApiKey;
      }
      if (credentials.aiHordeApiKey) {
        headers["x-horde-key"] = credentials.aiHordeApiKey;
      }

      const res = await fetch("/api/visual/generate", {
        method: "POST",
        headers,
        body: JSON.stringify({
          providerId: activeProvider.id,
          providerMode: activeProvider.mode,
          prompt: masterPrompt,
          customEndpoint: activeProvider.customEndpoint,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.imageUrl) {
        throw new Error(data.error || "No se pudo generar con esta IA.");
      }

      updateSceneImage(scene.id, data.imageUrl, activeProvider.name);
      incrementProviderQuota(activeProvider);
      onNotify(`Panel generado con ${activeProvider.name} (candado noir aplicado).`, "gold");
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : "Error en generación. Prueba cambiar la posta o usar Boceto Offline.",
        "crimson"
      );
    } finally {
      setGeneratingSceneId(null);
    }
  };

  const handleOfflineStoryboard = (scene: Scene) => {
    const dataUrl = generateOfflineNoirStoryboard(scene);
    if (dataUrl) {
      updateSceneImage(scene.id, dataUrl, "Boceto Noir Offline");
      onNotify(`Boceto noir 9:16 generado offline para Escena #${scene.order + 1}.`, "steel");
    }
  };

  const handleAddCustomAi = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) return;
    const provider: VisualProvider = {
      id: `custom-ai-${Date.now()}`,
      name: customName.trim(),
      mode: customMode,
      dailyQuota: Math.max(1, Number(customQuota) || 20),
      usedToday: 0,
      lastResetDate: todayIsoDate(),
      launchUrl: customUrl.trim() || "https://",
      customEndpoint: customMode === "custom-api" ? customEndpoint.trim() : undefined,
      badge: customMode === "custom-api" ? "API Propia" : "Posta Custom",
      notes: "Proveedor añadido manualmente a tu posta Multi-IA.",
      enabled: true,
    };
    onAddProvider(provider);
    setActiveProviderId(provider.id);
    setCustomName("");
    setCustomEndpoint("");
    setShowAddAi(false);
    onNotify(`Nueva IA "${provider.name}" agregada a la Posta Multi-IA.`, "gold");
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#FFD400]">
            Posta Multi-IA · Candado Estético 90s Noir
          </p>
          <h1 className="font-display text-3xl font-bold uppercase tracking-wide sm:text-4xl">
            Fábrica Visual 9:16
          </h1>
          <p className="mt-1 text-sm text-[#98A0B0]">
            Rota entre 6+ generadores gratuitos según cuota diaria manteniendo coherencia absoluta de tinta negra y sombras azul acero.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowApiKeys((v) => !v)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-white/10 bg-[#12141B] px-3 py-2 text-xs font-semibold text-[#F2EFE9] hover:border-[#FFD400]/50"
          >
            <KeyRound className="h-4 w-4 text-[#FFD400]" />
            Claves API
          </button>
          <button
            type="button"
            onClick={() => setShowAddAi((v) => !v)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#2B4C7E]/60 bg-[#2B4C7E]/25 px-3 py-2 text-xs font-semibold text-[#F2EFE9] hover:bg-[#2B4C7E]/45"
          >
            <Plus className="h-4 w-4" />
            Agregar Nueva IA
          </button>
          <button
            type="button"
            onClick={passBatonToNext}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#FFD400] px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-[#08090C] hover:brightness-110"
          >
            <ArrowRightLeft className="h-4 w-4" />
            Cambiar Posta
          </button>
        </div>
      </div>

      {/* Immutable Style Lock Strip */}
      <div className="noir-surface flex flex-col gap-2 rounded-xl border-l-4 border-l-[#FFD400] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#FFD400]" />
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#FFD400]">
              Candado de Estilo Inmutable (Inyectado Automáticamente)
            </div>
            <p className="mt-0.5 font-mono text-xs text-[#F2EFE9]">
              &ldquo;{NOIR_STYLE_LOCK}&rdquo;
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded bg-[#2B4C7E]/40 px-2.5 py-1 font-mono text-[10px] uppercase text-[#F2EFE9]">
          Formato 9:16 · 1080×1920
        </span>
      </div>

      {/* Optional API Keys Drawer */}
      {showApiKeys && (
        <section className="noir-surface rounded-xl p-4">
          <h3 className="mb-3 font-display text-base font-bold uppercase tracking-wide text-[#FFD400]">
            Credenciales Locales para Posta API (Opcional — solo en tu dispositivo)
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="mb-1 block font-mono text-[10px] uppercase text-[#98A0B0]">
                Cloudflare Account ID
              </span>
              <input
                type="text"
                value={credentials.cloudflareAccountId}
                onChange={(e) =>
                  onUpdateCredentials({ ...credentials, cloudflareAccountId: e.target.value })
                }
                placeholder="Account ID"
                className="w-full rounded-lg border border-white/10 bg-[#08090C] px-2.5 py-1.5 font-mono text-xs text-[#F2EFE9]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-mono text-[10px] uppercase text-[#98A0B0]">
                Cloudflare API Token
              </span>
              <input
                type="password"
                value={credentials.cloudflareApiToken}
                onChange={(e) =>
                  onUpdateCredentials({ ...credentials, cloudflareApiToken: e.target.value })
                }
                placeholder="Workers AI Token"
                className="w-full rounded-lg border border-white/10 bg-[#08090C] px-2.5 py-1.5 font-mono text-xs text-[#F2EFE9]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-mono text-[10px] uppercase text-[#98A0B0]">
                Leonardo.Ai API Key
              </span>
              <input
                type="password"
                value={credentials.leonardoApiKey}
                onChange={(e) =>
                  onUpdateCredentials({ ...credentials, leonardoApiKey: e.target.value })
                }
                placeholder="Opcional"
                className="w-full rounded-lg border border-white/10 bg-[#08090C] px-2.5 py-1.5 font-mono text-xs text-[#F2EFE9]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-mono text-[10px] uppercase text-[#98A0B0]">
                AI Horde API Key
              </span>
              <input
                type="text"
                value={credentials.aiHordeApiKey}
                onChange={(e) =>
                  onUpdateCredentials({ ...credentials, aiHordeApiKey: e.target.value })
                }
                placeholder="0000000000"
                className="w-full rounded-lg border border-white/10 bg-[#08090C] px-2.5 py-1.5 font-mono text-xs text-[#F2EFE9]"
              />
            </label>
          </div>
        </section>
      )}

      {/* Add Custom AI Form */}
      {showAddAi && (
        <form onSubmit={handleAddCustomAi} className="noir-surface rounded-xl p-4">
          <h3 className="mb-3 font-display text-lg font-bold uppercase text-[#FFD400]">
            Agregar Nueva IA a la Posta
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              required
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Nombre (ej. Ideogram, Bing, Flux Pro…)"
              className="rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 text-xs text-[#F2EFE9]"
            />
            <input
              type="number"
              min={1}
              value={customQuota}
              onChange={(e) => setCustomQuota(Number(e.target.value))}
              placeholder="Cuota diaria"
              className="rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 font-mono text-xs text-[#F2EFE9]"
            />
            <select
              value={customMode}
              onChange={(e) => setCustomMode(e.target.value as VisualProviderMode)}
              className="rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 text-xs text-[#F2EFE9]"
            >
              <option value="web-relay">Posta Web (Copiar Prompt + Abrir)</option>
              <option value="custom-api">Endpoint API POST (JSON)</option>
            </select>
            <input
              type="url"
              value={customMode === "custom-api" ? customEndpoint : customUrl}
              onChange={(e) =>
                customMode === "custom-api"
                  ? setCustomEndpoint(e.target.value)
                  : setCustomUrl(e.target.value)
              }
              placeholder={
                customMode === "custom-api" ? "https://api.mi-ia.com/generate" : "https://url-de-la-ia.com"
              }
              className="rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 font-mono text-xs text-[#F2EFE9]"
            />
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddAi(false)}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-[#98A0B0]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#FFD400] px-4 py-1.5 text-xs font-bold uppercase text-[#08090C]"
            >
              Añadir a Posta
            </button>
          </div>
        </form>
      )}

      {/* Multi-AI Relay Selector & Quota Trackers */}
      <section className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {providers.map((p) => {
          const isSelected = p.id === activeProvider?.id;
          const remaining = Math.max(0, p.dailyQuota - p.usedToday);
          const pct = Math.min(100, Math.round((p.usedToday / Math.max(1, p.dailyQuota)) * 100));
          const isCustom = p.id.startsWith("custom-ai-");

          return (
            <div
              key={p.id}
              onClick={() => setActiveProviderId(p.id)}
              className={`cursor-pointer rounded-xl border p-3.5 transition ${
                isSelected
                  ? "border-[#FFD400] bg-[#181C28]"
                  : "border-white/8 bg-[#12141B] hover:border-white/20"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-[#F2EFE9]">{p.name}</span>
                    {isSelected && (
                      <span className="rounded bg-[#FFD400] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#08090C]">
                        POSTA ACTIVA
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-[#98A0B0]">{p.badge}</span>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Resetear contador hoy"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateProvider({ ...p, usedToday: 0, lastResetDate: todayIsoDate() });
                    }}
                    className="rounded p-1 text-[#98A0B0] hover:bg-white/10 hover:text-[#FFD400]"
                  >
                    <RefreshCcw className="h-3.5 w-3.5" />
                  </button>
                  {isCustom && (
                    <button
                      type="button"
                      title="Eliminar IA"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteProvider(p.id);
                      }}
                      className="rounded p-1 text-[#98A0B0] hover:bg-[#D92638]/20 hover:text-[#D92638]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-2.5">
                <div className="mb-1 flex justify-between font-mono text-[10px]">
                  <span className="text-[#98A0B0]">Cuota diaria</span>
                  <span className={remaining === 0 ? "text-[#D92638]" : "text-[#F2EFE9]"}>
                    {p.usedToday}/{p.dailyQuota} ({remaining} disp.)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#08090C]">
                  <div
                    className={`h-full transition-all ${
                      pct >= 90 ? "bg-[#D92638]" : isSelected ? "bg-[#FFD400]" : "bg-[#2B4C7E]"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              <p className="mt-2 line-clamp-2 text-[11px] text-[#98A0B0]">{p.notes}</p>
            </div>
          );
        })}
      </section>

      {/* Scene Visual Cards */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold uppercase tracking-wide">
            Paneles de Escena — {chapter.title}
          </h2>
          <button
            type="button"
            onClick={onGoToVoice}
            className="rounded-lg bg-[#2B4C7E] px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-[#F2EFE9] hover:brightness-110"
          >
            Siguiente: Estudio de Voz →
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {chapter.scenes.map((scene) => {
            const masterPrompt = buildMasterVisualPrompt(scene, project.cast, project.lore);
            const isBusy = generatingSceneId === scene.id;

            return (
              <div key={scene.id} className="noir-surface flex flex-col gap-3 rounded-xl p-4 sm:flex-row">
                {/* 9:16 Thumbnail */}
                <div className="relative mx-auto aspect-[9/16] w-36 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#08090C] sm:mx-0">
                  {scene.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={scene.imageUrl}
                      alt={`Escena ${scene.order + 1}`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center p-3 text-center text-[#98A0B0]">
                      <ImagePlus className="mb-1.5 h-6 w-6 text-[#2B4C7E]" />
                      <span className="font-mono text-[10px]">SIN FRAME 9:16</span>
                    </div>
                  )}
                  <span className="absolute left-1.5 top-1.5 rounded bg-[#08090C]/85 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FFD400]">
                    #{scene.order + 1} · {scene.durationSec}s
                  </span>
                  {scene.imageProvider && (
                    <span className="absolute bottom-1.5 left-1.5 right-1.5 truncate rounded bg-[#08090C]/85 px-1.5 py-0.5 text-center font-mono text-[9px] text-[#F2EFE9]">
                      {scene.imageProvider}
                    </span>
                  )}
                </div>

                {/* Controls & Master Prompt */}
                <div className="flex min-w-0 flex-1 flex-col justify-between gap-2.5">
                  <div>
                    <p className="line-clamp-2 text-xs font-medium text-[#F2EFE9]">
                      &ldquo;{scene.narration}&rdquo;
                    </p>
                    <div className="mt-2 rounded-lg border border-white/8 bg-[#08090C] p-2 font-mono text-[10px] leading-relaxed text-[#98A0B0]">
                      <span className="text-[#FFD400]">PROMPT MAESTRO:</span> {masterPrompt}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleGenerateScene(scene)}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#FFD400] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#08090C] transition hover:brightness-110 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {isBusy
                        ? "Generando…"
                        : activeProvider?.mode === "web-relay"
                          ? `Abrir ${activeProvider.name}`
                          : `Generar (${activeProvider?.name})`}
                    </button>

                    <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#08090C] px-2.5 py-1.5 text-[11px] font-semibold text-[#F2EFE9] hover:border-[#FFD400]/60">
                      <Upload className="h-3.5 w-3.5 text-[#FFD400]" />
                      Subir Local
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleLocalUpload(scene.id, e.target.files?.[0])}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => handleCopyPrompt(scene)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-white/10 bg-[#08090C] px-2.5 py-1.5 text-[11px] font-semibold text-[#F2EFE9] hover:border-[#FFD400]/60"
                    >
                      {copiedId === scene.id ? (
                        <Check className="h-3.5 w-3.5 text-[#FFD400]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Copiar
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOfflineStoryboard(scene)}
                      title="Generar panel noir de tinta 100% offline"
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-white/10 bg-[#08090C] px-2.5 py-1.5 text-[11px] text-[#98A0B0] hover:border-[#2B4C7E] hover:text-[#F2EFE9]"
                    >
                      <Paintbrush className="h-3.5 w-3.5" />
                      Boceto
                    </button>

                    {activeProvider?.launchUrl && (
                      <a
                        href={activeProvider.launchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Ir a ${activeProvider.name}`}
                        className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-white/10 bg-[#08090C] px-2 text-[#98A0B0] hover:text-[#FFD400]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
