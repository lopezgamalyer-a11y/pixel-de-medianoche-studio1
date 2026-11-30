import type {
  CameraMoveId,
  EdgeTtsVoiceId,
  LocalCredentials,
  SfxTagId,
  SubtitleStyleId,
  TerrorMusicId,
  VfxConfig,
  VisualProvider,
} from "@/types/studio";

export const NOIR_STYLE_LOCK =
  "90s dark noir graphic novel, heavy black ink, crosshatching, cold steel-blue shadows";

export const BRAND_STAMP = "PIXEL DE MEDIANOCHE";

export const PALETTE = {
  void: "#08090C",
  slate: "#12141B",
  gold: "#FFD400",
  steel: "#2B4C7E",
  crimson: "#D92638",
  bone: "#F2EFE9",
} as const;

export const ALLOWED_EDGE_VOICES: {
  id: EdgeTtsVoiceId;
  label: string;
  region: string;
  description: string;
  defaultPitchHz: number;
  defaultRatePct: number;
}[] = [
  {
    id: "es-MX-JorgeNeural",
    label: "Jorge Neural (MX — Grave Nocturno)",
    region: "es-MX · Español Latino Neutro",
    description: "Barítono firme y pausado. Ideal para narración de novela negra.",
    defaultPitchHz: -16,
    defaultRatePct: -8,
  },
  {
    id: "es-US-AlonsoNeural",
    label: "Alonso Neural (US-Latam — Profundo)",
    region: "es-419 · Español Latino Neutro",
    description: "Timbre masculino grave neutro sin acento peninsular, alta tensión dramática.",
    defaultPitchHz: -14,
    defaultRatePct: -6,
  },
];

export const ALLOWED_EDGE_VOICE_IDS: readonly EdgeTtsVoiceId[] = [
  "es-MX-JorgeNeural",
  "es-US-AlonsoNeural",
];

export const CAMERA_MOVES: {
  id: CameraMoveId;
  label: string;
  shortLabel: string;
  description: string;
  ffmpegExpr: string;
}[] = [
  {
    id: "zoom-in",
    label: "Zoom Lento 35mm",
    shortLabel: "Zoom In",
    description: "Acercamiento progresivo de lente 35mm para construir tensión.",
    ffmpegExpr: "z='min(zoom+0.0012,1.16)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
  },
  {
    id: "zoom-out",
    label: "Retroceso Noir",
    shortLabel: "Zoom Out",
    description: "Revelación lenta del entorno oscuro desde plano cerrado.",
    ffmpegExpr: "z='if(lte(zoom,1.0),1.16,max(1.0,zoom-0.0012))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
  },
  {
    id: "pan-left",
    label: "Barrido Sombra Izq.",
    shortLabel: "Pan Izq",
    description: "Travelling horizontal pausado hacia la izquierda.",
    ffmpegExpr: "z='1.12':x='max(0,(iw-iw/zoom)*(1-on/150))':y='ih/2-(ih/zoom/2)'",
  },
  {
    id: "pan-right",
    label: "Panorámica Callejón Der.",
    shortLabel: "Pan Der",
    description: "Barrido cinematográfico de izquierda a derecha.",
    ffmpegExpr: "z='1.12':x='min(iw-iw/zoom,(iw-iw/zoom)*(on/150))':y='ih/2-(ih/zoom/2)'",
  },
  {
    id: "handheld-tense",
    label: "Pulso Tenso 35mm",
    shortLabel: "Pulso 35mm",
    description: "Micro-vibración orgánica de cámara en mano en escena crítica.",
    ffmpegExpr:
      "z='1.10':x='iw/2-(iw/zoom/2)+sin(on/4)*8':y='ih/2-(ih/zoom/2)+cos(on/5)*6'",
  },
  {
    id: "dutch-push",
    label: "Empuje Dramático",
    shortLabel: "Empuje Noir",
    description: "Desplazamiento diagonal descendente con zoom agresivo para cliffhanger.",
    ffmpegExpr:
      "z='min(zoom+0.0018,1.22)':x='iw/2-(iw/zoom/2)+on*0.4':y='ih/2-(ih/zoom/2)-on*0.35'",
  },
];

