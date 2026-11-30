import {
  BRAND_STAMP,
  DEFAULT_VFX_CONFIG,
  NOIR_STYLE_LOCK,
} from "@/lib/constants";
import type {
  CastMember,
  Chapter,
  PlatformPublishCopy,
  SeriesProject,
} from "@/types/studio";

export function buildDefaultPublishCopy(
  seriesTitle: string,
  chapterTitle: string,
  hookText: string
): Chapter["publishCopy"] {
  const shortHook = hookText.slice(0, 72).replace(/\s+\S*$/, "");
  const baseShorts: PlatformPublishCopy = {
    title: `${chapterTitle} — ${seriesTitle} | ${BRAND_STAMP}`,
    description: `${shortHook}…\n\nSerie noir original producida en Pixel de Medianoche Studio.\n¿Qué crees que oculta la señal de medianoche? Déjalo en comentarios.`,
    hashtags: "#PixelDeMedianoche #TerrorNoir #HistoriasDeTerror #Suspenso #Shorts #NovelaGrafica",
    pinnedComment: "¿Escuchaste el detalle oculto al segundo 2? Comenta tu teoría para el siguiente capítulo.",
  };

  return {
    shorts: baseShorts,
    tiktok: {
      title: `${shortHook}… (${chapterTitle})`,
      description: `${seriesTitle} · ${chapterTitle}. Activa audífonos para el diseño sonoro noir.`,
      hashtags: "#pixeldemedianoche #terror #misterio #noir #storytimeterror #fyp",
      pinnedComment: "Parte siguiente en el perfil. ¿Tú bajarías a ese andén a medianoche?",
    },
    reels: {
      title: `${seriesTitle} — ${chapterTitle}`,
      description: `${shortHook}…\n\nGuarda este Reel antes de que desaparezca la transmisión.`,
      hashtags: "#PixelDeMedianoche #Noir90s #TerrorLatino #ReelsTerror #CineNoir",
      pinnedComment: "Envíale esto a alguien que no debería verlo solo a las 00:00.",
    },
    fbReels: {
      title: `${seriesTitle}: ${chapterTitle} (Terror Noir)`,
      description: `${shortHook}… Mira hasta el final para el giro. Sigue la página para no perder el próximo capítulo.`,
      hashtags: "#PixelDeMedianoche #HistoriasDeMiedo #SuspensoNoir #Reels",
      pinnedComment: "¿Ya viste los capítulos anteriores de la serie? Comenta 'SEÑAL' para seguir el hilo.",
    },
  };
}

export function createEmptyCast(): CastMember[] {
  return [
    {
      id: "cast-1",
      handle: "@Personaje1",
      name: "Inspector Bruno Vega",
      role: "Protagonista · Investigador nocturno",
      visualTraits: "gaunt Latin American man in his 40s, sharp tired eyes, stubble, deep ink shadows",
      wardrobe: "wet dark charcoal trenchcoat, battered noir fedora, loosened tie",
      voiceNotes: "Grave, pausado, español latino neutro es-419, tono cansado",
      referenceImage: "/demo/personaje1-ref.jpg",
      styleLocked: true,
    },
    {
      id: "cast-2",
      handle: "@Personaje2",
      name: "Operadora Elena Cruz",
      role: "Voz en la frecuencia · Técnico de radio",
      visualTraits: "intense woman in her 30s, dark bob haircut, shadows across eyes, vintage headphones",
      wardrobe: "heavy wool dark coat, silver microphone lanyard",
      voiceNotes: "Referencia visual para escenas de cabina",
      styleLocked: true,
    },
    {
      id: "cast-3",
      handle: "@Personaje3",
      name: "El Pasajero Cero",
      role: "Entidad del túnel · Antagonista",
      visualTraits: "tall elongated silhouette in dense steel-blue fog, obscured face, glowing faint crimson eyes",
      wardrobe: "tattered 1950s conductor overcoat dripping wet",
      voiceNotes: "Presencia muda, acompañada de sub-bass y estática",
      styleLocked: true,
    },
  ];
}

