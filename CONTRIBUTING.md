# Contributing to GeneSynth

Thank you for your interest in contributing to **GeneSynth**! Whether you want to design new starter archetypes, add novel DSP AST operators, refine the evolutionary algorithms, or improve the laboratory UI, we welcome your contributions.

## Development Setup

```bash
git clone https://github.com/xnezerxx/genesynth.git
cd genesynth
npm install
npm run dev
```

## Quality Gates

Before opening a pull request, please ensure every check passes cleanly with zero errors:

```bash
npm run typecheck   # Strict TypeScript compiler check
npm test            # Full Vitest test suite
npm run build       # Production Vite bundle verification
```

## Architecture Guidelines

- **Zero Runtime Dependencies**: Keep `src/core/` and `src/ui/` free of runtime npm packages so GeneSynth stays fast, auditable, and ultra-lightweight.
- **Browser + Node Portability**: Keep everything in `src/core/` pure TypeScript without `window`/`document` globals so tests and headless pipelines run identically anywhere.
- **Strict Lock Invariants**: Any new mutation or crossover operator in `src/core/genetics.ts` **must** preserve every `locked: true` node and its entire subtree verbatim. Add tests verifying preservation under 100 iterations.
- **Compiler Parity**: Any new AST node type added to `src/core/ast.ts` and `src/core/synth.ts` must also be implemented in `src/core/compiler.ts` (standalone JS compiler), `src/core/ast.ts` (`isValidNode`, `describeNode`, `cloneAst`, `astEquals`), and `src/ui/astInspector.ts`.

## Pull Request Process

1. Fork the repository and create a feature branch (`feat/my-operator` or `fix/filter-clamp`).
2. Write clear, focused commits and add unit tests in `tests/`.
3. Fill out the PR template and link any relevant issues.
4. Keep changes modular and strictly typed.
