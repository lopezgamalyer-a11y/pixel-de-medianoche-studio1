import { NextRequest, NextResponse } from "next/server";
import { NOIR_STYLE_LOCK } from "@/lib/constants";

export const runtime = "nodejs";

interface VisualGenBody {
  providerId: string;
  providerMode: string;
  prompt: string;
  customEndpoint?: string;
}

function enforceNoirStyleLock(prompt: string): string {
  const clean = prompt.trim();
  if (clean.toLowerCase().includes("90s dark noir graphic novel")) {
    return clean;
  }
  return `${NOIR_STYLE_LOCK}, ${clean}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as VisualGenBody;
    const lockedPrompt = enforceNoirStyleLock(String(body.prompt || ""));
    const mode = body.providerMode || "api-pollinations";

    // 1) Pollinations.ai — instant keyless 9:16 image generation
    if (mode === "api-pollinations") {
      const seed = Math.floor(Math.random() * 999999);
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(
        lockedPrompt
      )}?width=768&height=1344&model=flux&nologo=true&seed=${seed}`;

      const res = await fetch(url, {
        headers: { Accept: "image/*" },
        signal: AbortSignal.timeout(25000),
      });

      if (!res.ok) {
        return NextResponse.json(
          {
            error: `Pollinations devolvió HTTP ${res.status}. Cambia de posta o usa Subir Imagen.`,
            lockedPrompt,
          },
          { status: 502 }
        );
      }

      const contentType = res.headers.get("content-type") || "image/jpeg";
      const buf = Buffer.from(await res.arrayBuffer());
      const dataUrl = `data:${contentType};base64,${buf.toString("base64")}`;
      return NextResponse.json({
        imageUrl: dataUrl,
        provider: "Pollinations.ai",
        lockedPrompt,
      });
    }

    // 2) Cloudflare Workers AI (Flux-1-schnell)
    if (mode === "api-cloudflare") {
      const accountId =
        req.headers.get("x-cf-account-id")?.trim() ||
        process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
      const token =
        req.headers.get("x-cf-api-token")?.trim() ||
        process.env.CLOUDFLARE_API_TOKEN?.trim();

      if (!accountId || !token) {
        return NextResponse.json(
          {
            error:
              "Faltan Cloudflare Account ID y API Token. Agrégalos en Credenciales Locales o cambia de posta.",
          },
          { status: 400 }
        );
      }

      const cfRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            prompt: lockedPrompt,
            num_steps: 4,
          }),
          signal: AbortSignal.timeout(30000),
        }
      );

      if (!cfRes.ok) {
        const text = await cfRes.text();
        return NextResponse.json(
          { error: `Cloudflare Workers AI error (${cfRes.status}): ${text.slice(0, 180)}` },
          { status: 502 }
        );
      }

      const ct = cfRes.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data = (await cfRes.json()) as { result?: { image?: string } };
        if (data.result?.image) {
          return NextResponse.json({
            imageUrl: `data:image/jpeg;base64,${data.result.image}`,
            provider: "Cloudflare Workers AI",
            lockedPrompt,
          });
        }
      }

      const buf = Buffer.from(await cfRes.arrayBuffer());
      return NextResponse.json({
        imageUrl: `data:image/png;base64,${buf.toString("base64")}`,
        provider: "Cloudflare Workers AI",
        lockedPrompt,
      });
    }

    // 3) AI Horde (Stable Horde free community relay)
    if (mode === "api-horde") {
      const hordeKey = req.headers.get("x-horde-key")?.trim() || "0000000000";
      const submitRes = await fetch("https://aihorde.net/api/v2/generate/async", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: hordeKey,
          "Client-Agent": "PixelDeMedianocheStudio:1.0:local-first",
        },
        body: JSON.stringify({
          prompt: lockedPrompt,
          params: {
            width: 512,
            height: 896,
            steps: 20,
            n: 1,
          },
          nsfw: false,
          censor_nsfw: true,
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (!submitRes.ok) {
        return NextResponse.json(
          { error: `AI Horde rechazó la cola (${submitRes.status}). Intenta cambiar de posta.` },
          { status: 502 }
        );
      }

      const { id } = (await submitRes.json()) as { id?: string };
      if (!id) {
        return NextResponse.json({ error: "AI Horde no devolvió job ID." }, { status: 502 });
      }

      // Poll up to ~20s within serverless window
      for (let attempt = 0; attempt < 7; attempt++) {
        await new Promise((r) => setTimeout(r, 2800));
        const statusRes = await fetch(`https://aihorde.net/api/v2/generate/status/${id}`, {
          headers: { "Client-Agent": "PixelDeMedianocheStudio:1.0:local-first" },
        });
        if (!statusRes.ok) continue;
        const statusData = (await statusRes.json()) as {
          done?: boolean;
          generations?: Array<{ img?: string }>;
        };
        if (statusData.done && statusData.generations?.[0]?.img) {
          const imgVal = statusData.generations[0].img;
          if (imgVal.startsWith("http")) {
            const imgRes = await fetch(imgVal);
            const buf = Buffer.from(await imgRes.arrayBuffer());
            const ct = imgRes.headers.get("content-type") || "image/webp";
            return NextResponse.json({
              imageUrl: `data:${ct};base64,${buf.toString("base64")}`,
              provider: "AI Horde",
              lockedPrompt,
            });
          }
          return NextResponse.json({
            imageUrl: `data:image/webp;base64,${imgVal}`,
            provider: "AI Horde",
            lockedPrompt,
          });
        }
      }

      return NextResponse.json(
        {
          error:
            "AI Horde está con fila alta en este momento. Cambia la posta a Pollinations.ai o sube el frame manual.",
        },
        { status: 504 }
      );
    }

    // 4) Leonardo.Ai API (with local key)
    if (mode === "api-leonardo") {
      const leoKey =
        req.headers.get("x-leonardo-key")?.trim() || process.env.LEONARDO_API_KEY?.trim();
      if (!leoKey) {
        return NextResponse.json(
          {
            error:
              "Sin Leonardo.Ai API Key: usa 'Copiar Prompt + Abrir Leonardo.Ai' o agrega tu clave local.",
          },
          { status: 400 }
        );
      }

      const genRes = await fetch("https://cloud.leonardo.ai/api/rest/v1/generations", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${leoKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: lockedPrompt,
          width: 768,
          height: 1344,
          num_images: 1,
        }),
      });

      if (!genRes.ok) {
        return NextResponse.json(
          { error: `Leonardo.Ai devolvió HTTP ${genRes.status}.` },
          { status: 502 }
        );
      }

      const genData = (await genRes.json()) as {
        sdGenerationJob?: { generationId?: string };
      };
      const generationId = genData.sdGenerationJob?.generationId;
      if (!generationId) {
        return NextResponse.json({ error: "Leonardo no devolvió generationId." }, { status: 502 });
      }

      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 2500));
        const poll = await fetch(
          `https://cloud.leonardo.ai/api/rest/v1/generations/${generationId}`,
          { headers: { Authorization: `Bearer ${leoKey}` } }
        );
        if (!poll.ok) continue;
        const pData = (await poll.json()) as {
          generations_by_pk?: {
            generated_images?: Array<{ url?: string }>;
          };
        };
        const imgUrl = pData.generations_by_pk?.generated_images?.[0]?.url;
        if (imgUrl) {
          const imgRes = await fetch(imgUrl);
          const buf = Buffer.from(await imgRes.arrayBuffer());
          return NextResponse.json({
            imageUrl: `data:image/jpeg;base64,${buf.toString("base64")}`,
            provider: "Leonardo.Ai",
            lockedPrompt,
          });
        }
      }

      return NextResponse.json(
        { error: "Leonardo.Ai tardó demasiado. Cambia de posta o revisa tu panel de Leonardo." },
        { status: 504 }
      );
    }

    // 5) Custom user-added API endpoint
    if (mode === "custom-api" && body.customEndpoint) {
      const customRes = await fetch(body.customEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: lockedPrompt, aspectRatio: "9:16" }),
        signal: AbortSignal.timeout(25000),
      });
      if (!customRes.ok) {
        return NextResponse.json(
          { error: `Endpoint personalizado devolvió HTTP ${customRes.status}.` },
          { status: 502 }
        );
      }
      const ct = customRes.headers.get("content-type") || "";
      if (ct.startsWith("image/")) {
        const buf = Buffer.from(await customRes.arrayBuffer());
        return NextResponse.json({
          imageUrl: `data:${ct};base64,${buf.toString("base64")}`,
          provider: body.providerId,
          lockedPrompt,
        });
      }
      const json = (await customRes.json()) as { imageUrl?: string; url?: string };
      return NextResponse.json({
        imageUrl: json.imageUrl || json.url || "",
        provider: body.providerId,
        lockedPrompt,
      });
    }

    return NextResponse.json(
      {
        error:
          "Este proveedor opera en modo Posta Web (Google Flow / Meta AI): copia el Prompt Maestro, genera en su web y sube la imagen local.",
        lockedPrompt,
      },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error generando imagen visual." },
      { status: 500 }
    );
  }
}
