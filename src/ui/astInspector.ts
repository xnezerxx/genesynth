/**
 * Interactive AST / DNA Inspector Panel.
 * Displays the symbolic expression tree visually with branch lines,
 * Lock Gene freeze controls (preserving subtrees across generations),
 * and live parameter sliders & mode toggles with instant re-audition.
 */

import {
  astDepth,
  astSize,
  cloneAst,
  collectNodes,
  describeNode,
  getChildSlots,
  toggleLock,
  updateNodeById,
  type ChildSlot,
  type DspNode,
  type DspNodeType,
  type FilterMode,
  type Genome,
  type NoiseColor,
  type OscWave,
} from '../core/index.ts';

export interface AstInspectorCallbacks {
  onGenomeChange: (updated: Genome, shouldAudition: boolean, shouldRerenderTree: boolean) => void;
  onPlay: (genome: Genome) => void;
  onOpenCode: (genome: Genome) => void;
  onDownloadWav: (genome: Genome) => void;
  onToggleParent: (genomeId: string) => void;
}

const TYPE_META: Record<DspNodeType, { label: string; group: string }> = {
  osc: { label: 'OSC', group: 'source' },
  noise: { label: 'NOISE', group: 'source' },
  pitchSweep: { label: 'SWEEP', group: 'mod' },
  fm: { label: 'FM', group: 'mod' },
  lfoAmp: { label: 'LFO', group: 'mod' },
  ringMod: { label: 'RING', group: 'mod' },
  filter: { label: 'FILTER', group: 'shape' },
  wavefold: { label: 'FOLD', group: 'shape' },
  bitcrush: { label: 'CRUSH', group: 'shape' },
  mix: { label: 'MIX', group: 'route' },
  delay: { label: 'DELAY', group: 'time' },
  env: { label: 'ENV', group: 'time' },
};

const SLOT_LABELS: Record<ChildSlot, string> = {
  child: 'IN',
  left: 'L',
  right: 'R',
  carrier: 'CAR',
  modulator: 'MOD',
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function logSliderToValue(norm: number, min: number, max: number): number {
  const t = Math.max(0, Math.min(1, norm));
  return min * Math.pow(max / min, t);
}

function valueToLogSlider(val: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, val));
  return Math.log(clamped / min) / Math.log(max / min);
}

export class AstInspectorView {
  private container: HTMLElement;
  private callbacks: AstInspectorCallbacks;
  private expandedIds = new Set<string>();
  private lastGenomeId: string | null = null;
  private currentGenome: Genome | null = null;
  private currentIsParent = false;
  private currentParentRole: 'A' | 'B' | null = null;

