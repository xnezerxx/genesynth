# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `0.1.x` | ✅ Yes |

## Security Model

GeneSynth runs **100% client-side** in the browser with zero backend servers, zero telemetry, and zero third-party runtime dependencies:

- **URL Deserialization (`#genome=...`)**: All incoming shared genome payloads are decoded strictly via JSON parsing and validated against a bounded AST schema (`isValidNode`, max recursion depth 24, finite numeric checks, and clamped DSP ranges) before synthesis or rendering.
- **Audio Safety**: Offline synthesis applies DC offset blocking, edge anti-click fades, and soft-clipping normalization to keep output bounded within `[-1, 1]`.
- **Standalone JS Play Test**: Executes only code freshly compiled from a validated in-memory `Genome` AST by `compileToStandaloneJS`.

## Reporting a Vulnerability

If you discover a security vulnerability (such as XSS via crafted `#genome=...` URLs, prototype pollution, or denial-of-service in AST parsing), please **do not** open a public issue.

Instead, report it privately via GitHub Security Advisories at:
`https://github.com/xnezerxx/genesynth/security/advisories/new`

Please include steps to reproduce, the affected payload or AST, and expected vs. actual behavior. We aim to acknowledge reports within 48 hours and publish a fix promptly.
