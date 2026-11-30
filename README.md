# Pixel de Medianoche Studio

Estudio **PWA local-first** responsivo (iPhone, Android y PC) en estética **novela gráfica noir de los 90** (`#08090C`, `#12141B`, `#FFD400`, `#2B4C7E`, `#D92638`, `#F2EFE9`) construido con **Next.js App Router + Tailwind CSS + Serverless API Routes (Vercel) + Backend Local Node.js (FFmpeg / `edge-tts` / WebSocket QR)**.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Flopezgamalyer-a11y%2Fpixel-de-medianoche-studio)

---

## Módulos Incluidos

1. **Mis Series**
   - Plantillas para **Serie 6 Capítulos (~2 min c/u)** y **Tráiler Rápido (25-45s)**.
   - Persistencia 100% local en **IndexedDB**.
   - **Exportar / Importar `.pixel`** (archivo autocontenido con lore, elenco, escenas, arte, audio y cola).
   - **Sincronización Wi-Fi Local (QR)** vía WebSocket entre PC y iPhone/Android en la misma red.
2. **Lore, Elenco y Director IA**
   - Elenco fijo de hasta 3 personajes (`@Personaje1`, `@Personaje2`, `@Personaje3`) con imagen de referencia y **candado de estilo**.
   - **Director IA** (`/api/director` con Gemini Free Tier + respaldo local automático offline): genera **Gancho 0-2s + sello "PIXEL DE MEDIANOCHE"**, cortes de **3-5s**, **Cliffhanger + CTA** y detección automática de **SFX** y **cámara 35mm**.
3. **Fábrica Visual (Posta Multi-IA)**
   - Candado inmutable: `"90s dark noir graphic novel, heavy black ink, crosshatching, cold steel-blue shadows"`.
   - Posta con contadores de cuota diarios y cambio automático/manual: **Google Flow**, **Meta AI**, **Leonardo.Ai**, **Cloudflare Workers AI**, **Pollinations.ai**, **AI Horde** + **Agregar nuevas IAs**.
   - Subir imagen local, copiar Prompt Maestro en 1 clic y generador de boceto noir offline.
4. **Estudio de Voz y Sonido**
   - **Política estricta**: SIEMPRE voz masculina grave en español latino neutro (`es-419` / `es-MX`), jamás `es-ES` ni voz femenina.
   - **Grabación Propia (Web Audio API Pro)**: limpieza (HPF + noise gate), compresor noir, textura áspera, pitch grave `-0.5` a `-2.0 st`, pausas dramáticas y comparador **Original vs. Mejorada**.
   - **Voz IA Adam Dark**: ElevenLabs v2 (`eleven_multilingual_v2`) / Fish Audio con API key guardada solo en tu dispositivo.
   - **Edge TTS Gratuito**: exclusivamente `es-MX-JorgeNeural` y `es-US-AlonsoNeural`.
   - Biblioteca de música de terror (4 camas) y SFX base (8 efectos) sintetizados 100% offline con **Auto-Ducking**.
5. **Editor 9:16 y Publicación**
   - **6 movimientos 35mm**, **7 capas VFX**, **3 estilos de subtítulos** (*Cómic Amarillo `#FFD400`*, *LUTO Serif `#F2EFE9`*, *Terror Rojo `#D92638`*) y **Safe Zones** (TikTok, Shorts, Reels, Todas).
   - Exportación **MP4 1080×1920** vía **FFmpeg en PC** + **Respaldo Offline Móvil** en navegador.
   - Panel de publicación rápida (**YouTube Shorts**, **TikTok**, **Instagram Reels**, **FB Reels**) con **copia en 1 toque** y **cola persistente**.

---

## Uso Local (PC + Móvil en Wi-Fi)

```bash
npm install
npm run dev
```

Para habilitar **FFmpeg 1080×1920**, **`edge-tts` gratis** (`es-MX-JorgeNeural` / `es-US-AlonsoNeural`) y **Sync Wi-Fi QR** en otra terminal:

```bash
# Requisitos opcionales en tu PC:
# - FFmpeg en PATH (brew install ffmpeg / winget install Gyan.FFmpeg / sudo apt install ffmpeg)
# - edge-tts: pip install edge-tts

npm run backend
```

El backend local escucha en `http://localhost:4789` (y en tu IP de Wi-Fi LAN para sincronización QR con iPhone y Android).
