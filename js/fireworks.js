/* ════════════════════════════════════════════════════════════════
   Fireworks + confetti particle show  (no dependencies)
   Usage:  const fx = new Fireworks(canvasEl);  fx.start(6000);  fx.stop();
   ════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  const PALETTE = [
    '#4dea77', '#22c55e', '#a7f3c4', '#ffffff',
    '#12d18a', '#7bf1a8', '#e8fff0', '#2ee85c'
  ];
  const ACCENT = ['#ffd166', '#7dd3fc', '#c4b5fd'];

  const rand  = (a, b) => a + Math.random() * (b - a);
  const pick  = arr => arr[(Math.random() * arr.length) | 0];

  class Fireworks {
    constructor(canvas) {
      this.canvas   = canvas;
      this.ctx      = canvas.getContext('2d');
      this.dpr      = 1;
      this.w = 0; this.h = 0;
      this.sparks   = [];
      this.rockets  = [];
      this.confetti = [];
      this.running  = false;
      this.raf      = 0;
      this.endAt    = 0;
      this.lastTs   = 0;
      this.nextShot = 0;
      this._onResize = () => this.resize();
    }

    /* ── sizing ──────────────────────────────────────────────── */
    resize() {
      const r = this.canvas.getBoundingClientRect();
      this.dpr = Math.min(global.devicePixelRatio || 1, 2);
      this.w = Math.max(1, r.width);
      this.h = Math.max(1, r.height);
      this.canvas.width  = Math.round(this.w * this.dpr);
      this.canvas.height = Math.round(this.h * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    /* ── lifecycle ───────────────────────────────────────────── */
    start(duration = 6500) {
      this.stop();
      this.resize();
      global.addEventListener('resize', this._onResize);

      this.sparks.length = this.rockets.length = this.confetti.length = 0;
      this.running  = true;
      this.endAt    = duration;
      this.elapsed  = 0;
      this.lastTs   = 0;
      this.nextShot = 0;

      // opening salvo — two bursts around the centre + a confetti cannon
      this.burst(this.w * 0.5, this.h * 0.4, 110, 1.35);
      setTimeout(() => this.running && this.burst(this.w * 0.28, this.h * 0.32, 70, 1.05), 220);
      setTimeout(() => this.running && this.burst(this.w * 0.72, this.h * 0.34, 70, 1.05), 380);
      this.confettiCannon(90);

      this.raf = requestAnimationFrame(ts => this.frame(ts));
    }

    stop() {
      this.running = false;
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      global.removeEventListener('resize', this._onResize);
      if (this.ctx && this.w) this.ctx.clearRect(0, 0, this.w, this.h);
      this.sparks.length = this.rockets.length = this.confetti.length = 0;
    }

    /* ── emitters ────────────────────────────────────────────── */
    launch() {
      const x = rand(this.w * 0.12, this.w * 0.88);
      this.rockets.push({
        x, y: this.h + 8,
        vx: rand(-0.35, 0.35),
        vy: -rand(7.4, 10.4),
        color: Math.random() < 0.78 ? pick(PALETTE) : pick(ACCENT),
        target: rand(this.h * 0.14, this.h * 0.46),
        trail: []
      });
    }

    burst(x, y, count = 70, scale = 1) {
      const base = Math.random() < 0.75 ? pick(PALETTE) : pick(ACCENT);
      const dual = Math.random() < 0.45 ? pick(PALETTE) : null;
      const ring = Math.random() < 0.35;                 // ring vs. spherical burst
      for (let i = 0; i < count; i++) {
        const a = ring ? (i / count) * Math.PI * 2 + rand(-0.03, 0.03) : rand(0, Math.PI * 2);
        const sp = (ring ? rand(4.4, 5.4) : rand(0.6, 6.2)) * scale;
        this.sparks.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 0,
          max: rand(0.75, 1.5),
          color: dual && i % 2 ? dual : base,
          size: rand(1.3, 2.9),
          trail: []
        });
      }
      // bright core flash
      this.sparks.push({ x, y, vx: 0, vy: 0, life: 0, max: 0.18, color: '#ffffff', size: 16, trail: [], flash: true });
    }

    confettiCannon(count = 80) {
      for (let i = 0; i < count; i++) {
        const left = i % 2 === 0;
        this.confetti.push({
          x: left ? -10 : this.w + 10,
          y: rand(this.h * 0.55, this.h * 0.95),
          vx: (left ? 1 : -1) * rand(5, 12),
          vy: -rand(5, 13),
          w: rand(5, 11), h: rand(8, 15),
          rot: rand(0, Math.PI * 2), vr: rand(-0.28, 0.28),
          color: Math.random() < 0.72 ? pick(PALETTE) : pick(ACCENT),
          life: 0, max: rand(3.4, 5.4),
          sway: rand(0, Math.PI * 2)
        });
      }
    }

    /* ── loop ────────────────────────────────────────────────── */
    frame(ts) {
      if (!this.running) return;
      if (!this.lastTs) this.lastTs = ts;
      const dt = Math.min((ts - this.lastTs) / 1000, 0.05);   // clamp big tab-switch jumps
      this.lastTs = ts;
      this.elapsed += dt * 1000;

      const emitting = this.elapsed < this.endAt;
      if (emitting) {
        this.nextShot -= dt * 1000;
        if (this.nextShot <= 0) {
          this.launch();
          if (Math.random() < 0.35) this.launch();
          this.nextShot = rand(240, 520);
        }
        if (Math.random() < dt * 1.1) this.confettiCannon(26);
      }

      this.update(dt);
      this.render();

      if (!emitting && !this.sparks.length && !this.rockets.length && !this.confetti.length) {
        this.stop();
        return;
      }
      this.raf = requestAnimationFrame(t => this.frame(t));
    }

    update(dt) {
      const g = 9.4, k = dt * 60;

      // rockets
      for (let i = this.rockets.length - 1; i >= 0; i--) {
        const r = this.rockets[i];
        r.trail.push(r.x, r.y);
        if (r.trail.length > 14) r.trail.splice(0, 2);
        r.x += r.vx * k;
        r.y += r.vy * k;
        r.vy += g * dt * 2.4;
        if (r.vy >= -1.2 || r.y <= r.target) {
          this.burst(r.x, r.y, (48 + Math.random() * 55) | 0, rand(0.85, 1.25));
          this.rockets.splice(i, 1);
        }
      }

      // sparks
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const s = this.sparks[i];
        s.life += dt;
        if (s.life >= s.max) { this.sparks.splice(i, 1); continue; }
        if (s.flash) continue;
        s.trail.push(s.x, s.y);
        if (s.trail.length > 8) s.trail.splice(0, 2);
        s.x += s.vx * k;
        s.y += s.vy * k;
        s.vy += g * dt * 1.5;
        const drag = Math.pow(0.972, k);
        s.vx *= drag; s.vy *= drag;
      }

      // confetti
      for (let i = this.confetti.length - 1; i >= 0; i--) {
        const c = this.confetti[i];
        c.life += dt;
        if (c.life >= c.max || c.y > this.h + 60) { this.confetti.splice(i, 1); continue; }
        c.sway += dt * 3.4;
        c.x += (c.vx + Math.sin(c.sway) * 1.6) * k;
        c.y += c.vy * k;
        c.vy += g * dt * 1.5;
        c.vx *= Math.pow(0.985, k);
        if (c.vy > 7.5) c.vy = 7.5;
        c.rot += c.vr * k;
      }
    }

    render() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.w, this.h);
      ctx.globalCompositeOperation = 'lighter';

      // rocket trails
      ctx.lineCap = 'round';
      for (const r of this.rockets) {
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        for (let i = r.trail.length - 2; i >= 0; i -= 2) ctx.lineTo(r.trail[i], r.trail[i + 1]);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(r.x, r.y, 2.2, 0, 6.2832); ctx.fill();
      }

      // sparks
      for (const s of this.sparks) {
        const t = 1 - s.life / s.max;
        const a = t * t;
        if (s.flash) {
          ctx.globalAlpha = a * 0.9;
          const grd = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.size * 4);
          grd.addColorStop(0, '#ffffff');
          grd.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = grd;
          ctx.beginPath(); ctx.arc(s.x, s.y, s.size * 4, 0, 6.2832); ctx.fill();
          continue;
        }
        ctx.globalAlpha = a * 0.55;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size * 0.9;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        for (let i = s.trail.length - 2; i >= 0; i -= 2) ctx.lineTo(s.trail[i], s.trail[i + 1]);
        ctx.stroke();

        ctx.globalAlpha = a;
        ctx.fillStyle = s.color;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.size, 0, 6.2832); ctx.fill();
      }

      // confetti (normal blending so darker colours stay readable)
      ctx.globalCompositeOperation = 'source-over';
      for (const c of this.confetti) {
        const t = c.life / c.max;
        ctx.globalAlpha = t > 0.75 ? (1 - t) / 0.25 : 1;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        const sq = Math.abs(Math.cos(c.sway * 0.8));           // fake 3-D flutter
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h * (0.35 + sq * 0.65));
        ctx.restore();
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  global.Fireworks = Fireworks;
})(window);