  constructor(container: HTMLElement, callbacks: AstInspectorCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  render(genome: Genome, isParent: boolean, parentRole: 'A' | 'B' | null): void {
    this.currentGenome = genome;
    this.currentIsParent = isParent;
    this.currentParentRole = parentRole;
    if (this.lastGenomeId !== genome.id) {
      this.lastGenomeId = genome.id;
      this.expandedIds.clear();
      // Auto-expand root and first 2 nodes for immediate tactile affordance
      const all = collectNodes(genome.root);
      all.slice(0, 2).forEach((r) => this.expandedIds.add(r.node.id));
    }

    const records = collectNodes(genome.root);
    const lockedCount = records.filter((r) => Boolean(r.node.locked)).length;

    this.container.innerHTML = '';

    // Panel Header
    const header = el('div', 'inspector-header');
    const titleRow = el('div', 'inspector-title-row');

    const titleGroup = el('div', 'inspector-title-group');
    const badge = el('span', 'badge badge-cyan', `GEN ${genome.generation}`);
    const nameEl = el('h2', 'inspector-name', genome.name);
    titleGroup.append(badge, nameEl);
    if (genome.archetype) {
      titleGroup.append(el('span', 'badge badge-muted', genome.archetype));
    }

    const headerActions = el('div', 'inspector-actions');
    const playBtn = el('button', 'btn btn-sm btn-emerald', '▶ Play');
    playBtn.type = 'button';
    playBtn.title = 'Audition inspected specimen';
    playBtn.addEventListener('click', () => {
      if (this.currentGenome) this.callbacks.onPlay(this.currentGenome);
    });

    const parentBtn = el(
      'button',
      `btn btn-sm ${isParent ? (parentRole === 'B' ? 'btn-magenta-active' : 'btn-emerald-active') : 'btn-ghost'}`,
      isParent ? `♥ Parent ${parentRole}` : '♡ Parent',
    );
    parentBtn.type = 'button';
    parentBtn.title = 'Select as breeding parent';
    parentBtn.addEventListener('click', () => this.callbacks.onToggleParent(genome.id));

    const jsBtn = el('button', 'btn btn-sm btn-ghost', '</> JS');
    jsBtn.type = 'button';
    jsBtn.title = 'Export standalone JavaScript';
    jsBtn.addEventListener('click', () => {
      if (this.currentGenome) this.callbacks.onOpenCode(this.currentGenome);
    });

    const wavBtn = el('button', 'btn btn-sm btn-ghost', '↓ WAV');
    wavBtn.type = 'button';
    wavBtn.title = 'Download 16-bit WAV';
    wavBtn.addEventListener('click', () => {
      if (this.currentGenome) this.callbacks.onDownloadWav(this.currentGenome);
    });

    headerActions.append(playBtn, parentBtn, jsBtn, wavBtn);
    titleRow.append(titleGroup, headerActions);

    // Stats & Controls Strip
    const statsRow = el('div', 'inspector-stats');
    const statText = el(
      'div',
      'inspector-telemetry',
      `${astSize(genome.root)} nodes · depth ${astDepth(genome.root)} · ${lockedCount} locked`,
    );

    const treeTools = el('div', 'inspector-tree-tools');
    const expandAllBtn = el('button', 'btn-link', 'Expand all');
    expandAllBtn.type = 'button';
    expandAllBtn.addEventListener('click', () => {
      records.forEach((r) => this.expandedIds.add(r.node.id));
      if (this.currentGenome) this.render(this.currentGenome, isParent, parentRole);
    });
    const collapseBtn = el('button', 'btn-link', 'Collapse');
    collapseBtn.type = 'button';
    collapseBtn.addEventListener('click', () => {
      this.expandedIds.clear();
      if (this.currentGenome) this.render(this.currentGenome, isParent, parentRole);
    });
    treeTools.append(expandAllBtn, el('span', 'dot-sep', '·'), collapseBtn);

    if (lockedCount > 0) {
      const unlockBtn = el('button', 'btn-link btn-link-amber', 'Unlock all');
      unlockBtn.type = 'button';
      unlockBtn.addEventListener('click', () => {
        if (!this.currentGenome) return;
        const clearLocks = (n: DspNode): DspNode => {
          const c = cloneAst(n);
          delete c.locked;
          if ('child' in c) c.child = clearLocks(c.child);
          if ('left' in c) {
            c.left = clearLocks(c.left);
            c.right = clearLocks(c.right);
          }
          if ('carrier' in c) {
            c.carrier = clearLocks(c.carrier);
            c.modulator = clearLocks(c.modulator);
          }
          return c;
        };
        const next: Genome = { ...this.currentGenome, root: clearLocks(this.currentGenome.root) };
        this.currentGenome = next;
        this.callbacks.onGenomeChange(next, false, true);
      });
      treeTools.append(el('span', 'dot-sep', '·'), unlockBtn);
    }

    statsRow.append(statText, treeTools);

    // Duration control row
    const durRow = el('div', 'inspector-duration-row');
    const durLabel = el('span', 'param-label', 'DURATION');
    const durVal = el('span', 'param-value', `${genome.duration.toFixed(2)}s`);
    const durSlider = document.createElement('input');
    durSlider.type = 'range';
    durSlider.className = 'lab-slider';
    durSlider.min = '0.15';
    durSlider.max = '3.0';
    durSlider.step = '0.05';
    durSlider.value = String(genome.duration);
    durSlider.disabled = Boolean(genome.root.locked);
    durSlider.addEventListener('input', () => {
      if (!this.currentGenome) return;
      const v = Number(durSlider.value);
      durVal.textContent = `${v.toFixed(2)}s`;
      const next: Genome = { ...this.currentGenome, duration: v };
      this.currentGenome = next;
      this.callbacks.onGenomeChange(next, false, false);
    });
    durSlider.addEventListener('change', () => {
      if (!this.currentGenome) return;
      this.callbacks.onGenomeChange(this.currentGenome, true, false);
    });
    durRow.append(durLabel, durSlider, durVal);

    header.append(titleRow, statsRow, durRow);

    // Hint strip
    const lockHint = el(
      'div',
      'inspector-hint',
      'Click 🔒 Lock Gene on any node to freeze that exact DSP subtree across all future evolutions.',
    );

    // Tree body
    const treeWrap = el('div', 'ast-tree');
    treeWrap.append(this.buildNodeBranch(genome.root, null, 0, false));

    this.container.append(header, lockHint, treeWrap);
  }

  private buildNodeBranch(
    node: DspNode,
    slot: ChildSlot | null,
    depth: number,
    ancestorLocked: boolean,
  ): HTMLElement {
    const isSelfLocked = Boolean(node.locked);
    const isFrozen = ancestorLocked || isSelfLocked;
    const isExpanded = this.expandedIds.has(node.id);
    const meta = TYPE_META[node.type];

    const branch = el(
      'div',
      `ast-branch ${isSelfLocked ? 'is-locked-root' : ''} ${ancestorLocked ? 'is-locked-descendant' : ''}`,
    );
    branch.style.setProperty('--depth', String(depth));

    const card = el(
      'div',
      `ast-node-card ast-group-${meta.group} ${isFrozen ? 'is-frozen' : ''}`,
    );

    // Top bar of AST node
    const row = el('div', 'ast-node-row');

    const toggleArea = el('button', 'ast-node-toggle');
    toggleArea.type = 'button';
    toggleArea.title = isExpanded ? 'Collapse parameters' : 'Expand live parameters';

    const caret = el('span', `ast-caret ${isExpanded ? 'open' : ''}`, '▸');
    toggleArea.append(caret);

    if (slot) {
      toggleArea.append(el('span', 'ast-slot-tag', SLOT_LABELS[slot]));
    }
    toggleArea.append(el('span', `ast-type-pill ast-pill-${meta.group}`, meta.label));

    const summarySpan = el('span', 'ast-node-desc', describeNode(node));
    toggleArea.append(summarySpan);

    toggleArea.addEventListener('click', () => {
      if (this.expandedIds.has(node.id)) {
        this.expandedIds.delete(node.id);
      } else {
        this.expandedIds.add(node.id);
      }
      if (this.currentGenome) {
        this.render(this.currentGenome, this.currentIsParent, this.currentParentRole);
      }
    });

    // Lock Gene button
    const lockBtn = el(
      'button',
      `ast-lock-btn ${isSelfLocked ? 'locked' : ancestorLocked ? 'inherited' : ''}`,
      isSelfLocked ? '🔒 Locked' : ancestorLocked ? '🔒 Frozen' : '🔓 Lock',
    );
    lockBtn.type = 'button';
    lockBtn.title = isSelfLocked
      ? 'Unlock this gene subtree so evolution can mutate it'
      : ancestorLocked
        ? 'Frozen by a locked ancestor gene above'
        : 'Freeze this exact DSP subtree across all future generations';
    if (ancestorLocked && !isSelfLocked) {
      lockBtn.disabled = true;
    }
    lockBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (!this.currentGenome) return;
      const next: Genome = {
        ...this.currentGenome,
        root: toggleLock(this.currentGenome.root, node.id),
      };
      this.currentGenome = next;
      this.callbacks.onGenomeChange(next, false, true);
    });