export function createDemoSeries(): SeriesProject {
  const now = Date.now();
  const seriesId = "series-demo-subte-b";
  const cap1Id = "cap-1-demo";

  const cap1Script = `A las 00:00 en punto, la línea B volvió a transmitir desde una estación cerrada hace treinta años.
@Personaje1 bajó las escaleras mojadas mientras la lluvia golpeaba la reja oxidada del andén.
En la cabina abandonada, una grabadora de cinta giraba sola con la luz roja encendida.
@Personaje2 había dejado una advertencia antes de desaparecer: no respondas si dicen tu nombre.
En el vagón vacío del fondo, las luces amarillas parpadearon y la puerta se cerró de golpe.
Alguien estaba de pie en el túnel, mirando directo hacia @Personaje1. ¿Escuchaste quién llamó en la cinta? Sigue a Pixel de Medianoche para el Capítulo 2.`;

  const chapterArcs = [
    { num: 1, title: "Cap. 1: La Señal de las 00:00", arc: "Detonante (~2 min)" },
    { num: 2, title: "Cap. 2: Cinta Magnética #14", arc: "Investigación (~2 min)" },
    { num: 3, title: "Cap. 3: El Andén que No Existe", arc: "Revelación (~2 min)" },
    { num: 4, title: "Cap. 4: Frecuencia Fantasma", arc: "Quiebre (~2 min)" },
    { num: 5, title: "Cap. 5: El Último Vagón", arc: "Clímax (~2 min)" },
    { num: 6, title: "Cap. 6: Silencio en la Línea B", arc: "Epílogo / Cliffhanger (~2 min)" },
  ];

  const chapters: Chapter[] = chapterArcs.map((meta, idx) => {
    const isFirst = idx === 0;
    const chId = isFirst ? cap1Id : `cap-${meta.num}-demo`;
    return {
      id: chId,
      number: meta.num,
      title: meta.title,
      arcLabel: meta.arc,
      targetDurationSec: 120,
      rawScript: isFirst
        ? cap1Script
        : `Escribe aquí el guion del ${meta.title}. Menciona @Personaje1, @Personaje2 o @Personaje3 para activar el candado de estilo automáticamente.`,
      scenes: isFirst
        ? [
            {
              id: "sc-demo-0",
              order: 0,
              role: "hook",
              durationSec: 2,
              narration:
                "A las 00:00 en punto, la línea B transmitió desde una estación muerta.",
              visualPrompt:
                "Lone detective @Personaje1 in wet trenchcoat standing on an empty midnight subway platform under a flickering amber bulb, crimson light deep in tunnel",
              cameraMove: "dutch-push",
              sfxTag: "golpe-sub",
              castMentions: ["@Personaje1"],
              imageUrl: "/demo/subte-noir.jpg",
              imageProvider: "Demo Noir Studio",
            },
            {
              id: "sc-demo-1",
              order: 1,
              role: "body",
              durationSec: 4,
              narration:
                "@Personaje1 bajó al andén bajo la lluvia helada buscando el origen de la voz.",
              visualPrompt:
                "@Personaje1 silhouette descending concrete subway stairs into steel-blue fog, heavy ink crosshatching, wet puddles reflecting yellow light",
              cameraMove: "zoom-in",
              sfxTag: "lluvia",
              castMentions: ["@Personaje1"],
              imageUrl: "/demo/subte-noir.jpg",
              imageProvider: "Demo Noir Studio",
            },
            {
              id: "sc-demo-2",
              order: 2,
              role: "body",
              durationSec: 4,
              narration:
                "En la cabina cerrada, la grabadora de cinta giraba sola con la luz roja encendida.",
              visualPrompt:
                "Close-up vintage reel-to-reel tape recorder spinning in dark underground broadcast booth, glowing amber VU meters and crimson ON AIR lamp",
              cameraMove: "pan-right",
              sfxTag: "estatica",
              castMentions: ["@Personaje2"],
              imageUrl: "/demo/radio-noir.jpg",
              imageProvider: "Demo Noir Studio",
            },
            {
              id: "sc-demo-3",
              order: 3,
              role: "body",
              durationSec: 4,
              narration:
                "El vagón vacío encendió sus tubos amarillos y la puerta se cerró sin conductor.",
              visualPrompt:
                "Eerie empty midnight subway carriage aisle, flickering yellow fluorescent tube overhead, crimson emergency brake on wall, heavy ink noir shadows",
              cameraMove: "zoom-out",
              sfxTag: "puerta",
              castMentions: [],
              imageUrl: "/demo/tunnel-noir.jpg",
              imageProvider: "Demo Noir Studio",
            },
            {
              id: "sc-demo-4",
              order: 4,
              role: "cliffhanger",
              durationSec: 4,
              narration:
                "Alguien respiraba detrás de @Personaje1… ¿Quieres oír el Capítulo 2? Sigue a Pixel de Medianoche.",
              visualPrompt:
                "Chilling cliffhanger silhouette of @Personaje3 emerging inside the empty subway car toward @Personaje1, intense crimson #D92638 reflection and steel-blue fog",
              cameraMove: "handheld-tense",
              sfxTag: "latido",
              castMentions: ["@Personaje1", "@Personaje3"],
              imageUrl: "/demo/tunnel-noir.jpg",
              imageProvider: "Demo Noir Studio",
            },
          ]
        : [
            {
              id: `sc-${meta.num}-0`,
              order: 0,
              role: "hook",
              durationSec: 2,
              narration: `Gancho de apertura 0-2s para ${meta.title}.`,
              visualPrompt: `Dramatic midnight noir opening frame for ${meta.title}, stark yellow rim light`,
              cameraMove: "dutch-push",
              sfxTag: "golpe-sub",
              castMentions: ["@Personaje1"],
            },
          ],
      audio: {
        sourceMode: "edge-tts",
        voiceLabel: "es-MX-JorgeNeural (Masculina Grave ES-MX)",
        processing: {
          cleanFilter: true,
          compressor: true,
          gritAmount: 0.28,
          pitchSemitones: -1.2,
          dramaticPauseMs: 320,
        },
        ducking: {
          enabled: true,
          musicBed: "subte-medianoche",
          musicVolume: 0.42,
          sfxVolume: 0.72,
          duckingDepthDb: -15,
          attackMs: 120,
          releaseMs: 420,
        },
      },
      vfx: { ...DEFAULT_VFX_CONFIG },
      subtitleStyle: "comic-yellow",
      publishCopy: buildDefaultPublishCopy(
        "La Última Transmisión del Subte B",
        meta.title,
        "A las 00:00 en punto, la línea B volvió a transmitir desde una estación cerrada hace treinta años"
      ),
      updatedAt: now,
    };
  });

  return {
    id: seriesId,
    title: "La Última Transmisión del Subte B",
    format: "series-6",
    createdAt: now,
    updatedAt: now,
    coverImage: "/demo/subte-noir.jpg",
    lore: {
      synopsis:
        "Cada medianoche, una frecuencia clandestina surge desde una estación clausurada en 1994. El Inspector Bruno Vega descubre que las voces grabadas predicen quién desaparecerá en el último tren.",
      setting:
        "estación subterránea abandonada de los años 90, lluvia ácida, túneles húmedos con azulejos rotos, lámparas amarillas parpadeantes",
      worldRules:
        "Las grabaciones solo se escuchan entre las 00:00 y 00:03. Nadie puede responder por su nombre real o queda atrapado en la cinta.",
      motifs: "cintas magnéticas girando, luces rojas de túnel, charcos en el andén, relojes detenidos en 00:00",
      styleLockEnabled: true,
      styleLockPrompt: NOIR_STYLE_LOCK,
    },
    cast: createEmptyCast(),
    chapters,
    activeChapterId: cap1Id,
  };
}

