/**
 * High-DPI Canvas timeline charts + Directional Shelter & Vector Compass SVG.
 * Supports both English (technical) and Simplified Chinese (plain everyday language).
 */

import {
  compassLabel,
  formatShortDateLocalized,
  formatDayLabelLocalized,
  plainVisLabelZh,
  plainTideZh,
  plainTideEn,
  STRINGS,
} from './i18n.js';

export function formatShortDate(dateKey, lang = 'en') {
  return formatShortDateLocalized(dateKey, lang);
}

export function formatDayLabel(dateKey, lang = 'en') {
  return formatDayLabelLocalized(dateKey, lang);
}

/**
 * Render an SVG directional compass showing site exposed ocean arc + wind, swell, and current vectors.
 */
export function renderCompassSvg(site, hour, lang = 'en') {
  const cx = 110, cy = 110, r = 82;
  const [cN, cE, cS, cW] = STRINGS[lang]?.cardinals || ['N', 'E', 'S', 'W'];

  const degToRad = deg => ((deg - 90) * Math.PI) / 180;
  const pt = (deg, rad) => [
    +(cx + rad * Math.cos(degToRad(deg))).toFixed(1),
    +(cy + rad * Math.sin(degToRad(deg))).toFixed(1),
  ];

  const startDeg = site.exposureBearing - site.exposureHalfAngle;
  const endDeg   = site.exposureBearing + site.exposureHalfAngle;
  const [x1, y1] = pt(startDeg, r);
  const [x2, y2] = pt(endDeg, r);
  const largeArc = site.exposureHalfAngle * 2 > 180 ? 1 : 0;
  const exposedWedge = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;

  function vectorArrow(deg, color, mode, lenRatio, strokeWidth = 2.5, dash = '') {
    if (deg === null || deg === undefined || !Number.isFinite(deg)) return '';
    const clampedLen = Math.max(0.32, Math.min(1, lenRatio));
    let sx, sy, ex, ey;
    if (mode === 'from') {
      const outer = r - 2;
      const inner = r - 2 - (r - 22) * clampedLen;
      [sx, sy] = pt(deg, outer);
      [ex, ey] = pt(deg, inner);
    } else {
      const inner = 10;
      const outer = 10 + (r - 22) * clampedLen;
      [sx, sy] = pt(deg, inner);
      [ex, ey] = pt(deg, outer);
    }
    const angle = Math.atan2(ey - sy, ex - sx);
    const headLen = 9;
    const h1x = +(ex - headLen * Math.cos(angle - 0.45)).toFixed(1);
    const h1y = +(ey - headLen * Math.sin(angle - 0.45)).toFixed(1);
    const h2x = +(ex - headLen * Math.cos(angle + 0.45)).toFixed(1);
    const h2y = +(ey - headLen * Math.sin(angle + 0.45)).toFixed(1);
    return `
      <g>
        <line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="${color}" stroke-width="${strokeWidth}"
              stroke-linecap="round" ${dash ? `stroke-dasharray="${dash}"` : ''} />
        <polygon points="${ex},${ey} ${h1x},${h1y} ${h2x},${h2y}" fill="${color}" />
      </g>
    `;
  }

  const windLen    = Math.min(1, (hour?.windSpeedKt ?? 0) / 25);
  const swellLen   = Math.min(1, ((hour?.swellHeight ?? hour?.waveHeight ?? 0)) / 2.5);
  const currentLen = Math.min(1, (hour?.currentSpeedKt ?? 0) / 1.8);

  return `
    <svg viewBox="0 0 220 220" class="compass-svg" role="img"
         aria-label="Directional compass">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="rgba(16, 30, 44, 0.75)" stroke="rgba(125, 165, 195, 0.22)" stroke-width="1.2" />
      <path d="${exposedWedge}" fill="rgba(56, 189, 248, 0.14)" stroke="rgba(56, 189, 248, 0.45)" stroke-width="1.2" />
      <circle cx="${cx}" cy="${cy}" r="${r * 0.62}" fill="none" stroke="rgba(125, 165, 195, 0.12)" stroke-dasharray="3 4" />
      <circle cx="${cx}" cy="${cy}" r="${r * 0.30}" fill="none" stroke="rgba(125, 165, 195, 0.10)" />
      <line x1="${cx}" y1="${cy - r}" x2="${cx}" y2="${cy + r}" stroke="rgba(125, 165, 195, 0.10)" />
      <line x1="${cx - r}" y1="${cy}" x2="${cx + r}" y2="${cy}" stroke="rgba(125, 165, 195, 0.10)" />

      <text x="${cx}" y="19" text-anchor="middle" class="compass-cardinal">${cN}</text>
      <text x="${cx + r + 15}" y="${cy + 4}" text-anchor="middle" class="compass-cardinal">${cE}</text>
      <text x="${cx}" y="${cy + r + 17}" text-anchor="middle" class="compass-cardinal">${cS}</text>
      <text x="${cx - r - 15}" y="${cy + 4}" text-anchor="middle" class="compass-cardinal">${cW}</text>

      ${vectorArrow(hour?.swellDir ?? hour?.waveDir, '#38bdf8', 'from', swellLen, 2.8)}
      ${vectorArrow(hour?.windDir, '#f59e0b', 'from', windLen, 2.4)}
      ${vectorArrow(hour?.currentDir, '#34d399', 'to', currentLen, 2.4)}

      <circle cx="${cx}" cy="${cy}" r="4.5" fill="#e2eff8" stroke="#0c1926" stroke-width="2" />
    </svg>
  `;
}

