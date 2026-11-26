# Changelog

All notable changes to **GeneSynth** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-11-26

### Added
- **Symbolic DSP AST Engine (`src/core/ast.ts`)**: 12 immutable expression-tree node types (`osc`, `noise`, `pitchSweep`, `fm`, `env`, `filter`, `mix`, `ringMod`, `wavefold`, `bitcrush`, `delay`, `lfoAmp`) plus deep clone, traversal, replacement, lock toggling, structural equality, and schema validation utilities.
- **Deterministic Offline DSP Synthesizer (`src/core/synth.ts`)**: Bit-exact PolyBLEP oscillators, Paul Kellet pink noise, DX-style phase modulation, swept RBJ biquad filters, Buchla sine wavefolding, bitcrushing, linearly interpolated delay lines, DC blocking, soft-clipping peak normalization, and radix-2 FFT log-spectrum analysis.
- **Evolutionary Genetics Engine (`src/core/genetics.ts`)**: Seeded `Mulberry32` PRNG (`src/core/rng.ts`), log-space parameter jitter, categorical flips, structural wrapping, parsimony-pressure pruning, sexual AST subtree crossover with numeric gene interpolation, and strict locked-subtree preservation.
- **6 Curated Starter Archetypes (`src/core/archetypes.ts`)**: *Sci-Fi Laser*, *Retro Coin*, *Sub Impact*, *Alien Pad*, *Cyber Glitch*, and *Crystal Chime*.
- **Exporters & Sharing (`src/core/wav.ts`, `src/core/compiler.ts`, `src/core/share.ts`)**: 16-bit PCM mono WAV binary encoder, tree-shaken AST-to-Standalone-JS compiler (`export function playSound(ctx)`), and compact URL-safe `#genome=...` serialization.
- **Bio-Cybernetic Dark Laboratory UI (`src/ui/`)**: 3×2 Breeding Arena with live Waveform + FFT Canvas visualizers and scanning playheads, interactive AST/DNA Inspector with inline sliders & **🔒 Lock Gene** toggles, interactive SVG Phylogenetic Lineage Tree with cross-generational parent selection, Code Export Modal with live compiled-JS Play Test, and keyboard shortcuts (`1–6`, `Space`, `R`, `Esc`).
- **Automated Test Suite & CI/CD**: 25 Vitest tests across 7 suites plus GitHub Actions CI and GitHub Pages deployment workflows.
