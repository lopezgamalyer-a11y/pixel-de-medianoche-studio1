import { NextRequest, NextResponse } from "next/server";
import { BRAND_STAMP, NOIR_STYLE_LOCK } from "@/lib/constants";
import { analyzeScriptLocally, detectCastMentions } from "@/lib/script-director";
import type { CameraMoveId, CastMember, Scene, SeriesLore, SfxTagId } from "@/types/studio";

export const runtime = "nodejs";

const VALID_CAMERAS: CameraMoveId[] = [
  "zoom-in",
  "zoom-out",
  "pan-left",
  "pan-right",
  "handheld-tense",
  "dutch-push",
];

const VALID_SFX: SfxTagId[] = [
  "none",
  "lluvia",
  "trueno",
  "latido",
  "estatica",
  "puerta",
  "pasos",
  "golpe-sub",
  "reloj",
];

interface DirectorRequestBody {
  rawScript: string;
  targetDurationSec?: number;
  chapterTitle?: string;
  cast?: CastMember[];
  lore?: SeriesLore;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as DirectorRequestBody;
    const rawScript = String(body.rawScript || "").trim();
    const targetDurationSec = Number(body.targetDurationSec || 120);
    const chapterTitle = String(body.chapterTitle || "Capítulo Noir");
    const cast = Array.isArray(body.cast) ? body.cast.slice(0, 3) : [];
    const lore: SeriesLore = body.lore || {
      synopsis: "",
      setting: "",
      worldRules: "",
      motifs: "",
      styleLockEnabled: true,
      styleLockPrompt: NOIR_STYLE_LOCK,
    };

    if (!rawScript) {
      return NextResponse.json(
        { error: "El guion está vacío. Escribe una historia antes de analizar." },
        { status: 400 }
      );
    }

    const apiKey =
      req.headers.get("x-gemini-key")?.trim() || process.env.GEMINI_API_KEY?.trim() || "";

    if (!apiKey) {
      const fallback = analyzeScriptLocally({
        rawScript,
        targetDurationSec,
        cast,
        lore,
        chapterTitle,
      });
      return NextResponse.json({
        ...fallback,
        warning:
          "Sin API Key de Gemini configurada: se usó el Director IA Local (respaldo offline inmediato).",
      });
    }

    const castSummary = cast
      .map((c) => `${c.handle} (${c.name}): ${c.visualTraits}; ${c.wardrobe}`)
      .join("\n");

    const systemPrompt = `Eres el Director IA de "Pixel de Medianoche Studio".
Tu tarea es dividir un guion de terror/suspenso noir en escenas verticales 9:16 con estas REGLAS OBLIGATORIAS:
1. Escena 0 (role: "hook"): Gancho 0-2 segundos (durationSec: 2) impactante con sello "${BRAND_STAMP}".
2. Escenas intermedias (role: "body"): Cortes dinámicos de 3 a 5 segundos cada uno (durationSec entre 3 y 5).
3. Escena final (role: "cliffhanger"): Giro final + CTA en español latino neutro (es-419, NUNCA modismos de España).
4. En cada escena detecta automáticamente:
   - sfxTag: SOLO uno de ${JSON.stringify(VALID_SFX)}
   - cameraMove: SOLO uno de ${JSON.stringify(VALID_CAMERAS)}
   - visualPrompt: en inglés descriptivo listo para ilustración estilo novela gráfica noir de los 90 (sin texto ni globos), conservando menciones @Personaje1, @Personaje2 o @Personaje3 si aparecen.
5. Devuelve ÚNICAMENTE un JSON válido con el formato:
{"scenes":[{"role":"hook"|"body"|"cliffhanger","durationSec":2..5,"narration":"...","visualPrompt":"...","cameraMove":"...","sfxTag":"..."}],"notes":"resumen breve en español latino"}`;

    const userPrompt = `Capítulo: ${chapterTitle}
Duración objetivo: ~${targetDurationSec}s
Lore / Escenario: ${lore.setting || lore.synopsis}
Elenco fijo (máximo 3):
${castSummary || "Sin elenco fijo"}

GUION COMPLETO:
${rawScript}`;

    const modelsToTry = ["gemini-2.5-flash", "gemini-2.0-flash"];
    let parsedScenes: Scene[] | null = null;
    let notes = "";
    let usedModel = "";

    for (const model of modelsToTry) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`;

      const geminiRes = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
          generationConfig: {
            temperature: 0.45,
            responseMimeType: "application/json",
          },
        }),
      });

      if (!geminiRes.ok) continue;

      const json = (await geminiRes.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || "";
      if (!rawText) continue;

      try {
        const cleanedJson = rawText
          .replace(/^```json\s*/i, "")
          .replace(/```$/i, "")
          .trim();
        const data = JSON.parse(cleanedJson) as {
          scenes?: Array<Partial<Scene>>;
          notes?: string;
        };

        if (Array.isArray(data.scenes) && data.scenes.length >= 2) {
          parsedScenes = data.scenes.map((s, idx, arr) => {
            const role =
              idx === 0
                ? "hook"
                : idx === arr.length - 1
                  ? "cliffhanger"
                  : "body";
            const narration = String(s.narration || "").trim();
            const visualPrompt = String(s.visualPrompt || narration).trim();
            const durationSec =
              role === "hook"
                ? 2
                : Math.max(3, Math.min(5, Math.round(Number(s.durationSec) || 4)));
            const cameraMove = VALID_CAMERAS.includes(s.cameraMove as CameraMoveId)
              ? (s.cameraMove as CameraMoveId)
              : role === "hook"
                ? "dutch-push"
                : "zoom-in";
            const sfxTag = VALID_SFX.includes(s.sfxTag as SfxTagId)
              ? (s.sfxTag as SfxTagId)
              : "lluvia";

            return {
              id: `scene-gem-${Date.now()}-${idx}`,
              order: idx,
              role,
              durationSec,
              narration,
              visualPrompt,
              cameraMove,
              sfxTag,
              castMentions: detectCastMentions(`${narration} ${visualPrompt}`),
            };
          });
          notes =
            data.notes ||
            `Guion desglosado con Gemini Free Tier (${model}): Gancho 0-2s + sello ${BRAND_STAMP}, cortes 3-5s y Cliffhanger/CTA.`;
          usedModel = model;
          break;
        }
      } catch {
        continue;
      }
    }

    if (parsedScenes) {
      return NextResponse.json({
        scenes: parsedScenes,
        engine: `gemini:${usedModel}`,
        notes,
      });
    }

    // Automatic resilient fallback
    const fallback = analyzeScriptLocally({
      rawScript,
      targetDurationSec,
      cast,
      lore,
      chapterTitle,
    });
    return NextResponse.json({
      ...fallback,
      warning:
        "Gemini Free Tier no respondió o alcanzó cuota temporal. Se aplicó respaldo local automáticamente.",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno en Director IA." },
      { status: 500 }
    );
  }
}
