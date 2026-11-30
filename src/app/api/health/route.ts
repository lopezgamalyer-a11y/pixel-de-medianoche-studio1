import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    ok: true,
    studio: "Pixel de Medianoche Studio",
    serverless: true,
    capabilities: {
      geminiEnvConfigured: Boolean(process.env.GEMINI_API_KEY),
      cloudflareEnvConfigured: Boolean(
        process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN
      ),
      elevenLabsEnvConfigured: Boolean(process.env.ELEVENLABS_API_KEY),
      fishAudioEnvConfigured: Boolean(process.env.FISH_AUDIO_API_KEY),
    },
    timestamp: new Date().toISOString(),
  });
}
