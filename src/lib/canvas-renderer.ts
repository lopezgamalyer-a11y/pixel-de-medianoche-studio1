import { BRAND_STAMP } from "@/lib/constants";
import type {
  CameraMoveId,
  SafeZonePreset,
  Scene,
  SubtitleStyleId,
  VfxConfig,
} from "@/types/studio";

export interface RenderFrameParams {
  scene: Scene;
  image: HTMLImageElement | null;
  globalTimeSec: number;
  sceneElapsedSec: number;
  sceneProgress: number; // 0..1
  vfx: VfxConfig;
  subtitleStyle: SubtitleStyleId;
  safeZone: SafeZonePreset;
  isExport?: boolean;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 4);
}

function computeCameraTransform(
  move: CameraMoveId,
  progress: number,
  timeSec: number
): { scale: number; tx: number; ty: number; rot: number } {
  const ease = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
  switch (move) {
    case "zoom-in":
      return { scale: 1.02 + ease * 0.14, tx: 0, ty: 0, rot: 0 };
    case "zoom-out":
      return { scale: 1.16 - ease * 0.14, tx: 0, ty: 0, rot: 0 };
    case "pan-left":
      return { scale: 1.14, tx: (0.5 - ease) * 0.09, ty: 0, rot: 0 };
    case "pan-right":
      return { scale: 1.14, tx: (ease - 0.5) * 0.09, ty: 0, rot: 0 };
    case "handheld-tense":
      return {
        scale: 1.1,
        tx: Math.sin(timeSec * 8.5) * 0.011,
        ty: Math.cos(timeSec * 6.8) * 0.009,
        rot: Math.sin(timeSec * 4.2) * 0.009,
      };
    case "dutch-push":
      return {
        scale: 1.04 + ease * 0.18,
        tx: ease * 0.025,
        ty: -ease * 0.02,
        rot: -0.025 + ease * 0.04,
      };
    default:
      return { scale: 1.05, tx: 0, ty: 0, rot: 0 };
  }
}

