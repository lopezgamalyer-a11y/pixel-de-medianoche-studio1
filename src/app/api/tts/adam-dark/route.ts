import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

interface AdamDarkRequest {
  engine: "elevenlabs" | "fish-audio";
  text: string;
  voiceId?: string;
  stability?: number;
  similarityBoost?: number;
  style?: number;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as AdamDarkRequest;
    const text = String(body.text || "").trim();
    if (!text) {
      return NextResponse.json({ error: "Texto vacío para narración." }, { status: 400 });
    }

    if (body.engine === "elevenlabs") {
      const apiKey =
        req.headers.get("x-elevenlabs-key")?.trim() || process.env.ELEVENLABS_API_KEY?.trim();
      if (!apiKey) {
        return NextResponse.json(
          { error: "Ingresa tu API Key de ElevenLabs en el Estudio de Voz (se guarda solo en tu dispositivo)." },
          { status: 400 }
        );
      }

      // Default to Adam deep male voice (pNInz6obpgDQGcFmaJgB) with eleven_multilingual_v2
      const voiceId = (body.voiceId || "pNInz6obpgDQGcFmaJgB").trim();
      const res = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
        {
          method: "POST",
          headers: {
            "xi-api-key": apiKey,
            "Content-Type": "application/json",
            Accept: "audio/mpeg",
          },
          body: JSON.stringify({
            text,
            model_id: "eleven_multilingual_v2",
            voice_settings: {
              stability: body.stability ?? 0.42,
              similarity_boost: body.similarityBoost ?? 0.82,
              style: body.style ?? 0.35,
              use_speaker_boost: true,
            },
          }),
          signal: AbortSignal.timeout(30000),
        }
      );

      if (!res.ok) {
        const errText = await res.text();
        return NextResponse.json(
          { error: `ElevenLabs v2 error (${res.status}): ${errText.slice(0, 180)}` },
          { status: 502 }
        );
      }

      const buf = Buffer.from(await res.arrayBuffer());
      return NextResponse.json({
        audioDataUrl: `data:audio/mpeg;base64,${buf.toString("base64")}`,
        voiceLabel: `Adam Dark · ElevenLabs v2 (${voiceId.slice(0, 6)}…) · ES-419`,
      });
    }

    if (body.engine === "fish-audio") {
      const apiKey =
        req.headers.get("x-fish-key")?.trim() || process.env.FISH_AUDIO_API_KEY?.trim();
      if (!apiKey) {
        return NextResponse.json(
          { error: "Ingresa tu API Key de Fish Audio en el Estudio de Voz." },
          { status: 400 }
        );
      }

      const payload: Record<string, unknown> = {
        text,
        format: "mp3",
        latency: "normal",
      };
      if (body.voiceId?.trim()) {
        payload.reference_id = body.voiceId.trim();
      }

      const res = await fetch("https://api.fish.audio/v1/tts", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000),
      });

      if (!res.ok) {
        const errText = await res.text();
        return NextResponse.json(
          { error: `Fish Audio error (${res.status}): ${errText.slice(0, 180)}` },
          { status: 502 }
        );
      }

      const buf = Buffer.from(await res.arrayBuffer());
      return NextResponse.json({
        audioDataUrl: `data:audio/mpeg;base64,${buf.toString("base64")}`,
        voiceLabel: "Adam Dark · Fish Audio Masculina Grave ES-419",
      });
    }

    return NextResponse.json({ error: "Motor Adam Dark no reconocido." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error generando voz IA Adam Dark." },
      { status: 500 }
    );
  }
}
