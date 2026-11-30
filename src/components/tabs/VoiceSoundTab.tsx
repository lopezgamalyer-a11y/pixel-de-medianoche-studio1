"use client";

import React, { useRef, useState } from "react";
import {
  AudioLines,
  Cpu,
  Disc3,
  Mic,
  Music2,
  Play,
  ShieldAlert,
  Sliders,
  Square,
  Volume2,
  Wand2,
} from "lucide-react";
import {
  ALLOWED_EDGE_VOICES,
  SFX_LIBRARY,
  TERROR_MUSIC_BEDS,
} from "@/lib/constants";
import {
  blobToDataUrl,
  encodeWavFromAudioBuffer,
  mixChapterAudioWithDucking,
  processNoirVoice,
  synthesizeSfxBuffer,
  synthesizeTerrorMusicBuffer,
} from "@/lib/audio-engine";
import type {
  Chapter,
  EdgeTtsVoiceId,
  LocalCredentials,
  SfxTagId,
  TerrorMusicId,
} from "@/types/studio";

interface VoiceSoundTabProps {
  chapter: Chapter;
  credentials: LocalCredentials;
  backendOnline: boolean;
  onUpdateChapter: (updated: Chapter) => void;
  onUpdateCredentials: (next: LocalCredentials) => void;
  onNotify: (msg: string, tone?: "gold" | "crimson" | "steel") => void;
  onGoToEditor: () => void;
}

