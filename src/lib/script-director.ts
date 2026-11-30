import {
  BRAND_STAMP,
  CAMERA_MOVES,
  NOIR_STYLE_LOCK,
  SFX_LIBRARY,
} from "@/lib/constants";
import type {
  CameraMoveId,
  CastHandle,
  CastMember,
  Scene,
  SeriesLore,
  SfxTagId,
} from "@/types/studio";

const CAST_HANDLES: CastHandle[] = ["@Personaje1", "@Personaje2", "@Personaje3"];

export function detectCastMentions(text: string): CastHandle[] {
  const found: CastHandle[] = [];
  for (const handle of CAST_HANDLES) {
    if (text.toLowerCase().includes(handle.toLowerCase())) {
      found.push(handle);
    }
  }
  return found;
}

export function detectSfxFromText(text: string, role: Scene["role"]): SfxTagId {
  const lower = text.toLowerCase();
  for (const item of SFX_LIBRARY) {
    if (item.id === "none") continue;
    if (item.keywords.some((kw) => lower.includes(kw))) {
      return item.id;
    }
  }
  if (role === "hook") return "golpe-sub";
  if (role === "cliffhanger") return "latido";
  return "lluvia";
}

export function pickCameraMove(index: number, role: Scene["role"], text: string): CameraMoveId {
  const lower = text.toLowerCase();
  if (role === "hook") return "dutch-push";
  if (role === "cliffhanger") return "handheld-tense";
  if (lower.includes("pasillo") || lower.includes("callejón") || lower.includes("andén")) {
    return index % 2 === 0 ? "pan-right" : "pan-left";
  }
  if (lower.includes("miedo") || lower.includes("sombra") || lower.includes("detrás")) {
    return "handheld-tense";
  }
  const cycle: CameraMoveId[] = ["zoom-in", "pan-right", "zoom-out", "pan-left", "dutch-push", "handheld-tense"];
  return cycle[index % cycle.length];
}

export function buildMasterVisualPrompt(
  scene: Scene,
  cast: CastMember[],
  lore: SeriesLore
): string {
  const parts: string[] = [];

  if (lore.styleLockEnabled) {
    parts.push(lore.styleLockPrompt.trim() || NOIR_STYLE_LOCK);
  } else {
    parts.push(NOIR_STYLE_LOCK);
  }

  parts.push("vertical 9:16 composition, dramatic low-key lighting, cinematic noir panel");

  const mentions = scene.castMentions.length
    ? scene.castMentions
    : detectCastMentions(`${scene.narration} ${scene.visualPrompt}`);

  for (const handle of mentions) {
    const member = cast.find((c) => c.handle === handle);
    if (member && member.styleLocked && (member.visualTraits || member.wardrobe)) {
      const desc = [member.name, member.visualTraits, member.wardrobe]
        .filter(Boolean)
        .join(", ");
      parts.push(`[${handle}: ${desc}]`);
    }
  }

  if (lore.setting.trim()) {
    parts.push(`setting: ${lore.setting.trim()}`);
  }

  parts.push(scene.visualPrompt.trim() || scene.narration.trim());
  parts.push("no speech bubbles, no watermarks, high contrast ink shadows");

  return parts.filter(Boolean).join(", ");
}

