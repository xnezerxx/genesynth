/**
 * GeneSynth Laboratory UI Orchestrator.
 * Connects the symbolic DSP evolutionary engine, Web Audio playback,
 * 6-specimen breeding arena, AST DNA inspector, phylogenetic lineage tree,
 * code export modal, shareable `#genome=...` URLs, and keyboard shortcuts.
 */

import {
  ARCHETYPES,
  astDepth,
  astSize,
  breedGeneration,
  collectNodes,
  computeSpectrum,
  createArchetypeByKey,
  createStarterArchetypes,
  decodeGenomeUrl,
  encodeGenomeUrl,
  renderGenome,
  SeededRNG,
  type Genome,
} from '../core/index.ts';
import { AstInspectorView } from './astInspector.ts';
import { AudioEngine, downloadJsFile, downloadWavFile } from './audio.ts';
import { CodeModalView } from './codeModal.ts';
import { LineageTreeView } from './lineageTree.ts';
import { drawSpecimenCanvas } from './visualizer.ts';

interface RenderedAudio {
  samples: Float32Array;
  spectrum: Float32Array;
}

const SAMPLE_RATE = 44100;
const ARENA_SIZE = 6;

export class GeneSynthApp {
  private root: HTMLElement;
  private audio = new AudioEngine();
  private rng = new SeededRNG((Date.now() ^ 0x5bf03635) >>> 0);

  private history = new Map<string, Genome>();
  private generations: string[][] = [];
  private currentGeneration = 0;
  private arenaIds: string[] = [];
  private selectedParentIds: string[] = [];
  private inspectedId = '';

  private mutationRate = 0.45;
  private complexity = 0.55;
  private durationOverride: number | null = null;
  private activeArchetypeKey: string | null = 'all';

  private renderCache = new Map<string, RenderedAudio>();
  private cardCanvases = new Map<string, HTMLCanvasElement>();
  private cardElements = new Map<string, HTMLElement>();
  private playingProgress = new Map<string, number>();

  private arenaContainer!: HTMLElement;
  private arenaStatusEl!: HTMLElement;
  private genBadgeEl!: HTMLElement;
  private evolveBtnEl!: HTMLButtonElement;
  private archetypeBarEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private toastTimer = 0;

  private inspectorView!: AstInspectorView;
  private lineageView!: LineageTreeView;
  private codeModal!: CodeModalView;