export class TimelineChart {
  constructor(canvas, { onSelectIndex }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSelectIndex = onSelectIndex;
    this.mode = 'scores';
    this.lang = 'en';
    this.dataset = null;
    this.selectedIdx = 0;
    this.hoverIdx = null;
    this.sliceStart = 0;
    this.sliceEnd = 0;
    this.pad = { top: 24, right: 20, bottom: 32, left: 52 };

    this._bindEvents();
  }

  setMode(mode) {
    this.mode = mode;
    this.render();
  }

  setLang(lang) {
    this.lang = lang;
    this.render();
  }

  setData(dataset, selectedIdx) {
    this.dataset = dataset;
    this.selectedIdx = selectedIdx;
    this.render();
  }

  setSelectedIndex(idx) {
    this.selectedIdx = idx;
    this.render();
  }

  _computeRange() {
    if (!this.dataset) return [0, 0];
    const hours = this.dataset.scoredHours;
    if (this.mode === 'rain') {
      return [0, hours.length - 1];
    }
    const firstMarine = hours.findIndex(h => h.hasMarine);
    const start = Math.max(firstMarine >= 0 ? firstMarine : 0, this.dataset.nowIdx - 24);
    return [start, hours.length - 1];
  }

  _bindEvents() {
    const idxFromEvent = e => {
      if (!this.dataset) return null;
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const plotW = rect.width - this.pad.left - this.pad.right;
      if (plotW <= 0) return null;
      const frac = Math.max(0, Math.min(1, (x - this.pad.left) / plotW));
      const count = Math.max(1, this.sliceEnd - this.sliceStart);
      return Math.round(this.sliceStart + frac * count);
    };

    this.canvas.addEventListener('pointermove', e => {
      const idx = idxFromEvent(e);
      if (idx !== null && idx !== this.hoverIdx) {
        this.hoverIdx = idx;
        this.render();
      }
    });

    this.canvas.addEventListener('pointerleave', () => {
      if (this.hoverIdx !== null) {
        this.hoverIdx = null;
        this.render();
      }
    });

    this.canvas.addEventListener('click', e => {
      const idx = idxFromEvent(e);
      if (idx !== null && this.onSelectIndex) {
        this.onSelectIndex(idx);
      }
    });

    const ro = new ResizeObserver(() => this.render());
    ro.observe(this.canvas.parentElement || this.canvas);
  }

