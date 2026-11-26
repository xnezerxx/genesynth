## Summary
Describe the change and link any related issue(s).

Closes #

## Type of Change
- [ ] Bug fix
- [ ] New DSP node / evolutionary operator
- [ ] UI / Visualizer enhancement
- [ ] Documentation / CI improvement

## Verification Checklist
- [ ] `npm run typecheck` passes with 0 errors
- [ ] `npm test` passes (all Vitest suites green)
- [ ] `npm run build` succeeds cleanly
- [ ] Locked-subtree preservation invariants remain intact (if touching `src/core/genetics.ts`)
- [ ] Standalone JS compiler parity verified (if touching `src/core/ast.ts` or `src/core/synth.ts`)
