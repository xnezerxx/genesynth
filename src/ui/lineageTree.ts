/**
 * Interactive Phylogenetic Lineage Tree (SVG).
 * Visualizes evolutionary history across all generations (Gen 0 → Gen N)
 * with curved parent→child edges and full cross-generational breeding selection.
 */

import { hasLockedSubtree, type Genome } from '../core/index.ts';

export interface LineageTreeCallbacks {
  onSelectAncestor: (genomeId: string) => void;
  onToggleParent: (genomeId: string) => void;
  onOpenCode: (genomeId: string) => void;
  onDownloadWav: (genomeId: string) => void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

export class LineageTreeView {
  private container: HTMLElement;
  private callbacks: LineageTreeCallbacks;

  constructor(container: HTMLElement, callbacks: LineageTreeCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  render(
    history: Map<string, Genome>,
    generations: string[][],
    inspectedId: string,
    selectedParentIds: string[],
  ): void {
    this.container.innerHTML = '';

    const inspected = history.get(inspectedId) ?? null;

    // Header bar with quick ancestor controls
    const header = document.createElement('div');
    header.className = 'lineage-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'lineage-title-wrap';
    const title = document.createElement('h3');
    title.className = 'lineage-title';
    title.textContent = 'PHYLOGENETIC LINEAGE TREE';
    const meta = document.createElement('span');
    meta.className = 'lineage-meta';
    meta.textContent = `${generations.length} gen · ${history.size} specimens · Click any ancestor to audition & crossbreed`;
    titleWrap.append(title, meta);

    const ancestorBar = document.createElement('div');
    ancestorBar.className = 'lineage-ancestor-bar';
    if (inspected) {
      const pIdx = selectedParentIds.indexOf(inspected.id);
      const isParent = pIdx !== -1;
      const role = pIdx === 0 ? 'A' : pIdx === 1 ? 'B' : null;

      const label = document.createElement('span');
      label.className = 'lineage-focus-pill';
      label.textContent = `Focus: ${inspected.name} (Gen ${inspected.generation})`;

      const parentBtn = document.createElement('button');
      parentBtn.type = 'button';
      parentBtn.className = `btn btn-xs ${
        isParent ? (role === 'B' ? 'btn-magenta-active' : 'btn-emerald-active') : 'btn-ghost'
      }`;
      parentBtn.textContent = isParent ? `♥ Parent ${role}` : '♡ Select as Parent';
      parentBtn.addEventListener('click', () => this.callbacks.onToggleParent(inspected.id));

      const jsBtn = document.createElement('button');
      jsBtn.type = 'button';
      jsBtn.className = 'btn btn-xs btn-ghost';
      jsBtn.textContent = '</> JS';
      jsBtn.addEventListener('click', () => this.callbacks.onOpenCode(inspected.id));

      const wavBtn = document.createElement('button');
      wavBtn.type = 'button';
      wavBtn.className = 'btn btn-xs btn-ghost';
      wavBtn.textContent = '↓ WAV';
      wavBtn.addEventListener('click', () => this.callbacks.onDownloadWav(inspected.id));

      ancestorBar.append(label, parentBtn, jsBtn, wavBtn);
    }

    header.append(titleWrap, ancestorBar);
    this.container.append(header);

    // Compute ancestor highlight set for the currently inspected specimen
    const ancestryIds = new Set<string>();
    const collectAncestors = (id: string): void => {
      if (ancestryIds.has(id)) return;
      ancestryIds.add(id);
      const g = history.get(id);
      if (!g) return;
      for (const pid of g.parentIds) {
        collectAncestors(pid);
      }
    };
    collectAncestors(inspectedId);

    // Layout metrics
    const colGap = 158;
    const rowGap = 32;
    const nodeW = 108;
    const nodeH = 24;
    const padX = 24;
    const padTop = 32;
    const padBot = 16;

    const maxRows = Math.max(1, ...generations.map((g) => g.length));
    const width = Math.max(640, padX * 2 + Math.max(1, generations.length - 1) * colGap + nodeW);
    const height = padTop + maxRows * rowGap + padBot;

    const positions = new Map<string, { x: number; y: number }>();

    generations.forEach((ids, genIdx) => {
      const colX = padX + genIdx * colGap;
      const totalH = (ids.length - 1) * rowGap;
      const startY = padTop + ((maxRows - 1) * rowGap - totalH) * 0.5;
      ids.forEach((id, rowIdx) => {
        positions.set(id, { x: colX, y: startY + rowIdx * rowGap });
      });
    });

    const scrollWrap = document.createElement('div');
    scrollWrap.className = 'lineage-scroll';

    const svg = svgEl('svg', {
      class: 'lineage-svg',
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
    });

    // Generation column headers & subtle vertical guide lines
    generations.forEach((ids, genIdx) => {
      const xCenter = padX + genIdx * colGap + nodeW * 0.5;
      const guide = svgEl('line', {
        x1: xCenter,
        y1: 22,
        x2: xCenter,
        y2: height - 6,
        stroke: 'rgba(120, 210, 230, 0.08)',
        'stroke-dasharray': '2 4',
      });
      svg.append(guide);

      const genNum = ids.length > 0 ? (history.get(ids[0])?.generation ?? genIdx) : genIdx;
      const genLabel = svgEl('text', {
        x: xCenter,
        y: 14,
        'text-anchor': 'middle',
        class: 'lineage-gen-label',
      });
      genLabel.textContent = `GEN ${genNum}`;
      svg.append(genLabel);
    });

    // Draw parent→child evolutionary Bezier edges first (underneath nodes)
    const edgesGroup = svgEl('g', { class: 'lineage-edges' });
    for (const ids of generations) {
      for (const childId of ids) {
        const child = history.get(childId);
        const childPos = positions.get(childId);
        if (!child || !childPos) continue;

        const isSexual = child.parentIds.length >= 2;
        child.parentIds.forEach((parentId, pIndex) => {
          const parentPos = positions.get(parentId);
          if (!parentPos) return;

          const x1 = parentPos.x + nodeW;
          const y1 = parentPos.y + nodeH * 0.5;
          const x2 = childPos.x;
          const y2 = childPos.y + nodeH * 0.5;
          const dx = Math.max(28, (x2 - x1) * 0.5);

          const isHighlighted = ancestryIds.has(childId) && ancestryIds.has(parentId);
          const strokeColor = isHighlighted
            ? isSexual && pIndex === 1
              ? '#ff4da6'
              : '#2ef2a4'
            : isSexual && pIndex === 1
              ? 'rgba(255, 77, 166, 0.25)'
              : 'rgba(46, 242, 164, 0.24)';

          const path = svgEl('path', {
            d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
            fill: 'none',
            stroke: strokeColor,
            'stroke-width': isHighlighted ? 2.1 : 1.25,
          });
          edgesGroup.append(path);
        });
      }
    }
    svg.append(edgesGroup);

    // Draw interactive creature capsules
    const nodesGroup = svgEl('g', { class: 'lineage-nodes' });
    for (const ids of generations) {
      for (const id of ids) {
        const genome = history.get(id);
        const pos = positions.get(id);
        if (!genome || !pos) continue;

        const isInspected = id === inspectedId;
        const pIdx = selectedParentIds.indexOf(id);
        const isParentA = pIdx === 0;
        const isParentB = pIdx === 1;
        const isAncestor = ancestryIds.has(id);
        const hasLock = hasLockedSubtree(genome.root);

        const g = svgEl('g', {
          class: `lineage-node ${isInspected ? 'is-inspected' : ''} ${
            isParentA ? 'is-parent-a' : ''
          } ${isParentB ? 'is-parent-b' : ''}`,
          transform: `translate(${pos.x}, ${pos.y})`,
          role: 'button',
          tabindex: '0',
        });

        const fill = isInspected
          ? 'rgba(40, 215, 255, 0.18)'
          : isParentB
            ? 'rgba(255, 77, 166, 0.16)'
            : isParentA
              ? 'rgba(46, 242, 164, 0.16)'
              : isAncestor
                ? 'rgba(46, 242, 164, 0.08)'
                : '#0d1520';

        const stroke = isInspected
          ? '#32dcff'
          : isParentB
            ? '#ff4da6'
            : isParentA
              ? '#2ef2a4'
              : isAncestor
                ? 'rgba(46, 242, 164, 0.5)'
                : 'rgba(130, 190, 210, 0.22)';

        const rect = svgEl('rect', {
          width: nodeW,
          height: nodeH,
          rx: 6,
          fill,
          stroke,
          'stroke-width': isInspected || isParentA || isParentB ? 1.8 : 1,
        });

        const text = svgEl('text', {
          x: 10,
          y: 15.5,
          class: 'lineage-node-text',
        });
        text.textContent = genome.name;

        g.append(rect, text);

        if (isParentA || isParentB) {
          const pTag = svgEl('text', {
            x: nodeW - 8,
            y: 15.5,
            'text-anchor': 'end',
            class: isParentB ? 'lineage-tag-b' : 'lineage-tag-a',
          });
          pTag.textContent = isParentB ? '♥B' : '♥A';
          g.append(pTag);
        } else if (hasLock) {
          const dot = svgEl('circle', {
            cx: nodeW - 10,
            cy: nodeH * 0.5,
            r: 3.2,
            fill: '#ffb84d',
          });
          g.append(dot);
        }

        const titleTag = svgEl('title');
        titleTag.textContent = `${genome.name} (Gen ${genome.generation}) · ${genome.duration.toFixed(2)}s — Click to audition & inspect`;
        g.append(titleTag);

        g.addEventListener('click', () => this.callbacks.onSelectAncestor(id));
        g.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            this.callbacks.onSelectAncestor(id);
          }
        });

        nodesGroup.append(g);
      }
    }
    svg.append(nodesGroup);

    scrollWrap.append(svg);
    this.container.append(scrollWrap);

    // Auto-scroll smoothly to reveal the newest generation on the right
    requestAnimationFrame(() => {
      scrollWrap.scrollLeft = scrollWrap.scrollWidth;
    });
  }
}