  render() {
    if (!this.dataset) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const W = Math.max(300, Math.floor(rect.width));
    const H = Math.max(220, Math.floor(rect.height));

    if (this.canvas.width !== W * dpr || this.canvas.height !== H * dpr) {
      this.canvas.width = W * dpr;
      this.canvas.height = H * dpr;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    const [start, end] = this._computeRange();
    this.sliceStart = start;
    this.sliceEnd = end;

    const hours = this.dataset.scoredHours;
    const n = Math.max(1, end - start);
    const { top, right, bottom, left } = this.pad;
    const plotW = W - left - right;
    const plotH = H - top - bottom;
    const xAt = idx => left + ((idx - start) / n) * plotW;

    let lastDate = null;
    const stepDays = this.mode === 'rain' ? 2 : 1;
    let dayCount = 0;
    let lastLabelRightX = left - 12;

    for (let i = start; i <= end; i++) {
      const h = hours[i];
      const x = xAt(i);
      const nextX = xAt(Math.min(end, i + 1));

      if (this.mode !== 'rain' && (h.localHour < 6 || h.localHour >= 20)) {
        ctx.fillStyle = 'rgba(4, 10, 18, 0.34)';
        ctx.fillRect(x, top, Math.max(1, nextX - x), plotH);
      }

      if (h.dateKey !== lastDate) {
        lastDate = h.dateKey;
        ctx.strokeStyle = 'rgba(130, 170, 200, 0.11)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x, top + plotH);
        ctx.stroke();

        const lbl = formatDayLabel(h.dateKey, this.lang);
        ctx.font = '500 11px "JetBrains Mono", "PingFang SC", sans-serif';
        const lblW = ctx.measureText(lbl).width;
        if (dayCount % stepDays === 0 && x + 5 >= lastLabelRightX + 10 && x + 5 + lblW < W - right) {
          ctx.fillStyle = '#7e9cb5';
          ctx.textAlign = 'left';
          ctx.fillText(lbl, x + 5, H - 10);
          lastLabelRightX = x + 5 + lblW;
        }
        dayCount++;
      }
    }

    if (this.mode === 'scores') {
      this._drawScoresMode(ctx, hours, start, end, xAt, top, plotW, plotH, left);
    } else if (this.mode === 'waves') {
      this._drawWavesMode(ctx, hours, start, end, xAt, top, plotW, plotH, left);
    } else if (this.mode === 'wind') {
      this._drawWindMode(ctx, hours, start, end, xAt, top, plotW, plotH, left);
    } else if (this.mode === 'rain') {
      this._drawRainMode(ctx, hours, start, end, xAt, top, plotW, plotH, left);
    } else if (this.mode === 'tide') {
      this._drawTideMode(ctx, hours, start, end, xAt, top, plotW, plotH, left);
    }

    // "Now" line
    if (this.dataset.nowIdx >= start && this.dataset.nowIdx <= end) {
      const nx = xAt(this.dataset.nowIdx);
      ctx.save();
      ctx.strokeStyle = 'rgba(226, 239, 248, 0.5)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(nx, top);
      ctx.lineTo(nx, top + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#d7e8f5';
      ctx.font = '600 10.5px "JetBrains Mono", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.lang === 'zh' ? '现在' : 'NOW', nx, top - 7);
      ctx.restore();
    }

    // Selected hour line
    if (this.selectedIdx >= start && this.selectedIdx <= end) {
      const sx = xAt(this.selectedIdx);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(sx, top);
      ctx.lineTo(sx, top + plotH);
      ctx.stroke();
    }

    // Hover crosshair & tooltip
    if (this.hoverIdx !== null && this.hoverIdx >= start && this.hoverIdx <= end) {
      const hx = xAt(this.hoverIdx);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, top);
      ctx.lineTo(hx, top + plotH);
      ctx.stroke();
      this._drawTooltip(ctx, hours[this.hoverIdx], hx, top, W, left, right);
    }

    ctx.restore();
  }

  _drawYGrid(ctx, left, top, plotW, plotH, ticks, formatter) {
    ctx.font = '500 10.5px "JetBrains Mono", "PingFang SC", sans-serif';
    ctx.textAlign = 'right';
    for (const t of ticks) {
      const y = top + plotH - t.frac * plotH;
      ctx.strokeStyle = 'rgba(130, 170, 200, 0.11)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(left + plotW, y);
      ctx.stroke();

      ctx.fillStyle = '#7e9cb5';
      ctx.fillText(formatter(t.val), left - 8, y + 3.5);
    }
  }

  _drawLine(ctx, hours, start, end, xAt, yFn, color, width = 2, dash = [], fillAlpha = 0) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (dash.length) ctx.setLineDash(dash);

    ctx.beginPath();
    let started = false;
    let firstX = null, lastX = null;
    for (let i = start; i <= end; i++) {
      const y = yFn(hours[i], i);
      if (y === null || !Number.isFinite(y)) {
        started = false;
        continue;
      }
      const x = xAt(i);
      if (!started) {
        ctx.moveTo(x, y);
        if (firstX === null) firstX = x;
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
      lastX = x;
    }
    ctx.stroke();

    if (fillAlpha > 0 && firstX !== null && lastX !== null) {
      const baseY = yFn.baseY;
      ctx.lineTo(lastX, baseY);
      ctx.lineTo(firstX, baseY);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.globalAlpha = fillAlpha;
      ctx.fill();
    }
    ctx.restore();
  }

  _drawScoresMode(ctx, hours, start, end, xAt, top, plotW, plotH, left) {
    const y65 = top + plotH * (1 - 0.65);
    ctx.fillStyle = 'rgba(45, 212, 191, 0.05)';
    ctx.fillRect(left, top, plotW, y65 - top);

    this._drawYGrid(
      ctx, left, top, plotW, plotH,
      [0, 25, 50, 65, 80, 100].map(v => ({ val: v, frac: v / 100 })),
      v => (this.lang === 'zh' ? `${v}分` : `${v}`)
    );

    const yOf = val => (val === null || val === undefined ? null : top + plotH - (val / 100) * plotH);
    const overallY = h => yOf(h.scores?.overall);
    overallY.baseY = top + plotH;

    this._drawLine(ctx, hours, start, end, xAt, overallY, '#2dd4bf', 2.6, [], 0.14);
    this._drawLine(ctx, hours, start, end, xAt, h => yOf(h.scores?.calm), '#38bdf8', 1.8, [5, 3]);
    this._drawLine(ctx, hours, start, end, xAt, h => yOf(h.scores?.vis), '#f59e0b', 1.8, [2, 3]);
  }

  _drawWavesMode(ctx, hours, start, end, xAt, top, plotW, plotH, left) {
    let maxVal = 2.0;
    for (let i = start; i <= end; i++) {
      const h = hours[i];
      maxVal = Math.max(maxVal, h.ecmwfWaveHeight ?? 0, h.mfwamWaveHeight ?? 0, h.swellHeight ?? 0, h.windWaveHeight ?? 0);
    }
    const yMax = Math.ceil(maxVal * 2) / 2 + 0.5;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => ({ val: +(f * yMax).toFixed(1), frac: f }));
    this._drawYGrid(ctx, left, top, plotW, plotH, ticks, v => (this.lang === 'zh' ? `${v.toFixed(1)}米` : `${v.toFixed(1)}m`));

    const yOf = val => (val === null || val === undefined ? null : top + plotH - (val / yMax) * plotH);
    const ecmwfY = h => yOf(h.ecmwfWaveHeight ?? h.waveHeight);
    ecmwfY.baseY = top + plotH;

    this._drawLine(ctx, hours, start, end, xAt, ecmwfY, '#38bdf8', 2.5, [], 0.13);
    this._drawLine(ctx, hours, start, end, xAt, h => yOf(h.swellHeight), '#2dd4bf', 1.9);
    this._drawLine(ctx, hours, start, end, xAt, h => yOf(h.windWaveHeight), '#fb923c', 1.8, [4, 3]);
  }

