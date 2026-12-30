/* ════════════════════════════════════════════════════════════════
   0xKrypton8IGHT · Lucky Draw — application logic
   100% local: no network calls, state lives in localStorage.
   ════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ── brand assets ────────────────────────────────────────────
     Swap these paths to use your own exported logo files
     (e.g. 'assets/logo-mark.png'). Nothing else needs to change. */
  const LOGO = {
    mark:     'assets/logo-mark.svg',
    wordmark: 'assets/logo-wordmark.svg'
  };

  /* Background music. Swap the path to use a different track — any format the
     browser can play (.mp3, .m4a, .ogg, .wav). */
  const MUSIC = { src: 'assets/krypton_8_song.mp3', volume: 0.35 };

  const STORE_KEY = 'k8_wheelspin_v1';
  const $  = id => document.getElementById(id);

  /* ── state ───────────────────────────────────────────────────── */
  /* wheel palette: colour 1, colour 2, and a mid tone for 3-colour mode */
  const BRAND_COLORS = ['#21ca50', '#14431f', '#17853a'];
  /* declared up here because normalise() runs before the colour helpers below */
  const HEX = /^#([0-9a-f]{6})$/i;

  const DEFAULTS = () => ({
    title: '0xKrypton8IGHT Lucky Draw',
    info : 'Community Airdrop Night · Round 1\nWinners must be present at the booth to claim.',
    items: [
      { id: uid(), label: '1,000 USDT',        weight: 1,  enabled: true },
      { id: uid(), label: 'Hardware Wallet',   weight: 3,  enabled: true },
      { id: uid(), label: 'NFT Whitelist Spot',weight: 5,  enabled: true },
      { id: uid(), label: '100 USDT',          weight: 8,  enabled: true },
      { id: uid(), label: 'Limited Hoodie',    weight: 10, enabled: true },
      { id: uid(), label: 'Sticker Pack',      weight: 14, enabled: true },
      { id: uid(), label: 'Try Again',         weight: 18, enabled: true }
    ],
    history: [],
    options: { duration: 6, turns: 6, removeWinner: false, sound: true, fx: true, labels: true, music: true },
    colors: { mode: 2, list: BRAND_COLORS.slice() }
  });

  let state = load() || DEFAULTS();
  let wheel, fx, lastWinner = null, activeCache = [], pendingSync = false;

  /* ── helpers ─────────────────────────────────────────────────── */
  function uid() {
    return 'i' + Math.random().toString(36).slice(2, 9) + (uid.n = (uid.n || 0) + 1);
  }

  function rnd() {                                   // fair, unbiased [0,1)
    try {
      const a = new Uint32Array(1);
      crypto.getRandomValues(a);
      return a[0] / 4294967296;
    } catch (_) { return Math.random(); }
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (_) {/* private mode */}
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      return normalise(JSON.parse(raw));
    } catch (err) {
      // fail safe, but never silently — a bug in here would wipe the setup
      console.warn('[wheelspin] saved setup could not be read, using defaults:', err);
      return null;
    }
  }

  function normalise(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const d = DEFAULTS();
    return {
      title  : typeof obj.title === 'string' ? obj.title : d.title,
      info   : typeof obj.info  === 'string' ? obj.info  : '',
      items  : Array.isArray(obj.items) ? obj.items.slice(0, 500).map(it => ({
                 id     : typeof it.id === 'string' ? it.id : uid(),
                 label  : String(it.label ?? 'Item').slice(0, 60),
                 weight : clampWeight(it.weight),
                 enabled: it.enabled !== false
               })) : d.items,
      history: Array.isArray(obj.history) ? obj.history.slice(0, 300).map(h => ({
                 label: String(h.label ?? ''), at: String(h.at ?? ''), title: String(h.title ?? '')
               })) : [],
      options: readOptions(obj.options, d.options),
      colors : readColors(obj.colors, d.colors)
    };
  }

  function readColors(c, d) {
    c = (c && typeof c === 'object') ? c : {};
    const mode = c.mode === 'rainbow' ? 'rainbow'
      : ([1, 2, 3].includes(Number(c.mode)) ? Number(c.mode) : d.mode);
    const list = d.list.slice();
    if (Array.isArray(c.list)) {
      c.list.slice(0, 3).forEach((v, i) => { if (HEX.test(String(v).trim())) list[i] = String(v).trim().toLowerCase(); });
    }
    return { mode, list };
  }

  function readOptions(o, d) {
    o = (o && typeof o === 'object') ? o : {};
    const num = (v, lo, hi, fb) => {
      const n = Number(v);
      return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb;
    };
    return {
      duration    : num(o.duration, 2, 15, d.duration),
      turns       : Math.round(num(o.turns, 2, 14, d.turns)),
      removeWinner: o.removeWinner === true,
      sound       : o.sound  !== false,
      fx          : o.fx     !== false,
      labels      : o.labels !== false,
      music       : o.music  !== false
    };
  }

  function clampWeight(v) {
    const n = Number(v);
    if (!isFinite(n) || n < 0) return 0;
    return Math.min(n, 1e6);
  }

  const active = () => state.items.filter(it => it.enabled && it.weight > 0);
  const totalWeight = list => list.reduce((s, it) => s + it.weight, 0);

  /* ── wheel colours ───────────────────────────────────────────── */
  function hexToRgb(hex) {
    const m = HEX.exec(String(hex).trim());
    if (!m) return { r: 34, g: 197, b: 94 };
    const v = parseInt(m[1], 16);
    return { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
  }

  function hslToHex(h, s, l) {                       // h 0-360, s/l 0-1
    const a = s * Math.min(l, 1 - l);
    const f = k => {
      const t = (k + h / 30) % 12;
      const c = l - a * Math.max(-1, Math.min(t - 3, 9 - t, 1));
      return Math.round(255 * c).toString(16).padStart(2, '0');
    };
    return '#' + f(0) + f(8) + f(4);
  }

  /** Readable text + a visible divider for any fill colour. */
  function inkFor(hex) {
    const { r, g, b } = hexToRgb(hex);
    const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    return L > 0.35
      ? { text: '#08150c', line: 'rgba(0,0,0,.42)' }
      : { text: '#f2fff7', line: 'rgba(255,255,255,.20)' };
  }

  /**
   * Slice colours. Modes 1/2/3 cycle through the chosen colours; 'rainbow'
   * spreads hues evenly around the wheel.
   */
  function palette(n) {
    const { mode, list } = state.colors;
    const out = [];
    for (let i = 0; i < n; i++) {
      const color = mode === 'rainbow'
        ? hslToHex(Math.round((i / Math.max(1, n)) * 360), 0.72, 0.5)
        : list[i % Math.max(1, Math.min(3, mode))];
      out.push(Object.assign({ color }, inkFor(color)));
    }
    return out;
  }

  let toastTimer;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => { el.hidden = true; }, 300);
    }, 2400);
  }

  /* ── sound (synthesised, no asset files) ─────────────────────── */
  const Sound = {
    ctx: null,
    on() { return state.options.sound; },
    ac() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },
    tick(progress = 0) {
      if (!this.on()) return;
      const ac = this.ac(); if (!ac) return;
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(1500 - progress * 620, t);
      g.gain.setValueAtTime(0.055, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      o.connect(g).connect(ac.destination);
      o.start(t); o.stop(t + 0.05);
    },
    win() {
      if (!this.on()) return;
      const ac = this.ac(); if (!ac) return;
      const t0 = ac.currentTime;
      [0, 4, 7, 12, 16, 19].forEach((semi, i) => {
        const t = t0 + i * 0.085;
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = i > 3 ? 'triangle' : 'sawtooth';
        o.frequency.setValueAtTime(261.63 * Math.pow(2, semi / 12), t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
        o.connect(g).connect(ac.destination);
        o.start(t); o.stop(t + 0.65);
      });
      // shimmer tail
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(1046, t0 + 0.5);
      o.frequency.exponentialRampToValueAtTime(2093, t0 + 1.3);
      g.gain.setValueAtTime(0.0001, t0 + 0.5);
      g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.62);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.5);
      o.connect(g).connect(ac.destination);
      o.start(t0 + 0.5); o.stop(t0 + 1.55);
    }
  };

  /* ── background music ────────────────────────────────────────── */
  const Music = {
    el: null,
    broken: false,

    init() {
      this.el = $('bgm');
      this.el.loop = true;
      this.el.volume = MUSIC.volume;
      this.el.addEventListener('error', () => {
        this.broken = true;
        state.options.music = false;
        renderOptions(); save();
        toast('Background music file could not be loaded');
      });
      this.el.src = MUSIC.src;
    },

    /** Bring playback in line with the current setting. */
    sync() {
      if (!this.el || this.broken) return;
      if (state.options.music) {
        const p = this.el.play();
        // Browsers block audio until the page has been interacted with; the
        // rejection is expected on load and resolves itself on first gesture.
        if (p && p.catch) p.catch(() => {});
      } else {
        this.el.pause();
      }
      this.paint();
    },

    paint() {
      const on = !!state.options.music && !this.broken;
      const b = $('btnMusic');
      b.classList.toggle('is-off', !on);
      b.setAttribute('aria-pressed', String(on));
      b.title = on ? 'Background music: on (M)' : 'Background music: off (M)';
      b.disabled = this.broken;
    },

    toggle() {
      if (this.broken) return;
      state.options.music = !state.options.music;
      save(); renderOptions(); this.sync();
      toast(state.options.music ? 'Music on' : 'Music off');
    }
  };

  /* ── rendering ───────────────────────────────────────────────── */
  function renderHeader() {
    $('eventTitle').textContent = state.title || 'Lucky Draw';
    $('eventInfo').textContent  = state.info || '';
    document.title = (state.title || 'Lucky Draw') + ' — 0xKrypton8IGHT';
  }

  function syncWheel() {
    // never reshape the wheel mid-spin — that would move the slice we are landing on
    if (wheel && wheel.spinning) { pendingSync = true; return; }
    activeCache = active();
    const pal = palette(activeCache.length);
    wheel.setItems(activeCache.map((it, i) => ({
      label: it.label || '—', weight: it.weight,
      color: pal[i].color, text: pal[i].text, line: pal[i].line
    })));
    const empty = activeCache.length === 0;
    $('wheelEmpty').hidden = !empty;
    $('wheelShell').classList.toggle('is-empty', empty);
    $('btnSpin').disabled = empty;
    $('hub').disabled = empty;
    updateStats();
  }

  function updateStats() {
    $('statEntries').textContent = activeCache.length;
    $('statDraws').textContent = state.history.length;
  }

  const TRASH = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6"/><path d="M10 11v6M14 11v6"/></svg>';

  function renderItems() {
    const list = $('itemList');
    list.textContent = '';
    const frag = document.createDocumentFragment();

    state.items.forEach(it => {
      const li = document.createElement('li');
      li.className = 'item' + (it.enabled ? '' : ' is-off');
      li.dataset.id = it.id;

      const dot = document.createElement('span');
      dot.className = 'item__dot';
      li.appendChild(dot);

      const name = document.createElement('input');
      name.className = 'item__name'; name.type = 'text'; name.value = it.label;
      name.maxLength = 60; name.setAttribute('aria-label', 'Item name');
      li.appendChild(name);

      const w = document.createElement('input');
      w.className = 'item__w'; w.type = 'number'; w.min = '0'; w.step = '0.1';
      w.value = String(it.weight); w.setAttribute('aria-label', 'Weight');
      li.appendChild(w);

      const c = document.createElement('span');
      c.className = 'item__chance'; c.textContent = '—';
      li.appendChild(c);

      const tick = document.createElement('label');
      tick.className = 'tick';
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = it.enabled; cb.setAttribute('aria-label', 'Include in draw');
      tick.appendChild(cb);
      tick.appendChild(document.createElement('span'));
      li.appendChild(tick);

      const x = document.createElement('button');
      x.className = 'item__x'; x.type = 'button';
      x.title = 'Remove'; x.setAttribute('aria-label', 'Remove ' + it.label);
      x.innerHTML = TRASH;
      li.appendChild(x);

      frag.appendChild(li);
    });

    list.appendChild(frag);
    $('emptyNote').hidden = state.items.length > 0;
    paintRows();
  }

  /* colour dots + chance percentages, without rebuilding the rows */
  function paintRows() {
    const act = active();
    const pal = palette(act.length);
    const tw  = totalWeight(act);
    const idx = new Map(act.map((it, i) => [it.id, i]));

    $('itemList').querySelectorAll('.item').forEach(li => {
      const it = state.items.find(x => x.id === li.dataset.id);
      if (!it) return;
      const i = idx.get(it.id);
      const dot = li.querySelector('.item__dot');
      const ch  = li.querySelector('.item__chance');
      if (i === undefined) {
        dot.style.background = 'rgba(255,255,255,.12)';
        dot.style.color = 'transparent';
        ch.textContent = '—';
        ch.style.color = 'var(--txt-mute)';
      } else {
        dot.style.background = pal[i].color;
        dot.style.color = pal[i].color;
        const pct = tw > 0 ? (it.weight / tw) * 100 : 0;
        ch.textContent = (pct >= 10 ? pct.toFixed(0) : pct.toFixed(1)) + '%';
        ch.style.color = 'var(--green-bright)';
      }
    });
  }

  function ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd'];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  /** Winners in draw order — first drawn takes first place. */
  function renderBoard() {
    const ol = $('boardList');
    ol.textContent = '';

    state.history.forEach((h, i) => {
      const place = i + 1;
      const li = document.createElement('li');
      li.className = 'board__row' + (place <= 3 ? ` board__row--${place}` : '');

      const rank = document.createElement('span');
      rank.className = 'board__rank';
      rank.textContent = String(place);
      rank.title = ordinal(place) + ' place';

      const name = document.createElement('span');
      name.className = 'board__name';
      name.textContent = h.label;

      const time = document.createElement('span');
      time.className = 'board__time';
      time.textContent = h.at ? new Date(h.at).toLocaleTimeString(undefined,
        { hour: '2-digit', minute: '2-digit' }) : '';

      li.append(rank, name, time);
      ol.appendChild(li);
    });

    const n = state.history.length;
    $('board').hidden = n === 0;
    $('boardCount').textContent = n + (n === 1 ? ' winner' : ' winners');
    $('histCount').textContent = n + (n === 1 ? ' draw' : ' draws');
    ol.scrollTop = ol.scrollHeight;        // keep the newest winner in view (list only, never the page)
    updateStats();
  }

  function renderOptions() {
    const o = state.options;
    $('inpDuration').value = o.duration; setRange($('inpDuration'));
    $('inpTurns').value = o.turns;       setRange($('inpTurns'));
    $('valDuration').textContent = o.duration.toFixed(1) + 's';
    $('valTurns').textContent = o.turns + (o.turns === 1 ? ' turn' : ' turns');
    $('chkRemove').checked = !!o.removeWinner;
    $('chkMusic').checked  = !!o.music;
    $('chkSound').checked  = !!o.sound;
    $('chkFx').checked     = !!o.fx;
    $('chkLabels').checked = !!o.labels;
    Music.paint();
  }

  function renderColors() {
    const { mode, list } = state.colors;
    $('colorMode').querySelectorAll('.seg__btn').forEach(b => {
      const on = b.dataset.mode === String(mode);
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    [1, 2, 3].forEach(i => {
      $('col' + i).value = list[i - 1];
      $('sw' + i).hidden = mode === 'rainbow' || i > mode;
    });
    $('swatches').hidden = mode === 'rainbow';
    $('colorHint').textContent = mode === 'rainbow'
      ? 'Rainbow (auto)'
      : mode + (mode === 1 ? ' colour' : ' colours');
    $('colorNote').textContent = mode === 'rainbow'
      ? 'Hues are spread evenly around the wheel — one colour per slice, generated automatically.'
      : mode === 1
        ? 'Every slice uses this colour; a contrast divider keeps the edges visible.'
        : 'Slices cycle through your colours in order. Label colour is picked automatically for contrast.';
  }

  function setRange(el) {
    const p = ((el.value - el.min) / (el.max - el.min)) * 100;
    el.style.setProperty('--fill', p + '%');
  }

  function renderAll() {
    renderHeader(); renderItems(); renderBoard(); renderOptions(); renderColors();
    wheel.setShowLabels(state.options.labels);
    syncWheel();
  }

  /* ── draw flow ───────────────────────────────────────────────── */
  function weightedPick(list) {
    const tw = totalWeight(list);
    let r = rnd() * tw;
    for (let i = 0; i < list.length; i++) {
      r -= list[i].weight;
      if (r < 0) return i;
    }
    return list.length - 1;
  }

  async function spin() {
    if (wheel.spinning) return;
    closeWinner(false, true);                     // may drop the previous winner first
    syncWheel();
    if (!activeCache.length) { toast('Add at least one entry with a weight above 0'); return; }

    Sound.ac();                                   // unlock audio on the click gesture
    document.body.classList.add('is-spinning');
    $('btnSpin').disabled = true;
    $('hub').disabled = true;
    $('spinLabel').textContent = 'SPINNING…';
    $('itemList').querySelectorAll('.is-winner').forEach(el => el.classList.remove('is-winner'));

    const pool   = activeCache.slice();          // frozen for the length of the spin
    const target = weightedPick(pool);
    const landed = await wheel.spinTo(target, {
      duration: state.options.duration * 1000,
      turns: state.options.turns
    });

    document.body.classList.remove('is-spinning');
    $('btnSpin').disabled = false;
    $('hub').disabled = false;
    $('spinLabel').textContent = 'SPIN THE WHEEL';

    const winner = pool[landed >= 0 ? landed : target];
    if (pendingSync) { pendingSync = false; syncWheel(); }   // apply edits made mid-spin
    if (winner) showWinner(winner);
  }

  function showWinner(item) {
    lastWinner = item;
    const place = state.history.length + 1;

    $('winnerEvent').textContent = state.title || '';
    $('winnerName').textContent  = item.label || '—';
    $('winnerMeta').textContent  = `${ordinal(place)} place · draw #${place}`;

    state.history.push({ label: item.label, at: new Date().toISOString(), title: state.title });
    save(); renderBoard();

    const row = $('itemList').querySelector(`.item[data-id="${item.id}"]`);
    if (row) row.classList.add('is-winner');

    const overlay = $('overlay');
    overlay.hidden = false;
    if (state.options.fx) fx.start(6500);
    Sound.win();
    $('btnAgain').focus({ preventScroll: true });
  }

  function closeWinner(removeIt, silent) {
    const overlay = $('overlay');
    if (overlay.hidden) return;
    overlay.hidden = true;
    fx.stop();

    if (lastWinner && (removeIt || state.options.removeWinner)) {
      const i = state.items.findIndex(x => x.id === lastWinner.id);
      if (i > -1) {
        const name = state.items[i].label;
        state.items.splice(i, 1);
        save(); renderItems(); syncWheel(); wheel.setHighlight(-1);
        if (!silent) toast(`Removed “${name}” from the wheel`);
      }
    }
    lastWinner = null;
  }

  /* ── item mutations ──────────────────────────────────────────── */
  function addItem(label, weight) {
    label = (label || '').trim();
    if (!label) return false;
    state.items.push({ id: uid(), label: label.slice(0, 60), weight: clampWeight(weight), enabled: true });
    save(); renderItems(); syncWheel();
    return true;
  }

  function parseBulk(text) {
    return text.split(/\r?\n/).map(line => {
      const s = line.trim();
      if (!s) return null;
      const m = s.match(/^(.*?)[,;\t]\s*([0-9]*\.?[0-9]+)\s*$/);
      const label = (m ? m[1] : s).trim().slice(0, 60);
      if (!label) return null;
      return { id: uid(), label, weight: m ? clampWeight(m[2]) : 1, enabled: true };
    }).filter(Boolean);
  }

  function download(filename, text, type) {
    const blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const slug = s => (s || 'lucky-draw').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'lucky-draw';

  /* ── wiring ──────────────────────────────────────────────────── */
  function bind() {
    /* spin */
    $('btnSpin').addEventListener('click', spin);
    $('hub').addEventListener('click', spin);

    /* event details */
    $('inpTitle').addEventListener('input', e => {
      state.title = e.target.value; renderHeader(); save();
    });
    $('inpInfo').addEventListener('input', e => {
      state.info = e.target.value; renderHeader(); save();
    });

    /* add entry */
    $('formAdd').addEventListener('submit', e => {
      e.preventDefault();
      const name = $('inpNewName');
      if (addItem(name.value, $('inpNewWeight').value)) {
        name.value = ''; name.focus();
        $('itemList').lastElementChild?.scrollIntoView({ block: 'nearest' });
      }
    });

    /* entry rows — delegated */
    const list = $('itemList');
    list.addEventListener('input', e => {
      const li = e.target.closest('.item'); if (!li) return;
      const it = state.items.find(x => x.id === li.dataset.id); if (!it) return;
      if (e.target.classList.contains('item__name')) it.label = e.target.value.slice(0, 60);
      else if (e.target.classList.contains('item__w')) it.weight = clampWeight(e.target.value);
      else return;
      paintRows(); syncWheel(); save();
    });
    list.addEventListener('change', e => {
      if (e.target.type !== 'checkbox') return;
      const li = e.target.closest('.item'); if (!li) return;
      const it = state.items.find(x => x.id === li.dataset.id); if (!it) return;
      it.enabled = e.target.checked;
      li.classList.toggle('is-off', !it.enabled);
      paintRows(); syncWheel(); save();
    });
    list.addEventListener('click', e => {
      const btn = e.target.closest('.item__x'); if (!btn) return;
      const li = btn.closest('.item');
      const i = state.items.findIndex(x => x.id === li.dataset.id);
      if (i > -1) state.items.splice(i, 1);
      li.remove();
      $('emptyNote').hidden = state.items.length > 0;
      paintRows(); syncWheel(); wheel.setHighlight(-1); save();
    });

    /* bulk list actions */
    $('btnShuffle').addEventListener('click', () => {
      for (let i = state.items.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [state.items[i], state.items[j]] = [state.items[j], state.items[i]];
      }
      save(); renderItems(); syncWheel(); toast('Order shuffled');
    });
    $('btnEqual').addEventListener('click', () => {
      state.items.forEach(it => { it.weight = 1; });
      save(); renderItems(); syncWheel(); toast('All weights set to 1 — equal chances');
    });
    $('btnEnableAll').addEventListener('click', () => {
      state.items.forEach(it => { it.enabled = true; });
      save(); renderItems(); syncWheel(); toast('All entries enabled');
    });
    $('btnClearItems').addEventListener('click', () => {
      if (!state.items.length) return;
      if (!confirm('Remove all entries from the wheel?')) return;
      state.items = [];
      save(); renderItems(); syncWheel(); wheel.setHighlight(-1); toast('All entries cleared');
    });

    $('btnBulkImport').addEventListener('click', () => {
      const parsed = parseBulk($('inpBulk').value);
      if (!parsed.length) { toast('Nothing to import'); return; }
      state.items = $('chkBulkReplace').checked ? parsed : state.items.concat(parsed);
      $('inpBulk').value = '';
      save(); renderItems(); syncWheel();
      toast(`Imported ${parsed.length} ${parsed.length === 1 ? 'entry' : 'entries'}`);
    });

    /* wheel colours */
    $('colorMode').addEventListener('click', e => {
      const btn = e.target.closest('.seg__btn'); if (!btn) return;
      const m = btn.dataset.mode;
      state.colors.mode = m === 'rainbow' ? 'rainbow' : Number(m);
      save(); renderColors(); paintRows(); syncWheel();
    });
    [1, 2, 3].forEach(i => {
      $('col' + i).addEventListener('input', e => {
        const v = String(e.target.value).trim().toLowerCase();
        if (!HEX.test(v)) return;
        state.colors.list[i - 1] = v;
        save(); paintRows(); syncWheel();
      });
    });
    $('btnColorReset').addEventListener('click', () => {
      state.colors = { mode: 2, list: BRAND_COLORS.slice() };
      save(); renderColors(); paintRows(); syncWheel();
      toast('Brand colours restored');
    });

    /* options */
    $('inpDuration').addEventListener('input', e => {
      state.options.duration = Number(e.target.value);
      $('valDuration').textContent = state.options.duration.toFixed(1) + 's';
      setRange(e.target); save();
    });
    $('inpTurns').addEventListener('input', e => {
      state.options.turns = Number(e.target.value);
      $('valTurns').textContent = state.options.turns + (state.options.turns === 1 ? ' turn' : ' turns');
      setRange(e.target); save();
    });
    $('chkRemove').addEventListener('change', e => { state.options.removeWinner = e.target.checked; save(); });
    $('chkMusic').addEventListener('change',  e => { state.options.music = e.target.checked; save(); Music.sync(); });
    $('btnMusic').addEventListener('click', () => Music.toggle());
    $('chkSound').addEventListener('change',  e => { state.options.sound = e.target.checked; save(); if (e.target.checked) Sound.tick(0.5); });
    $('chkFx').addEventListener('change',     e => { state.options.fx = e.target.checked; save(); });
    $('chkLabels').addEventListener('change', e => { state.options.labels = e.target.checked; wheel.setShowLabels(e.target.checked); save(); });

    /* history */
    $('btnClearHist').addEventListener('click', () => {
      if (!state.history.length) return;
      if (!confirm('Clear the winners log?')) return;
      state.history = []; save(); renderBoard(); toast('Leaderboard cleared');
    });
    $('btnExportCsv').addEventListener('click', () => {
      if (!state.history.length) { toast('No draws to export yet'); return; }
      const esc = v => `"${String(v).replace(/"/g, '""')}"`;
      const csv = ['#,Winner,Draw title,Timestamp']
        .concat(state.history.map((h, i) => [i + 1, esc(h.label), esc(h.title || ''), esc(h.at)].join(',')))
        .join('\n');
      download(slug(state.title) + '-winners.csv', csv, 'text/csv;charset=utf-8');
    });

    /* data */
    $('btnExportJson').addEventListener('click', () => {
      download(slug(state.title) + '-setup.json', JSON.stringify(state, null, 2), 'application/json');
      toast('Setup exported');
    });
    $('btnImportJson').addEventListener('click', () => $('fileImport').click());
    $('fileImport').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const next = normalise(JSON.parse(reader.result));
          if (!next) throw new Error('bad file');
          state = next; save(); renderAll(); wheel.setHighlight(-1);
          toast('Setup imported');
        } catch (_) { toast('That file could not be read as a draw setup'); }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
    $('btnReset').addEventListener('click', () => {
      if (!confirm('Reset the title, entries, options and winners log back to defaults?')) return;
      state = DEFAULTS(); save(); renderAll(); wheel.setHighlight(-1);
      $('inpTitle').value = state.title; $('inpInfo').value = state.info;
      toast('Reset to defaults');
    });

    /* winner overlay */
    $('btnAgain').addEventListener('click', () => { closeWinner(false); setTimeout(spin, 120); });
    $('btnRemoveWinner').addEventListener('click', () => closeWinner(true));
    $('btnCloseWinner').addEventListener('click', () => closeWinner(false));
    $('overlay').addEventListener('click', e => { if (e.target === $('overlay')) closeWinner(false); });

    /* chrome */
    $('btnTogglePanel').addEventListener('click', e => {
      const panels = $('panels');
      const hide = !panels.hidden;
      panels.hidden = hide;
      e.target.textContent = hide ? 'Show panel' : 'Hide panel';
      e.target.setAttribute('aria-expanded', String(!hide));
    });
    $('btnJumpSetup').addEventListener('click', () => $('setup').scrollIntoView({ behavior: 'smooth', block: 'start' }));
    $('btnFullscreen').addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', () => {
      document.body.classList.toggle('present', !!document.fullscreenElement);
      setTimeout(() => wheel.resize(), 120);
    });

    /* keyboard */
    document.addEventListener('keydown', e => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
      if (e.key === 'Escape') { closeWinner(false); return; }
      if (typing) return;
      if (e.code === 'Space' || e.key === 'Enter') {
        if ($('overlay').hidden) { e.preventDefault(); spin(); }
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      } else if (e.key === 'm' || e.key === 'M') {
        Music.toggle();
      }
    });

    // audio can't start until the page has been interacted with
    const unlock = () => { Sound.ac(); Music.sync(); };
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('keydown', unlock, { once: true });

    /* responsive canvas */
    const shell = $('wheelShell');
    if (window.ResizeObserver) {
      new ResizeObserver(() => wheel.resize()).observe(shell);
    } else {
      window.addEventListener('resize', () => wheel.resize());
    }
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {
      document.body.classList.toggle('present');       // fallback if the API is blocked
      setTimeout(() => wheel.resize(), 120);
    });
  }

  /* ── boot ────────────────────────────────────────────────────── */
  function init() {
    $('brandMark').src = LOGO.mark;
    $('hubMark').src   = LOGO.mark;
    $('footMark').src  = LOGO.mark;
    $('brandWord').src = LOGO.wordmark;

    let tickAt = 0;
    wheel = new Wheel($('wheel'), {
      onTick: p => {
        const now = performance.now();
        if (now - tickAt < 45) return;              // keep the clicks musical, not machine-gun
        tickAt = now;
        Sound.tick(p);
        const ptr = $('wheelPointer');
        ptr.classList.add('tick');
        setTimeout(() => ptr.classList.remove('tick'), 70);
      }
    });
    fx = new Fireworks($('fx'));

    Music.init();
    $('inpTitle').value = state.title;
    $('inpInfo').value  = state.info;
    renderAll();
    bind();
    Music.sync();                                 // starts once the page is clicked
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
