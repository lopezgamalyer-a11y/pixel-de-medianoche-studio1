export type StudioTabId = "series" | "lore" | "visual" | "voice" | "editor";

export type ProjectFormat = "series-6" | "trailer";

export type CastHandle = "@Personaje1" | "@Personaje2" | "@Personaje3";

export interface CastMember {
  id: string;
  handle: CastHandle;
  name: string;
  role: string;
  visualTraits: string;
  wardrobe: string;
  voiceNotes: string;
  referenceImage?: string; // Data URL or /demo/... path
  styleLocked: boolean;
}

export type CameraMoveId =
  | "zoom-in"
  | "zoom-out"
  | "pan-left"
  | "pan-right"
  | "handheld-tense"
  | "dutch-push";

export type SfxTagId =
  | "none"
  | "lluvia"
  | "trueno"
  | "latido"
  | "estatica"
  | "puerta"
  | "pasos"
  | "golpe-sub"
  | "reloj";

export type SceneRole = "hook" | "body" | "cliffhanger";

export interface Scene {
  id: string;
  order: number;
  role: SceneRole;
  durationSec: number; // Hook: 2s, Body: 3-5s, Cliffhanger: 3-5s
  narration: string;
  visualPrompt: string;
  cameraMove: CameraMoveId;
  sfxTag: SfxTagId;
  castMentions: CastHandle[];
  imageUrl?: string; // Data URL or public path
  imageProvider?: string;
}

export type SubtitleStyleId = "comic-yellow" | "luto-serif" | "terror-red";

export type SafeZonePreset = "none" | "tiktok" | "shorts" | "reels" | "universal";

export type TerrorMusicId =
  | "none"
  | "subte-medianoche"
  | "lluvia-callejon"
  | "pulso-sotano"
  | "cuerdas-niebla";

export interface VfxConfig {
  grain35mm: boolean;
  vignetteNoir: boolean;
  diagonalRain: boolean;
  inkCrosshatch: boolean;
  vhsStatic: boolean;
  steelFog: boolean;
  projectorFlicker: boolean;
  intensity: number; // 0.2 to 1.0
  showHookStamp: boolean;
  persistentCornerStamp: boolean;
}

export interface VoiceProcessingConfig {
  cleanFilter: boolean;
  compressor: boolean;
  gritAmount: number; // 0 to 1
  pitchSemitones: number; // Strictly -0.5 to -2.0
  dramaticPauseMs: number; // 0 to 800
}

export interface AutoDuckingConfig {
  enabled: boolean;
  musicBed: TerrorMusicId;
  musicVolume: number; // 0 to 1
  sfxVolume: number; // 0 to 1
  duckingDepthDb: number; // -22 to -6
  attackMs: number;
  releaseMs: number;
}

export type EdgeTtsVoiceId = "es-MX-JorgeNeural" | "es-US-AlonsoNeural";

export interface ChapterAudio {
  sourceMode: "recorded" | "adam-dark" | "edge-tts";
  originalDataUrl?: string; // Base64 audio for A/B comparison
  processedDataUrl?: string; // Active narration track (WAV/MP3 data URL)
  durationSec?: number;
  voiceLabel?: string;
  processing: VoiceProcessingConfig;
  ducking: AutoDuckingConfig;
}

export interface PlatformPublishCopy {
  title: string;
  description: string;
  hashtags: string;
  pinnedComment: string;
}

export interface Chapter {
  id: string;
  number: number;
  title: string;
  arcLabel: string;
  targetDurationSec: number;
  rawScript: string;
  scenes: Scene[];
  audio: ChapterAudio;
  vfx: VfxConfig;
  subtitleStyle: SubtitleStyleId;
  publishCopy: {
    shorts: PlatformPublishCopy;
    tiktok: PlatformPublishCopy;
    reels: PlatformPublishCopy;
    fbReels: PlatformPublishCopy;
  };
  updatedAt: number;
}

export interface SeriesLore {
  synopsis: string;
  setting: string;
  worldRules: string;
  motifs: string;
  styleLockEnabled: boolean;
  styleLockPrompt: string;
}

export interface SeriesProject {
  id: string;
  title: string;
  format: ProjectFormat;
  createdAt: number;
  updatedAt: number;
  coverImage?: string;
  lore: SeriesLore;
  cast: CastMember[]; // Strictly max 3 (@Personaje1..3)
  chapters: Chapter[];
  activeChapterId: string;
}

export type VisualProviderMode =
  | "api-pollinations"
  | "api-cloudflare"
  | "api-leonardo"
  | "api-horde"
  | "web-relay"
  | "custom-api";

export interface VisualProvider {
  id: string;
  name: string;
  mode: VisualProviderMode;
  dailyQuota: number;
  usedToday: number;
  lastResetDate: string; // YYYY-MM-DD
  launchUrl: string;
  customEndpoint?: string;
  badge: string;
  notes: string;
  enabled: boolean;
}

export type PublishPlatformId = "shorts" | "tiktok" | "reels" | "fbReels";

export type PublishStatus = "borrador" | "renderizado" | "programado" | "publicado";

export interface PublishQueueItem {
  id: string;
  projectId: string;
  projectTitle: string;
  chapterId: string;
  chapterTitle: string;
  platforms: Record<PublishPlatformId, boolean>;
  status: PublishStatus;
  scheduledAt?: string;
  createdAt: number;
}

export interface LocalCredentials {
  geminiApiKey: string;
  elevenLabsApiKey: string;
  elevenLabsVoiceId: string;
  fishAudioApiKey: string;
  fishAudioRefId: string;
  cloudflareAccountId: string;
  cloudflareApiToken: string;
  leonardoApiKey: string;
  aiHordeApiKey: string;
  localBackendUrl: string;
}

export interface PixelArchiveV1 {
  signature: "PIXEL_MEDIANOCHE_STUDIO_V1";
  exportedAt: string;
  project: SeriesProject;
}