export function renderNoirFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  params: RenderFrameParams
): void {
  const {
    scene,
    image,
    globalTimeSec,
    sceneProgress,
    vfx,
    subtitleStyle,
    safeZone,
    isExport = false,
  } = params;

  ctx.save();
  ctx.fillStyle = "#08090C";
  ctx.fillRect(0, 0, width, height);

  // 1) Base artwork with 6 35mm camera movements
  const cam = computeCameraTransform(scene.cameraMove, sceneProgress, globalTimeSec);
  ctx.save();
  ctx.translate(width / 2 + cam.tx * width, height / 2 + cam.ty * height);
  ctx.rotate(cam.rot);
  ctx.scale(cam.scale, cam.scale);

  if (image && image.complete && image.naturalWidth > 0) {
    const imgAspect = image.naturalWidth / image.naturalHeight;
    const canvasAspect = width / height;
    let drawW = width;
    let drawH = height;
    if (imgAspect > canvasAspect) {
      drawH = height;
      drawW = height * imgAspect;
    } else {
      drawW = width;
      drawH = width / imgAspect;
    }
    if (vfx.inkCrosshatch) {
      ctx.filter = `contrast(${1 + vfx.intensity * 0.28}) saturate(${1 - vfx.intensity * 0.25})`;
    }
    ctx.drawImage(image, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.filter = "none";
  } else {
    // Stylized noir procedural graphic novel panel if no image attached yet
    const grad = ctx.createLinearGradient(0, -height / 2, 0, height / 2);
    grad.addColorStop(0, "#08090C");
    grad.addColorStop(0.55, "#152338");
    grad.addColorStop(1, "#08090C");
    ctx.fillStyle = grad;
    ctx.fillRect(-width / 2, -height / 2, width, height);

    // Moon / streetlight halo
    const lamp = ctx.createRadialGradient(0, -height * 0.2, 8, 0, -height * 0.2, width * 0.45);
    lamp.addColorStop(0, "rgba(255, 212, 0, 0.35)");
    lamp.addColorStop(0.45, "rgba(43, 76, 126, 0.16)");
    lamp.addColorStop(1, "rgba(8, 9, 12, 0)");
    ctx.fillStyle = lamp;
    ctx.fillRect(-width / 2, -height / 2, width, height);
  }
  ctx.restore();

  const power = Math.max(0.2, Math.min(1, vfx.intensity));

  // 2) VFX Layer 4: Ink Crosshatch graphic texture
  if (vfx.inkCrosshatch) {
    ctx.save();
    ctx.strokeStyle = `rgba(8, 9, 12, ${0.22 * power})`;
    ctx.lineWidth = Math.max(1, width * 0.0014);
    const step = Math.max(10, Math.floor(width / 42));
    ctx.beginPath();
    for (let x = -height; x < width + height; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x + height * 0.35, height);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 3) VFX Layer 6: Steel-Blue Fog (#2B4C7E)
  if (vfx.steelFog) {
    ctx.save();
    const fogGrad = ctx.createLinearGradient(0, height * 0.48, 0, height);
    fogGrad.addColorStop(0, "rgba(43, 76, 126, 0)");
    fogGrad.addColorStop(0.6, `rgba(43, 76, 126, ${0.28 * power})`);
    fogGrad.addColorStop(1, `rgba(8, 9, 12, ${0.75 * power})`);
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, height * 0.45, width, height * 0.55);
    ctx.restore();
  }

  // 4) VFX Layer 3: Diagonal Rain
  if (vfx.diagonalRain) {
    ctx.save();
    ctx.strokeStyle = `rgba(242, 239, 233, ${0.24 * power})`;
    ctx.lineWidth = Math.max(1, width * 0.0016);
    const drops = 55;
    const speed = globalTimeSec * 920;
    ctx.beginPath();
    for (let i = 0; i < drops; i++) {
      const seedX = ((i * 197.3) % 1000) / 1000;
      const seedY = ((i * 419.7) % 1000) / 1000;
      const x = ((seedX * width * 1.3 - speed * 0.25) % (width * 1.3) + width * 1.3) % (width * 1.3) - width * 0.15;
      const y = ((seedY * height + speed) % (height + 120)) - 60;
      const len = height * (0.032 + (i % 4) * 0.008);
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * 0.24, y + len);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 5) VFX Layer 5: VHS Static & scanlines
  if (vfx.vhsStatic) {
    ctx.save();
    ctx.fillStyle = `rgba(8, 9, 12, ${0.22 * power})`;
    const scanStep = Math.max(4, Math.floor(height / 180));
    for (let y = 0; y < height; y += scanStep * 2) {
      ctx.fillRect(0, y, width, Math.max(1, scanStep * 0.6));
    }
    const barY = ((globalTimeSec * 220) % (height + 160)) - 80;
    ctx.fillStyle = `rgba(242, 239, 233, ${0.09 * power})`;
    ctx.fillRect(0, barY, width, height * 0.018);
    ctx.restore();
  }

  // 6) VFX Layer 1: 35mm Grain
  if (vfx.grain35mm) {
    ctx.save();
    const specks = Math.floor(140 * power);
    const frameSeed = Math.floor(globalTimeSec * 24);
    for (let i = 0; i < specks; i++) {
      const rx = Math.abs(Math.sin(frameSeed * 12.9898 + i * 78.233) * 43758.5453) % 1;
      const ry = Math.abs(Math.sin(frameSeed * 39.3468 + i * 11.135) * 24634.6345) % 1;
      const bright = i % 2 === 0;
      ctx.fillStyle = bright
        ? `rgba(242, 239, 233, ${0.14 * power})`
        : `rgba(8, 9, 12, ${0.25 * power})`;
      const size = Math.max(1.2, width * 0.0024);
      ctx.fillRect(rx * width, ry * height, size, size);
    }
    ctx.restore();
  }

  // 7) VFX Layer 2: Noir Vignette
  if (vfx.vignetteNoir) {
    ctx.save();
    const vig = ctx.createRadialGradient(
      width / 2,
      height / 2,
      width * 0.24,
      width / 2,
      height / 2,
      height * 0.72
    );
    vig.addColorStop(0, "rgba(8, 9, 12, 0)");
    vig.addColorStop(1, `rgba(8, 9, 12, ${0.82 * power})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // 8) VFX Layer 7: Projector 24fps Flicker
  if (vfx.projectorFlicker) {
    const flicker = (Math.sin(globalTimeSec * 46) * 0.5 + 0.5) * 0.08 * power;
    ctx.fillStyle = `rgba(8, 9, 12, ${flicker})`;
    ctx.fillRect(0, 0, width, height);
  }

  // 9) Mandatory Hook 0-2s Stamp "PIXEL DE MEDIANOCHE"
  if (vfx.showHookStamp && (globalTimeSec <= 2.2 || scene.role === "hook")) {
    ctx.save();
    const stampAlpha = globalTimeSec <= 2.0 ? 1 : Math.max(0, 1 - (globalTimeSec - 2.0) * 4);
    ctx.globalAlpha = stampAlpha;
    const boxW = width * 0.76;
    const boxH = height * 0.058;
    const boxX = (width - boxW) / 2;
    const boxY = height * 0.14;

    ctx.fillStyle = "rgba(8, 9, 12, 0.88)";
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeStyle = "#FFD400";
    ctx.lineWidth = Math.max(2, width * 0.0035);
    ctx.strokeRect(boxX, boxY, boxW, boxH);

    // Thin crimson top accent bar
    ctx.fillStyle = "#D92638";
    ctx.fillRect(boxX, boxY, boxW, Math.max(3, height * 0.004));

    ctx.fillStyle = "#FFD400";
    ctx.font = `700 ${Math.round(width * 0.044)}px Oswald, Impact, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(BRAND_STAMP, width / 2, boxY + boxH * 0.54);
    ctx.restore();
  } else if (vfx.persistentCornerStamp) {
    ctx.save();
    ctx.fillStyle = "rgba(242, 239, 233, 0.55)";
    ctx.font = `600 ${Math.round(width * 0.023)}px Oswald, sans-serif`;
    ctx.textAlign = "left";
    ctx.fillText(BRAND_STAMP, width * 0.06, height * 0.075);
    ctx.restore();
  }

  // 10) Synchronized Subtitles (3 official styles)
  if (scene.narration.trim()) {
    ctx.save();
    const maxSubWidth = width * 0.82;
    const baseY = height * 0.74;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (subtitleStyle === "comic-yellow") {
      const fontSize = Math.round(width * 0.056);
      ctx.font = `700 ${fontSize}px Oswald, Impact, sans-serif`;
      const lines = wrapTextLines(ctx, scene.narration.toUpperCase(), maxSubWidth);
      const lineHeight = fontSize * 1.24;
      const startY = baseY - ((lines.length - 1) * lineHeight) / 2;

      lines.forEach((line, idx) => {
        const y = startY + idx * lineHeight;
        ctx.lineWidth = Math.max(4, fontSize * 0.22);
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#08090C";
        ctx.strokeText(line, width / 2, y);

        ctx.shadowColor = "rgba(0,0,0,0.95)";
        ctx.shadowOffsetX = 3;
        ctx.shadowOffsetY = 4;
        ctx.fillStyle = "#FFD400";
        ctx.fillText(line, width / 2, y);
      });
    } else if (subtitleStyle === "luto-serif") {
      const fontSize = Math.round(width * 0.047);
      ctx.font = `italic 700 ${fontSize}px "Playfair Display", Georgia, serif`;
      const lines = wrapTextLines(ctx, scene.narration, maxSubWidth);
      const lineHeight = fontSize * 1.32;
      const blockH = lines.length * lineHeight + fontSize * 0.7;
      const startY = baseY - ((lines.length - 1) * lineHeight) / 2;

      ctx.fillStyle = "rgba(8, 9, 12, 0.72)";
      ctx.fillRect(width * 0.06, baseY - blockH / 2, width * 0.88, blockH);

      lines.forEach((line, idx) => {
        const y = startY + idx * lineHeight;
        ctx.fillStyle = "#F2EFE9";
        ctx.fillText(line, width / 2, y);
      });
    } else {
      // terror-red (#D92638)
      const fontSize = Math.round(width * 0.056);
      ctx.font = `700 ${fontSize}px Oswald, Impact, sans-serif`;
      const lines = wrapTextLines(ctx, scene.narration.toUpperCase(), maxSubWidth);
      const lineHeight = fontSize * 1.24;
      const startY = baseY - ((lines.length - 1) * lineHeight) / 2;
      const tremorX = Math.sin(globalTimeSec * 28) * (width * 0.002);

      lines.forEach((line, idx) => {
        const y = startY + idx * lineHeight;
        ctx.lineWidth = Math.max(4, fontSize * 0.24);
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#08090C";
        ctx.strokeText(line, width / 2 + tremorX, y);
        ctx.fillStyle = "#D92638";
        ctx.fillText(line, width / 2 + tremorX, y);
      });
    }
    ctx.restore();
  }

  // 11) Non-burned Safe Zones overlay (Preview only)
  if (!isExport && safeZone !== "none") {
    ctx.save();
    const drawDanger = (x: number, y: number, w: number, h: number, label?: string) => {
      ctx.fillStyle = "rgba(217, 38, 56, 0.16)";
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = "rgba(255, 212, 0, 0.55)";
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, w, h);
      if (label) {
        ctx.setLineDash([]);
        ctx.fillStyle = "#FFD400";
        ctx.font = `600 ${Math.round(width * 0.025)}px "JetBrains Mono", monospace`;
        ctx.textAlign = "center";
        ctx.fillText(label, x + w / 2, y + h / 2 + 4);
      }
    };

    if (safeZone === "tiktok" || safeZone === "universal") {
      drawDanger(0, 0, width, height * 0.11, "TOP UI (TikTok/Reels)");
      drawDanger(width * 0.82, height * 0.42, width * 0.18, height * 0.36, "ICONS");
      drawDanger(0, height * 0.79, width, height * 0.21, "CAPTION / AUDIO ZONE");
    } else if (safeZone === "shorts") {
      drawDanger(0, 0, width, height * 0.09, "SHORTS TOP BAR");
      drawDanger(width * 0.83, height * 0.45, width * 0.17, height * 0.34, "ACTIONS");
      drawDanger(0, height * 0.81, width, height * 0.19, "SHORTS CHANNEL / TITLE");
    } else if (safeZone === "reels") {
      drawDanger(0, 0, width, height * 0.1, "REELS HEADER");
      drawDanger(width * 0.84, height * 0.46, width * 0.16, height * 0.32, "REELS UI");
      drawDanger(0, height * 0.8, width, height * 0.2, "REELS CAPTION");
    }

    // Center safe frame guide
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "rgba(242, 239, 233, 0.35)";
    ctx.strokeRect(width * 0.06, height * 0.12, width * 0.74, height * 0.66);
    ctx.restore();
  }

  ctx.restore();
}

export function generateOfflineNoirStoryboard(scene: Scene): string {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 1280;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  // Rich 90s noir ink storyboard panel
  const bg = ctx.createLinearGradient(0, 0, 0, 1280);
  bg.addColorStop(0, "#08090C");
  bg.addColorStop(0.5, "#192A45");
  bg.addColorStop(1, "#08090C");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 720, 1280);

  // Dramatic noir light beam
  const beam = ctx.createRadialGradient(360, 260, 20, 360, 260, 440);
  beam.addColorStop(0, "rgba(255, 212, 0, 0.48)");
  beam.addColorStop(0.5, "rgba(43, 76, 126, 0.22)");
  beam.addColorStop(1, "rgba(8, 9, 12, 0)");
  ctx.fillStyle = beam;
  ctx.fillRect(0, 0, 720, 1280);

  // Silhouette cityscape / alley walls
  ctx.fillStyle = "#08090C";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(150, 0);
  ctx.lineTo(220, 1280);
  ctx.lineTo(0, 1280);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(720, 0);
  ctx.lineTo(570, 0);
  ctx.lineTo(500, 1280);
  ctx.lineTo(720, 1280);
  ctx.closePath();
  ctx.fill();

  // Heavy ink crosshatching
  ctx.strokeStyle = "rgba(8, 9, 12, 0.45)";
  ctx.lineWidth = 2;
  for (let i = -600; i < 1400; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 420, 1280);
    ctx.stroke();
  }

  // Crimson horror dot
  ctx.fillStyle = "#D92638";
  ctx.beginPath();
  ctx.arc(360, 560, 14, 0, Math.PI * 2);
  ctx.fill();

  // Subtle storyboard tag
  ctx.fillStyle = "rgba(242, 239, 233, 0.72)";
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.textAlign = "center";
  ctx.fillText(`BOCETO NOIR OFFLINE · ESCENA #${scene.order + 1}`, 360, 1180);

  return canvas.toDataURL("image/jpeg", 0.88);
}

