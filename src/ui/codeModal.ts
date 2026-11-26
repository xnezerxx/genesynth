/**
 * Standalone JavaScript Code Export Modal with lightweight syntax highlighting,
 * live Play Test execution of the compiled JS snippet, Copy, .js & .wav downloads.
 */

import { astSize, compileToStandaloneJS, type Genome } from '../core/index.ts';

export interface CodeModalCallbacks {
  onPlayCompiled: (code: string) => void;
  onDownloadWav: (genome: Genome) => void;
  onDownloadJs: (genome: Genome, code: string) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Lightweight zero-dependency JS syntax highlighter using safe single-pass tokenization.
 */
function highlightJS(source: string): string {
  const tokenRegex =
    /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\])*'|\b(?:export|function|const|let|return|if|else|for|new|null|true|false|typeof)\b|\b(?:Math|Float32Array|Number|globalThis)\b|\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b)/g;

  let out = '';
  let lastIndex = 0;

  for (const match of source.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      out += escapeHtml(source.slice(lastIndex, idx));
    }
    const tok = match[0];
    let cls = 'tok-num';
    if (tok.startsWith('/*') || tok.startsWith('//')) {
      cls = 'tok-comment';
    } else if (tok.startsWith("'")) {
      cls = 'tok-str';
    } else if (/^(?:Math|Float32Array|Number|globalThis)$/.test(tok)) {
      cls = 'tok-builtin';
    } else if (/^[a-z]/.test(tok)) {
      cls = 'tok-kw';
    }
    out += `<span class="${cls}">${escapeHtml(tok)}</span>`;
    lastIndex = idx + tok.length;
  }

  if (lastIndex < source.length) {
    out += escapeHtml(source.slice(lastIndex));
  }
  return out;
}

export class CodeModalView {
  private root: HTMLElement;
  private callbacks: CodeModalCallbacks;
  private isOpen = false;

  constructor(callbacks: CodeModalCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop hidden';
    this.root.addEventListener('click', (ev) => {
      if (ev.target === this.root) this.close();
    });
    document.body.append(this.root);
  }

  open(genome: Genome): void {
    const code = compileToStandaloneJS(genome);
    const lineCount = code.split('\n').length;
    const kb = (new TextEncoder().encode(code).length / 1024).toFixed(1);

    this.root.innerHTML = '';

    const dialog = document.createElement('div');
    dialog.className = 'modal-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', `Export JS Code for ${genome.name}`);

    // Header
    const header = document.createElement('div');
    header.className = 'modal-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'modal-title-wrap';
    const title = document.createElement('h3');
    title.className = 'modal-title';
    title.textContent = `Standalone JS Export — ${genome.name}`;
    const sub = document.createElement('div');
    sub.className = 'modal-subtitle';
    sub.textContent = `Gen ${genome.generation} · ${astSize(genome.root)} AST nodes · ${lineCount} lines (${kb} KB) · Zero dependencies`;
    titleWrap.append(title, sub);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-sm btn-ghost modal-close';
    closeBtn.textContent = '✕';
    closeBtn.title = 'Close (Esc)';
    closeBtn.addEventListener('click', () => this.close());

    header.append(titleWrap, closeBtn);

    // Toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'modal-toolbar';

    const testBtn = document.createElement('button');
    testBtn.type = 'button';
    testBtn.className = 'btn btn-emerald';
    testBtn.textContent = '▶ Play Test (Compiled JS)';
    testBtn.addEventListener('click', () => {
      this.callbacks.onPlayCompiled(code);
      testBtn.textContent = '▶ Playing Compiled JS...';
      setTimeout(() => {
        testBtn.textContent = '▶ Play Test (Compiled JS)';
      }, Math.max(450, Math.round(genome.duration * 1000)));
    });

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-cyan';
    copyBtn.textContent = 'Copy JS';
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code);
        copyBtn.textContent = '✓ Copied!';
      } catch {
        const ta = document.createElement('textarea');
        ta.value = code;
        document.body.append(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        copyBtn.textContent = '✓ Copied!';
      }
      setTimeout(() => {
        copyBtn.textContent = 'Copy JS';
      }, 1800);
    });

    const dlJsBtn = document.createElement('button');
    dlJsBtn.type = 'button';
    dlJsBtn.className = 'btn btn-ghost';
    dlJsBtn.textContent = '↓ Download .js';
    dlJsBtn.addEventListener('click', () => this.callbacks.onDownloadJs(genome, code));

    const dlWavBtn = document.createElement('button');
    dlWavBtn.type = 'button';
    dlWavBtn.className = 'btn btn-ghost';
    dlWavBtn.textContent = '↓ Download .wav';
    dlWavBtn.addEventListener('click', () => this.callbacks.onDownloadWav(genome));

    toolbar.append(testBtn, copyBtn, dlJsBtn, dlWavBtn);

    // Code area
    const pre = document.createElement('pre');
    pre.className = 'modal-code';
    const codeEl = document.createElement('code');
    codeEl.innerHTML = highlightJS(code);
    pre.append(codeEl);

    // Usage hint footer
    const footer = document.createElement('div');
    footer.className = 'modal-footer';
    footer.innerHTML =
      'Usage: <code>import { playSound } from \'./sound.js\'; button.onclick = () => playSound();</code>';

    dialog.append(header, toolbar, pre, footer);
    this.root.append(dialog);
    this.root.classList.remove('hidden');
    this.isOpen = true;
  }

  close(): void {
    this.root.classList.add('hidden');
    this.isOpen = false;
  }

  get opened(): boolean {
    return this.isOpen;
  }
}