export function analyzeScriptLocally(params: {
  rawScript: string;
  targetDurationSec: number;
  cast: CastMember[];
  lore: SeriesLore;
  chapterTitle: string;
}): {
  scenes: Scene[];
  engine: "local-fallback";
  notes: string;
} {
  const { rawScript, targetDurationSec, cast, lore, chapterTitle } = params;
  const cleaned = rawScript
    .replace(/\r/g, "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  // Split long lines into punchy 3-5 second sentences
  const sentences: string[] = [];
  for (const line of cleaned) {
    const parts = line
      .split(/(?<=[.!?…])\s+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 3);
    if (parts.length === 0) {
      sentences.push(line);
    } else {
      sentences.push(...parts);
    }
  }

  const effectiveSentences =
    sentences.length > 0
      ? sentences
      : [
          `A las 00:00, el silencio del túnel se rompió con una señal imposible.`,
          `@Personaje1 bajó al andén desierto bajo una lluvia helada.`,
          `La grabadora vieja seguía girando sola, repitiendo su propio nombre.`,
          `Al fondo del túnel, una luz roja parpadeó tres veces.`,
          `Si escuchas esta transmisión, no mires atrás. Sigue para el próximo capítulo.`,
        ];

  const isTrailer = targetDurationSec <= 50;
  const desiredBodyCount = isTrailer
    ? Math.max(4, Math.min(8, effectiveSentences.length))
    : Math.max(6, Math.min(18, effectiveSentences.length));

  const scenes: Scene[] = [];

  // 1) Mandatory Hook 0-2s + PIXEL DE MEDIANOCHE stamp
  const hookLine = effectiveSentences[0];
  const hookCast = detectCastMentions(hookLine);
  scenes.push({
    id: `scene-hook-${Date.now()}-0`,
    order: 0,
    role: "hook",
    durationSec: 2,
    narration: hookLine,
    visualPrompt: `Extreme dramatic noir opening close-up for "${chapterTitle}", ${hookLine}, stark rim lighting #FFD400, crimson warning glint #D92638, ${BRAND_STAMP} midnight atmosphere`,
    cameraMove: "dutch-push",
    sfxTag: detectSfxFromText(hookLine, "hook"),
    castMentions: hookCast,
  });

  // 2) Body cuts (strictly 3-5 seconds each)
  const bodyLines = effectiveSentences.slice(1, Math.max(2, effectiveSentences.length - 1));
  const paddedBody =
    bodyLines.length > 0
      ? bodyLines.slice(0, desiredBodyCount)
      : [
          `Nadie recuerda cuándo cerró la estación, pero las luces nunca se apagaron.`,
          `@Personaje1 encontró la cinta marcada con tinta roja sobre el concreto mojado.`,
          `Cada segundo de audio revelaba pasos acercándose desde la oscuridad.`,
        ];

  paddedBody.forEach((line, idx) => {
    const wordCount = line.split(/\s+/).length;
    const durationSec = Math.max(3, Math.min(5, Math.round(wordCount / 3.4) || 4));
    const mentions = detectCastMentions(line);
    const castHint =
      mentions.length > 0
        ? mentions
            .map((h) => cast.find((c) => c.handle === h)?.name || h)
            .join(" & ")
        : lore.setting || "empty midnight city corridor";

    scenes.push({
      id: `scene-body-${Date.now()}-${idx + 1}`,
      order: idx + 1,
      role: "body",
      durationSec,
      narration: line,
      visualPrompt: `Atmospheric noir panel showing ${castHint}, depicting: ${line}, wet shadows, sharp ink linework, moody depth`,
      cameraMove: pickCameraMove(idx + 1, "body", line),
      sfxTag: detectSfxFromText(line, "body"),
      castMentions: mentions,
    });
  });

  // 3) Mandatory Cliffhanger + CTA final scene (3-5s)
  const lastRaw =
    effectiveSentences.length > 1
      ? effectiveSentences[effectiveSentences.length - 1]
      : "La puerta se cerró detrás de él… ¿Te atreves a ver el siguiente capítulo? Suscríbete y comenta qué oíste.";

  const hasCta = /suscr|comenta|parte|cap[ií]tulo|sigue|guarda/i.test(lastRaw);
  const cliffText = hasCta
    ? lastRaw
    : `${lastRaw} Comenta tu teoría y sigue a Pixel de Medianoche para el próximo capítulo.`;

  scenes.push({
    id: `scene-cliff-${Date.now()}-${scenes.length}`,
    order: scenes.length,
    role: "cliffhanger",
    durationSec: 4,
    narration: cliffText,
    visualPrompt: `Chilling noir cliffhanger reveal, silhouette engulfed by cold steel-blue mist and sudden crimson #D92638 shadow, intense suspense framing, ${cliffText}`,
    cameraMove: "handheld-tense",
    sfxTag: detectSfxFromText(cliffText, "cliffhanger"),
    castMentions: detectCastMentions(cliffText),
  });

  return {
    scenes,
    engine: "local-fallback",
    notes: `Análisis local completado: Gancho 0-2s + sello ${BRAND_STAMP}, ${paddedBody.length} cortes de 3-5s y Cliffhanger/CTA con detección automática de SFX y cámara (${CAMERA_MOVES.length} perfiles 35mm).`,
  };
}
