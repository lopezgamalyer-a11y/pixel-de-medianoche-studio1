import type {
  AutoDuckingConfig,
  Scene,
  SfxTagId,
  TerrorMusicId,
  VoiceProcessingConfig,
} from "@/types/studio";

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToArrayBuffer(dataUrl: string): Promise<ArrayBuffer> {
  const res = await fetch(dataUrl);
  return res.arrayBuffer();
}

export function extractWaveformPeaks(buffer: AudioBuffer, bars = 48): number[] {
  const data = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(data.length / bars));
  const peaks: number[] = [];
  let maxPeak = 0.001;
  for (let i = 0; i < bars; i++) {
    let peak = 0;
    const start = i * blockSize;
    const end = Math.min(data.length, start + blockSize);
    for (let j = start; j < end; j++) {
      const abs = Math.abs(data[j]);
      if (abs > peak) peak = abs;
    }
    if (peak > maxPeak) maxPeak = peak;
    peaks.push(peak);
  }
  return peaks.map((p) => Math.max(0.06, Math.min(1, p / maxPeak)));
}

export function encodeWavFromAudioBuffer(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

function makeGritCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 4096;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const k = Math.max(0.5, amount * 28);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

function insertDramaticPauses(
  buffer: AudioBuffer,
  pauseMs: number
): AudioBuffer {
  if (pauseMs <= 20) return buffer;

  const sr = buffer.sampleRate;
  const input = buffer.getChannelData(0);
  const windowSize = Math.floor(sr * 0.02); // 20ms
  const silenceThreshold = 0.018;
  const minSilentWindows = 8; // 160ms silence gap marks phrase end
  const extraSamples = Math.floor((pauseMs / 1000) * sr);

  const insertPoints: number[] = [];
  let silentRun = 0;
  let heardSpeech = false;

  for (let i = 0; i < input.length; i += windowSize) {
    let rms = 0;
    const end = Math.min(input.length, i + windowSize);
    for (let j = i; j < end; j++) {
      rms += input[j] * input[j];
    }
    rms = Math.sqrt(rms / Math.max(1, end - i));

    if (rms < silenceThreshold) {
      silentRun++;
      if (heardSpeech && silentRun === minSilentWindows && insertPoints.length < 18) {
        insertPoints.push(i);
        heardSpeech = false;
      }
    } else {
      silentRun = 0;
      heardSpeech = true;
    }
  }

  if (insertPoints.length === 0) return buffer;

  const totalLength = input.length + insertPoints.length * extraSamples;
  const ctx = new OfflineAudioContext(buffer.numberOfChannels, totalLength, sr);
  const out = ctx.createBuffer(buffer.numberOfChannels, totalLength, sr);

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    let srcCursor = 0;
    let dstCursor = 0;
    for (const point of insertPoints) {
      const segLen = point - srcCursor;
      dst.set(src.subarray(srcCursor, point), dstCursor);
      dstCursor += segLen + extraSamples;
      srcCursor = point;
    }
    dst.set(src.subarray(srcCursor), dstCursor);
  }

  return out;
}

