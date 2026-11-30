import { NextRequest, NextResponse } from "next/server";
import { ALLOWED_EDGE_VOICE_IDS } from "@/lib/constants";
import type { EdgeTtsVoiceId } from "@/types/studio";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      voice?: string;
      text?: string;
      pitchHz?: number;
      ratePct?: number;
    };

    const voice = String(body.voice || "es-MX-JorgeNeural");
    if (!ALLOWED_EDGE_VOICE_IDS.includes(voice as EdgeTtsVoiceId)) {
      return NextResponse.json(
        {
          error:
            "Política de Voz Violada: Solo se permiten voces masculinas graves en español latino neutro (es-MX-JorgeNeural o es-US-AlonsoNeural). Nunca es-ES ni voces femeninas.",
        },
        { status: 400 }
      );
    }

    const text = String(body.text || "").trim();
    if (!text) {
      return NextResponse.json({ error: "Texto vacío para Edge TTS." }, { status: 400 });
    }

    // If a dedicated bridge URL is set in env (e.g. Cloudflare Tunnel to user's PC), proxy to it
    const bridgeUrl = process.env.LOCAL_EDGE_TTS_BRIDGE?.trim();
    if (bridgeUrl) {
      const upstream = await fetch(`${bridgeUrl.replace(/\/$/, "")}/api/edge-tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voice,
          text,
          pitchHz: body.pitchHz ?? -16,
          ratePct: body.ratePct ?? -8,
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (upstream.ok) {
        const buf = Buffer.from(await upstream.arrayBuffer());
        return NextResponse.json({
          audioDataUrl: `data:audio/mpeg;base64,${buf.toString("base64")}`,
          voiceLabel: `${voice} (Masculina Grave ES-419)`,
        });
      }
    }

    return NextResponse.json(
      {
        requiresLocalBackend: true,
        allowedVoice: voice,
        error:
          "Edge TTS en Vercel requiere conectar el Backend Local Node.js (npm run backend + pip install edge-tts) en tu PC, o usar Grabación Propia / Voz IA Adam Dark.",
      },
      { status: 503 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error en ruta Edge TTS." },
      { status: 500 }
    );
  }
}