export function VoiceSoundTab({
  chapter,
  credentials,
  backendOnline,
  onUpdateChapter,
  onUpdateCredentials,
  onNotify,
  onGoToEditor,
}: VoiceSoundTabProps) {
  const [voiceMode, setVoiceMode] = useState<"recorded" | "adam-dark" | "edge-tts">(
    chapter.audio.sourceMode || "recorded"
  );

  // Mode 1: Recording + Web Audio Noir DSP
  const [isRecording, setIsRecording] = useState(false);
  const [processingVoice, setProcessingVoice] = useState(false);
  const [originalPeaks, setOriginalPeaks] = useState<number[]>([]);
  const [processedPeaks, setProcessedPeaks] = useState<number[]>([]);
  const [abMode, setAbMode] = useState<"processed" | "original">("processed");
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<BlobPart[]>([]);

  // Mode 2: Adam Dark (ElevenLabs v2 / Fish Audio)
  const [adamEngine, setAdamEngine] = useState<"elevenlabs" | "fish-audio">("elevenlabs");
  const [generatingAdam, setGeneratingAdam] = useState(false);

  // Mode 3: Edge TTS (Strictly es-MX-JorgeNeural & es-US-AlonsoNeural)
  const [edgeVoice, setEdgeVoice] = useState<EdgeTtsVoiceId>("es-MX-JorgeNeural");
  const [edgePitchHz, setEdgePitchHz] = useState(-16);
  const [edgeRatePct, setEdgeRatePct] = useState(-8);
  const [generatingEdge, setGeneratingEdge] = useState(false);

  // Music & SFX Preview + Auto-Ducking Mix
  const [auditioningId, setAuditioningId] = useState<string | null>(null);
  const [mixingAudio, setMixingAudio] = useState(false);
  const [mixedPreviewUrl, setMixedPreviewUrl] = useState<string | null>(null);

  const fullNarrationText = chapter.scenes.map((s) => s.narration).join(" ");

  const updateAudio = (patch: Partial<Chapter["audio"]>) => {
    onUpdateChapter({
      ...chapter,
      audio: { ...chapter.audio, ...patch },
    });
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
      });
      const rec = new MediaRecorder(stream);
      recChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) recChunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const rawBlob = new Blob(recChunksRef.current, { type: rec.mimeType || "audio/webm" });
        const originalDataUrl = await blobToDataUrl(rawBlob);
        updateAudio({
          sourceMode: "recorded",
          originalDataUrl,
          processedDataUrl: originalDataUrl,
          voiceLabel: "Grabación Propia (Original — lista para cadena Noir)",
        });
        onNotify("Grabación capturada. Aplica la cadena Web Audio Noir para escuchar la mejora A/B.", "gold");
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setIsRecording(true);
    } catch {
      onNotify("No se pudo acceder al micrófono. Revisa permisos en tu navegador/dispositivo.", "crimson");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleUploadVoiceFile = async (file?: File) => {
    if (!file) return;
    const dataUrl = await blobToDataUrl(file);
    updateAudio({
      sourceMode: "recorded",
      originalDataUrl: dataUrl,
      processedDataUrl: dataUrl,
      voiceLabel: `Voz Local (${file.name})`,
    });
    onNotify("Audio cargado. Ahora puedes procesarlo con la cadena Noir.", "gold");
  };

  const handleProcessNoirChain = async () => {
    const src = chapter.audio.originalDataUrl || chapter.audio.processedDataUrl;
    if (!src) {
      onNotify("Graba o sube una toma de voz primero.", "crimson");
      return;
    }
    setProcessingVoice(true);
    try {
      const res = await processNoirVoice(src, chapter.audio.processing);
      setOriginalPeaks(res.originalPeaks);
      setProcessedPeaks(res.processedPeaks);
      setAbMode("processed");
      updateAudio({
        sourceMode: "recorded",
        originalDataUrl: src,
        processedDataUrl: res.processedDataUrl,
        durationSec: res.durationSec,
        voiceLabel: `Voz Propia Noir (${chapter.audio.processing.pitchSemitones.toFixed(1)} st · ES-419)`,
      });
      onNotify("Cadena Web Audio Noir aplicada: limpieza, compresor, textura áspera, pitch grave y pausas dramáticas.", "gold");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error procesando audio en Web Audio API.", "crimson");
    } finally {
      setProcessingVoice(false);
    }
  };

  const handleGenerateAdamDark = async () => {
    if (!fullNarrationText.trim()) {
      onNotify("No hay narración en las escenas del capítulo.", "crimson");
      return;
    }
    setGeneratingAdam(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (adamEngine === "elevenlabs" && credentials.elevenLabsApiKey) {
        headers["x-elevenlabs-key"] = credentials.elevenLabsApiKey;
      }
      if (adamEngine === "fish-audio" && credentials.fishAudioApiKey) {
        headers["x-fish-key"] = credentials.fishAudioApiKey;
      }

      const res = await fetch("/api/tts/adam-dark", {
        method: "POST",
        headers,
        body: JSON.stringify({
          engine: adamEngine,
          text: fullNarrationText,
          voiceId:
            adamEngine === "elevenlabs"
              ? credentials.elevenLabsVoiceId
              : credentials.fishAudioRefId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.audioDataUrl) {
        throw new Error(data.error || "Error en Voz IA Adam Dark.");
      }

      updateAudio({
        sourceMode: "adam-dark",
        originalDataUrl: data.audioDataUrl,
        processedDataUrl: data.audioDataUrl,
        voiceLabel: data.voiceLabel,
      });
      onNotify(`Narración generada: ${data.voiceLabel}`, "gold");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error generando Adam Dark.", "crimson");
    } finally {
      setGeneratingAdam(false);
    }
  };

  const handleGenerateEdgeTts = async () => {
    if (!fullNarrationText.trim()) {
      onNotify("No hay narración en las escenas del capítulo.", "crimson");
      return;
    }

    setGeneratingEdge(true);
    try {
      const localBase = credentials.localBackendUrl.replace(/\/$/, "");
      // Prefer local Node.js backend if reachable
      let audioDataUrl = "";

      if (backendOnline) {
        const localRes = await fetch(`${localBase}/api/edge-tts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            voice: edgeVoice,
            text: fullNarrationText,
            pitchHz: edgePitchHz,
            ratePct: edgeRatePct,
          }),
        });
        if (!localRes.ok) {
          const errJson = await localRes.json().catch(() => ({}));
          throw new Error(errJson.error || `Backend local devolvió ${localRes.status}`);
        }
        const blob = await localRes.blob();
        audioDataUrl = await blobToDataUrl(blob);
      } else {
        // Fallback to Vercel serverless route (which validates strict male ES-419 whitelist)
        const res = await fetch("/api/tts/edge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            voice: edgeVoice,
            text: fullNarrationText,
            pitchHz: edgePitchHz,
            ratePct: edgeRatePct,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.audioDataUrl) {
          throw new Error(
            data.error ||
              "Conecta el Backend Local (npm run backend) en tu PC para renderizar Edge TTS gratis."
          );
        }
        audioDataUrl = data.audioDataUrl;
      }

      updateAudio({
        sourceMode: "edge-tts",
        originalDataUrl: audioDataUrl,
        processedDataUrl: audioDataUrl,
        voiceLabel: `${edgeVoice} (${edgePitchHz}Hz · Masculina Grave ES-419)`,
      });
      onNotify(`Voz Edge TTS generada con ${edgeVoice} (Masculina Grave ES-419).`, "gold");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error generando Edge TTS.", "crimson");
    } finally {
      setGeneratingEdge(false);
    }
  };

  const auditionTerrorMusic = async (bedId: TerrorMusicId) => {
    if (bedId === "none") return;
    setAuditioningId(`music-${bedId}`);
    try {
      const buf = await synthesizeTerrorMusicBuffer(bedId, 6);
      const wav = encodeWavFromAudioBuffer(buf);
      const url = URL.createObjectURL(wav);
      const audio = new Audio(url);
      audio.onended = () => {
        URL.revokeObjectURL(url);
        setAuditioningId(null);
      };
      await audio.play();
    } catch {
      setAuditioningId(null);
    }
  };

  const auditionSfx = async (sfxId: SfxTagId) => {
    if (sfxId === "none") return;
    setAuditioningId(`sfx-${sfxId}`);
    try {
      const buf = await synthesizeSfxBuffer(sfxId);
      const wav = encodeWavFromAudioBuffer(buf);
      const url = URL.createObjectURL(wav);
      const audio = new Audio(url);
      audio.onended = () => {
        URL.revokeObjectURL(url);
        setAuditioningId(null);
      };
      await audio.play();
    } catch {
      setAuditioningId(null);
    }
  };

  const handlePreviewMixedDucking = async () => {
    setMixingAudio(true);
    try {
      const mixed = await mixChapterAudioWithDucking({
        voiceDataUrl: chapter.audio.processedDataUrl,
        scenes: chapter.scenes,
        ducking: chapter.audio.ducking,
      });
      setMixedPreviewUrl(mixed.mixedDataUrl);
      onNotify(
        `Mezcla con Auto-Ducking (${chapter.audio.ducking.duckingDepthDb}dB) lista (${mixed.durationSec}s).`,
        "gold"
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error mezclando pista de terror + voz.", "crimson");
    } finally {
      setMixingAudio(false);
    }
  };

  const activeAbUrl =
    abMode === "original"
      ? chapter.audio.originalDataUrl
      : chapter.audio.processedDataUrl;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#FFD400]">
            Web Audio DSP · Adam Dark · Edge TTS · Auto-Ducking
          </p>
          <h1 className="font-display text-3xl font-bold uppercase tracking-wide sm:text-4xl">
            Estudio de Voz y Sonido
          </h1>
        </div>

        <button
          type="button"
          onClick={onGoToEditor}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#2B4C7E] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#F2EFE9] hover:brightness-110"
        >
          Ir a Editor 9:16 →
        </button>
      </div>

      {/* Strict Voice Policy Banner */}
      <div className="noir-surface flex flex-wrap items-center justify-between gap-3 rounded-xl border-l-4 border-l-[#D92638] p-3.5">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="h-5 w-5 shrink-0 text-[#D92638]" />
          <div>
            <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#F2EFE9]">
              Política Obligatoria de Voz: SIEMPRE Masculina Grave · Español Latino Neutro (es-419 / es-MX)
            </div>
            <p className="text-xs text-[#98A0B0]">
              Bloqueo estricto en cliente y servidor: jamás voces femeninas ni acento castellano (es-ES).
            </p>
          </div>
        </div>
        <span className="rounded bg-[#08090C] px-2.5 py-1 font-mono text-[10px] text-[#FFD400]">
          {chapter.audio.voiceLabel || "Pendiente de pista"}
        </span>
      </div>

      {/* 3 Voice Source Modes */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { id: "recorded" as const, label: "1. Voz Propia Pro", sub: "Web Audio API + A/B", icon: Mic },
          { id: "adam-dark" as const, label: "2. Voz IA Adam Dark", sub: "ElevenLabs v2 / Fish", icon: Cpu },
          { id: "edge-tts" as const, label: "3. Edge TTS Gratis", sub: "Jorge & Alonso Neural", icon: AudioLines },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = voiceMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setVoiceMode(tab.id)}
              className={`rounded-xl border p-3 text-left transition ${
                active
                  ? "border-[#FFD400] bg-[#FFD400]/10 text-[#F2EFE9]"
                  : "border-white/8 bg-[#12141B] text-[#98A0B0] hover:border-white/20"
              }`}
            >
              <div className="flex items-center gap-2">
                <Icon className={`h-4 w-4 ${active ? "text-[#FFD400]" : "text-[#98A0B0]"}`} />
                <span className="text-xs font-bold sm:text-sm">{tab.label}</span>
              </div>
              <div className="mt-0.5 font-mono text-[10px] opacity-80">{tab.sub}</div>
            </button>
          );
        })}
      </div>

      {/* MODE 1: OWN RECORDING + WEB AUDIO PRO CHAIN */}
      {voiceMode === "recorded" && (
        <section className="noir-surface space-y-5 rounded-xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold uppercase tracking-wide">
                Cabina de Grabación Propia + Cadena Noir
              </h2>
              <p className="text-xs text-[#98A0B0]">
                Graba tu propia voz o sube un clip y aplica limpieza, compresor, textura áspera, pitch grave (-0.5 a -2.0 st) y pausas dramáticas.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={startRecording}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#D92638] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#F2EFE9] transition hover:brightness-110"
                >
                  <Mic className="h-4 w-4" />
                  Grabar Voz
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="inline-flex min-h-[44px] animate-pulse items-center gap-2 rounded-lg bg-[#FFD400] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#08090C]"
                >
                  <Square className="h-4 w-4 fill-current" />
                  Detener Toma
                </button>
              )}

              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-[#08090C] px-3.5 py-2 text-xs font-semibold text-[#F2EFE9] hover:border-[#FFD400]/60">
                Subir Audio
                <input
                  type="file"
                  accept="audio/*"
                  onChange={(e) => handleUploadVoiceFile(e.target.files?.[0])}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Teleprompter snippet */}
          <div className="rounded-lg border border-white/8 bg-[#08090C] p-3 text-xs leading-relaxed text-[#F2EFE9]/90">
            <span className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#FFD400]">
              Guion en Cabina ({chapter.title}):
            </span>
            {fullNarrationText}
          </div>

          {/* DSP Controls */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-white/8 bg-[#08090C]/70 p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FFD400]">
                <Sliders className="h-4 w-4" />
                Cadena Web Audio API
              </div>

              <div className="flex flex-wrap gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#F2EFE9]">
                  <input
                    type="checkbox"
                    checked={chapter.audio.processing.cleanFilter}
                    onChange={(e) =>
                      updateAudio({
                        processing: {
                          ...chapter.audio.processing,
                          cleanFilter: e.target.checked,
                        },
                      })
                    }
                    className="accent-[#FFD400]"
                  />
                  Limpieza (HPF 82Hz + Gate + Calidez)
                </label>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#F2EFE9]">
                  <input
                    type="checkbox"
                    checked={chapter.audio.processing.compressor}
                    onChange={(e) =>
                      updateAudio({
                        processing: {
                          ...chapter.audio.processing,
                          compressor: e.target.checked,
                        },
                      })
                    }
                    className="accent-[#FFD400]"
                  />
                  Compresor Radio Noir (6:1)
                </label>
              </div>

              <label className="block">
                <div className="mb-1 flex justify-between font-mono text-[11px]">
                  <span className="text-[#98A0B0]">Pitch Grave Masculino (-0.5 a -2.0 st)</span>
                  <span className="text-[#FFD400]">
                    {chapter.audio.processing.pitchSemitones.toFixed(1)} st
                  </span>
                </div>
                <input
                  type="range"
                  min={-2.0}
                  max={-0.5}
                  step={0.1}
                  value={chapter.audio.processing.pitchSemitones}
                  onChange={(e) =>
                    updateAudio({
                      processing: {
                        ...chapter.audio.processing,
                        pitchSemitones: Number(e.target.value),
                      },
                    })
                  }
                  className="noir-range w-full"
                />
              </label>

              <label className="block">
                <div className="mb-1 flex justify-between font-mono text-[11px]">
                  <span className="text-[#98A0B0]">Textura Áspera (Saturación Noir)</span>
                  <span className="text-[#FFD400]">
                    {Math.round(chapter.audio.processing.gritAmount * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={chapter.audio.processing.gritAmount}
                  onChange={(e) =>
                    updateAudio({
                      processing: {
                        ...chapter.audio.processing,
                        gritAmount: Number(e.target.value),
                      },
                    })
                  }
                  className="noir-range w-full"
                />
              </label>

              <label className="block">
                <div className="mb-1 flex justify-between font-mono text-[11px]">
                  <span className="text-[#98A0B0]">Pausas Dramáticas entre Frases</span>
                  <span className="text-[#FFD400]">+{chapter.audio.processing.dramaticPauseMs} ms</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={800}
                  step={40}
                  value={chapter.audio.processing.dramaticPauseMs}
                  onChange={(e) =>
                    updateAudio({
                      processing: {
                        ...chapter.audio.processing,
                        dramaticPauseMs: Number(e.target.value),
                      },
                    })
                  }
                  className="noir-range w-full"
                />
              </label>

              <button
                type="button"
                disabled={processingVoice || !chapter.audio.originalDataUrl}
                onClick={handleProcessNoirChain}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#FFD400] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#08090C] transition hover:brightness-110 disabled:opacity-45"
              >
                <Wand2 className="h-4 w-4" />
                {processingVoice ? "Procesando Cadena Noir…" : "Procesar Voz Noir"}
              </button>
            </div>

            {/* A/B Comparator Original vs Mejorada */}
            <div className="flex flex-col justify-between rounded-xl border border-white/8 bg-[#08090C]/70 p-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#F2EFE9]">
                    Comparador A/B · Original vs. Mejorada
                  </span>
                  <div className="flex rounded-lg border border-white/10 bg-[#12141B] p-0.5">
                    <button
                      type="button"
                      onClick={() => setAbMode("original")}
                      className={`rounded-md px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${
                        abMode === "original"
                          ? "bg-[#2B4C7E] text-[#F2EFE9]"
                          : "text-[#98A0B0]"
                      }`}
                    >
                      Original
                    </button>
                    <button
                      type="button"
                      onClick={() => setAbMode("processed")}
                      className={`rounded-md px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${
                        abMode === "processed"
                          ? "bg-[#FFD400] text-[#08090C]"
                          : "text-[#98A0B0]"
                      }`}
                    >
                      Mejorada Noir
                    </button>
                  </div>
                </div>

                {/* Visual Waveform Comparison */}
                <div className="mt-4 flex h-24 items-end gap-0.5 rounded-lg border border-white/5 bg-[#08090C] p-2">
                  {(abMode === "original" ? originalPeaks : processedPeaks).length > 0 ? (
                    (abMode === "original" ? originalPeaks : processedPeaks).map((pk, idx) => (
                      <div
                        key={idx}
                        className={`flex-1 rounded-t transition-all ${
                          abMode === "original" ? "bg-[#2B4C7E]" : "bg-[#FFD400]"
                        }`}
                        style={{ height: `${Math.max(10, Math.round(pk * 100))}%` }}
                      />
                    ))
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-mono text-[11px] text-[#98A0B0]">
                      Graba y procesa tu voz para visualizar el comparador A/B
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4">
                {activeAbUrl ? (
                  <audio key={abMode} controls src={activeAbUrl} className="w-full" />
                ) : (
                  <p className="text-center font-mono text-[11px] text-[#98A0B0]">
                    Sin audio cargado todavía.
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* MODE 2: VOZ IA ADAM DARK */}
      {voiceMode === "adam-dark" && (
        <section className="noir-surface space-y-4 rounded-xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold uppercase tracking-wide">
                Voz IA Adam Dark (ElevenLabs v2 / Fish Audio)
              </h2>
              <p className="text-xs text-[#98A0B0]">
                Tus API keys se guardan únicamente en el almacenamiento local de tu dispositivo.
              </p>
            </div>
            <div className="flex rounded-lg border border-white/10 bg-[#08090C] p-1">
              <button
                type="button"
                onClick={() => setAdamEngine("elevenlabs")}
                className={`rounded-md px-3 py-1.5 text-xs font-bold ${
                  adamEngine === "elevenlabs"
                    ? "bg-[#FFD400] text-[#08090C]"
                    : "text-[#98A0B0]"
                }`}
              >
                ElevenLabs v2
              </button>
              <button
                type="button"
                onClick={() => setAdamEngine("fish-audio")}
                className={`rounded-md px-3 py-1.5 text-xs font-bold ${
                  adamEngine === "fish-audio"
                    ? "bg-[#FFD400] text-[#08090C]"
                    : "text-[#98A0B0]"
                }`}
              >
                Fish Audio
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {adamEngine === "elevenlabs" ? (
              <>
                <label className="block">
                  <span className="mb-1 block font-mono text-[10px] uppercase text-[#98A0B0]">
                    ElevenLabs API Key (Local)
                  </span>
                  <input
                    type="password"
                    value={credentials.elevenLabsApiKey}
                    onChange={(e) =>
                      onUpdateCredentials({ ...credentials, elevenLabsApiKey: e.target.value })
                    }
                    placeholder="sk_…"
                    className="w-full rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 font-mono text-xs text-[#F2EFE9]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-mono text-[10px] uppercase text-[#98A0B0]">
                    Voice ID (Por defecto: Adam Deep Male)
                  </span>
                  <input
                    type="text"
                    value={credentials.elevenLabsVoiceId}
                    onChange={(e) =>
                      onUpdateCredentials({ ...credentials, elevenLabsVoiceId: e.target.value })
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 font-mono text-xs text-[#F2EFE9]"
                  />
                </label>
              </>
            ) : (
              <>
                <label className="block">
                  <span className="mb-1 block font-mono text-[10px] uppercase text-[#98A0B0]">
                    Fish Audio API Key (Local)
                  </span>
                  <input
                    type="password"
                    value={credentials.fishAudioApiKey}
                    onChange={(e) =>
                      onUpdateCredentials({ ...credentials, fishAudioApiKey: e.target.value })
                    }
                    placeholder="fish_…"
                    className="w-full rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 font-mono text-xs text-[#F2EFE9]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-mono text-[10px] uppercase text-[#98A0B0]">
                    Reference Model ID (Masculino Grave ES-419)
                  </span>
                  <input
                    type="text"
                    value={credentials.fishAudioRefId}
                    onChange={(e) =>
                      onUpdateCredentials({ ...credentials, fishAudioRefId: e.target.value })
                    }
                    placeholder="ID de modelo masculino grave"
                    className="w-full rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 font-mono text-xs text-[#F2EFE9]"
                  />
                </label>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={generatingAdam}
              onClick={handleGenerateAdamDark}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#FFD400] px-5 py-2 text-xs font-bold uppercase tracking-wider text-[#08090C] hover:brightness-110 disabled:opacity-50"
            >
              <Cpu className="h-4 w-4" />
              {generatingAdam ? "Sintetizando Adam Dark…" : "Generar Narración Adam Dark"}
            </button>

            {chapter.audio.processedDataUrl && (
              <audio controls src={chapter.audio.processedDataUrl} className="max-w-full flex-1" />
            )}
          </div>
        </section>
      )}

      {/* MODE 3: EDGE TTS GRATIS */}
      {voiceMode === "edge-tts" && (
        <section className="noir-surface space-y-4 rounded-xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold uppercase tracking-wide">
                Edge TTS Gratuito — Voces Masculinas Graves ES-419
              </h2>
              <p className="text-xs text-[#98A0B0]">
                Exclusivamente <code className="text-[#FFD400]">es-MX-JorgeNeural</code> y{" "}
                <code className="text-[#FFD400]">es-US-AlonsoNeural</code> vía Backend Local Node.js (
                <code className="text-[#F2EFE9]">npm run backend</code>).
              </p>
            </div>
            <span
              className={`rounded-full px-3 py-1 font-mono text-[10px] font-bold uppercase ${
                backendOnline
                  ? "bg-[#FFD400]/15 text-[#FFD400]"
                  : "bg-[#D92638]/20 text-[#F2EFE9]"
              }`}
            >
              {backendOnline ? "Backend Local Conectado" : "Backend Local Offline"}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {ALLOWED_EDGE_VOICES.map((v) => {
              const active = edgeVoice === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setEdgeVoice(v.id);
                    setEdgePitchHz(v.defaultPitchHz);
                    setEdgeRatePct(v.defaultRatePct);
                  }}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    active
                      ? "border-[#FFD400] bg-[#FFD400]/10"
                      : "border-white/10 bg-[#08090C] hover:border-white/25"
                  }`}
                >
                  <div className="font-semibold text-sm text-[#F2EFE9]">{v.label}</div>
                  <div className="font-mono text-[10px] text-[#FFD400]">{v.region}</div>
                  <p className="mt-1 text-xs text-[#98A0B0]">{v.description}</p>
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <div className="mb-1 flex justify-between font-mono text-[11px]">
                <span className="text-[#98A0B0]">Tono Grave (Pitch Hz)</span>
                <span className="text-[#FFD400]">{edgePitchHz} Hz</span>
              </div>
              <input
                type="range"
                min={-24}
                max={-6}
                step={2}
                value={edgePitchHz}
                onChange={(e) => setEdgePitchHz(Number(e.target.value))}
                className="noir-range w-full"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex justify-between font-mono text-[11px]">
                <span className="text-[#98A0B0]">Velocidad Narrativa Noir</span>
                <span className="text-[#FFD400]">{edgeRatePct}%</span>
              </div>
              <input
                type="range"
                min={-20}
                max={0}
                step={2}
                value={edgeRatePct}
                onChange={(e) => setEdgeRatePct(Number(e.target.value))}
                className="noir-range w-full"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={generatingEdge}
              onClick={handleGenerateEdgeTts}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#FFD400] px-5 py-2 text-xs font-bold uppercase tracking-wider text-[#08090C] hover:brightness-110 disabled:opacity-50"
            >
              <AudioLines className="h-4 w-4" />
              {generatingEdge ? "Generando Edge TTS…" : `Generar con ${edgeVoice}`}
            </button>

            {chapter.audio.processedDataUrl && (
              <audio controls src={chapter.audio.processedDataUrl} className="max-w-full flex-1" />
            )}
          </div>
        </section>
      )}

      {/* TERROR MUSIC LIBRARY + SFX + AUTO-DUCKING */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="noir-surface space-y-4 rounded-xl p-4 sm:p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Music2 className="h-5 w-5 text-[#FFD400]" />
              <h2 className="font-display text-xl font-bold uppercase tracking-wide">
                Música de Terror & Auto-Ducking
              </h2>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 font-mono text-[11px] text-[#FFD400]">
              <input
                type="checkbox"
                checked={chapter.audio.ducking.enabled}
                onChange={(e) =>
                  updateAudio({
                    ducking: { ...chapter.audio.ducking, enabled: e.target.checked },
                  })
                }
                className="accent-[#FFD400]"
              />
              Auto-Ducking Activo
            </label>
          </div>

          <div className="space-y-2">
            {TERROR_MUSIC_BEDS.map((bed) => {
              const selected = chapter.audio.ducking.musicBed === bed.id;
              return (
                <div
                  key={bed.id}
                  onClick={() =>
                    updateAudio({
                      ducking: { ...chapter.audio.ducking, musicBed: bed.id },
                    })
                  }
                  className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 transition ${
                    selected
                      ? "border-[#FFD400] bg-[#FFD400]/10"
                      : "border-white/8 bg-[#08090C] hover:border-white/20"
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold text-[#F2EFE9]">{bed.label}</div>
                    <div className="font-mono text-[10px] text-[#98A0B0]">
                      {bed.mood} · {bed.bpm}
                    </div>
                  </div>
                  {bed.id !== "none" && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        auditionTerrorMusic(bed.id);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#12141B] px-2.5 py-1 font-mono text-[10px] text-[#FFD400] hover:border-[#FFD400]"
                    >
                      <Play className="h-3 w-3" />
                      {auditioningId === `music-${bed.id}` ? "Sonando…" : "Escuchar"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="grid gap-3 pt-2 sm:grid-cols-3">
            <label className="block">
              <div className="mb-1 flex justify-between font-mono text-[10px]">
                <span className="text-[#98A0B0]">Vol. Música</span>
                <span className="text-[#F2EFE9]">
                  {Math.round(chapter.audio.ducking.musicVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={chapter.audio.ducking.musicVolume}
                onChange={(e) =>
                  updateAudio({
                    ducking: { ...chapter.audio.ducking, musicVolume: Number(e.target.value) },
                  })
                }
                className="noir-range w-full"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex justify-between font-mono text-[10px]">
                <span className="text-[#98A0B0]">Ducking (Voz)</span>
                <span className="text-[#FFD400]">{chapter.audio.ducking.duckingDepthDb} dB</span>
              </div>
              <input
                type="range"
                min={-22}
                max={-6}
                step={1}
                value={chapter.audio.ducking.duckingDepthDb}
                onChange={(e) =>
                  updateAudio({
                    ducking: {
                      ...chapter.audio.ducking,
                      duckingDepthDb: Number(e.target.value),
                    },
                  })
                }
                className="noir-range w-full"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex justify-between font-mono text-[10px]">
                <span className="text-[#98A0B0]">Vol. SFX</span>
                <span className="text-[#F2EFE9]">
                  {Math.round(chapter.audio.ducking.sfxVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={chapter.audio.ducking.sfxVolume}
                onChange={(e) =>
                  updateAudio({
                    ducking: { ...chapter.audio.ducking, sfxVolume: Number(e.target.value) },
                  })
                }
                className="noir-range w-full"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={mixingAudio}
              onClick={handlePreviewMixedDucking}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#2B4C7E] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#F2EFE9] hover:brightness-110 disabled:opacity-50"
            >
              <Disc3 className="h-4 w-4" />
              {mixingAudio ? "Renderizando Mezcla…" : "Previsualizar Mezcla con Auto-Ducking"}
            </button>

            {mixedPreviewUrl && (
              <audio controls src={mixedPreviewUrl} className="max-w-full flex-1" />
            )}
          </div>
        </div>

        {/* SFX Base Library */}
        <div className="noir-surface space-y-3 rounded-xl p-4 sm:p-5 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Volume2 className="h-5 w-5 text-[#FFD400]" />
            <h2 className="font-display text-xl font-bold uppercase tracking-wide">
              Biblioteca SFX Noir Base
            </h2>
          </div>
          <p className="text-xs text-[#98A0B0]">
            Sintetizados 100% offline vía Web Audio y disparados automáticamente según las etiquetas del Director IA.
          </p>

          <div className="grid grid-cols-2 gap-2">
            {SFX_LIBRARY.filter((s) => s.id !== "none").map((sfx) => (
              <button
                key={sfx.id}
                type="button"
                onClick={() => auditionSfx(sfx.id)}
                className="flex items-center justify-between rounded-lg border border-white/8 bg-[#08090C] px-3 py-2.5 text-left transition hover:border-[#FFD400]/60"
              >
                <span className="text-xs font-medium text-[#F2EFE9]">{sfx.label}</span>
                <Play
                  className={`h-3.5 w-3.5 shrink-0 ${
                    auditioningId === `sfx-${sfx.id}` ? "text-[#D92638]" : "text-[#FFD400]"
                  }`}
                />
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
