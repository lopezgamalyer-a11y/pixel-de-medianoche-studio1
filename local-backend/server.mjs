#!/usr/bin/env node
import http from "node:http";
import os from "node:os";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { WebSocketServer } from "ws";

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PDM_BACKEND_PORT || 4789);
const HOST = "0.0.0.0";
const ALLOWED_EDGE_VOICES = new Set(["es-MX-JorgeNeural", "es-US-AlonsoNeural"]);

const CAMERA_ZOOMPAN = {
  "zoom-in":
    "z='min(zoom+0.0012,1.16)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
  "zoom-out":
    "z='if(lte(zoom,1.0),1.16,max(1.0,zoom-0.0012))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
  "pan-left":
    "z='1.12':x='max(0,(iw-iw/zoom)*(1-on/150))':y='ih/2-(ih/zoom/2)'",
  "pan-right":
    "z='1.12':x='min(iw-iw/zoom,(iw-iw/zoom)*(on/150))':y='ih/2-(ih/zoom/2)'",
  "handheld-tense":
    "z='1.10':x='iw/2-(iw/zoom/2)+sin(on/4)*8':y='ih/2-(ih/zoom/2)+cos(on/5)*6'",
  "dutch-push":
    "z='min(zoom+0.0018,1.22)':x='iw/2-(iw/zoom/2)+on*0.4':y='ih/2-(ih/zoom/2)-on*0.35'",
};

function getLanIp() {
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const info of list || []) {
      if (info.family === "IPv4" && !info.internal) {
        return info.address;
      }
    }
  }
  return "127.0.0.1";
}

async function checkBinary(cmd, args = ["--version"]) {
  try {
    await execFileAsync(cmd, args, { timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function readJsonBody(req, maxBytes = 120 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Payload demasiado grande (máx 120MB)."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(new Error("JSON inválido."));
      }
    });
    req.on("error", reject);
  });
}

function decodeDataUrl(dataUrl) {
  const match = String(dataUrl || "").match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return {
    mime: match[1],
    buffer: Buffer.from(match[2], "base64"),
  };
}

