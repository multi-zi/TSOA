<div align="center">

# 🎨 TSOA — The Sound of Art *(Quadri in Musica)*

**Trasforma dipinti e opere d'arte dei musei di tutto il mondo in composizioni musicali generative in tempo reale, direttamente nel browser.**

[![Next.js](https://img.shields.io/badge/Next.js-16.5-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3-149ECA?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Web Audio API](https://img.shields.io/badge/Web_Audio_API-Zero_MIDI-F97316?style=for-the-badge&logo=applemusic&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

[![Apri Repository](https://img.shields.io/badge/GitHub-multi--zi%2FTSOA-181717?style=flat-square&logo=github)](https://github.com/multi-zi/TSOA)
[![7 Musei Open Access](https://img.shields.io/badge/Collezioni-7_Musei_Open_Access-emerald?style=flat-square)](#-galleria-museale-open-access)
[![6 Tracce Orchestrali](https://img.shields.io/badge/Motore_Audio-6_Tracce_OKLab_+_Waveform-amber?style=flat-square)](#-mappatura-cromatica--strumenti)

</div>

---

## 🎯 Obiettivo del Progetto

**TSOA (The Sound of Art)** nasce per esplorare la **sinestesia tra pittura e musica**: ogni opera d'arte non viene tradotta con suoni casuali o sequenze meccaniche, ma analizzata nella sua struttura cromatica, luminosa e compositiva per generare un brano coerente, dinamico e suonato con timbri realistici.

* **Nessuna scatola chiusa:** mentre ascolti il quadro puoi vedere la scansione colonna per colonna, osservare la **Waveform Luma colorizzata** a fianco dell'opera, toccare qualsiasi punto della tela per suonarlo al volo e aprire la **Console stile DAW** per scolpire il mix.
* **Condivisione istantanea:** ogni modifica a BPM, scala, volumi, filtri o range HSL viene compressa nell'URL tramite `LZString` per condividere la propria interpretazione musicale con un link.

---

## ⚙️ Come Funziona

```mermaid
flowchart LR
    A["🖼️ Opera Open Access<br/>(7 Musei via /api/image-proxy)"] --> B["🔬 Analisi Pixel<br/>(Griglia 96×96..288)"]
    B --> C["🎨 Classificatore OKLab<br/>(26 Pigmenti Ancora)"]
    B --> D["📈 Waveform Luma (IRE)<br/>(Bande 0-25 / 25-70 / 70-100)"]
    C --> E["🎼 Compilatore Parametrico<br/>(Scala, BPM, Accordi, A-A-B-A)"]
    D --> E
    E --> F["🔊 Motore Web Audio<br/>(Campioni Reali + Theremin + Sidechain)"]
```

### 1. Analisi Cromatica Percettiva (`OKLab`)
Invece di usare soglie rigide in RGB/HSL che scartano i blu spenti o scambiano la carta antica per grigio, TSOA converte ogni pixel in spazio percettivo **[OKLab](src/lib/pigmentClassifier.ts)** e lo confronta con **26 pigmenti ancora pittorici** (*Blu Ardesia, Azzurro Cielo, Verde Salvia, Terra di Siena, Ocra Gialla, Nero Avorio, Bianco Titanio*, ecc.).
* **Temperatura e Scala:** i colori reali del soggetto (escluse le ombre neutre) determinano scala (*Major, Lydian, Dorian, Minor, Pentatonic*) e atmosfera.
* **BPM adattivo:** calcolato da saturazione normalizzata sui dipinti reali, quantità di nero e luminosità del colore dominante.
* **Struttura A–A–B–A:** i 4 colori dominanti costruiscono la progressione armonica e un motivo melodico di 4 battute ripetuto su cicli dinamici (*crescendo, impact, ambient, alternating*).

### 2. Waveform Luma & Dinamica Live
Il modulo **[WaveformMonitor](src/components/WaveformMonitor.tsx)** visualizza la distribuzione di luminanza **Rec.709 (0–100 IRE)** lungo l'asse orizzontale dell'opera colorata con le tinte reali dei pixel:
* **OKLab sceglie il timbro** (quale famiglia di strumenti suona), mentre la **Waveform decide dove, quando e con quale intensità**.
* Le tre bande **0–25 IRE (Ombre)**, **25–70 IRE (Medi)** e **70–100 IRE (Alte luci)**, insieme all'apertura verticale e ai transienti tra colonne, modulano in tempo reale **Gain** e **LPF** di tutte e 6 le tracce.

### 3. Motore Audio Ibrido (`Web Audio API`)
Lo scheduler look-ahead (`25 ms`) in **[audioEngine.ts](src/lib/audioEngine.ts)** pilota 6 bus indipendenti dotati di filtro passa-basso dinamico, pan stereo, **Sidechain Ducking**, delay stereo sincronizzato a ottavi puntati e riverbero a convoluzione (`ConvolverNode`), oltre a un `AnalyserNode` parallelo per lo spettrogramma real-time (**[SpectrogramCanvas](src/components/SpectrogramCanvas.tsx)**).

---

## 🎹 Mappatura Cromatica & Strumenti

| Linea | Colore / Zona Visiva | Strumenti e Sorgente Sonora | Banda Waveform Dominante |
| :--- | :--- | :--- | :--- |
| 🥁 **Percussioni** | Bianchi, Grigi, Neri (`chroma < 0.02`) | **Batteria Acustica** (16 campioni `.wav` reali *AVL Drumkits*) oppure **Drumpad Elettronica** (808/909) + Mallet (*Xilofono, Marimba, Timpani*) | `low` (Cassa/Floor Tom) · `mid` (Snare/Tom) · `high` (Kick/Hats/Crash) |
| 🎸 **Basso Elettrico** | Ombre & Colori scuri (`OKLab L < 0.42`) | **Basso Elettrico** (`bass-electric` + fallback *Karplus-Strong*) | `0–25 IRE` (Ombre) |
| 🪕 **Chitarre** | Verdi & Smeraldo | **Chitarra Elettrica** & **Chitarra Acustica** (`guitar-electric` / `guitar-acoustic` + *Karplus-Strong*) | `25–70 IRE` (Medi) + `spread` |
| 🛸 **Sintetizzatori** | Rossi, Arancioni, Terre, Magenta | **Synth stile Theremin** (`sine`/`triangle`, portamento `~48 ms`, vibrato LFO `5.5 Hz`) | `mid` + `high` + `transient` |
| 🎹 **Piano & Organo** | Ciani, Azzurri, Blu, Viola | **Piano Elettrico** (`piano`) & **Organo** (`organ`) | `mid` + `mean IRE` |
| 🎻 **Violini** | Gialli, Ori, Ocre | **Violino** (`violin` 15 campioni `G3–C7` con crossfade equal-power) | `70–100 IRE` (Alte luci) |

---

## 🏛️ Galleria Museale Open Access

L'API server-side [`/api/artworks`](src/app/api/artworks/route.ts) aggrega e normalizza in parallelo le opere ad alta risoluzione da **7 collezioni internazionali**:

* 🖼️ **Art Institute of Chicago** (`aic`)
* 🏛️ **Cleveland Museum of Art** (`cma`)
* 🗽 **The Metropolitan Museum of Art** (`met`)
* 🌐 **Wikimedia Commons** (`wikimedia`)
* 🎨 **Google Art Project** *(via Wikimedia Commons)* (`google_art`)
* 🇳🇱 **Rijksmuseum** *(Linked Art + IIIF)* (`rijksmuseum`)
* 🏺 **Walters Art Museum** *(CC0 via Wikimedia)* (`walters`)

Tutte le immagini transitano da [`/api/image-proxy`](src/app/api/image-proxy/route.ts) e i campioni batteria da [`/api/drum-sample`](src/app/api/drum-sample/route.ts) per garantire assenza di blocchi CORS e lettura diretta dei pixel su `<canvas>`.

---

## 🛠️ Tecnologie Usate

* **Framework:** [Next.js 16](https://nextjs.org/) (App Router, Turbopack), [React 19](https://react.dev/), [TypeScript 5](https://www.typescriptlang.org/)
* **Styling & UI:** [Tailwind CSS 4](https://tailwindcss.com/), [Lucide Icons](https://lucide.dev/)
* **Audio & Campionamento:** Web Audio API nativa, `AnalyserNode`, `ConvolverNode`, sintesi fisica *Karplus-Strong*, campioni [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments) (CC BY 3.0) e [AVL Drumkits](https://www.bandshed.net/avldrumkits/) (CC BY-SA 3.0)
* **Color Science & Condivisione:** Spazio percettivo **OKLab**, Waveform Luma Rec.709, [LZ-String](https://pieroxy.net/blog/pages/lz-string/index.html) per export/import stato del mix via URL

---

## 🚀 Avvio in Locale

```bash
# 1. Clona il repository
git clone https://github.com/multi-zi/TSOA.git
cd TSOA

# 2. Installa le dipendenze
npm install

# 3. Avvia il server di sviluppo
npm run dev
```

Apri [http://localhost:3000](http://localhost:3000) nel browser.

### Script disponibili
* `npm run dev` — Avvia l'app in modalità sviluppo con Turbopack
* `npm run build` — Compila la build di produzione Next.js
* `npm run start` — Avvia il server di produzione
* `npm run lint` — Esegue ESLint su tutto il progetto