  _drawWindMode(ctx, hours, start, end, xAt, top, plotW, plotH, left) {
    let maxKt = 25;
    for (let i = start; i <= end; i++) {
      maxKt = Math.max(maxKt, hours[i].windGustKt ?? 0, hours[i].windSpeedKt ?? 0);
    }
    const yMax = Math.ceil(maxKt / 10) * 10;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => ({ val: Math.round(f * yMax), frac: f }));
    this._drawYGrid(ctx, left, top, plotW, plotH, ticks, v => (this.lang === 'zh' ? `${v}节` : `${v}kt`));

    const yOf = val => (val === null || val === undefined ? null : top + plotH - (val / yMax) * plotH);
    const windY = h => yOf(h.windSpeedKt);
    windY.baseY = top + plotH;

    this._drawLine(ctx, hours, start, end, xAt, h => yOf(h.windGustKt), 'rgba(251, 146, 60, 0.55)', 1.3, [3, 3]);
    this._drawLine(ctx, hours, start, end, xAt, windY, '#f59e0b', 2.4, [], 0.12);
    this._drawLine(ctx, hours, start, end, xAt, h => (h.currentSpeedKt !== null ? yOf(h.currentSpeedKt * 10) : null), '#34d399', 2.0);

    for (let i = start; i <= end; i += 2) {
      const h = hours[i];
      if ((h.opposingCurrentFactor ?? 0) > 0.35 && (h.currentSpeedKt ?? 0) >= 0.5) {
        const x = xAt(i);
        const y = yOf(h.currentSpeedKt * 10);
        ctx.fillStyle = '#f87171';
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  _drawRainMode(ctx, hours, start, end, xAt, top, plotW, plotH, left) {
    let maxLoad = 20;
    let maxHourlyRain = 4;
    let maxFlow = 0;
    for (let i = start; i <= end; i++) {
      maxLoad = Math.max(maxLoad, hours[i].rainLoadMm ?? 0);
      maxHourlyRain = Math.max(maxHourlyRain, hours[i].catchmentRainMm ?? 0);
      if (hours[i].primaryFlowM3s !== null && hours[i].primaryFlowM3s !== undefined) {
        maxFlow = Math.max(maxFlow, hours[i].primaryFlowM3s);
      }
    }
    const yMaxLoad = Math.ceil(maxLoad / 10) * 10 + 5;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => ({ val: Math.round(f * yMaxLoad), frac: f }));
    this._drawYGrid(ctx, left, top, plotW, plotH, ticks, v => (this.lang === 'zh' ? `${v}mm` : `${v}mm`));

    const barW = Math.max(1.6, plotW / Math.max(1, end - start));
    for (let i = start; i <= end; i++) {
      const r = hours[i].catchmentRainMm || 0;
      if (r <= 0) continue;
      ctx.fillStyle = hours[i].rainSource === 'gwrc'
        ? 'rgba(56, 189, 248, 0.78)'
        : 'rgba(125, 211, 252, 0.42)';
      const barH = Math.min(plotH * 0.85, (r / Math.max(8, maxHourlyRain)) * plotH * 0.65);
      ctx.fillRect(xAt(i) - barW * 0.5, top + plotH - barH, barW, barH);
    }

    const yOfLoad = val => (val === null || val === undefined ? null : top + plotH - (val / yMaxLoad) * plotH);
    const loadY = h => yOfLoad(h.rainLoadMm);
    loadY.baseY = top + plotH;
    this._drawLine(ctx, hours, start, end, xAt, loadY, '#f59e0b', 2.4, [], 0.13);

    if (maxFlow > 0) {
      const flowScale = Math.ceil(maxFlow / 10) * 10;
      const yOfFlow = h => {
        if (h.primaryFlowM3s === null || h.primaryFlowM3s === undefined) return null;
        return top + plotH - (h.primaryFlowM3s / flowScale) * plotH * 0.92;
      };
      this._drawLine(ctx, hours, start, end, xAt, yOfFlow, '#34d399', 2.0);
    }
  }

  _drawTideMode(ctx, hours, start, end, xAt, top, plotW, plotH, left) {
    let minTide = -0.8, maxTide = 0.8;
    let minP = 1000, maxP = 1025;
    for (let i = start; i <= end; i++) {
      const sl = hours[i].seaLevelM;
      const pr = hours[i].pressureHpa;
      if (sl !== null && sl !== undefined) {
        minTide = Math.min(minTide, sl);
        maxTide = Math.max(maxTide, sl);
      }
      if (pr !== null && pr !== undefined) {
        minP = Math.min(minP, pr);
        maxP = Math.max(maxP, pr);
      }
    }
    const tidePad = 0.15;
    minTide = Math.floor((minTide - tidePad) * 10) / 10;
    maxTide = Math.ceil((maxTide + tidePad) * 10) / 10;
    const pMin = Math.floor(minP / 5) * 5;
    const pMax = Math.ceil(maxP / 5) * 5;

    const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => ({
      val: +(minTide + f * (maxTide - minTide)).toFixed(1),
      frac: f,
    }));
    this._drawYGrid(ctx, left, top, plotW, plotH, ticks, v => `${v >= 0 ? '+' : ''}${v.toFixed(1)}m`);

    // Sea level / Tide wave (cyan filled)
    const yOfTide = h => {
      if (h.seaLevelM === null || h.seaLevelM === undefined) return null;
      const frac = (h.seaLevelM - minTide) / Math.max(0.2, maxTide - minTide);
      return top + plotH - frac * plotH;
    };
    yOfTide.baseY = top + plotH;
    this._drawLine(ctx, hours, start, end, xAt, yOfTide, '#38bdf8', 2.4, [], 0.14);

    // Barometric Pressure (amber dashed) scaled into chart height
    const yOfP = h => {
      if (h.pressureHpa === null || h.pressureHpa === undefined) return null;
      const frac = (h.pressureHpa - pMin) / Math.max(5, pMax - pMin);
      return top + plotH - frac * plotH;
    };
    this._drawLine(ctx, hours, start, end, xAt, yOfP, '#f59e0b', 2.0, [5, 3]);
  }

