/**
 * High-DPI HTML5 Canvas dual Waveform + Log-Frequency Spectrum visualizer
 * with synchronized bioluminescent playback playhead.
 */

export interface VisualizerOptions {
  accent: 'emerald' | 'magenta' | 'cyan';
  playProgress: number | null;
  isPlaying: boolean;
}

const PALETTES = {
  emerald: {
    wave: '#2ef2a4',
    waveGlow: 'rgba(46, 242, 164, 0.45)',
    fillTop: 'rgba(46, 242, 164, 0.22)',
    fillBot: 'rgba(46, 242, 164, 0.02)',
    barTop: 'rgba(40, 215, 255, 0.42)',
    barBot: 'rgba(40, 215, 255, 0.05)',
    cap: 'rgba(40, 215, 255, 0.72)',
    head: '#2ef2a4',
  },
  magenta: {
    wave: '#ff4da6',
    waveGlow: 'rgba(255, 77, 166, 0.5)',
    fillTop: 'rgba(255, 77, 166, 0.24)',
    fillBot: 'rgba(255, 77, 166, 0.02)',
    barTop: 'rgba(255, 77, 166, 0.36)',
    barBot: 'rgba(40, 215, 255, 0.06)',
    cap: 'rgba(255, 140, 200, 0.8)',
    head: '#ff4da6',
  },
  cyan: {
    wave: '#32dcff',
    waveGlow: 'rgba(50, 220, 255, 0.5)',
    fillTop: 'rgba(50, 220, 255, 0.22)',
    fillBot: 'rgba(50, 220, 255, 0.02)',
    barTop: 'rgba(46, 242, 164, 0.36)',
    barBot: 'rgba(46, 242, 164, 0.05)',
    cap: 'rgba(46, 242, 164, 0.75)',
    head: '#32dcff',
  },
} as const;

export function drawSpecimenCanvas(
  canvas: HTMLCanvasElement,
  samples: Float32Array,
  spectrum: Float32Array,
  options: VisualizerOptions,
): void {
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(120, Math.round(rect.width || canvas.clientWidth || 280));
  const cssH = Math.max(72, Math.round(rect.height || canvas.clientHeight || 112));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);

  const pal = PALETTES[options.accent];

  // Background bio-oscilloscope backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, cssH);
  bg.addColorStop(0, '#09111a');
  bg.addColorStop(1, '#05080d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cssW, cssH);

  // Subtle lab reticle grid
  ctx.strokeStyle = 'rgba(130, 210, 230, 0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < 4; i++) {
    const x = Math.round((cssW * i) / 4) + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, cssH);
  }
  const midY = Math.round(cssH * 0.5) + 0.5;
  ctx.moveTo(0, midY);
  ctx.lineTo(cssW, midY);
  ctx.stroke();

  // 1. Background Frequency Spectrum Bars (rising from bottom)
  const bins = spectrum.length;
  if (bins > 0) {
    const slotW = cssW / bins;
    const barW = Math.max(1.5, slotW - 1.5);
    const barGrad = ctx.createLinearGradient(0, cssH * 0.12, 0, cssH);
    barGrad.addColorStop(0, pal.barTop);
    barGrad.addColorStop(1, pal.barBot);

    for (let i = 0; i < bins; i++) {
      const mag = spectrum[i];
      const h = Math.max(1, mag * (cssH * 0.82));
      const x = i * slotW + 0.75;
      const y = cssH - h;
      ctx.fillStyle = barGrad;
      ctx.fillRect(x, y, barW, h);

      if (mag > 0.08) {
        ctx.fillStyle = pal.cap;
        ctx.fillRect(x, y, barW, 1.5);
      }
    }
  }

  // 2. Foreground Min/Max Waveform Envelope + Crisp Center Trace
  if (samples.length > 0) {
    const cols = Math.min(cssW, 320);
    const step = samples.length / cols;
    const ampScale = cssH * 0.42;
    const centerY = cssH * 0.5;

    const mins = new Float32Array(cols);
    const maxs = new Float32Array(cols);

    for (let c = 0; c < cols; c++) {
      const start = Math.floor(c * step);
      const end = Math.min(samples.length, Math.max(start + 1, Math.floor((c + 1) * step)));
      let lo = 1;
      let hi = -1;
      for (let s = start; s < end; s++) {
        const v = samples[s];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      mins[c] = lo;
      maxs[c] = hi;
    }

    // Filled waveform body
    const fillGrad = ctx.createLinearGradient(0, centerY - ampScale, 0, centerY + ampScale);
    fillGrad.addColorStop(0, pal.fillTop);
    fillGrad.addColorStop(0.5, pal.fillBot);
    fillGrad.addColorStop(1, pal.fillTop);

    ctx.beginPath();
    for (let c = 0; c < cols; c++) {
      const x = (c / (cols - 1)) * cssW;
      const y = centerY - maxs[c] * ampScale;
      if (c === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let c = cols - 1; c >= 0; c--) {
      const x = (c / (cols - 1)) * cssW;
      const y = centerY - mins[c] * ampScale;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = fillGrad;
    ctx.fill();

    // Glowing upper & lower waveform contour
    ctx.save();
    ctx.strokeStyle = pal.wave;
    ctx.lineWidth = options.isPlaying ? 1.8 : 1.35;
    ctx.shadowColor = pal.waveGlow;
    ctx.shadowBlur = options.isPlaying ? 10 : 5;

    ctx.beginPath();
    for (let c = 0; c < cols; c++) {
      const x = (c / (cols - 1)) * cssW;
      const y = centerY - maxs[c] * ampScale;
      if (c === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.beginPath();
    for (let c = 0; c < cols; c++) {
      const x = (c / (cols - 1)) * cssW;
      const y = centerY - mins[c] * ampScale;
      if (c === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 3. Real-time Playback Laser Playhead
  if (options.playProgress !== null && options.playProgress >= 0 && options.playProgress <= 1) {
    const px = options.playProgress * cssW;
    const trailW = 28;
    const trail = ctx.createLinearGradient(Math.max(0, px - trailW), 0, px, 0);
    trail.addColorStop(0, 'rgba(46, 242, 164, 0)');
    trail.addColorStop(1, 'rgba(46, 242, 164, 0.24)');
    ctx.fillStyle = trail;
    ctx.fillRect(Math.max(0, px - trailW), 0, Math.min(px, trailW), cssH);

    ctx.save();
    ctx.strokeStyle = pal.head;
    ctx.lineWidth = 2;
    ctx.shadowColor = pal.head;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, cssH);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}