  constructor(root: HTMLElement) {
    this.root = root;
    this.buildShell();
    this.setupGlobalListeners();

    const loadedFromHash = this.tryLoadFromHash();
    if (!loadedFromHash) {
      this.seedAllArchetypes(false);
    }
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <div class="lab-shell">
        <header class="topbar">
          <div class="topbar-row topbar-primary">
            <div class="brand">
              <div class="brand-logo" aria-hidden="true">
                <svg viewBox="0 0 36 36" width="32" height="32" fill="none">
                  <rect width="36" height="36" rx="8" fill="#09131c" stroke="#2ef2a4" stroke-opacity="0.4" stroke-width="1.4"/>
                  <path d="M7 11C13 11 13 25 18 25C23 25 23 11 29 11" stroke="#2ef2a4" stroke-width="2.2" stroke-linecap="round"/>
                  <path d="M7 25C13 25 13 11 18 11C23 11 23 25 29 25" stroke="#28d7ff" stroke-width="2.2" stroke-linecap="round"/>
                  <line x1="12.5" y1="13.5" x2="12.5" y2="22.5" stroke="#ff4da6" stroke-width="1.6" stroke-linecap="round"/>
                  <line x1="23.5" y1="13.5" x2="23.5" y2="22.5" stroke="#ff4da6" stroke-width="1.6" stroke-linecap="round"/>
                </svg>
              </div>
              <div class="brand-text">
                <div class="brand-title-line">
                  <h1 class="brand-title">GENESYNTH</h1>
                  <span id="gen-badge" class="badge badge-emerald">GEN 00</span>
                </div>
                <p class="brand-sub">Evolutionary AST-Based Procedural Sound Breeder</p>
              </div>
            </div>

            <div class="lab-controls">
              <label class="control-group" title="Controls parameter jitter, operator flips, and structural mutations">
                <div class="control-head">
                  <span class="control-label">MUTATION</span>
                  <span id="mut-val" class="control-val">45%</span>
                </div>
                <input id="mut-slider" class="lab-slider" type="range" min="5" max="100" step="1" value="45" />
              </label>

              <label class="control-group" title="Controls target DSP expression tree depth and node budget">
                <div class="control-head">
                  <span class="control-label">COMPLEXITY</span>
                  <span id="comp-val" class="control-val">55%</span>
                </div>
                <input id="comp-slider" class="lab-slider" type="range" min="10" max="100" step="1" value="55" />
              </label>

              <label class="control-group control-select-group" title="Override duration for newly evolved specimens">
                <div class="control-head">
                  <span class="control-label">DURATION</span>
                </div>
                <select id="dur-select" class="lab-select">
                  <option value="auto" selected>Auto (Inherit)</option>
                  <option value="0.35">0.35s · Short SFX</option>
                  <option value="0.65">0.65s · Crisp FX</option>
                  <option value="1.1">1.10s · Impact / Bell</option>
                  <option value="1.8">1.80s · Pad / Texture</option>
                </select>
              </label>
            </div>

            <div class="topbar-actions">
              <button id="evolve-btn" type="button" class="btn btn-primary btn-evolve">
                <span class="evolve-label">⚡ Evolve Generation</span>
                <kbd class="keycap">Space</kbd>
              </button>
              <button id="wild-btn" type="button" class="btn btn-ghost" title="Generate 6 completely new wild procedural specimens (R)">
                🎲 Wild Pool
              </button>
              <button id="share-btn" type="button" class="btn btn-cyan" title="Copy shareable #genome=... URL for the inspected specimen">
                🔗 Share URL
              </button>
            </div>
          </div>

          <div class="topbar-row topbar-archetypes">
            <span class="arch-label">SEED ARCHETYPES</span>
            <div id="archetype-pills" class="archetype-pills"></div>
            <div class="shortcut-hints" aria-label="Keyboard shortcuts">
              <span><kbd>1</kbd>–<kbd>6</kbd> Play</span>
              <span><kbd>Space</kbd> Evolve</span>
              <span><kbd>R</kbd> Wild</span>
            </div>
          </div>
        </header>

        <main class="workspace">
          <section class="arena-panel" aria-label="Breeding Arena">
            <div class="panel-bar">
              <div class="panel-bar-left">
                <h2 class="panel-heading">BREEDING ARENA</h2>
                <span id="arena-status" class="arena-status"></span>
              </div>
              <button id="clear-parents-btn" type="button" class="btn-link">Clear Parents</button>
            </div>
            <div id="arena-grid" class="arena-grid"></div>
          </section>

          <aside class="inspector-panel" aria-label="AST DNA Inspector">
            <div id="ast-inspector" class="inspector-inner"></div>
          </aside>
        </main>

        <section class="lineage-panel" aria-label="Phylogenetic Lineage Tree">
          <div id="lineage-tree" class="lineage-inner"></div>
        </section>

        <div id="toast" class="toast hidden" role="status" aria-live="polite"></div>
      </div>
    `;

    this.arenaContainer = this.root.querySelector('#arena-grid') as HTMLElement;
    this.arenaStatusEl = this.root.querySelector('#arena-status') as HTMLElement;
    this.genBadgeEl = this.root.querySelector('#gen-badge') as HTMLElement;
    this.evolveBtnEl = this.root.querySelector('#evolve-btn') as HTMLButtonElement;
    this.archetypeBarEl = this.root.querySelector('#archetype-pills') as HTMLElement;
    this.toastEl = this.root.querySelector('#toast') as HTMLElement;

    // Bind top bar controls
    const mutSlider = this.root.querySelector('#mut-slider') as HTMLInputElement;
    const mutVal = this.root.querySelector('#mut-val') as HTMLElement;
    mutSlider.addEventListener('input', () => {
      this.mutationRate = Number(mutSlider.value) / 100;
      mutVal.textContent = `${mutSlider.value}%`;
    });

    const compSlider = this.root.querySelector('#comp-slider') as HTMLInputElement;
    const compVal = this.root.querySelector('#comp-val') as HTMLElement;
    compSlider.addEventListener('input', () => {
      this.complexity = Number(compSlider.value) / 100;
      compVal.textContent = `${compSlider.value}%`;
    });

    const durSelect = this.root.querySelector('#dur-select') as HTMLSelectElement;
    durSelect.addEventListener('change', () => {
      this.durationOverride = durSelect.value === 'auto' ? null : Number(durSelect.value);
    });

    this.evolveBtnEl.addEventListener('click', () => this.evolveNextGeneration());
    (this.root.querySelector('#wild-btn') as HTMLButtonElement).addEventListener('click', () =>
      this.spawnWildPool(),
    );
    (this.root.querySelector('#share-btn') as HTMLButtonElement).addEventListener('click', () =>
      void this.shareInspectedGenome(),
    );
    (this.root.querySelector('#clear-parents-btn') as HTMLButtonElement).addEventListener(
      'click',
      () => {
        this.selectedParentIds = [];
        this.renderAll();
      },
    );

    this.buildArchetypePills();

    // Initialize modular sub-views
    const inspectorContainer = this.root.querySelector('#ast-inspector') as HTMLElement;
    this.inspectorView = new AstInspectorView(inspectorContainer, {
      onGenomeChange: (updated, shouldAudition, shouldRerenderTree) => {
        this.history.set(updated.id, updated);
        this.renderCache.delete(updated.id);
        this.redrawCard(updated.id);
        if (shouldRerenderTree) {
          this.renderInspector();
          this.renderLineage();
          this.updateCardMetadata(updated.id);
        } else {
          this.updateCardMetadata(updated.id);
        }
        if (shouldAudition) {
          this.playGenome(updated.id);
        }
      },
      onPlay: (g) => this.playGenome(g.id),
      onOpenCode: (g) => this.codeModal.open(g),
      onDownloadWav: (g) => this.downloadWav(g.id),
      onToggleParent: (id) => this.toggleParent(id),
    });

    const lineageContainer = this.root.querySelector('#lineage-tree') as HTMLElement;
    this.lineageView = new LineageTreeView(lineageContainer, {
      onSelectAncestor: (id) => {
        this.inspectedId = id;
        this.renderInspector();
        this.renderLineage();
        this.updateArenaSelectionStyles();
        this.playGenome(id);
      },
      onToggleParent: (id) => this.toggleParent(id),
      onOpenCode: (id) => {
        const g = this.history.get(id);
        if (g) this.codeModal.open(g);
      },
      onDownloadWav: (id) => this.downloadWav(id),
    });

    this.codeModal = new CodeModalView({
      onPlayCompiled: (code) => {
        try {
          this.audio.playCompiledJS(code);
        } catch (err) {
          this.showToast(`Execution error: ${String(err)}`);
        }
      },
      onDownloadWav: (g) => this.downloadWav(g.id),
      onDownloadJs: (g, code) => downloadJsFile(g, code),
    });
  }

  private buildArchetypePills(): void {
    this.archetypeBarEl.innerHTML = '';

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = `arch-pill ${this.activeArchetypeKey === 'all' ? 'active' : ''}`;
    allBtn.dataset.key = 'all';
    allBtn.textContent = '✦ All 6 Starter Archetypes';
    allBtn.addEventListener('click', () => this.seedAllArchetypes(true));
    this.archetypeBarEl.append(allBtn);

    for (const arch of ARCHETYPES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `arch-pill ${this.activeArchetypeKey === arch.key ? 'active' : ''}`;
      btn.dataset.key = arch.key;
      btn.title = `${arch.description} — Click to seed arena with this archetype + 5 mutants`;
      btn.innerHTML = `<span class="arch-tag">${arch.tag}</span> ${arch.label}`;
      btn.addEventListener('click', () => this.seedSingleArchetype(arch.key));
      this.archetypeBarEl.append(btn);
    }
  }

  private updateArchetypePillHighlight(): void {
    this.archetypeBarEl.querySelectorAll<HTMLButtonElement>('.arch-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.key === this.activeArchetypeKey);
    });
  }

  private setupGlobalListeners(): void {
    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && this.codeModal.opened) {
        this.codeModal.close();
        return;
      }
      if (this.codeModal.opened) return;

      const target = ev.target as HTMLElement | null;
      const tag = target?.tagName ?? '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target?.isContentEditable) {
        return;
      }

      if (ev.key >= '1' && ev.key <= '6') {
        const idx = Number(ev.key) - 1;
        const id = this.arenaIds[idx];
        if (id) {
          ev.preventDefault();
          this.playGenome(id);
        }
        return;
      }

      if (ev.code === 'Space') {
        ev.preventDefault();
        this.evolveNextGeneration();
        return;
      }

      if (ev.key.toLowerCase() === 'r' && !ev.ctrlKey && !ev.metaKey) {
        ev.preventDefault();
        this.spawnWildPool();
      }
    });

    window.addEventListener('resize', () => {
      for (const id of this.arenaIds) {
        this.redrawCard(id);
      }
    });

    window.addEventListener('hashchange', () => {
      this.tryLoadFromHash();
    });
  }

  private tryLoadFromHash(): boolean {
    if (!window.location.hash || !window.location.hash.includes('genome=')) {
      return false;
    }
    const decoded = decodeGenomeUrl(window.location.hash);
    if (!decoded) {
      this.showToast('Invalid #genome share URL — booted default starter lab');
      return false;
    }

    this.resetLabState();
    this.activeArchetypeKey = null;
    this.updateArchetypePillHighlight();

    // Place shared creature in slot 0 and generate 5 mutant siblings around it
    const variants = breedGeneration(
      [decoded],
      ARENA_SIZE - 1,
      decoded.generation + 1,
      { rate: 0.35, complexity: this.complexity },
      this.rng,
    );
    this.history.set(decoded.id, decoded);
    this.generations.push([decoded.id]);
    this.registerGeneration(variants, decoded.generation + 1);
    this.arenaIds = [decoded.id, ...variants.map((v) => v.id)];
    this.selectedParentIds = [decoded.id];
    this.inspectedId = decoded.id;
    this.renderAll();
    this.showToast(`Loaded shared specimen: ${decoded.name}`);
    return true;
  }

  private resetLabState(): void {
    this.audio.stopAll();
    this.history.clear();
    this.generations = [];
    this.renderCache.clear();
    this.playingProgress.clear();
    this.currentGeneration = 0;
    this.selectedParentIds = [];
  }

  private registerGeneration(specimens: Genome[], genNumber: number): void {
    const ids: string[] = [];
    for (const g of specimens) {
      this.history.set(g.id, g);
      ids.push(g.id);
    }
    this.generations.push(ids);
    this.arenaIds = ids;
    this.currentGeneration = genNumber;
  }

  private seedAllArchetypes(announce: boolean): void {
    this.resetLabState();
    this.activeArchetypeKey = 'all';
    this.updateArchetypePillHighlight();

    const starters = createStarterArchetypes();
    this.registerGeneration(starters, 0);
    this.inspectedId = starters[0].id;
    this.selectedParentIds = [starters[0].id];
    this.renderAll();

    if (announce) {
      this.showToast('Seeded Gen 0 with all 6 starter archetypes');
    }
  }

  private seedSingleArchetype(key: string): void {
    this.resetLabState();
    this.activeArchetypeKey = key;
    this.updateArchetypePillHighlight();

    const anchor = createArchetypeByKey(key);
    const siblings = breedGeneration(
      [anchor],
      ARENA_SIZE - 1,
      1,
      {
        rate: this.mutationRate,
        complexity: this.complexity,
        ...(this.durationOverride !== null ? { duration: this.durationOverride } : {}),
      },
      this.rng,
    );
    this.history.set(anchor.id, anchor);
    this.generations.push([anchor.id]);
    this.registerGeneration(siblings, 1);

    // Put the pure archetype first + 5 fresh mutations right in the 6-slot arena
    this.arenaIds = [anchor.id, ...siblings.slice(0, ARENA_SIZE - 1).map((s) => s.id)];
    this.inspectedId = anchor.id;
    this.selectedParentIds = [anchor.id];
    this.renderAll();
    this.playGenome(anchor.id);
    this.showToast(`Seeded ${anchor.archetype ?? anchor.name} + 5 fresh mutations`);
  }

  private spawnWildPool(): void {
    this.activeArchetypeKey = null;
    this.updateArchetypePillHighlight();

    const nextGen = this.generations.length;
    const wilds = breedGeneration(
      [],
      ARENA_SIZE,
      nextGen,
      {
        rate: this.mutationRate,
        complexity: this.complexity,
        ...(this.durationOverride !== null ? { duration: this.durationOverride } : {}),
      },
      this.rng,
    );
    this.registerGeneration(wilds, nextGen);
    this.selectedParentIds = [wilds[0].id];
    this.inspectedId = wilds[0].id;
    this.renderAll();
    this.playGenome(wilds[0].id);
    this.showToast(`Generated 6 wild procedural specimens (Gen ${nextGen})`);
  }

  private evolveNextGeneration(): void {
    const parents: Genome[] = this.selectedParentIds
      .map((id) => this.history.get(id))
      .filter((g): g is Genome => Boolean(g));

    if (parents.length === 0) {
      const fallback = this.history.get(this.inspectedId) ?? this.history.get(this.arenaIds[0]);
      if (fallback) {
        parents.push(fallback);
        this.selectedParentIds = [fallback.id];
      }
    }

    const nextGen = this.generations.length;
    const children = breedGeneration(
      parents,
      ARENA_SIZE,
      nextGen,
      {
        rate: this.mutationRate,
        complexity: this.complexity,
        ...(this.durationOverride !== null ? { duration: this.durationOverride } : {}),
      },
      this.rng,
    );

    this.activeArchetypeKey = null;
    this.updateArchetypePillHighlight();
    this.registerGeneration(children, nextGen);
    this.inspectedId = children[0].id;
    // Keep cross-generational parent selection clear so user chooses the best offspring next
    this.selectedParentIds = [children[0].id];
    this.renderAll();
    this.playGenome(children[0].id);

    const modeLabel =
      parents.length >= 2
        ? `Crossbred ${parents[0].name} × ${parents[1].name}`
        : parents.length === 1
          ? `Mutated ${parents[0].name}`
          : 'Wild pool';
    this.showToast(`Gen ${nextGen} born — ${modeLabel}`);
  }

  private toggleParent(id: string): void {
    const idx = this.selectedParentIds.indexOf(id);
    if (idx !== -1) {
      this.selectedParentIds.splice(idx, 1);
    } else if (this.selectedParentIds.length < 2) {
      this.selectedParentIds.push(id);
    } else {
      // Shift so newest pick becomes Parent B, previous Parent B becomes Parent A
      this.selectedParentIds = [this.selectedParentIds[1], id];
    }
    this.updateArenaSelectionStyles();
    this.updateStatusAndButtons();
    this.renderInspector();
    this.renderLineage();
  }

  private getRenderedAudio(id: string): RenderedAudio | null {
    const cached = this.renderCache.get(id);
    if (cached) return cached;
    const genome = this.history.get(id);
    if (!genome) return null;
    const samples = renderGenome(genome, SAMPLE_RATE);
    const spectrum = computeSpectrum(samples, 44);
    const entry = { samples, spectrum };
    this.renderCache.set(id, entry);
    return entry;
  }

  private playGenome(id: string): void {
    const rendered = this.getRenderedAudio(id);
    if (!rendered) return;

    this.audio.playSamples(
      rendered.samples,
      SAMPLE_RATE,
      id,
      (progress) => {
        this.playingProgress.set(id, progress);
        this.redrawCard(id);
      },
      () => {
        this.playingProgress.delete(id);
        this.cardElements.get(id)?.classList.remove('is-playing');
        this.redrawCard(id);
      },
    );

    this.cardElements.get(id)?.classList.add('is-playing');
  }

  private downloadWav(id: string): void {
    const genome = this.history.get(id);
    const rendered = this.getRenderedAudio(id);
    if (!genome || !rendered) return;
    downloadWavFile(genome, rendered.samples, SAMPLE_RATE);
    this.showToast(`Exported ${genome.name} (16-bit PCM WAV)`);
  }

  private async shareInspectedGenome(): Promise<void> {
    const genome = this.history.get(this.inspectedId);
    if (!genome) return;

    const fullUrl = encodeGenomeUrl(genome, window.location.href);
    const hashOnly = encodeGenomeUrl(genome);
    try {
      window.history.replaceState(null, '', hashOnly);
    } catch {
      // Ignore history API restrictions in sandboxed iframes
    }

    try {
      await navigator.clipboard.writeText(fullUrl);
      this.showToast(`Copied share URL for ${genome.name} to clipboard`);
    } catch {
      this.showToast(`Updated URL hash for ${genome.name} — copy from address bar`);
    }
  }

  private showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, 2800);
  }

  private renderAll(): void {
    this.updateStatusAndButtons();
    this.renderArena();
    this.renderInspector();
    this.renderLineage();
  }

  private updateStatusAndButtons(): void {
    this.genBadgeEl.textContent = `GEN ${String(this.currentGeneration).padStart(2, '0')}`;

    const parents = this.selectedParentIds
      .map((id) => this.history.get(id))
      .filter((g): g is Genome => Boolean(g));

    const labelEl = this.evolveBtnEl.querySelector('.evolve-label') as HTMLElement;
    this.arenaStatusEl.replaceChildren();
    const dot = document.createElement('span');
    if (parents.length >= 2) {
      dot.className = 'status-dot dot-magenta';
      const strongA = document.createElement('strong');
      strongA.textContent = parents[0].name;
      const strongB = document.createElement('strong');
      strongB.textContent = parents[1].name;
      this.arenaStatusEl.append(
        dot,
        document.createTextNode(' Sexual AST Crossover: '),
        strongA,
        document.createTextNode(' × '),
        strongB,
      );
      labelEl.textContent = '⚡ Crossbreed (A × B)';
    } else if (parents.length === 1) {
      dot.className = 'status-dot dot-emerald';
      const strongA = document.createElement('strong');
      strongA.textContent = parents[0].name;
      this.arenaStatusEl.append(
        dot,
        document.createTextNode(' Asexual Mutation: '),
        strongA,
        document.createTextNode(' (select a 2nd ♥ for crossover)'),
      );
      labelEl.textContent = `⚡ Evolve ${parents[0].name}`;
    } else {
      const focus = this.history.get(this.inspectedId);
      dot.className = 'status-dot dot-cyan';
      this.arenaStatusEl.append(
        dot,
        document.createTextNode(' Select 1 ♥ to mutate or 2 ♥ to crossbreed'),
      );
      labelEl.textContent = focus ? `⚡ Evolve ${focus.name}` : '⚡ Evolve Generation';
    }
  }

  private getAccentFor(id: string): 'emerald' | 'magenta' | 'cyan' {
    const pIdx = this.selectedParentIds.indexOf(id);
    if (pIdx === 1) return 'magenta';
    if (pIdx === 0) return 'emerald';
    if (id === this.inspectedId) return 'cyan';
    return 'emerald';
  }

  private renderArena(): void {
    this.arenaContainer.innerHTML = '';
    this.cardCanvases.clear();
    this.cardElements.clear();

    this.arenaIds.forEach((id, idx) => {
      const genome = this.history.get(id);
      if (!genome) return;

      const card = document.createElement('article');
      card.className = 'specimen-card';
      card.dataset.id = id;

      // Top Header
      const head = document.createElement('div');
      head.className = 'card-head';

      const leftHead = document.createElement('div');
      leftHead.className = 'card-title-block';

      const keyBadge = document.createElement('kbd');
      keyBadge.className = 'card-keycap';
      keyBadge.textContent = String(idx + 1);

      const name = document.createElement('h3');
      name.className = 'card-name';
      name.textContent = genome.name;

      const roleTag = document.createElement('span');
      roleTag.className = 'card-role-tag';
      roleTag.dataset.roleTag = 'true';

      leftHead.append(keyBadge, name, roleTag);

      const lineageBadge = document.createElement('span');
      lineageBadge.className = 'card-lineage';
      if (genome.archetype) {
        lineageBadge.textContent = genome.archetype;
      } else if (genome.parentIds.length >= 2) {
        const pA = this.history.get(genome.parentIds[0])?.name ?? '?';
        const pB = this.history.get(genome.parentIds[1])?.name ?? '?';
        lineageBadge.textContent = `${pA} × ${pB}`;
      } else if (genome.parentIds.length === 1) {
        const pA = this.history.get(genome.parentIds[0])?.name ?? '?';
        lineageBadge.textContent = `↳ ${pA}`;
      } else {
        lineageBadge.textContent = 'Wild Strain';
      }

      head.append(leftHead, lineageBadge);

      // Interactive Waveform + Spectrum Canvas Stage
      const stage = document.createElement('div');
      stage.className = 'card-stage';
      stage.title = `Click to audition ${genome.name} (Key ${idx + 1})`;

      const canvas = document.createElement('canvas');
      canvas.className = 'specimen-canvas';
      const playOverlay = document.createElement('span');
      playOverlay.className = 'canvas-play-hint';
      playOverlay.textContent = '▶';
      stage.append(canvas, playOverlay);

      stage.addEventListener('click', () => {
        this.inspectedId = id;
        this.renderInspector();
        this.renderLineage();
        this.updateArenaSelectionStyles();
        this.playGenome(id);
      });

      // Telemetry strip
      const telemetry = document.createElement('div');
      telemetry.className = 'card-telemetry';
      telemetry.dataset.telemetry = 'true';

      // Action buttons
      const actions = document.createElement('div');
      actions.className = 'card-actions';

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'btn btn-xs btn-emerald';
      playBtn.textContent = '▶';
      playBtn.title = `Play ${genome.name} (Key ${idx + 1})`;
      playBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.playGenome(id);
      });

      const parentBtn = document.createElement('button');
      parentBtn.type = 'button';
      parentBtn.className = 'btn btn-xs btn-parent';
      parentBtn.dataset.parentBtn = 'true';
      parentBtn.title = 'Toggle as breeding parent (1 = mutate, 2 = crossbreed)';
      parentBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.toggleParent(id);
      });

      const dnaBtn = document.createElement('button');
      dnaBtn.type = 'button';
      dnaBtn.className = 'btn btn-xs btn-ghost';
      dnaBtn.dataset.dnaBtn = 'true';
      dnaBtn.textContent = '🧬 DNA';
      dnaBtn.title = 'Inspect & lock DSP AST genes';
      dnaBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.inspectedId = id;
        this.renderInspector();
        this.renderLineage();
        this.updateArenaSelectionStyles();
      });

      const wavBtn = document.createElement('button');
      wavBtn.type = 'button';
      wavBtn.className = 'btn btn-xs btn-ghost';
      wavBtn.textContent = '.wav';
      wavBtn.title = 'Download 16-bit PCM WAV';
      wavBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.downloadWav(id);
      });

      const jsBtn = document.createElement('button');
      jsBtn.type = 'button';
      jsBtn.className = 'btn btn-xs btn-ghost';
      jsBtn.textContent = 'JS';
      jsBtn.title = 'Export standalone zero-dependency JavaScript';
      jsBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const latest = this.history.get(id);
        if (latest) this.codeModal.open(latest);
      });

      actions.append(playBtn, parentBtn, dnaBtn, wavBtn, jsBtn);

      card.append(head, stage, telemetry, actions);
      this.arenaContainer.append(card);

      this.cardCanvases.set(id, canvas);
      this.cardElements.set(id, card);
      this.updateCardMetadata(id);
    });

    this.updateArenaSelectionStyles();
    // Draw canvases on next frame so layout dimensions are settled
    requestAnimationFrame(() => {
      for (const id of this.arenaIds) {
        this.redrawCard(id);
      }
    });
  }

  private updateCardMetadata(id: string): void {
    const card = this.cardElements.get(id);
    const genome = this.history.get(id);
    if (!card || !genome) return;

    const tel = card.querySelector<HTMLElement>('[data-telemetry]');
    if (!tel) return;

    const nodes = collectNodes(genome.root);
    const locks = nodes.filter((r) => Boolean(r.node.locked)).length;
    const lockChunk = locks > 0 ? ` · <span class="tel-lock">🔒 ${locks}</span>` : '';
    tel.innerHTML = `<span>${astSize(genome.root)} nodes</span> · <span>d${astDepth(genome.root)}</span> · <span>${genome.duration.toFixed(2)}s</span>${lockChunk}`;
  }

  private updateArenaSelectionStyles(): void {
    for (const id of this.arenaIds) {
      const card = this.cardElements.get(id);
      if (!card) continue;
      const pIdx = this.selectedParentIds.indexOf(id);
      const isParentA = pIdx === 0;
      const isParentB = pIdx === 1;
      const isInspected = id === this.inspectedId;

      card.classList.toggle('is-parent-a', isParentA);
      card.classList.toggle('is-parent-b', isParentB);
      card.classList.toggle('is-inspected', isInspected);

      const roleTag = card.querySelector<HTMLElement>('[data-role-tag]');
      if (roleTag) {
        if (isParentA) {
          roleTag.textContent = 'PARENT A';
          roleTag.className = 'card-role-tag role-a';
        } else if (isParentB) {
          roleTag.textContent = 'PARENT B';
          roleTag.className = 'card-role-tag role-b';
        } else {
          roleTag.textContent = '';
          roleTag.className = 'card-role-tag';
        }
      }

      const parentBtn = card.querySelector<HTMLButtonElement>('[data-parent-btn]');
      if (parentBtn) {
        parentBtn.textContent = isParentA ? '♥ Parent A' : isParentB ? '♥ Parent B' : '♡ Parent';
        parentBtn.className = `btn btn-xs btn-parent ${
          isParentA ? 'btn-emerald-active' : isParentB ? 'btn-magenta-active' : 'btn-ghost'
        }`;
      }

      const dnaBtn = card.querySelector<HTMLButtonElement>('[data-dna-btn]');
      if (dnaBtn) {
        dnaBtn.className = `btn btn-xs ${isInspected ? 'btn-cyan-active' : 'btn-ghost'}`;
      }

      this.redrawCard(id);
    }
  }

  private redrawCard(id: string): void {
    const canvas = this.cardCanvases.get(id);
    if (!canvas) return;
    const rendered = this.getRenderedAudio(id);
    if (!rendered) return;
    const progress = this.playingProgress.get(id) ?? null;

    drawSpecimenCanvas(canvas, rendered.samples, rendered.spectrum, {
      accent: this.getAccentFor(id),
      playProgress: progress,
      isPlaying: progress !== null,
    });
  }

  private renderInspector(): void {
    const inspected = this.history.get(this.inspectedId);
    if (!inspected) return;
    const pIdx = this.selectedParentIds.indexOf(inspected.id);
    const role = pIdx === 0 ? 'A' : pIdx === 1 ? 'B' : null;
    this.inspectorView.render(inspected, pIdx !== -1, role);
  }

  private renderLineage(): void {
    this.lineageView.render(
      this.history,
      this.generations,
      this.inspectedId,
      this.selectedParentIds,
    );
  }
}
