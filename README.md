<div align="center">

# 🎨 TSOA — The Sound of Art *(Quadri in Musica)*

**Trasforma dipinti iconici e immagini personali in brani di musica elettronica strumentale generati in tempo reale, direttamente nel browser.**

> ⚡ **Progetto sviluppato in Vibe Coding** — ideato, iterato e costruito attraverso un dialogo creativo continuo tra direzione artistica, sound design e sviluppo assistito da AI.

[![Vibe Coding](https://img.shields.io/badge/Built_with-Vibe_Coding-987F28?style=for-the-badge)](https://github.com/multi-zi/TSOA)
[![Next.js](https://img.shields.io/badge/Next.js-16.5-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3-149ECA?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Web Audio API](https://img.shields.io/badge/Web_Audio_API-Electronic_DSP-F97316?style=for-the-badge&logo=applemusic&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)
[![Gemini AI](https://img.shields.io/badge/Gemini_3.1_Flash--Lite-HANS_Vibe-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

[![Repository GitHub](https://img.shields.io/badge/GitHub-multi--zi%2FTSOA-181717?style=flat-square&logo=github)](https://github.com/multi-zi/TSOA)
[![Motore HANS](https://img.shields.io/badge/Motore_HANS-OKLab_+_Waveform_+_11_Vibe-amber?style=flat-square)](#-come-funziona-hans)
[![Playlist + Upload](https://img.shields.io/badge/Galleria-Playlist_Curata_+_Upload_Locale-emerald?style=flat-square)](#%EF%B8%8F-playlist-curata-musei--upload-locale)

</div>

---

## 🎯 Obiettivo del Progetto

**TSOA (The Sound of Art)** è una reinterpretazione elettronica dell'arte visiva sviluppata interamente in **vibe coding**: ogni opera non viene tradotta con note isolate o schemi prefissati, ma analizzata in profondità per dare vita a un **flusso musicale elettronico coerente, dinamico e personale**.

* **Spettro elettronico continuo:** senza mai associare un genere a un artista, sono i contrasti, le luci, la turbolenza dei tratti e i colori dell'opera a spostare organicamente il brano da *Lounge / Dub Electronica* fino a *Deep House / Melodic Techno* e *Acid / Hard-Techno*.
* **Contesto emotivo AI (HANS):** Gemini analizza la storia del dipinto (o l'immagine caricata via Vision) per estrarne la *vibe emotiva* (11 sfumature), il calore (`warmthBias`) e la tensione (`tensionBias`), orientando scala, spazio e filtri.
* **Stage visivo 65% / 35% e controllo live:** l'opera riempie proporzionalmente il `65%` dello schermo, affiancata dal pannello (`35%`) con la **Vibe di HANS**, la **Waveform Luma Color** sincronizzata al playhead e lo **Spettrogramma audio real-time**, più una **Console a 5 strati** condivisibile via URL (`LZString`).

---

## ⚙️ Come Funziona (HANS)

```mermaid
flowchart LR
    A["🖼️ Opera / Upload Locale"] --> B["🔬 Griglia HD<br/>(128 righe × 384–768 colonne)"]
    A --> C["✨ HANS Context AI<br/>(Gemini 3.1 Flash-Lite · 11 Vibe)"]
    B --> D["🎨 Classificatore OKLab<br/>(27 Pigmenti + Curve Chroma)"]
    B --> E["📈 Waveform Luma (IRE)<br/>(Luci, Ombre & Transienti)"]
    C --> F["🎛️ Compositore HANS<br/>(Capitoli Visivi Naturali · Zero A-A-B-A)"]
    D --> F
    E --> F
    F --> G["🔊 Motore DSP Elettronico<br/>(5 Bus HPF/LPF + Sidechain + Ping-Pong Delay)"]
    G --> H["📊 Spettrogramma Real-Time<br/>(AnalyserNode 40Hz–16kHz)"]
```

### 1. Scansione HD & Capitoli Visivi Naturali ([hans.ts](src/lib/hans.ts))
* **Griglia ad alta definizione:** ogni opera viene campionata su **`128` righe verticali × `384–768` colonne orizzontali** (`384` verticale · `512` quadrato · `768` panoramico), quasi 1:1 con gli step musicali e con il riquadro della Waveform.
* **Durata sul rapporto d'aspetto:** i quadri verticali durano `~46–56s`, i quadrati `~62–75s` e i panoramici `~90–145s`.
* **Zero stampino `A–A–B–A`:** HANS rileva i **Capitoli Visivi Naturali** dove cambiano davvero massa luminosa o dominante cromatica lungo l'asse X, inserendo transizioni elettroniche reali (*noise riser*, *snare roll*, 2 step di drop-out e *downlifter* sul cambio capitolo).

### 2. Contesto Emotivo AI ([/api/hans-context](src/app/api/hans-context/route.ts))
* Usa **Gemini 3.1 Flash-Lite** (con cache in memoria e fallback automatico sull'analisi visiva pura) per restituire:
  * **11 Vibe emotive:** *Serena, Malinconica, Drammatica, Solare, Mistica, Turbolenta, Onirica, Cupa, Euforica, Nostalgica, Equilibrata*.
  * **`warmthBias` (`-1.5 .. +1.5`):** orienta temperatura armonica, scelta della scala (*Lydian, Major, Dorian, Minor, Phrygian, Pentatonic*) e apertura dei filtri.
  * **`tensionBias` (`0 .. 1`):** contribuisce insieme a contrasto e turbolenza visiva all'indice `energyScore` e al BPM continuo (`82–140 BPM`).

### 3. Waveform Luma Color + Chroma OKLab ([waveformMonitor.ts](src/lib/waveformMonitor.ts), [WaveformMonitor.tsx](src/components/WaveformMonitor.tsx))
* La **Waveform Luma Color Rec.709 (0–100 IRE)** visualizzata nel player agisce come una corsia di automazione in stile DAW per luci, ombre e transienti (guidando cassa, basso, Gain e LPF live di tutti e 5 gli strati).
* Sotto il cofano, le **curve di intensità Chroma OKLab** per colonna modulano in modo selettivo la presenza e l'apertura filtro dei 4 sintetizzatori cromatici (Blu, Verdi, Gialli, Rossi).

---

## 🎛️ 5 Strati Elettronici & Macro-Colori

Ogni bus nel motore DSP ([audioEngine.ts](src/lib/audioEngine.ts)) ha **separazione dedicata HPF + LPF**, **Sidechain Ducking**, **Ping-Pong Tape Delay stereo** a ottavi puntati e **Riverbero filtrato (`HPF 380 Hz`)** per un mix sempre definito e privo di impastamento:

| Strato in Console | Filtro / Ruolo nel Mix | Sintesi e Timbri Elettronici | Macro-Colore / Guida Visiva |
| :--- | :--- | :--- | :--- |
| 🥁 **Drum Machine** | `HPF 28 Hz` · Master diretto | **Elettronica 808/909** (Kick pitch-enveloped + soft-clipper `WaveShaper` + **Sub-Rumble techno**, Clap 909 multi-tap, Hi-Hat con *open-hat choke*) o **Batteria Acustica** (16 campioni `.wav` *AVL Drumkits*) | Acromatici (Bianchi/Grigi/Neri) + Transienti Waveform IRE |
| 🔊 **Synth Bass** | `HPF 30 Hz` · Mono · Sidechain | **Sub sincopato** (bassa energia) → **Rolling Moog 24dB** (media energia) → **TB-303 Acid** con risonanza alta, accenti e *slide* (alta energia) | Ombre & Colori scuri (`0–25 IRE`) + spinta dai Rossi |
| ✨ **Arp / Dub Chords** | `HPF 320 Hz` · Ping-Pong Delay | 🔵 **Blu/Ciani/Viola:** *Dub Techno Chords* nel tape echo<br/>🟢 **Verdi/Smeraldo:** *Juno Rolling Arp* poliritmico<br/>🔴 **Rossi/Arancioni:** *Acid Lead* saturo con `WaveShaper` | Curve Chroma OKLab di Blu, Verdi e Rossi + `arpFilterOpen` |
| 🌊 **Atmosfera / Pad** | `HPF 300 Hz` · Stereo · Sidechain | Accordi larghi *detuned* tenuti sotto il groove (`gain 0.24–0.48`) una sola volta per capitolo come colla armonica | Masse cromatiche medie + `vibe` di HANS |
| 🌫️ **Sweeps & Air** | `HPF 420 Hz` · Delay & Reverb | 🟡 **Gialli/Ori/Ocre:** *FM Bell / Shimmer Pluck* a 2 operatori sull'ottava alta<br/>💨 *Noise Riser* e *Downlifter* sui cambi di capitolo | Curve Chroma OKLab dei Gialli + transizioni tra Capitoli |

---

## 🖼️ Playlist Curata, Musei & Upload Locale

* **Galleria Dark Masonry a 5 colonne ([MasonryGallery.tsx](src/components/MasonryGallery.tsx)):** interfaccia scura minimalista con filtri tematici rapidi e ricerca istantanea.
* **Playlist Curata ([curatedPlaylist.ts](src/lib/curatedPlaylist.ts)):** la home apre su una selezione mirata di capolavori iconici (Van Gogh, Hopper, Seurat, Monet, Hokusai, Kandinsky, Cézanne, Degas) per apprezzare subito le differenze tra le opere.
* **Ricerca nei 7 Musei Open Access ([museums.ts](src/lib/museums.ts)):** cercando nella barra in alto è possibile esplorare **Art Institute of Chicago**, **The Met**, **Cleveland Museum of Art**, **Wikimedia Commons**, **Google Art Project**, **Rijksmuseum** e **Walters Art Museum**.
* **Caricamento Immagini Personali ([uploadStore.ts](src/lib/uploadStore.ts), [/upload](src/app/upload/page.tsx)):** pulsante **"Carica"** in homepage con ridimensionamento client-side (`max 1400px`) e apertura immediata del player con analisi **Gemini Vision**.

---

## 🛠️ Tecnologie Usate

* **Approccio:** Sviluppato in **Vibe Coding**
* **Framework:** [Next.js 16](https://nextjs.org/) (App Router, Turbopack), [React 19](https://react.dev/), [TypeScript 5](https://www.typescriptlang.org/)
* **Styling & Icone:** [Tailwind CSS 4](https://tailwindcss.com/), [Roboto Mono](https://fonts.google.com/specimen/Roboto+Mono), [Lucide Icons](https://lucide.dev/)
* **Audio DSP & Analisi:** Web Audio API nativa (`BiquadFilterNode`, `WaveShaperNode`, `ConvolverNode`, `DelayNode`, `DynamicsCompressorNode`, `AnalyserNode`), campioni batteria [AVL Drumkits](https://www.bandshed.net/avldrumkits/) (CC BY-SA 3.0) via `/api/drum-sample`
* **AI & Color Science:** [Gemini 3.1 Flash-Lite](https://ai.google.dev/), Spazio percettivo **OKLab**, Waveform Luma Color Rec.709 ([WaveformMonitor.tsx](src/components/WaveformMonitor.tsx)), Spettrogramma logaritmico ([SpectrogramCanvas.tsx](src/components/SpectrogramCanvas.tsx)), [LZ-String](https://pieroxy.net/blog/pages/lz-string/index.html)

---

## 🚀 Avvio in Locale & Deploy su Vercel

```bash
# 1. Clona il repository
git clone https://github.com/multi-zi/TSOA.git
cd TSOA

# 2. Installa le dipendenze
npm install

# 3. Configura la chiave API Gemini in locale (file escluso da Git)
echo GEMINI_API_KEY=la_tua_chiave_api > .env.local

# 4. Avvia il server di sviluppo
npm run dev
```

Apri [http://localhost:3000](http://localhost:3000) nel browser.

> **Nota per Vercel:** `.env.local` è escluso da `.gitignore`. Per abilitare il contesto AI di HANS in produzione, aggiungi `GEMINI_API_KEY` in **Vercel → Project Settings → Environment Variables** e riesegui il deploy.

### Script disponibili
* `npm run dev` — Avvia il server di sviluppo con Turbopack
* `npm run build` — Compila la build di produzione Next.js
* `npm run start` — Avvia il server di produzione
* `npm run lint` — Esegue ESLint su tutto il progetto