export async function exportOfflineMobileVideo(params: {
  scenes: Scene[];
  vfx: VfxConfig;
  subtitleStyle: SubtitleStyleId;
  mixedAudioDataUrl?: string;
  onProgress?: (pct: number) => void;
}): Promise<{ blob: Blob; extension: "mp4" | "webm" }> {
  const { scenes, vfx, subtitleStyle, mixedAudioDataUrl, onProgress } = params;
  const width = 1080;
  const height = 1920;
  const fps = 24;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible para exportación offline.");

  // Preload images
  const imageMap = new Map<string, HTMLImageElement>();
  await Promise.all(
    scenes.map(
      (sc) =>
        new Promise<void>((resolve) => {
          if (!sc.imageUrl) {
            resolve();
            return;
          }
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => {
            imageMap.set(sc.id, img);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = sc.imageUrl;
        })
    )
  );

  const canvasStream = canvas.captureStream(fps);
  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;

  if (mixedAudioDataUrl) {
    try {
      const resp = await fetch(mixedAudioDataUrl);
      const ab = await resp.arrayBuffer();
      audioCtx = new AudioContext();
      const decoded = await audioCtx.decodeAudioData(ab);
      const dest = audioCtx.createMediaStreamDestination();
      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = decoded;
      audioSource.connect(dest);
      dest.stream.getAudioTracks().forEach((t) => canvasStream.addTrack(t));
    } catch {
      // Proceed video-only if audio decode fails
    }
  }

  const preferredMimes = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  const mimeType =
    preferredMimes.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ||
    "";

  const recorder = mimeType
    ? new MediaRecorder(canvasStream, { mimeType, videoBitsPerSecond: 4_500_000 })
    : new MediaRecorder(canvasStream);

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const totalDuration = Math.max(
    2,
    scenes.reduce((sum, s) => sum + Math.max(1, s.durationSec), 0)
  );

  const stopPromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
    };
  });

  recorder.start(250);
  if (audioSource) audioSource.start(0);

  const startMs = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsedSec = (performance.now() - startMs) / 1000;
      if (elapsedSec >= totalDuration) {
        onProgress?.(100);
        resolve();
        return;
      }

      let acc = 0;
      let activeScene = scenes[scenes.length - 1];
      let sceneElapsed = 0;
      for (const sc of scenes) {
        const dur = Math.max(1, sc.durationSec);
        if (elapsedSec < acc + dur) {
          activeScene = sc;
          sceneElapsed = elapsedSec - acc;
          break;
        }
        acc += dur;
      }

      const dur = Math.max(1, activeScene.durationSec);
      renderNoirFrame(ctx, width, height, {
        scene: activeScene,
        image: imageMap.get(activeScene.id) || null,
        globalTimeSec: elapsedSec,
        sceneElapsedSec: sceneElapsed,
        sceneProgress: Math.min(1, sceneElapsed / dur),
        vfx,
        subtitleStyle,
        safeZone: "none",
        isExport: true,
      });

      onProgress?.(Math.min(99, Math.round((elapsedSec / totalDuration) * 100)));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  recorder.stop();
  if (audioSource) {
    try {
      audioSource.stop();
    } catch {
      // ignore
    }
  }
  if (audioCtx) {
    await audioCtx.close().catch(() => {});
  }

  const blob = await stopPromise;
  const extension: "mp4" | "webm" = mimeType.includes("mp4") ? "mp4" : "webm";
  return { blob, extension };
}