export const VFX_LAYERS: {
  key: keyof Omit<VfxConfig, "intensity" | "showHookStamp" | "persistentCornerStamp">;
  label: string;
  description: string;
}[] = [
  {
    key: "grain35mm",
    label: "1. Grano 35mm",
    description: "Textura fotoquímica analógica de película nocturna.",
  },
  {
    key: "vignetteNoir",
    label: "2. Viñeta Noir",
    description: "Viñeteado profundo en tinta negra hacia los bordes.",
  },
  {
    key: "diagonalRain",
    label: "3. Lluvia Diagonal",
    description: "Trazos animados de lluvia nocturna estilo cómic.",
  },
  {
    key: "inkCrosshatch",
    label: "4. Tinta & Crosshatch",
    description: "Alto contraste de tinta negra y tramas de grabado 90s.",
  },
  {
    key: "vhsStatic",
    label: "5. Estática VHS",
    description: "Líneas de barrido y interferencias sutiles de medianoche.",
  },
  {
    key: "steelFog",
    label: "6. Niebla Acero #2B4C7E",
    description: "Bruma fría azul acero en sombras inferiores.",
  },
  {
    key: "projectorFlicker",
    label: "7. Parpadeo Proyector",
    description: "Oscilación de obturador de cine clásico 24fps.",
  },
];

export const DEFAULT_VFX_CONFIG: VfxConfig = {
  grain35mm: true,
  vignetteNoir: true,
  diagonalRain: true,
  inkCrosshatch: true,
  vhsStatic: false,
  steelFog: true,
  projectorFlicker: false,
  intensity: 0.72,
  showHookStamp: true,
  persistentCornerStamp: true,
};

export const SUBTITLE_STYLES: {
  id: SubtitleStyleId;
  label: string;
  color: string;
  description: string;
  previewClass: string;
}[] = [
  {
    id: "comic-yellow",
    label: "Cómic Amarillo",
    color: "#FFD400",
    description: "Condensada en mayúsculas, trazo tinta negra grueso y golpe visual.",
    previewClass: "font-display uppercase tracking-wide text-[#FFD400]",
  },
  {
    id: "luto-serif",
    label: "LUTO Serif",
    color: "#F2EFE9",
    description: "Editorial serif dramática sobre sombra noir de alto contraste.",
    previewClass: "font-serif italic tracking-wide text-[#F2EFE9]",
  },
  {
    id: "terror-red",
    label: "Terror Rojo",
    color: "#D92638",
    description: "Carmesí de alto impacto para giros, advertencias y cliffhangers.",
    previewClass: "font-display uppercase tracking-wider text-[#D92638]",
  },
];

export const TERROR_MUSIC_BEDS: {
  id: TerrorMusicId;
  label: string;
  mood: string;
  bpm: string;
}[] = [
  {
    id: "none",
    label: "Sin música (Solo Voz + SFX)",
    mood: "Silencio tenso",
    bpm: "—",
  },
  {
    id: "subte-medianoche",
    label: "Subte a Medianoche",
    mood: "Drone grave en Do menor + eco metálico",
    bpm: "62 BPM",
  },
  {
    id: "lluvia-callejon",
    label: "Lluvia en el Callejón",
    mood: "Ambiente noir húmedo + pulso bajo lento",
    bpm: "56 BPM",
  },
  {
    id: "pulso-sotano",
    label: "Pulso de Sótano",
    mood: "Sub-bass cardiaco + tensión industrial",
    bpm: "74 BPM",
  },
  {
    id: "cuerdas-niebla",
    label: "Cuerdas de Niebla",
    mood: "Disonancia cinematográfica oscura",
    bpm: "50 BPM",
  },
];