export function createSixChapterSeries(title: string): SeriesProject {
  const now = Date.now();
  const id = `series-${now}`;
  const arcs = [
    { num: 1, label: "Detonante (~2 min)", title: "Cap. 1: La Primera Grieta" },
    { num: 2, label: "Investigación (~2 min)", title: "Cap. 2: Rastros en la Lluvia" },
    { num: 3, label: "Revelación (~2 min)", title: "Cap. 3: Lo que Oculta el Archivo" },
    { num: 4, label: "Quiebre (~2 min)", title: "Cap. 4: Sin Salida" },
    { num: 5, label: "Clímax (~2 min)", title: "Cap. 5: Hora Cero" },
    { num: 6, label: "Epílogo / Cliffhanger (~2 min)", title: "Cap. 6: El Último Testigo" },
  ];

  const chapters: Chapter[] = arcs.map((a) => {
    const chId = `${id}-cap-${a.num}`;
    return {
      id: chId,
      number: a.num,
      title: a.title,
      arcLabel: a.label,
      targetDurationSec: 120,
      rawScript: `Nadie debía abrir ese expediente después de medianoche.\n@Personaje1 encendió la linterna y vio las marcas frescas en la pared.\nUna estática fría llenó la habitación mientras el reloj marcaba las 00:00.\nLo que encontró detrás de la puerta cambió toda la historia. Sigue a Pixel de Medianoche para el siguiente capítulo.`,
      scenes: [
        {
          id: `${chId}-sc-0`,
          order: 0,
          role: "hook",
          durationSec: 2,
          narration: "Nadie debía abrir ese expediente después de medianoche.",
          visualPrompt: `Noir graphic novel hook close-up for ${title}, dark folder with crimson ink seal under stark yellow desk lamp`,
          cameraMove: "dutch-push",
          sfxTag: "golpe-sub",
          castMentions: ["@Personaje1"],
        },
        {
          id: `${chId}-sc-1`,
          order: 1,
          role: "body",
          durationSec: 4,
          narration: "@Personaje1 encendió la linterna y vio las marcas frescas en la pared.",
          visualPrompt: `@Personaje1 holding flashlight inside wet dark corridor, steel-blue shadows and heavy crosshatching`,
          cameraMove: "zoom-in",
          sfxTag: "pasos",
          castMentions: ["@Personaje1"],
        },
        {
          id: `${chId}-sc-2`,
          order: 2,
          role: "cliffhanger",
          durationSec: 4,
          narration: "Lo que encontró detrás de la puerta no era humano. Comenta tu teoría para el próximo capítulo.",
          visualPrompt: `Chilling cliffhanger shadow emerging through cracking door, crimson glow and midnight fog`,
          cameraMove: "handheld-tense",
          sfxTag: "puerta",
          castMentions: [],
        },
      ],
      audio: {
        sourceMode: "edge-tts",
        voiceLabel: "es-MX-JorgeNeural (Masculina Grave ES-MX)",
        processing: {
          cleanFilter: true,
          compressor: true,
          gritAmount: 0.25,
          pitchSemitones: -1.2,
          dramaticPauseMs: 300,
        },
        ducking: {
          enabled: true,
          musicBed: "lluvia-callejon",
          musicVolume: 0.4,
          sfxVolume: 0.7,
          duckingDepthDb: -15,
          attackMs: 120,
          releaseMs: 420,
        },
      },
      vfx: { ...DEFAULT_VFX_CONFIG },
      subtitleStyle: "comic-yellow",
      publishCopy: buildDefaultPublishCopy(title, a.title, "Nadie debía abrir ese expediente después de medianoche"),
      updatedAt: now,
    };
  });

  return {
    id,
    title: title.trim() || "Nueva Serie Noir",
    format: "series-6",
    createdAt: now,
    updatedAt: now,
    lore: {
      synopsis: "Serie vertical de 6 capítulos (~2 min por episodio) en estética novela gráfica oscura de los 90.",
      setting: "ciudad nocturna lluviosa de los años 90, callejones estrechos, niebla azul acero",
      worldRules: "Cada capítulo abre con gancho 0-2s + sello PIXEL DE MEDIANOCHE y cierra con cliffhanger.",
      motifs: "tinta negra, lluvia diagonal, relojes detenidos, sombras alargadas",
      styleLockEnabled: true,
      styleLockPrompt: NOIR_STYLE_LOCK,
    },
    cast: createEmptyCast(),
    chapters,
    activeChapterId: chapters[0].id,
  };
}