export async function processNoirVoice(
  sourceDataUrl: string,
  config: VoiceProcessingConfig
): Promise<{
  processedDataUrl: string;
  durationSec: number;
  originalPeaks: number[];
  processedPeaks: number[];
}> {
  const arrayBuffer = await dataUrlToArrayBuffer(sourceDataUrl);
  const decodeCtx = new AudioContext();
  const decoded = await decodeCtx.decodeAudioData(arrayBuffer.slice(0));
  await decodeCtx.close();

  const originalPeaks = extractWaveformPeaks(decoded, 44);

  // Strictly enforce deep male pitch range (-0.5 to -2.0 semitones)
  const clampedPitch = Math.max(-2.0, Math.min(-0.5, config.pitchSemitones));
  const pitchRatio = Math.pow(2, clampedPitch / 12);

  // Step 1: Insert dramatic pauses between detected phrases
  const paced = insertDramaticPauses(decoded, config.dramaticPauseMs);

  // Step 2: OfflineAudioContext DSP chain (Clean -> Warm Bass -> Grit -> Compressor -> Pitch)
  const outLength = Math.ceil(paced.length / pitchRatio) + Math.floor(paced.sampleRate * 0.15);
  const offline = new OfflineAudioContext(1, outLength, paced.sampleRate);

  const src = offline.createBufferSource();
  src.buffer = paced;
  src.playbackRate.value = pitchRatio;

  let currentNode: AudioNode = src;

  if (config.cleanFilter) {
    const hpf = offline.createBiquadFilter();
    hpf.type = "highpass";
    hpf.frequency.value = 82;
    hpf.Q.value = 0.7;

    const lpf = offline.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.frequency.value = 7400;

    // Deep male chest resonance warmth
    const chestBoost = offline.createBiquadFilter();
    chestBoost.type = "lowshelf";
    chestBoost.frequency.value = 145;
    chestBoost.gain.value = 4.2;

    const presence = offline.createBiquadFilter();
    presence.type = "peaking";
    presence.frequency.value = 2600;
    presence.Q.value = 1.2;
    presence.gain.value = 2.0;

    currentNode.connect(hpf);
    hpf.connect(lpf);
    lpf.connect(chestBoost);
    chestBoost.connect(presence);
    currentNode = presence;
  }

  if (config.gritAmount > 0.02) {
    const shaper = offline.createWaveShaper();
    shaper.curve = makeGritCurve(config.gritAmount);
    shaper.oversample = "4x";

    const wetGain = offline.createGain();
    wetGain.gain.value = 0.25 + config.gritAmount * 0.45;
    const dryGain = offline.createGain();
    dryGain.gain.value = 1 - config.gritAmount * 0.25;
    const merge = offline.createGain();

    currentNode.connect(dryGain);
    dryGain.connect(merge);
    currentNode.connect(shaper);
    shaper.connect(wetGain);
    wetGain.connect(merge);
    currentNode = merge;
  }

  if (config.compressor) {
    const comp = offline.createDynamicsCompressor();
    comp.threshold.value = -22;
    comp.knee.value = 12;
    comp.ratio.value = 6;
    comp.attack.value = 0.006;
    comp.release.value = 0.18;

    const makeup = offline.createGain();
    makeup.gain.value = 1.45;

    currentNode.connect(comp);
    comp.connect(makeup);
    currentNode = makeup;
  }

  currentNode.connect(offline.destination);
  src.start(0);

  const rendered = await offline.startRendering();

  // Gentle noise gate pass on rendered mono signal if cleanFilter is active
  if (config.cleanFilter) {
    const ch = rendered.getChannelData(0);
    for (let i = 0; i < ch.length; i++) {
      if (Math.abs(ch[i]) < 0.008) {
        ch[i] *= 0.22;
      }
      ch[i] = Math.max(-0.98, Math.min(0.98, ch[i]));
    }
  }

  const processedPeaks = extractWaveformPeaks(rendered, 44);
  const wavBlob = encodeWavFromAudioBuffer(rendered);
  const processedDataUrl = await blobToDataUrl(wavBlob);

  return {
    processedDataUrl,
    durationSec: Number(rendered.duration.toFixed(2)),
    originalPeaks,
    processedPeaks,
  };
}