    row.append(toggleArea, lockBtn);
    card.append(row);

    // Inline Parameter Editor Drawer
    if (isExpanded) {
      const editor = el('div', 'ast-param-drawer');
      if (isFrozen) {
        editor.append(
          el('div', 'ast-locked-banner', '🔒 Subtree locked — unlock gene above to edit parameters'),
        );
      }
      this.populateControls(editor, node, isFrozen, summarySpan);
      card.append(editor);
    }

    branch.append(card);

    // Child branches
    const slots = getChildSlots(node);
    if (slots.length > 0) {
      const childrenWrap = el('div', 'ast-children');
      for (const childEntry of slots) {
        childrenWrap.append(
          this.buildNodeBranch(childEntry.child, childEntry.slot, depth + 1, isFrozen),
        );
      }
      branch.append(childrenWrap);
    }

    return branch;
  }

  private mutateCurrentNode(
    nodeId: string,
    updater: (n: DspNode) => DspNode,
    summarySpan: HTMLElement,
    audition: boolean,
    rerenderTree: boolean,
  ): void {
    if (!this.currentGenome) return;
    let updatedNode: DspNode | null = null;
    const nextRoot = updateNodeById(this.currentGenome.root, nodeId, (n) => {
      updatedNode = updater(n);
      return updatedNode;
    });
    if (updatedNode) {
      summarySpan.textContent = describeNode(updatedNode);
    }
    const nextGenome: Genome = { ...this.currentGenome, root: nextRoot };
    this.currentGenome = nextGenome;
    this.callbacks.onGenomeChange(nextGenome, audition, rerenderTree);
  }

  private addLinearSlider(
    parent: HTMLElement,
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    format: (v: number) => string,
    disabled: boolean,
    onChange: (v: number, final: boolean) => void,
  ): void {
    const row = el('div', 'param-row');
    const lbl = el('span', 'param-label', label);
    const valEl = el('span', 'param-value', format(value));
    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'lab-slider';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.disabled = disabled;

    input.addEventListener('input', () => {
      const v = Number(input.value);
      valEl.textContent = format(v);
      onChange(v, false);
    });
    input.addEventListener('change', () => {
      onChange(Number(input.value), true);
    });

    row.append(lbl, input, valEl);
    parent.append(row);
  }

  private addLogSlider(
    parent: HTMLElement,
    label: string,
    value: number,
    min: number,
    max: number,
    format: (v: number) => string,
    disabled: boolean,
    onChange: (v: number, final: boolean) => void,
  ): void {
    const row = el('div', 'param-row');
    const lbl = el('span', 'param-label', label);
    const valEl = el('span', 'param-value', format(value));
    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'lab-slider';
    input.min = '0';
    input.max = '1';
    input.step = '0.004';
    input.value = String(valueToLogSlider(value, min, max));
    input.disabled = disabled;

    input.addEventListener('input', () => {
      const v = logSliderToValue(Number(input.value), min, max);
      valEl.textContent = format(v);
      onChange(v, false);
    });
    input.addEventListener('change', () => {
      const v = logSliderToValue(Number(input.value), min, max);
      onChange(v, true);
    });

    row.append(lbl, input, valEl);
    parent.append(row);
  }

  private addPillSelector<T extends string>(
    parent: HTMLElement,
    label: string,
    options: readonly T[],
    current: T,
    disabled: boolean,
    onSelect: (val: T) => void,
  ): void {
    const row = el('div', 'param-row');
    row.append(el('span', 'param-label', label));
    const group = el('div', 'pill-group');
    for (const opt of options) {
      const btn = el('button', `mini-pill ${opt === current ? 'active' : ''}`, opt);
      btn.type = 'button';
      btn.disabled = disabled;
      btn.addEventListener('click', () => onSelect(opt));
      group.append(btn);
    }
    row.append(group);
    parent.append(row);
  }

  private populateControls(
    drawer: HTMLElement,
    node: DspNode,
    disabled: boolean,
    summarySpan: HTMLElement,
  ): void {
    switch (node.type) {
      case 'osc': {
        this.addPillSelector<OscWave>(
          drawer,
          'WAVE',
          ['sine', 'saw', 'square', 'tri'],
          node.wave,
          disabled,
          (wave) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'osc' ? { ...n, wave } : n),
              summarySpan,
              true,
              true,
            ),
        );
        this.addLogSlider(
          drawer,
          'FREQ',
          node.freq,
          30,
          3600,
          (v) => (v >= 1000 ? `${(v / 1000).toFixed(2)}kHz` : `${Math.round(v)}Hz`),
          disabled,
          (freq, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'osc' ? { ...n, freq: Number(freq.toFixed(2)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        this.addLinearSlider(
          drawer,
          'DETUNE',
          node.detune,
          -100,
          100,
          1,
          (v) => `${v > 0 ? '+' : ''}${Math.round(v)}¢`,
          disabled,
          (detune, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'osc' ? { ...n, detune } : n),
              summarySpan,
              final,
              false,
            ),
        );
        break;
      }

      case 'noise': {
        this.addPillSelector<NoiseColor>(
          drawer,
          'COLOR',
          ['white', 'pink'],
          node.color,
          disabled,
          (color) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'noise' ? { ...n, color } : n),
              summarySpan,
              true,
              true,
            ),
        );
        this.addLinearSlider(
          drawer,
          'SEED',
          node.seed % 10000,
          1,
          9999,
          1,
          (v) => `#${Math.round(v)}`,
          disabled,
          (seed, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'noise' ? { ...n, seed: Math.round(seed) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        break;
      }

      case 'pitchSweep': {
        this.addLogSlider(
          drawer,
          'START ×',
          node.startMult,
          0.15,
          8.0,
          (v) => `${v.toFixed(2)}×`,
          disabled,
          (startMult, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) =>
                n.type === 'pitchSweep' ? { ...n, startMult: Number(startMult.toFixed(3)) } : n,
              summarySpan,
              final,
              false,
            ),
        );
        this.addLogSlider(
          drawer,
          'END ×',
          node.endMult,
          0.1,
          6.0,
          (v) => `${v.toFixed(2)}×`,
          disabled,
          (endMult, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'pitchSweep' ? { ...n, endMult: Number(endMult.toFixed(3)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        this.addLogSlider(
          drawer,
          'CURVE',
          node.curve,
          0.15,
          4.0,
          (v) => v.toFixed(2),
          disabled,
          (curve, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'pitchSweep' ? { ...n, curve: Number(curve.toFixed(3)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        break;
      }

      case 'fm': {
        this.addLinearSlider(
          drawer,
          'INDEX',
          node.index,
          0,
          12,
          0.05,
          (v) => v.toFixed(2),
          disabled,
          (index, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'fm' ? { ...n, index: Number(index.toFixed(2)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        break;
      }

      case 'env': {
        this.addLogSlider(
          drawer,
          'ATTACK',
          Math.max(0.001, node.attack),
          0.001,
          1.0,
          (v) => `${Math.round(v * 1000)}ms`,
          disabled,
          (attack, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'env' ? { ...n, attack: Number(attack.toFixed(4)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        this.addLogSlider(
          drawer,
          'DECAY',
          Math.max(0.005, node.decay),
          0.005,
          1.4,
          (v) => `${Math.round(v * 1000)}ms`,
          disabled,
          (decay, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'env' ? { ...n, decay: Number(decay.toFixed(4)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        this.addLinearSlider(
          drawer,
          'SUSTAIN',
          node.sustain,
          0,
          1,
          0.01,
          (v) => `${Math.round(v * 100)}%`,
          disabled,
          (sustain, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'env' ? { ...n, sustain: Number(sustain.toFixed(3)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        this.addLogSlider(
          drawer,
          'RELEASE',
          Math.max(0.01, node.release),
          0.01,
          1.6,
          (v) => `${Math.round(v * 1000)}ms`,
          disabled,
          (release, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'env' ? { ...n, release: Number(release.toFixed(4)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        break;
      }

      case 'filter': {
        this.addPillSelector<FilterMode>(
          drawer,
          'MODE',
          ['lowpass', 'highpass', 'bandpass'],
          node.mode,
          disabled,
          (mode) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'filter' ? { ...n, mode } : n),
              summarySpan,
              true,
              true,
            ),
        );
        this.addLogSlider(
          drawer,
          'CUTOFF',
          node.cutoff,
          60,
          12000,
          (v) => (v >= 1000 ? `${(v / 1000).toFixed(2)}kHz` : `${Math.round(v)}Hz`),
          disabled,
          (cutoff, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'filter' ? { ...n, cutoff: Number(cutoff.toFixed(1)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        this.addLogSlider(
          drawer,
          'RES Q',
          node.q,
          0.5,
          12.0,
          (v) => v.toFixed(2),
          disabled,
          (q, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'filter' ? { ...n, q: Number(q.toFixed(2)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        const hasSweep = node.sweepTo !== undefined;
        const sweepToggleRow = el('div', 'param-row');
        sweepToggleRow.append(el('span', 'param-label', 'SWEEP'));
        const toggleBtn = el(
          'button',
          `mini-pill ${hasSweep ? 'active' : ''}`,
          hasSweep ? 'Sweep On' : 'Static',
        );
        toggleBtn.type = 'button';
        toggleBtn.disabled = disabled;
        toggleBtn.addEventListener('click', () => {
          this.mutateCurrentNode(
            node.id,
            (n) => {
              if (n.type !== 'filter') return n;
              if (n.sweepTo !== undefined) {
                const copy = { ...n };
                delete copy.sweepTo;
                return copy;
              }
              return { ...n, sweepTo: Math.max(120, Math.round(n.cutoff * 0.25)) };
            },
            summarySpan,
            true,
            true,
          );
        });
        sweepToggleRow.append(toggleBtn);
        drawer.append(sweepToggleRow);

        if (node.sweepTo !== undefined) {
          this.addLogSlider(
            drawer,
            'SWEEP TO',
            node.sweepTo,
            60,
            12000,
            (v) => (v >= 1000 ? `${(v / 1000).toFixed(2)}kHz` : `${Math.round(v)}Hz`),
            disabled,
            (sweepTo, final) =>
              this.mutateCurrentNode(
                node.id,
                (n) => (n.type === 'filter' ? { ...n, sweepTo: Number(sweepTo.toFixed(1)) } : n),
                summarySpan,
                final,
                false,
              ),
          );
        }
        break;
      }

      case 'mix': {
        this.addLinearSlider(
          drawer,
          'BALANCE',
          node.balance,
          0,
          1,
          0.01,
          (v) => `${Math.round((1 - v) * 100)}/${Math.round(v * 100)}`,
          disabled,
          (balance, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'mix' ? { ...n, balance: Number(balance.toFixed(3)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        break;
      }

      case 'ringMod': {
        drawer.append(
          el('div', 'param-note', 'Bipolar sample multiplier: multiplies Left × Right branch'),
        );
        break;
      }

      case 'wavefold': {
        this.addLinearSlider(
          drawer,
          'DRIVE',
          node.drive,
          1.0,
          10.0,
          0.05,
          (v) => `${v.toFixed(2)}×`,
          disabled,
          (drive, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'wavefold' ? { ...n, drive: Number(drive.toFixed(2)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        break;
      }

      case 'bitcrush': {
        this.addLinearSlider(
          drawer,
          'BITS',
          node.bits,
          2,
          16,
          0.5,
          (v) => `${v.toFixed(1)} bit`,
          disabled,
          (bits, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'bitcrush' ? { ...n, bits: Number(bits.toFixed(1)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        this.addLinearSlider(
          drawer,
          'DOWNSAMPLE',
          node.downsample,
          1,
          32,
          1,
          (v) => `÷${Math.round(v)}`,
          disabled,
          (downsample, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'bitcrush' ? { ...n, downsample: Math.round(downsample) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        break;
      }

      case 'delay': {
        this.addLinearSlider(
          drawer,
          'TIME',
          node.timeSec,
          0.005,
          0.45,
          0.005,
          (v) => `${Math.round(v * 1000)}ms`,
          disabled,
          (timeSec, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'delay' ? { ...n, timeSec: Number(timeSec.toFixed(3)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        this.addLinearSlider(
          drawer,
          'FEEDBACK',
          node.feedback,
          0,
          0.85,
          0.01,
          (v) => `${Math.round(v * 100)}%`,
          disabled,
          (feedback, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'delay' ? { ...n, feedback: Number(feedback.toFixed(2)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        this.addLinearSlider(
          drawer,
          'WET MIX',
          node.wet,
          0,
          1,
          0.01,
          (v) => `${Math.round(v * 100)}%`,
          disabled,
          (wet, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'delay' ? { ...n, wet: Number(wet.toFixed(2)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        break;
      }

      case 'lfoAmp': {
        this.addLogSlider(
          drawer,
          'RATE',
          node.rateHz,
          0.5,
          40,
          (v) => `${v.toFixed(1)}Hz`,
          disabled,
          (rateHz, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'lfoAmp' ? { ...n, rateHz: Number(rateHz.toFixed(2)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        this.addLinearSlider(
          drawer,
          'DEPTH',
          node.depth,
          0,
          1,
          0.01,
          (v) => `${Math.round(v * 100)}%`,
          disabled,
          (depth, final) =>
            this.mutateCurrentNode(
              node.id,
              (n) => (n.type === 'lfoAmp' ? { ...n, depth: Number(depth.toFixed(2)) } : n),
              summarySpan,
              final,
              false,
            ),
        );
        break;
      }
    }
  }
}
