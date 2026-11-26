<div align="center">

# 🧬 GeneSynth

**Evolutionary AST-Based Procedural Sound Breeder**

*Evolve symbolic DSP expression trees through interactive natural selection, freeze favorite DNA subtrees across generations, crossbreed ancestors across time, and export zero-dependency JavaScript or 16-bit WAV audio straight into your games.*

[![Live Demo](https://img.shields.io/badge/Live%20Demo-xnezerxx.github.io%2Fgenesynth-2ef2a4?style=for-the-badge&logo=githubpages&logoColor=070b10)](https://xnezerxx.github.io/genesynth/)
[![CI](https://img.shields.io/github/actions/workflow/status/xnezerxx/genesynth/ci.yml?branch=main&style=for-the-badge&label=CI)](https://github.com/xnezerxx/genesynth/actions/workflows/ci.yml)
[![Deploy Pages](https://img.shields.io/github/actions/workflow/status/xnezerxx/genesynth/pages.yml?branch=main&style=for-the-badge&label=Pages)](https://github.com/xnezerxx/genesynth/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-28d7ff?style=for-the-badge)](./LICENSE)
[![Zero Runtime Deps](https://img.shields.io/badge/Runtime%20Deps-0-ff4da6?style=for-the-badge)](#architecture)

</div>

---

## ✨ Why GeneSynth?

Traditional procedural sound generators (like sfxr/jsfxr) lock you into a **fixed hardwired synth graph** with 20 sliders. **GeneSynth** represents every sound as an **immutable symbolic DSP Abstract Syntax Tree (AST)** — and evolves the synthesis topology itself using genetic programming:

- **12 Composable Symbolic DSP Nodes:** `osc`, `noise`, `pitchSweep`, `fm`, `env`, `filter`, `mix`, `ringMod`, `wavefold`, `bitcrush`, `delay`, and `lfoAmp`.
- **Interactive Natural Selection (3×2 Breeding Arena):** Audition 6 live specimens via Web Audio API with high-DPI **Waveform + FFT Frequency Spectrum** visualizers and synchronized scanning playheads.
- **🔒 Lock Gene Subtree Freezing:** Click **Lock** on any node in the interactive AST Inspector to mathematically freeze that exact DSP subtree across all future mutations and crossovers.
- **🌳 Interactive Phylogenetic Lineage Tree:** Visualize your entire evolutionary history (`Gen 0 → Gen N`) as an interactive SVG tree — click *any* historical ancestor to audition, inspect, or crossbreed across generations.
- **⚡ AST-to-Standalone-JS Compiler:** Compiles any evolved sound into a clean, tree-shaken, **zero-dependency** ES module (`export function playSound(ctx)`) with a live **Play Test** button right inside the export modal.
- **🎧 Pure 16-Bit PCM WAV & `#genome=...` Share Links:** Download studio-clean `.wav` files or copy compact URL-safe links encoding the exact DSP tree and locked genes.

---

## 🔬 Architecture & Evolutionary Pipeline

```mermaid
flowchart LR
  A["6 Starter Archetypes / Wild Pool"] --> B["3x2 Breeding Arena (Web Audio + FFT Canvas)"]
  B --> C{"Parent Selection"}
  C -->|"1 Parent"| D["Asexual AST Mutation (Jitter / Wrap / Prune)"]
  C -->|"2 Parents"| E["Sexual AST Crossover (Subtree Swap + Gene Lerp)"]
  D --> F["Lock Guard (Strict Frozen Subtree Preservation)"]
  E --> F
  F --> G["Next Generation + Phylogenetic Tree"]
  G --> B
  B --> H["Deterministic Offline DSP Synth (Float32Array)"]
  H --> I["16-bit PCM WAV Encoder"]
  G --> J["AST-to-Standalone-JS Compiler (export playSound)"]
  G --> K["Compact URL Serializer (#genome=...)"]
```

---

## 🧬 Symbolic DSP Genome Example

Every sound creature is a pure serializable AST. Here is the **Sci-Fi Laser** (`Vex-1L`) archetype tree:

```text
DELAY 58ms fb=34% wet=26%
 └─ ENV A:4ms D:210ms S:14% R:160ms
     └─ FILTER lowpass 6.40kHz→380Hz Q=3.4
         └─ SWEEP 4.40×→0.24× c=0.44
             └─ FM idx=2.40 [🔒 LOCKED]
                 ├─ CAR: OSC saw 360Hz
                 └─ MOD: OSC sine 180Hz (+4¢)
```

When `FM idx=2.40` is locked (`locked: true`), GeneSynth's genetic engine may mutate the outer delay, filter sweep, envelope, or wrap new wavefolders around it — while **guaranteeing** the locked FM core stays bit-for-bit intact across 100+ generations.

---

## 📦 Exported Zero-Dependency JS Output

Clicking **`JS`** on any specimen compiles its exact AST into a self-contained ES module (dead-code-eliminated to include only the DSP primitives used by that genome):

```js
// Drop directly into any HTML5 game or web app — zero dependencies!
import { playSound } from './vex-1l-gen0.js';

window.addEventListener('pointerdown', () => {
  playSound(); // Creates/resumes AudioContext and fires the procedural sound
});
```

You can also pass your game's existing `AudioContext` (`playSound(myAudioCtx)`) or pre-render the `Float32Array` buffer via `renderSamples(44100)`.

---

## 🎛️ Feature Matrix

| Capability | Description |
| --- | --- |
| **DSP Node Vocabulary** | `osc` (PolyBLEP `sine`/`saw`/`square`/`tri`), `noise` (`white`/`pink`), `pitchSweep`, `fm` (phase-stable DX-style PM), `env` (click-free ADSR), `filter` (swept RBJ biquad LP/HP/BP), `mix` (equal-power), `ringMod`, `wavefold` (Buchla sine fold), `bitcrush`, `delay` (interpolated ring buffer), `lfoAmp` |
| **Starter Archetypes** | *Sci-Fi Laser*, *Retro Coin*, *Sub Impact*, *Alien Pad*, *Cyber Glitch*, *Crystal Chime* |
| **Offline DSP Engine** | Deterministic sample-accurate TypeScript synth + DC blocker + soft-clipping normalizer (identical in Browser & Node.js) |
| **Evolutionary Engine** | Seeded `Mulberry32` PRNG, log-space frequency jitter, categorical flips, subtree wrapping, parsimony-pressure pruning, AST subtree crossover, numeric gene interpolation |
| **AST DNA Inspector** | Live visual tree with color-coded DSP families, inline log/linear sliders, waveform/mode pills, and per-node **🔒 Lock Gene** toggles |
| **Phylogenetic Lineage** | Interactive SVG graph across all generations with curved parent→child edges and cross-generational parent selection |
| **Export & Sharing** | Standalone zero-dep JS compiler + live Play Test, 16-bit mono PCM `.wav` encoder, URL-safe `#genome=...` share links |

---

## ⌨️ Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `1` – `6` | Audition specimen 1–6 in the breeding arena |
| `Space` | Evolve next generation from selected parent(s) |
| `R` | Spawn a fresh pool of 6 wild procedural specimens |
| `Esc` | Close the Code Export modal |

---

## 🚀 Quick Start

```bash
# Clone the repository
git clone https://github.com/xnezerxx/genesynth.git
cd genesynth

# Install dependencies (dev tooling only — 0 runtime deps)
npm install

# Launch local studio dev server
npm run dev
```

### Verification Commands

```bash
npm run typecheck   # Strict TypeScript checking (tsc --noEmit)
npm test            # Run full Vitest suite (DSP, genetics, lock invariants, WAV, JS compiler, URL share)
npm run build       # Production Vite bundle into dist/
```

---

## 💻 Programmatic Core API

The pure TypeScript engine (`src/core/`) has **zero browser dependencies** and runs identically in Node.js:

```ts
import {
  SeededRNG,
  createStarterArchetypes,
  toggleLock,
  breedGeneration,
  renderGenome,
  encodeWav,
  compileToStandaloneJS,
} from './src/core/index.ts';

const rng = new SeededRNG(42);
const [laser, , , , , chime] = createStarterArchetypes();

// Freeze the Laser's FM core before crossbreeding with Crystal Chime
const lockedLaser = { ...laser, root: toggleLock(laser.root, 'las_fm') };
const gen1 = breedGeneration([lockedLaser, chime], 6, 1, { rate: 0.5, complexity: 0.6 }, rng);

// Render deterministic Float32Array samples & encode 16-bit PCM WAV
const samples = renderGenome(gen1[0], 44100);
const wavBytes = encodeWav(samples, 44100);

// Compile to zero-dependency standalone JavaScript
const standaloneJs = compileToStandaloneJS(gen1[0]);
```

---

## 🗺️ Roadmap

- [ ] Stereo spatialization & binaural panner AST nodes (`pan`, `chorus`, `reverb`)
- [ ] Batch `.wav` sprite-sheet / sound-pack ZIP export for game jams
- [ ] Automated fitness scoring & headless evolution CLI (target spectral centroid / percussiveness)
- [ ] MIDI / WebMIDI auditioning across chromatic pitch scales
- [ ] AudioWorklet real-time continuous parameter morphing mode

---

## 🤝 Contributing & License

Contributions, bug reports, and custom starter archetypes are warmly welcome! Please see [CONTRIBUTING.md](./CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).

Released under the [MIT License](./LICENSE) — Copyright © 2026 [xnezerxx](https://github.com/xnezerxx).