function formatAssTime(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.floor((sec - Math.floor(sec)) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function buildAssSubtitles(scenes, subtitleStyle, showHookStamp) {
  // ASS uses &H00BBGGRR format:
  // #FFD400 -> &H0000D4FF
  // #F2EFE9 -> &H00E9EFF2
  // #D92638 -> &H003826D9
  const styleMap = {
    "comic-yellow": {
      font: "Oswald",
      size: 62,
      primary: "&H0000D4FF",
      outline: 5,
      italic: 0,
      upper: true,
    },
    "luto-serif": {
      font: "Georgia",
      size: 54,
      primary: "&H00E9EFF2",
      outline: 3,
      italic: -1,
      upper: false,
    },
    "terror-red": {
      font: "Oswald",
      size: 62,
      primary: "&H003826D9",
      outline: 5,
      italic: 0,
      upper: true,
    },
  };
  const st = styleMap[subtitleStyle] || styleMap["comic-yellow"];

  let ass = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 1

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: NoirSub,${st.font},${st.size},${st.primary},&H000000FF,&H000C0908,&H9008090C,-1,${st.italic},0,0,100,100,2,0,1,${st.outline},3,2,70,70,420,1
Style: HookStamp,Oswald,54,&H0000D4FF,&H000000FF,&H000C0908,&HD008090C,-1,0,0,0,100,100,4,0,3,4,2,8,60,60,260,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  if (showHookStamp) {
    ass += `Dialogue: 1,0:00:00.00,0:00:02.10,HookStamp,,0,0,0,,PIXEL DE MEDIANOCHE\n`;
  }

  let cursor = 0;
  for (const sc of scenes) {
    const dur = Math.max(1, Number(sc.durationSec) || 3);
    const raw = String(sc.narration || "").replace(/\r?\n/g, " ").trim();
    if (raw) {
      const text = (st.upper ? raw.toUpperCase() : raw).replace(/[{}]/g, "");
      ass += `Dialogue: 0,${formatAssTime(cursor)},${formatAssTime(cursor + dur)},NoirSub,,0,0,0,,${text}\n`;
    }
    cursor += dur;
  }

  return ass;
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    proc.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg salió con código ${code}: ${stderr.slice(-500)}`));
    });
  });
}

// WebSocket rooms for Wi-Fi Local QR Sync
const rooms = new Map(); // roomId -> Set<WebSocket>

const server = http.createServer(async (req, res) => {
  setCors(res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  // 1) Health & diagnostics
  if (req.method === "GET" && (url.pathname === "/health" || url.pathname === "/api/sync-info")) {
    const [hasFfmpeg, hasEdgeTts] = await Promise.all([
      checkBinary("ffmpeg", ["-version"]),
      checkBinary("edge-tts", ["--version"]),
    ]);
    const lanIp = getLanIp();
    const totalPeers = Array.from(rooms.values()).reduce((sum, set) => sum + set.size, 0);

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        ok: true,
        service: "Pixel de Medianoche Local Companion",
        port: PORT,
        lanIp,
        wsSyncUrl: `ws://${lanIp}:${PORT}/sync`,
        httpBaseUrl: `http://${lanIp}:${PORT}`,
        ffmpegAvailable: hasFfmpeg,
        edgeTtsAvailable: hasEdgeTts,
        connectedPeers: totalPeers,
        allowedEdgeVoices: Array.from(ALLOWED_EDGE_VOICES),
      })
    );
    return;
  }

  // 2) Edge TTS strict deep male Latin American Spanish endpoint
  if (req.method === "POST" && url.pathname === "/api/edge-tts") {
    try {
      const body = await readJsonBody(req, 2 * 1024 * 1024);
      const voice = String(body.voice || "es-MX-JorgeNeural");
      if (!ALLOWED_EDGE_VOICES.has(voice)) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error:
              "Voz rechazada: solo se permiten voces masculinas graves en español latino neutro (es-MX-JorgeNeural o es-US-AlonsoNeural).",
          })
        );
        return;
      }

      const text = String(body.text || "").trim();
      if (!text) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Texto vacío." }));
        return;
      }

      const pitchHz = Math.max(-30, Math.min(-4, Number(body.pitchHz ?? -16)));
      const ratePct = Math.max(-25, Math.min(10, Number(body.ratePct ?? -8)));
      const pitchArg = `${pitchHz >= 0 ? "+" : ""}${pitchHz}Hz`;
      const rateArg = `${ratePct >= 0 ? "+" : ""}${ratePct}%`;

      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "pdm-edge-"));
      const outFile = path.join(tmpDir, "voice.mp3");

      try {
        await execFileAsync(
          "edge-tts",
          [
            "--voice",
            voice,
            `--pitch=${pitchArg}`,
            `--rate=${rateArg}`,
            "--text",
            text,
            "--write-media",
            outFile,
          ],
          { timeout: 40000 }
        );

        const audioBuf = await fs.readFile(outFile);
        res.writeHead(200, {
          "Content-Type": "audio/mpeg",
          "Content-Length": audioBuf.length,
        });
        res.end(audioBuf);
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: `No se pudo ejecutar edge-tts. Instala con: pip install edge-tts (${err.message})`,
          })
        );
      } finally {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      }
    } catch (err) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // 3) FFmpeg MP4 1080x1920 Export
  if (req.method === "POST" && url.pathname === "/api/export-mp4") {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "pdm-export-"));
    try {
      const hasFfmpeg = await checkBinary("ffmpeg", ["-version"]);
      if (!hasFfmpeg) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "FFmpeg no está instalado en el PATH de esta PC. Instálalo (brew install ffmpeg / winget install Gyan.FFmpeg / sudo apt install ffmpeg).",
          })
        );
        return;
      }

      const body = await readJsonBody(req);
      const scenes = Array.isArray(body.scenes) ? body.scenes : [];
      if (scenes.length === 0) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "No hay escenas para exportar." }));
        return;
      }

      const vfx = body.vfx || {};
      const subtitleStyle = body.subtitleStyle || "comic-yellow";
      const mixedAudioDataUrl = body.mixedAudioDataUrl || body.voiceDataUrl || "";

      const clipPaths = [];
      for (let i = 0; i < scenes.length; i++) {
        const sc = scenes[i];
        const dur = Math.max(1, Number(sc.durationSec) || 3);
        const frames = Math.round(dur * 30);
        const clipOut = path.join(tmpDir, `scene-${i}.mp4`);
        const imgDecoded = decodeDataUrl(sc.imageUrl);
        const moveExpr = CAMERA_ZOOMPAN[sc.cameraMove] || CAMERA_ZOOMPAN["zoom-in"];

        const vfChain = [];
        let inputArgs = [];

        if (imgDecoded) {
          const ext = imgDecoded.mime.includes("png") ? "png" : "jpg";
          const imgPath = path.join(tmpDir, `img-${i}.${ext}`);
          await fs.writeFile(imgPath, imgDecoded.buffer);
          inputArgs = ["-loop", "1", "-t", String(dur), "-i", imgPath];
          vfChain.push(
            "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920",
            `zoompan=${moveExpr}:d=${frames}:s=1080x1920:fps=30`
          );
        } else {
          inputArgs = ["-f", "lavfi", "-i", `color=c=#08090C:s=1080x1920:d=${dur}:r=30`];
        }

        if (vfx.inkCrosshatch) {
          vfChain.push("eq=contrast=1.22:saturation=0.78:brightness=-0.03");
        }
        if (vfx.steelFog) {
          vfChain.push("colorbalance=bs=0.14:gs=0.04:rs=-0.06");
        }
        if (vfx.grain35mm) {
          vfChain.push("noise=alls=14:allf=t+u");
        }
        if (vfx.vignetteNoir) {
          vfChain.push("vignette=PI/4");
        }
        vfChain.push("format=yuv420p");

        await runFfmpeg([
          "-y",
          ...inputArgs,
          "-vf",
          vfChain.join(","),
          "-t",
          String(dur),
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "20",
          "-pix_fmt",
          "yuv420p",
          "-r",
          "30",
          clipOut,
        ]);

        clipPaths.push(clipOut);
      }

      const concatListPath = path.join(tmpDir, "concat.txt");
      await fs.writeFile(
        concatListPath,
        clipPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n")
      );

      const concatVideo = path.join(tmpDir, "concat.mp4");
      await runFfmpeg([
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        concatListPath,
        "-c",
        "copy",
        concatVideo,
      ]);

      // Write ASS subtitles & burn them
      const assPath = path.join(tmpDir, "subs.ass");
      const assContent = buildAssSubtitles(scenes, subtitleStyle, vfx.showHookStamp !== false);
      await fs.writeFile(assPath, assContent, "utf8");

      const finalOut = path.join(tmpDir, "pixel-de-medianoche-1080x1920.mp4");
      const audioDecoded = decodeDataUrl(mixedAudioDataUrl);
      let audioInputArgs = [];
      let audioMapArgs = ["-an"];

      if (audioDecoded) {
        const aExt = audioDecoded.mime.includes("mpeg") ? "mp3" : "wav";
        const audioPath = path.join(tmpDir, `audio.${aExt}`);
        await fs.writeFile(audioPath, audioDecoded.buffer);
        audioInputArgs = ["-i", audioPath];
        audioMapArgs = ["-map", "0:v:0", "-map", "1:a:0", "-c:a", "aac", "-b:a", "192k", "-shortest"];
      }

      const escapedAss = assPath.replace(/\\/g, "/").replace(/:/g, "\\:");
      try {
        await runFfmpeg([
          "-y",
          "-i",
          concatVideo,
          ...audioInputArgs,
          "-vf",
          `ass='${escapedAss}'`,
          ...audioMapArgs,
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "19",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          finalOut,
        ]);
      } catch {
        // Fallback without ASS burn if ffmpeg lacks libass
        await runFfmpeg([
          "-y",
          "-i",
          concatVideo,
          ...audioInputArgs,
          ...audioMapArgs,
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "19",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          finalOut,
        ]);
      }

      const mp4Buf = await fs.readFile(finalOut);
      res.writeHead(200, {
        "Content-Type": "video/mp4",
        "Content-Length": mp4Buf.length,
        "Content-Disposition": 'attachment; filename="pixel-de-medianoche-1080x1920.mp4"',
      });
      res.end(mp4Buf);
    } catch (err) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.message }));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Ruta no encontrada en Pixel de Medianoche Local Companion." }));
});