export function createQuickTrailerSeries(title: string): SeriesProject {
  const now = Date.now();
  const id = `trailer-${now}`;
  const chId = `${id}-main`;

  const chapter: Chapter = {
    id: chId,
    number: 1,
    title: "Tráiler Oficial (35s)",
    arcLabel: "Tráiler Rápido · 25-45s",
    targetDurationSec: 35,
    rawScript: `Si escuchas este sonido a medianoche, apaga la luz.\n@Personaje1 descubrió que la ciudad guarda un piso bajo tierra que nadie mapeó.\nLas cámaras dejaron de grabar a las 00:00.\nSolo queda una cinta… y acaba de empezar.\nEstreno muy pronto en Pixel de Medianoche. Activa notificaciones.`,
    scenes: [
      {
        id: `${chId}-sc-0`,
        order: 0,
        role: "hook",
        durationSec: 2,
        narration: "Si escuchas este sonido a medianoche, apaga la luz.",
        visualPrompt: `Explosive noir teaser opening for ${title}, stark yellow lightning flash revealing silhouette in dark rain`,
        cameraMove: "dutch-push",
        sfxTag: "trueno",
        castMentions: [],
      },
      {
        id: `${chId}-sc-1`,
        order: 1,
        role: "body",
        durationSec: 3,
        narration: "@Personaje1 descubrió un nivel oculto bajo la ciudad que nadie mapeó.",
        visualPrompt: `@Personaje1 staring down an abyssal dark concrete staircase, steel-blue shadows and ink hatching`,
        cameraMove: "zoom-in",
        sfxTag: "pasos",
        castMentions: ["@Personaje1"],
      },
      {
        id: `${chId}-sc-2`,
        order: 2,
        role: "body",
        durationSec: 3,
        narration: "Todas las cámaras dejaron de grabar exactamente a las 00:00.",
        visualPrompt: `Flickering security monitors in midnight dark room showing static and crimson warning light`,
        cameraMove: "handheld-tense",
        sfxTag: "estatica",
        castMentions: [],
      },
      {
        id: `${chId}-sc-3`,
        order: 3,
        role: "cliffhanger",
        durationSec: 4,
        narration: "Solo queda una cinta… Estreno pronto en Pixel de Medianoche. Suscríbete ahora.",
        visualPrompt: `Final dramatic teaser title card visual, dark ink fog parting around glowing amber eye and crimson horizon`,
        cameraMove: "zoom-out",
        sfxTag: "golpe-sub",
        castMentions: [],
      },
    ],
    audio: {
      sourceMode: "edge-tts",
      voiceLabel: "es-US-AlonsoNeural (Masculina Grave ES-419)",
      processing: {
        cleanFilter: true,
        compressor: true,
        gritAmount: 0.35,
        pitchSemitones: -1.5,
        dramaticPauseMs: 220,
      },
      ducking: {
        enabled: true,
        musicBed: "pulso-sotano",
        musicVolume: 0.48,
        sfxVolume: 0.8,
        duckingDepthDb: -16,
        attackMs: 100,
        releaseMs: 360,
      },
    },
    vfx: { ...DEFAULT_VFX_CONFIG, vhsStatic: true },
    subtitleStyle: "terror-red",
    publishCopy: buildDefaultPublishCopy(title, "Tráiler Oficial 35s", "Si escuchas este sonido a medianoche, apaga la luz"),
    updatedAt: now,
  };

  return {
    id,
    title: title.trim() || "Tráiler Noir Rápido",
    format: "trailer",
    createdAt: now,
    updatedAt: now,
    lore: {
      synopsis: "Tráiler vertical de alto impacto (25-45s) con cortes rápidos de 3s y gancho inmediato.",
      setting: "metrópolis nocturna noir, lluvia y sombras de alto contraste",
      worldRules: "Ritmo acelerado: Gancho 0-2s + 3-4 golpes visuales + CTA directo.",
      motifs: "estática analógica, relámpagos, tinta negra, acentos carmesí",
      styleLockEnabled: true,
      styleLockPrompt: NOIR_STYLE_LOCK,
    },
    cast: createEmptyCast(),
    chapters: [chapter],
    activeChapterId: chapter.id,
  };
}