export async function synthesizeTerrorMusicBuffer(
  bedId: TerrorMusicId,
  durationSec: number,
  sampleRate = 44100
): Promise<AudioBuffer> {
  const safeDuration = Math.max(2, Math.min(180, durationSec));
  const length = Math.floor(safeDuration * sampleRate);
  const offline = new OfflineAudioContext(2, length, sampleRate);

  if (bedId === "none") {
    return offline.startRendering();
  }

  // Dark noir minor drone base
  const freqs: Record<Exclude<TerrorMusicId, "none">, [number, number, number]> = {
    "subte-medianoche": [55, 65.41, 82.41], // A1, C2, E2 dark tunnel drone
    "lluvia-callejon": [49, 58.27, 73.42], // G1, Bb1, D2
    "pulso-sotano": [43.65, 51.91, 65.41], // F1, Ab1, C2
    "cuerdas-niebla": [61.74, 73.42, 87.31], // B1, D2, F2 diminished dread
  };

  const [f1, f2, f3] = freqs[bedId];
  const master = offline.createGain();
  master.gain.setValueAtTime(0.001, 0);
  master.gain.linearRampToValueAtTime(0.55, Math.min(1.5, safeDuration * 0.2));
  master.gain.setValueAtTime(0.55, Math.max(0.5, safeDuration - 1.2));
  master.gain.linearRampToValueAtTime(0.001, safeDuration);

  const lpf = offline.createBiquadFilter();
  lpf.type = "lowpass";
  lpf.frequency.value = bedId === "cuerdas-niebla" ? 640 : 320;
  lpf.Q.value = 2.4;

  master.connect(lpf);
  lpf.connect(offline.destination);

  [f1, f2, f3].forEach((freq, idx) => {
    const osc = offline.createOscillator();
    osc.type = idx === 0 ? "sawtooth" : idx === 1 ? "triangle" : "sine";
    osc.frequency.value = freq;
    osc.detune.value = idx === 1 ? -7 : idx === 2 ? 9 : 0;

    const g = offline.createGain();
    g.gain.value = idx === 0 ? 0.28 : idx === 1 ? 0.18 : 0.14;

    // Slow eerie breathing modulation
    const lfo = offline.createOscillator();
    lfo.frequency.value = 0.14 + idx * 0.07;
    const lfoGain = offline.createGain();
    lfoGain.gain.value = 0.06;
    lfo.connect(lfoGain);
    lfoGain.connect(g.gain);

    osc.connect(g);
    g.connect(master);
    osc.start(0);
    lfo.start(0);
    osc.stop(safeDuration);
    lfo.stop(safeDuration);
  });

  // Sub-bass heartbeat pulse for pulso-sotano & subte-medianoche
  if (bedId === "pulso-sotano" || bedId === "subte-medianoche") {
    const interval = bedId === "pulso-sotano" ? 0.82 : 1.05;
    for (let t = 0.2; t < safeDuration - 0.4; t += interval) {
      const kick = offline.createOscillator();
      kick.type = "sine";
      kick.frequency.setValueAtTime(78, t);
      kick.frequency.exponentialRampToValueAtTime(32, t + 0.22);

      const kg = offline.createGain();
      kg.gain.setValueAtTime(0.001, t);
      kg.gain.linearRampToValueAtTime(0.45, t + 0.02);
      kg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

      kick.connect(kg);
      kg.connect(offline.destination);
      kick.start(t);
      kick.stop(t + 0.3);
    }
  }

  // Filtered dark rain/vinyl bed
  const noiseBuf = offline.createBuffer(2, length, sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = noiseBuf.getChannelData(c);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 1.4;
    }
  }
  const noiseSrc = offline.createBufferSource();
  noiseSrc.buffer = noiseBuf;
  const noiseBpf = offline.createBiquadFilter();
  noiseBpf.type = "bandpass";
  noiseBpf.frequency.value = bedId === "lluvia-callejon" ? 1350 : 620;
  noiseBpf.Q.value = 0.9;
  const noiseGain = offline.createGain();
  noiseGain.gain.value = bedId === "lluvia-callejon" ? 0.22 : 0.09;

  noiseSrc.connect(noiseBpf);
  noiseBpf.connect(noiseGain);
  noiseGain.connect(offline.destination);
  noiseSrc.start(0);

  return offline.startRendering();
}

