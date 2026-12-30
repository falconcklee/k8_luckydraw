/* ════════════════════════════════════════════════════════════════
   Weighted prize wheel — canvas renderer + spin engine
   Pointer sits at 12 o'clock. Wheel-local angles are measured
   clockwise from 12 o'clock, so the slice under the pointer is the
   one containing  (-rotation) mod 2π.
   ════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  // Radius of the centre well, as a fraction of the wheel radius. Must stay in
  // step with `.hub { width: 27% }` in the stylesheet — the hub sits on top of
  // the canvas and covers this area.
  const HUB_R = 0.28;

  class Wheel {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {{onTick?:Function}} opts
     */
    constructor(canvas, opts = {}) {
      this.canvas   = canvas;
      this.ctx      = canvas.getContext('2d');
      this.onTick   = opts.onTick || null;
      this.segments = [];          // {label, weight, color, text, start, end, mid}
      this.rotation = -0.22;       // radians, clockwise
      this.spinning = false;
      this.showLabels = true;
      this.highlight  = -1;
      this.w = this.h = this.cx = this.cy = this.radius = 0;
      this._glowRaf = 0;
      this._lastTickAt = 0;
      this._lastIndex = -1;
      this.resize();
    }

    /* ── geometry ────────────────────────────────────────────── */
    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr  = Math.min(global.devicePixelRatio || 1, 2.5);
      this.w = Math.max(1, rect.width);
      this.h = Math.max(1, rect.height);
      this.canvas.width  = Math.round(this.w * dpr);
      this.canvas.height = Math.round(this.h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.cx = this.w / 2;
      this.cy = this.h / 2;
      this.radius = Math.min(this.w, this.h) / 2 - 6;
      this.draw();
    }

    /**
     * Every slice is drawn the same size. Weight decides how likely an entry
     * is to win — it deliberately does NOT decide how much of the wheel it
     * takes up, so the odds are not readable from the geometry.
     * @param {Array<{label:string,weight:number,color:string,text:string}>} items
     */
    setItems(items) {
      this.segments = [];
      const n = items.length;
      if (n > 0) {
        const span = TAU / n;
        items.forEach((it, i) => {
          const start = i * span;
          this.segments.push({
            label: it.label, weight: it.weight, color: it.color, text: it.text,
            line: it.line || 'rgba(2,8,5,.55)',
            start, end: start + span, mid: start + span / 2, span
          });
        });
        // absorb float drift into the last slice so the ring closes exactly
        const last = this.segments[n - 1];
        last.end = TAU;
        last.span = last.end - last.start;
      }
      if (this.highlight >= this.segments.length) this.setHighlight(-1);
      this.draw();
    }

    setShowLabels(v) { this.showLabels = !!v; this.draw(); }

    indexAtPointer(rotation = this.rotation) {
      if (!this.segments.length) return -1;
      let a = (-rotation) % TAU;
      if (a < 0) a += TAU;
      for (let i = 0; i < this.segments.length; i++) {
        if (a >= this.segments[i].start && a < this.segments[i].end) return i;
      }
      return this.segments.length - 1;
    }

    /* ── painting ────────────────────────────────────────────── */
    draw() {
      const ctx = this.ctx, R = this.radius;
      ctx.clearRect(0, 0, this.w, this.h);
      if (R <= 0) return;

      ctx.save();
      ctx.translate(this.cx, this.cy);

      if (!this.segments.length) { this._drawEmpty(ctx, R); ctx.restore(); return; }

      ctx.save();
      ctx.rotate(this.rotation - Math.PI / 2);   // local angle 0 → 12 o'clock

      const single = this.segments.length === 1;

      // wedges
      this.segments.forEach(seg => {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, R, seg.start, seg.end);
        ctx.closePath();
        ctx.fillStyle = seg.color;
        ctx.fill();
        if (!single) {
          // contrast-aware divider — the only cue between slices in 1-colour mode
          ctx.strokeStyle = seg.line;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      });

      // depth shading
      const shade = ctx.createRadialGradient(0, 0, R * 0.05, 0, 0, R);
      shade.addColorStop(0,    'rgba(0,0,0,.14)');
      shade.addColorStop(0.35, 'rgba(0,0,0,.05)');
      shade.addColorStop(0.62, 'rgba(0,0,0,0)');
      shade.addColorStop(0.84, 'rgba(255,255,255,.045)');
      shade.addColorStop(1,    'rgba(0,0,0,.2)');
      ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU);
      ctx.fillStyle = shade; ctx.fill();

      // winner highlight
      if (this.highlight >= 0 && this.highlight < this.segments.length) {
        const seg = this.segments[this.highlight];
        const p = 0.5 + 0.5 * Math.sin(performance.now() / 260);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, seg.start, seg.end); ctx.closePath();
        ctx.fillStyle = `rgba(255,255,255,${0.1 + p * 0.16})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(255,255,255,${0.5 + p * 0.4})`;
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // labels
      if (this.showLabels) this._drawLabels(ctx, R);

      // rim + studs
      this._drawRim(ctx, R, single);

      ctx.restore();

      // centre well (the HTML hub sits on top of this)
      ctx.beginPath(); ctx.arc(0, 0, R * (HUB_R - 0.02), 0, TAU);
      ctx.fillStyle = '#04070a'; ctx.fill();

      ctx.restore();
    }

    _drawLabels(ctx, R) {
      // The HTML hub (plus its dashed ring) covers ~HUB_R; labels must stop
      // outside it or long names get swallowed by the centre.
      const inner = R * HUB_R + 12;
      const outer = R - 16;
      const maxW  = outer - inner;
      const mid   = (inner + outer) / 2;                 // labels sit centred in the band

      this.segments.forEach(seg => {
        if (seg.span < 0.045) return;                    // too thin to read
        // cap by the wedge thickness around mid-radius so neighbours don't collide
        const px = Math.max(9, Math.min(20, seg.span * R * 0.42, R / 11));
        ctx.save();
        ctx.rotate(seg.mid);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${px}px "Inter", -apple-system, "Segoe UI", Roboto, sans-serif`;

        // long names get two lines when the wedge is thick enough to hold them
        let lines = [seg.label];
        if (ctx.measureText(seg.label).width > maxW &&
            seg.span * R * 0.55 > px * 2.4 && /\s/.test(seg.label.trim())) {
          lines = this._wrap(ctx, seg.label, maxW);
        }
        lines = lines.map(l => this._fit(ctx, l, maxW));

        const step = px * 1.12;
        const y0 = -((lines.length - 1) * step) / 2;
        lines.forEach((line, i) => {
          const y = y0 + i * step;
          ctx.fillStyle = 'rgba(0,0,0,.45)';
          ctx.fillText(line, mid + 1, y + 1.4);          // soft drop shadow
          ctx.fillStyle = seg.text;
          ctx.fillText(line, mid, y);
        });
        ctx.restore();
      });
    }

    /**
     * Split into two lines: prefer a split where both lines fit uncut, and
     * among those the most balanced one.
     */
    _wrap(ctx, text, maxW) {
      const words = text.trim().split(/\s+/);
      if (words.length < 2) return [text];
      let best = null;
      for (let i = 1; i < words.length; i++) {
        const a = words.slice(0, i).join(' ');
        const b = words.slice(i).join(' ');
        const wa = ctx.measureText(a).width, wb = ctx.measureText(b).width;
        const widest = Math.max(wa, wb);
        const score = (widest <= maxW ? 0 : 1e6) + widest;
        if (!best || score < best.score) best = { score, lines: [a, b] };
      }
      return best.lines;
    }

    _fit(ctx, text, maxW) {
      if (ctx.measureText(text).width <= maxW) return text;
      let lo = 1, hi = text.length;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (ctx.measureText(text.slice(0, mid) + '…').width <= maxW) lo = mid; else hi = mid - 1;
      }
      return text.slice(0, lo).trimEnd() + '…';
    }

    _drawRim(ctx, R, single) {
      const band = Math.max(7, R * 0.045);

      ctx.beginPath(); ctx.arc(0, 0, R - band / 2, 0, TAU);
      const g = ctx.createLinearGradient(-R, -R, R, R);
      g.addColorStop(0,   '#0a1a10');
      g.addColorStop(0.5, '#123a22');
      g.addColorStop(1,   '#06120b');
      ctx.strokeStyle = g; ctx.lineWidth = band; ctx.stroke();

      ctx.beginPath(); ctx.arc(0, 0, R - 1, 0, TAU);
      ctx.strokeStyle = 'rgba(77,234,119,.55)'; ctx.lineWidth = 2; ctx.stroke();

      ctx.beginPath(); ctx.arc(0, 0, R - band, 0, TAU);
      ctx.strokeStyle = 'rgba(77,234,119,.28)'; ctx.lineWidth = 1.5; ctx.stroke();

      // studs on the slice boundaries
      if (!single) {
        const r = R - band / 2;
        ctx.fillStyle = '#7bf1a8';
        this.segments.forEach(seg => {
          const x = Math.cos(seg.start) * r, y = Math.sin(seg.start) * r;
          ctx.beginPath(); ctx.arc(x, y, Math.max(1.8, band * 0.19), 0, TAU); ctx.fill();
        });
      }
    }

    _drawEmpty(ctx, R) {
      ctx.beginPath(); ctx.arc(0, 0, R - 4, 0, TAU);
      ctx.setLineDash([10, 12]);
      ctx.strokeStyle = 'rgba(77,234,119,.3)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(0, 0, R * 0.62, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,.02)'; ctx.fill();
    }

    /* ── highlight loop ──────────────────────────────────────── */
    setHighlight(index) {
      this.highlight = index;
      if (this._glowRaf) { cancelAnimationFrame(this._glowRaf); this._glowRaf = 0; }
      if (index < 0) { this.draw(); return; }
      const loop = () => {
        if (this.highlight < 0 || this.spinning) { this._glowRaf = 0; return; }
        this.draw();
        this._glowRaf = requestAnimationFrame(loop);
      };
      this._glowRaf = requestAnimationFrame(loop);
    }

    /* ── spin ────────────────────────────────────────────────── */
    /**
     * Rotate so that `index` ends up under the pointer.
     * @returns {Promise<number>} resolves with the landed index
     */
    spinTo(index, { duration = 6000, turns = 6 } = {}) {
      if (this.spinning || !this.segments.length) return Promise.resolve(-1);
      const seg = this.segments[index];
      if (!seg) return Promise.resolve(-1);

      this.setHighlight(-1);
      this.spinning = true;

      // Land somewhere inside the slice, but away from its edges. The usable
      // window must never exceed the slice itself or a hair-thin slice (a tiny
      // weight next to a huge one) would overshoot into its neighbour.
      const pad    = Math.min(seg.span * 0.3, 0.06);
      const inner  = Math.max(0, seg.span - pad * 2);
      const target = Math.min(seg.start + pad + Math.random() * inner,
                              seg.end - seg.span * 1e-6);

      const from = this.rotation;
      // rotation must satisfy  rotation ≡ -target (mod TAU), and travel `turns` full spins
      let to = -target;
      while (to <= from) to += TAU;
      to += TAU * Math.max(1, Math.round(turns) - 1);

      const settle = 460;                        // damped wobble at the end
      const total  = duration + settle;
      const t0     = performance.now();
      this._lastIndex = this.indexAtPointer(from);

      return new Promise(resolve => {
        const step = now => {
          const el = now - t0;

          if (el < duration) {
            const t = el / duration;
            const e = 1 - Math.pow(1 - t, 3.7);          // ease-out
            this.rotation = from + (to - from) * e;
          } else if (el < total) {
            const t = (el - duration) / settle;
            const wob = Math.sin(t * Math.PI * 3) * 0.016 * Math.pow(1 - t, 2.2);
            this.rotation = to + wob;
          } else {
            this.rotation = to;
          }

          // tick when a new slice passes the pointer
          const idx = this.indexAtPointer();
          if (idx !== this._lastIndex) {
            this._lastIndex = idx;
            if (this.onTick && now - this._lastTickAt > 32) {
              this._lastTickAt = now;
              this.onTick(Math.min(1, el / duration));
            }
          }

          this.draw();

          if (el < total) {
            requestAnimationFrame(step);
          } else {
            this.spinning = false;
            const landed = this.indexAtPointer();
            this.setHighlight(landed);
            resolve(landed);
          }
        };
        requestAnimationFrame(step);
      });
    }
  }

  global.Wheel = Wheel;
})(window);