// WebSocket server for Local Wi-Fi QR Sync
const wss = new WebSocketServer({ server, path: "/sync" });

wss.on("connection", (ws) => {
  let joinedRoom = null;

  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString("utf8"));
      if (msg.type === "join" && msg.room) {
        const room = String(msg.room).slice(0, 64);
        joinedRoom = room;
        if (!rooms.has(room)) rooms.set(room, new Set());
        rooms.get(room).add(ws);

        const count = rooms.get(room).size;
        for (const peer of rooms.get(room)) {
          if (peer.readyState === 1) {
            peer.send(JSON.stringify({ type: "room_status", room, peers: count }));
          }
        }
        return;
      }

      if ((msg.type === "push_project" || msg.type === "request_project") && joinedRoom) {
        const peers = rooms.get(joinedRoom);
        if (!peers) return;
        for (const peer of peers) {
          if (peer !== ws && peer.readyState === 1) {
            peer.send(JSON.stringify(msg));
          }
        }
      }
    } catch {
      // ignore malformed messages
    }
  });

  ws.on("close", () => {
    if (joinedRoom && rooms.has(joinedRoom)) {
      const peers = rooms.get(joinedRoom);
      peers.delete(ws);
      if (peers.size === 0) {
        rooms.delete(joinedRoom);
      } else {
        for (const peer of peers) {
          if (peer.readyState === 1) {
            peer.send(
              JSON.stringify({ type: "room_status", room: joinedRoom, peers: peers.size })
            );
          }
        }
      }
    }
  });
});

server.listen(PORT, HOST, () => {
  const lanIp = getLanIp();
  console.log(`\n╔══════════════════════════════════════════════════════════╗`);
  console.log(`║   PIXEL DE MEDIANOCHE STUDIO — BACKEND LOCAL NODE.JS     ║`);
  console.log(`╠══════════════════════════════════════════════════════════╣`);
  console.log(`║  Local:      http://localhost:${PORT}                       ║`);
  console.log(`║  Wi-Fi LAN:  http://${lanIp}:${PORT}                  `);
  console.log(`║  QR Sync WS: ws://${lanIp}:${PORT}/sync               `);
  console.log(`╚══════════════════════════════════════════════════════════╝\n`);
});