export async function synthesizeSfxBuffer(
  sfxTag: SfxTagId,
  sampleRate = 44100
): Promise<AudioBuffer> {
  const durationMap: Record<SfxTagId, number> = {
    none: 0.2,
    lluvia: 2.2,
    trueno: 2.6,
    latido: 1.6,
    estatica: 1.4,
    puerta: 1.5,
    pasos: 1.8,
    "golpe-sub": 1.3,
    reloj: 2.0,
  };
  const dur = durationMap[sfxTag] || 1.5;
  const length = Math.floor(dur * sampleRate);
  const offline = new OfflineAudioContext(2, length, sampleRate);

  if (sfxTag === "none") return offline.startRendering();

  const makeNoise = () => {
    const b = offline.createBuffer(1, length, sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < length; i++) d[i] = Math.random() * 2 - 1;
    const s = offline.createBufferSource();
    s.buffer = b;
    return s;
  };

  if (sfxTag === "golpe-sub") {
    const osc = offline.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(115, 0);
    osc.frequency.exponentialRampToValueAtTime(28, 0.9);
    const g = offline.createGain();
    g.gain.setValueAtTime(0.95, 0);
    g.gain.exponentialRampToValueAtTime(0.001, 1.25);
    osc.connect(g);
    g.connect(offline.destination);
    osc.start(0);
    osc.stop(1.3);
  } else if (sfxTag === "latido") {
    [0.05, 0.34, 0.85, 1.14].forEach((t, idx) => {
      const osc = offline.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(idx % 2 === 0 ? 74 : 58, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.18);
      const g = offline.createGain();
      g.gain.setValueAtTime(0.8, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(offline.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  } else if (sfxTag === "estatica" || sfxTag === "lluvia") {
    const n = makeNoise();
    const f = offline.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = sfxTag === "estatica" ? 2800 : 1400;
    f.Q.value = sfxTag === "estatica" ? 2.8 : 0.7;
    const g = offline.createGain();
    g.gain.setValueAtTime(0.01, 0);
    g.gain.linearRampToValueAtTime(sfxTag === "estatica" ? 0.35 : 0.3, 0.12);
    g.gain.linearRampToValueAtTime(0.01, dur);
    n.connect(f);
    f.connect(g);
    g.connect(offline.destination);
    n.start(0);
  } else if (sfxTag === "trueno") {
    const n = makeNoise();
    const lpf = offline.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.frequency.setValueAtTime(320, 0);
    lpf.frequency.exponentialRampToValueAtTime(68, 2.4);
    const g = offline.createGain();
    g.gain.setValueAtTime(0.85, 0);
    g.gain.exponentialRampToValueAtTime(0.001, 2.5);
    n.connect(lpf);
    lpf.connect(g);
    g.connect(offline.destination);
    n.start(0);
  } else if (sfxTag === "puerta") {
    const osc = offline.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(360, 0);
    osc.frequency.linearRampToValueAtTime(510, 0.55);
    osc.frequency.linearRampToValueAtTime(290, 1.3);
    const bp = offline.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 720;
    bp.Q.value = 5.5;
    const g = offline.createGain();
    g.gain.setValueAtTime(0.01, 0);
    g.gain.linearRampToValueAtTime(0.28, 0.2);
    g.gain.exponentialRampToValueAtTime(0.001, 1.45);
    osc.connect(bp);
    bp.connect(g);
    g.connect(offline.destination);
    osc.start(0);
    osc.stop(1.48);
  } else if (sfxTag === "pasos") {
    [0.08, 0.56, 1.04, 1.48].forEach((t) => {
      const n = makeNoise();
      const bp = offline.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 420;
      bp.Q.value = 1.4;
      const g = offline.createGain();
      g.gain.setValueAtTime(0.5, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      n.connect(bp);
      bp.connect(g);
      g.connect(offline.destination);
      n.start(t);
      n.stop(t + 0.16);
    });
  } else if (sfxTag === "reloj") {
    [0.05, 0.55, 1.05, 1.55].forEach((t, i) => {
      const osc = offline.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = i % 2 === 0 ? 1850 : 1420;
      const g = offline.createGain();
      g.gain.setValueAtTime(0.45, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      osc.connect(g);
      g.connect(offline.destination);
      osc.start(t);
      osc.stop(t + 0.06);
    });
  }

  return offline.startRendering();
}

export async function mixChapterAudioWithDucking(params: {
  voiceDataUrl?: string;
  scenes: Scene[];
  ducking: AutoDuckingConfig;
}): Promise<{ mixedBlob: Blob; mixedDataUrl: string; durationSec: number }> {
  const { voiceDataUrl, scenes, ducking } = params;
  const totalSceneDuration = Math.max(
    4,
    scenes.reduce((acc, s) => acc + Math.max(1, s.durationSec), 0)
  );
  const sampleRate = 44100;

  let voiceBuffer: AudioBuffer | null = null;
  if (voiceDataUrl) {
    try {
      const ab = await dataUrlToArrayBuffer(voiceDataUrl);
      const tmp = new AudioContext();
      voiceBuffer = await tmp.decodeAudioData(ab.slice(0));
      await tmp.close();
    } catch {
      voiceBuffer = null;
    }
  }

  const finalDuration = Math.max(totalSceneDuration, voiceBuffer?.duration || 0);
  const totalSamples = Math.floor(finalDuration * sampleRate);

  const musicBuffer =
    ducking.musicBed !== "none"
      ? await synthesizeTerrorMusicBuffer(ducking.musicBed, finalDuration, sampleRate)
      : null;

  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  // 1) Voice track
  if (voiceBuffer) {
    const vSrc = offline.createBufferSource();
    vSrc.buffer = voiceBuffer;
    const vGain = offline.createGain();
    vGain.gain.value = 1.0;
    vSrc.connect(vGain);
    vGain.connect(offline.destination);
    vSrc.start(0);
  }

  // 2) Music bed with real RMS-based Auto-Ducking automation
  if (musicBuffer) {
    const mSrc = offline.createBufferSource();
    mSrc.buffer = musicBuffer;
    const mGain = offline.createGain();
    const baseVol = Math.max(0, Math.min(1, ducking.musicVolume));
    mGain.gain.setValueAtTime(baseVol, 0);

    if (ducking.enabled && voiceBuffer) {
      const vData = voiceBuffer.getChannelData(0);
      const stepSec = 0.08;
      const stepSamples = Math.floor(voiceBuffer.sampleRate * stepSec);
      const duckLinear = Math.pow(10, ducking.duckingDepthDb / 20);
      const duckedVol = baseVol * duckLinear;
      const attackSec = Math.max(0.03, ducking.attackMs / 1000);
      const releaseSec = Math.max(0.1, ducking.releaseMs / 1000);

      let isDucked = false;
      for (let i = 0; i < vData.length; i += stepSamples) {
        let rms = 0;
        const end = Math.min(vData.length, i + stepSamples);
        for (let j = i; j < end; j++) rms += vData[j] * vData[j];
        rms = Math.sqrt(rms / Math.max(1, end - i));
        const t = i / voiceBuffer.sampleRate;

        if (rms > 0.025 && !isDucked) {
          mGain.gain.setTargetAtTime(duckedVol, t, attackSec / 3);
          isDucked = true;
        } else if (rms <= 0.02 && isDucked) {
          mGain.gain.setTargetAtTime(baseVol, t, releaseSec / 3);
          isDucked = false;
        }
      }
    }

    mSrc.connect(mGain);
    mGain.connect(offline.destination);
    mSrc.start(0);
  }

  // 3) Scene SFX cues
  let cursor = 0;
  for (const scene of scenes) {
    if (scene.sfxTag && scene.sfxTag !== "none" && ducking.sfxVolume > 0.02) {
      const sfxBuf = await synthesizeSfxBuffer(scene.sfxTag, sampleRate);
      const sSrc = offline.createBufferSource();
      sSrc.buffer = sfxBuf;
      const sGain = offline.createGain();
      sGain.gain.value = ducking.sfxVolume * 0.65;
      sSrc.connect(sGain);
      sGain.connect(offline.destination);
      sSrc.start(cursor);
    }
    cursor += Math.max(1, scene.durationSec);
  }

  const rendered = await offline.startRendering();
  const mixedBlob = encodeWavFromAudioBuffer(rendered);
  const mixedDataUrl = await blobToDataUrl(mixedBlob);

  return {
    mixedBlob,
    mixedDataUrl,
    durationSec: Number(rendered.duration.toFixed(2)),
  };
}