export const SFX_LIBRARY: {
  id: SfxTagId;
  label: string;
  keywords: string[];
}[] = [
  { id: "none", label: "Sin SFX", keywords: [] },
  { id: "lluvia", label: "Lluvia Intensa", keywords: ["lluvia", "agua", "tormenta", "mojado", "charco", "callejón"] },
  { id: "trueno", label: "Trueno Lejano", keywords: ["trueno", "relámpago", "rayo", "cielo", "estruendo"] },
  { id: "latido", label: "Latido Grave", keywords: ["corazón", "latido", "miedo", "pánico", "respiración", "pulso", "sangre"] },
  { id: "estatica", label: "Estática Radio/VHS", keywords: ["radio", "estática", "señal", "cinta", "transmisión", "pantalla", "frecuencia", "grabación"] },
  { id: "puerta", label: "Puerta Chirriante", keywords: ["puerta", "cerradura", "abrir", "sótano", "vagón", "chirrido"] },
  { id: "pasos", label: "Pasos en Concreto", keywords: ["pasos", "caminar", "correr", "andén", "sombra", "detrás", "túnel"] },
  { id: "golpe-sub", label: "Golpe Sub-Bass (Boom)", keywords: ["golpe", "impacto", "grito", "apagón", "oscuridad", "aparece", "muerte", "secreto", "jamás"] },
  { id: "reloj", label: "Reloj Tic-Tac", keywords: ["medianoche", "hora", "reloj", "tiempo", "segundos", "00:00", "espera"] },
];

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function createDefaultProviders(): VisualProvider[] {
  const today = todayIsoDate();
  return [
    {
      id: "pollinations",
      name: "Pollinations.ai",
      mode: "api-pollinations",
      dailyQuota: 60,
      usedToday: 0,
      lastResetDate: today,
      launchUrl: "https://pollinations.ai",
      badge: "Directo Gratis",
      notes: "Generación 9:16 directa en 1 clic sin API key. Ideal para arrancar la posta.",
      enabled: true,
    },
    {
      id: "google-flow",
      name: "Google Flow",
      mode: "web-relay",
      dailyQuota: 20,
      usedToday: 0,
      lastResetDate: today,
      launchUrl: "https://labs.google/fx/tools/flow",
      badge: "Posta Web",
      notes: "Copia el Prompt Maestro con candado noir, genera en Flow y sube el frame.",
      enabled: true,
    },
    {
      id: "meta-ai",
      name: "Meta AI",
      mode: "web-relay",
      dailyQuota: 30,
      usedToday: 0,
      lastResetDate: today,
      launchUrl: "https://www.meta.ai",
      badge: "Posta Web",
      notes: "Rápido para bocetos de tinta oscura; usa Copiar Prompt + Subir Imagen.",
      enabled: true,
    },
    {
      id: "leonardo-ai",
      name: "Leonardo.Ai",
      mode: "api-leonardo",
      dailyQuota: 25,
      usedToday: 0,
      lastResetDate: today,
      launchUrl: "https://app.leonardo.ai",
      badge: "API / Web",
      notes: "Usa tu API key local (150 tokens diarios gratis) o abre la web con el prompt.",
      enabled: true,
    },
    {
      id: "cloudflare-workers-ai",
      name: "Cloudflare Workers AI",
      mode: "api-cloudflare",
      dailyQuota: 100,
      usedToday: 0,
      lastResetDate: today,
      launchUrl: "https://dash.cloudflare.com",
      badge: "Flux Serverless",
      notes: "Conecta Account ID + Token para Flux-1-schnell ultra rápido desde Vercel.",
      enabled: true,
    },
    {
      id: "ai-horde",
      name: "AI Horde",
      mode: "api-horde",
      dailyQuota: 40,
      usedToday: 0,
      lastResetDate: today,
      launchUrl: "https://aihorde.net",
      badge: "Comunidad Libre",
      notes: "Red distribuida gratuita (usa clave anónima 0000000000 o tu API key propia).",
      enabled: true,
    },
  ];
}

export const DEFAULT_LOCAL_CREDENTIALS: LocalCredentials = {
  geminiApiKey: "",
  elevenLabsApiKey: "",
  elevenLabsVoiceId: "pNInz6obpgDQGcFmaJgB", // Adam (deep male multilingual v2)
  fishAudioApiKey: "",
  fishAudioRefId: "",
  cloudflareAccountId: "",
  cloudflareApiToken: "",
  leonardoApiKey: "",
  aiHordeApiKey: "0000000000",
  localBackendUrl: "http://localhost:4789",
};