  _drawTooltip(ctx, h, hx, top, W, left, right) {
    const isZh = this.lang === 'zh';
    const isFishing = this.dataset?.site?.activity === 'fishing';
    const lines = [
      `${formatShortDate(h.dateKey, this.lang)} ${h.time.slice(11, 16)}`,
    ];

    if (this.mode === 'scores' && h.scores) {
      if (isFishing) {
        if (isZh) {
          lines.push(`出海 ${h.scores.overall}分 · 船况 ${h.scores.calm} · 作钓 ${h.scores.vis}（${plainTideZh(h.tideState)}）`);
        } else {
          lines.push(`Fish ${h.scores.overall} · Boat ${h.scores.calm} · Drift/Bite ${h.scores.vis} (${plainTideEn(h.tideState)})`);
        }
      } else if (isZh) {
        const vz = plainVisLabelZh(h.scores.vis);
        lines.push(`综合 ${h.scores.overall}分 · 平稳 ${h.scores.calm} · 清澈 ${h.scores.vis}（${vz.range}）`);
      } else {
        lines.push(`Dive ${h.scores.overall} · Calm ${h.scores.calm} · Vis ${h.scores.vis} (${h.scores.visEst.label})`);
      }
    } else if (this.mode === 'waves') {
      if (isZh) {
        lines.push(`总浪高 ${(h.ecmwfWaveHeight ?? h.waveHeight ?? 0).toFixed(1)}米 · 涌浪 ${(h.swellHeight ?? 0).toFixed(1)}米 (${compassLabel(h.swellDir, 'zh')}向)`);
        lines.push(`风吹碎浪 ${(h.windWaveHeight ?? 0).toFixed(1)}米`);
      } else {
        lines.push(`ECMWF WAM ${(h.ecmwfWaveHeight ?? h.waveHeight ?? 0).toFixed(2)}m · Swell ${(h.swellHeight ?? 0).toFixed(2)}m @ ${Math.round(h.swellPeriod ?? 0)}s ${compassLabel(h.swellDir, 'en')}`);
        lines.push(`Wind-wave ${(h.windWaveHeight ?? 0).toFixed(2)}m @ ${(h.windWavePeriod ?? 0).toFixed(1)}s`);
      }
    } else if (this.mode === 'wind') {
      if (isZh) {
        lines.push(`${compassLabel(h.windDir, 'zh')}风 ${Math.round(h.windSpeedKt ?? 0)}节（阵风 ${Math.round(h.windGustKt ?? 0)}节）`);
        if (h.currentSpeedKt !== null) {
          lines.push(`水流 ${h.currentSpeedKt.toFixed(1)}节 → 流向${compassLabel(h.currentDir, 'zh')}`);
        }
      } else {
        lines.push(`Wind ${Math.round(h.windSpeedKt ?? 0)}kt (gust ${Math.round(h.windGustKt ?? 0)}kt) ${compassLabel(h.windDir, 'en')}`);
        if (h.currentSpeedKt !== null) {
          lines.push(`Current ${h.currentSpeedKt.toFixed(2)}kt → ${compassLabel(h.currentDir, 'en')}`);
        }
      }
    } else if (this.mode === 'tide') {
      if (isZh) {
        lines.push(`潮位 ${h.seaLevelM !== null ? `${h.seaLevelM >= 0 ? '+' : ''}${h.seaLevelM.toFixed(2)}米` : '—'} · ${plainTideZh(h.tideState)}`);
        lines.push(`气压 ${h.pressureHpa !== null ? `${Math.round(h.pressureHpa)} hPa` : '—'} · 水温 ${h.sstC !== null ? `${h.sstC.toFixed(1)}°C` : '—'}`);
      } else {
        lines.push(`Sea level ${h.seaLevelM !== null ? `${h.seaLevelM >= 0 ? '+' : ''}${h.seaLevelM.toFixed(2)}m` : '—'} (${plainTideEn(h.tideState)})`);
        lines.push(`Barometer ${h.pressureHpa !== null ? `${Math.round(h.pressureHpa)} hPa` : '—'} (${(h.pressureTrend6h ?? 0) >= 0 ? '+' : ''}${h.pressureTrend6h ?? 0} /6h)`);
      }
    } else if (this.mode === 'rain') {
      if (isZh) {
        const src = h.rainSource === 'gwrc' ? '实测' : '预报';
        lines.push(`降雨 ${(h.catchmentRainMm ?? 0).toFixed(1)}毫米/时 (${src}) · 近3天 ${(h.rain72h ?? 0).toFixed(0)}毫米`);
        if (h.primaryFlowM3s !== null && h.primaryFlowM3s !== undefined) {
          lines.push(`附近河流水量: ${h.primaryFlowM3s.toFixed(1)} m³/s`);
        }
      } else {
        const src = h.rainSource === 'gwrc' ? 'GWRC gauge' : 'ECMWF fcst';
        lines.push(`Rain ${(h.catchmentRainMm ?? 0).toFixed(1)}mm/h (${src}) · Load ${(h.rainLoadMm ?? 0).toFixed(1)}mm`);
        if (h.primaryFlowM3s !== null && h.primaryFlowM3s !== undefined) {
          lines.push(`${h.primaryFlowLabel || 'River'}: ${h.primaryFlowM3s.toFixed(1)} m³/s · 72h rain ${(h.rain72h ?? 0).toFixed(1)}mm`);
        } else {
          lines.push(`72h catchment sum: ${(h.rain72h ?? 0).toFixed(1)}mm`);
        }
      }
    }

    ctx.font = '500 11.5px "JetBrains Mono", "PingFang SC", sans-serif';
    const maxW = Math.max(...lines.map(l => ctx.measureText(l).width));
    const boxW = maxW + 18;
    const boxH = lines.length * 17 + 12;
    let bx = hx + 10;
    if (bx + boxW > W - right) bx = hx - boxW - 10;
    bx = Math.max(left, bx);
    const by = top + 6;

    ctx.fillStyle = 'rgba(10, 22, 34, 0.95)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 7);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    lines.forEach((line, idx) => {
      ctx.fillStyle = idx === 0 ? '#e6f2fa' : '#b7d4ea';
      ctx.fillText(line, bx + 9, by + 18 + idx * 17);
    });
  }
}
