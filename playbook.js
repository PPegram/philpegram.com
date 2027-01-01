/* The Data Playbook: tools and page behaviour.
   Plain JavaScript, no libraries. Nothing typed into this page is sent anywhere. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const qsa = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const on = (el, ev, fn) => { if (el) el.addEventListener(ev, fn); };
  const plural = (n, one, many) => (n === 1 ? one : many);
  const shorten = (s, max) => { const t = String(s).trim().replace(/\s+/g, ' '); return t.length > max ? t.slice(0, max - 1).trimEnd() + '\u2026' : t; };

  /* ---------- Storage: browser storage, with a copy in memory for browsers that block it ---------- */
  const KEYS = {
    brief: 'pb_brief_v2', checks: 'pb_preflight_v2', phia: 'pb_phia_v1', xmr: 'pb_xmr_v1', moe: 'pb_moe_v1',
    pal: 'pb_pal_v1', titles: 'pb_titles_v1', last: 'pb_last_v1', view: 'pb_view_v1'
  };
  const mem = {};
  const store = {
    get(key) {
      try {
        const raw = localStorage.getItem(key);
        if (raw !== null && raw !== undefined) return JSON.parse(raw);
      } catch (e) {}
      return Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : null;
    },
    set(key, val) {
      mem[key] = val;
      try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
      if (store.onWrite) store.onWrite(key);
    },
    del(key) {
      delete mem[key];
      try { localStorage.removeItem(key); } catch (e) {}
      if (store.onWrite) store.onWrite(key);
    },
    onWrite: null
  };

  /* Each tool registers how to reload itself from storage (used by "Clear saved work" and "Put mine back")
     and what, if anything, it contributes to the saved-work strip. */
  const reloaders = [];
  const workSources = [];
  function addWork(key, fn) {
    fn.k = key;
    workSources.push(fn);
  }
  /* Work opened from a shared link is shown but not saved. backups holds what was saved before it arrived;
     sharedOn marks the storage keys whose on-screen state came from a link and has not been edited yet. */
  const backups = {};
  const sharedOn = {};
  function takeBackup(key) {
    if (!Object.prototype.hasOwnProperty.call(backups, key)) backups[key] = store.get(key);
  }

  /* ---------- Toast (stays for five seconds) ---------- */
  let toastTimer = null;
  function toast(msg) {
    const el = $('pbToast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 5200);
  }

  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
    done();
  }
  function copyStr(text, msg) {
    const ok = () => toast(msg || 'Copied.');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, () => fallbackCopy(text, ok));
    } else {
      fallbackCopy(text, ok);
    }
  }
  const pageUrl = () => `${location.origin}${location.pathname}`;

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  }

  /* ---------- UTF-8 safe Base64URL ---------- */
  function b64uEncode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64uDecode(b64) {
    let s = b64.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  /* ---------- Radio groups and tab lists: arrow keys, one tab stop ---------- */
  function wireComposite(container, onChange) {
    if (!container) return null;
    const btns = qsa('button[role="radio"], button[role="tab"]', container);
    if (!btns.length) return null;
    const attr = btns[0].getAttribute('role') === 'tab' ? 'aria-selected' : 'aria-checked';

    function mark(idx) {
      btns.forEach((b, i) => {
        const active = i === idx;
        b.classList.toggle('on', active);
        b.setAttribute(attr, active ? 'true' : 'false');
        b.tabIndex = active ? 0 : -1;
      });
    }
    function activate(idx, focusIt) {
      mark(idx);
      if (focusIt) btns[idx].focus();
      onChange(btns[idx], idx, !!focusIt);
    }
    mark(Math.max(0, btns.findIndex((b) => b.classList.contains('on') || b.getAttribute(attr) === 'true')));

    container.addEventListener('click', (ev) => {
      const b = ev.target.closest('button[role="radio"], button[role="tab"]');
      const idx = b ? btns.indexOf(b) : -1;
      if (idx >= 0) activate(idx, false);
    });
    container.addEventListener('keydown', (ev) => {
      const b = ev.target.closest('button[role="radio"], button[role="tab"]');
      const idx = b ? btns.indexOf(b) : -1;
      if (idx < 0) return;
      let next = -1;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') next = (idx + 1) % btns.length;
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') next = (idx - 1 + btns.length) % btns.length;
      else if (ev.key === 'Home') next = 0;
      else if (ev.key === 'End') next = btns.length - 1;
      if (next >= 0) {
        ev.preventDefault();
        activate(next, true);
      }
    });
    return { activate, mark, btns };
  }

  /* A button that asks once more before doing something that cannot be undone. */
  function twoStep(btn, armedLabel, run) {
    if (!btn) return;
    const label = btn.textContent;
    let timer = null;
    const disarm = () => {
      clearTimeout(timer);
      timer = null;
      btn.classList.remove('is-armed');
      btn.textContent = label;
    };
    btn.addEventListener('click', () => {
      if (timer) { disarm(); run(); return; }
      btn.classList.add('is-armed');
      btn.textContent = armedLabel;
      timer = setTimeout(disarm, 6000);
    });
    btn.addEventListener('blur', () => { if (timer) disarm(); });
  }

  /* ---------- Numbers for display ---------- */
  const MINUS = '\u2212';
  /* Round half up on the decimal value, so a mean of 41.45 held as 41.449999999999996 prints as 41.5, not 41.4. */
  function roundDp(v, dp) {
    const x = Number(v), a = Math.abs(x);
    if (!isFinite(a) || a >= 1e15) return x;
    const r = Number(Math.round(Number(a.toFixed(10) + 'e' + dp)) + 'e-' + dp);
    return x < 0 ? -r : r;
  }
  const nf = (v, dp) => roundDp(v, dp).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const num = (v, dp) => nf(v, dp).replace(/^-/, MINUS);
  const signed = (v, dp) => {
    const t = nf(Math.abs(v), dp);
    if (Number(t.replace(/,/g, '')) === 0) return t;
    return (v > 0 ? '+' : MINUS) + t;
  };
  const whole = (v) => nf(Math.round(v), 0);
  function decimalsOf(v) {
    const s = String(v);
    if (s.indexOf('e') >= 0) return 0;
    const i = s.indexOf('.');
    return i < 0 ? 0 : s.length - i - 1;
  }
  function niceTicks(lo, hi, count) {
    const span = (hi - lo) || 1;
    const raw = span / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    const ticks = [];
    for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9; k++) ticks.push(k * step);
    return { ticks, dp: clamp(-Math.floor(Math.log10(step) + 1e-9), 0, 6) };
  }

  /* ---------- Charts are drawn at the width of their box, so text is never scaled down ---------- */
  const INK = '#1c2240', SLATE = '#4d5369', AXIS = '#757c94', GRID = '#e3e6ee', BAR = '#b8bece';
  const ROSE = '#b03060', ROSE_INK = '#a32657', ROSE_PLOT = '#d65a88', TEAL = '#1e8f85', AMBER = '#c77d00', GREEN_INK = '#006b4f';
  const f1 = (v) => (Math.round(v * 10) / 10).toString();

  const plots = [];
  function boxWidth(el) {
    const cs = getComputedStyle(el);
    return Math.floor(el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0));
  }
  let resizeObs = null;
  if ('ResizeObserver' in window) {
    let raf = 0;
    resizeObs = new ResizeObserver(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        plots.forEach((p) => {
          const w = boxWidth(p.host);
          if (w >= 60 && w !== p.w) p.run();
        });
      });
    });
  }
  /* host: the box the drawing fills. draw(width) paints it. Returns a function that repaints at the current width. */
  function plot(host, draw) {
    if (!host) return () => {};
    const item = { host, w: 0, run: null };
    item.run = () => {
      const w = boxWidth(host);
      if (w < 60) return;
      item.w = w;
      draw(clamp(w, 232, 980));
    };
    plots.push(item);
    if (resizeObs) resizeObs.observe(host);
    item.run();
    return item.run;
  }
  function paint(svg, w, h, inner, label) {
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML = inner;
    if (label) svg.setAttribute('aria-label', label);
  }
  const svgTag = (w, h, inner, label) => `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${inner}</svg>`;
  const txt = (x, y, s, o) => {
    const a = o || {};
    return `<text x="${f1(x)}" y="${f1(y)}"${a.anchor ? ` text-anchor="${a.anchor}"` : ''} fill="${a.fill || SLATE}" font-size="${a.size || 12}"${a.bold ? ' font-weight="700"' : ''}${a.halo ? ' stroke="#ffffff" stroke-width="3.5" paint-order="stroke" stroke-linejoin="round"' : ''}>${esc(s)}</text>`;
  };

  /* ---------- Colour: WCAG contrast, Machado et al. (2009) simulation in linear RGB, CIELAB distance ---------- */
  const MACHADO = {
    protanopia:    [[ 0.152286,  1.052583, -0.204868], [ 0.114503,  0.786281,  0.099216], [-0.003882, -0.048116,  1.051998]],
    protanomaly:   [[ 0.385450,  0.769005, -0.154455], [ 0.100526,  0.829802,  0.069673], [-0.007442, -0.022190,  1.029632]],
    deuteranopia:  [[ 0.367322,  0.860646, -0.227968], [ 0.280085,  0.672501,  0.047413], [-0.011820,  0.042940,  0.968881]],
    deuteranomaly: [[ 0.498864,  0.674741, -0.173604], [ 0.205199,  0.754872,  0.039929], [-0.011131,  0.030969,  0.980162]],
    tritanopia:    [[ 1.255528, -0.076749, -0.178779], [-0.078411,  0.930809,  0.147602], [ 0.004733,  0.691367,  0.303900]],
    greyscale:     [[ 0.2126,    0.7152,    0.0722  ], [ 0.2126,    0.7152,    0.0722  ], [ 0.2126,    0.7152,    0.0722  ]]
  };
  const VISION = [
    ['typical', 'Typical vision', 'with typical vision'],
    ['deuteranopia', 'Deuteranopia', 'with deuteranopia'],
    ['deuteranomaly', 'Deuteranomaly', 'with deuteranomaly'],
    ['protanopia', 'Protanopia', 'with protanopia'],
    ['protanomaly', 'Protanomaly', 'with protanomaly'],
    ['tritanopia', 'Tritanopia', 'with tritanopia'],
    ['greyscale', 'Greyscale', 'in greyscale']
  ];

  function normHex(s) {
    const m = String(s || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!m) return null;
    let h = m[1].toUpperCase();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return '#' + h;
  }
  function hexToLin(hex) {
    const f = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return [1, 3, 5].map((i) => f(parseInt(hex.slice(i, i + 2), 16) / 255));
  }
  function linToHex(lin) {
    const f = (c) => {
      const x = clamp(c, 0, 1);
      const s = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
      return Math.round(clamp(s, 0, 1) * 255).toString(16).padStart(2, '0');
    };
    return '#' + f(lin[0]) + f(lin[1]) + f(lin[2]);
  }
  const lumLin = (lin) => 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  function contrastRatio(h1, h2) {
    const l1 = lumLin(hexToLin(h1)), l2 = lumLin(hexToLin(h2));
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function simLin(hex, mode) {
    const v = hexToLin(hex);
    const m = MACHADO[mode];
    if (!m) return v;
    return m.map((row) => clamp(row[0] * v[0] + row[1] * v[1] + row[2] * v[2], 0, 1));
  }
  const simHex = (hex, mode) => linToHex(simLin(hex, mode));
  function linToLab(lin) {
    const x = (0.4124564 * lin[0] + 0.3575761 * lin[1] + 0.1804375 * lin[2]) / 0.95047;
    const y = (0.2126729 * lin[0] + 0.7151522 * lin[1] + 0.0721750 * lin[2]) / 1.00000;
    const z = (0.0193339 * lin[0] + 0.1191920 * lin[1] + 0.9503041 * lin[2]) / 1.08883;
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const fx = f(x), fy = f(y), fz = f(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }
  function deltaE(h1, h2, mode) {
    const a = linToLab(simLin(h1, mode)), b = linToLab(simLin(h2, mode));
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }
  /* Working rule for this page, not a standard: 15 and over is clear, 10 to 15 is a caution, under 10 is a clash. */
  const deVerdict = (de) => (de >= 15 ? ['pb-badge-ok', 'Clear', 'clear'] : de >= 10 ? ['pb-badge-warn', 'Caution', 'close'] : ['pb-badge-fail', 'Clash', 'hard to tell apart']);

  /* ---------- Sampling error ---------- */
  const Z = { 90: 1.644854, 95: 1.959964, 99: 2.575829 };
  const ZPOWER = { 80: 0.841621, 90: 1.281552 };

  /* Wilson (1927) score interval for a proportion p from n responses. */
  function wilson(p, n, z) {
    const d = 1 + z * z / n;
    const c = (p + z * z / (2 * n)) / d;
    const h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
    return [Math.max(0, c - h), Math.min(1, c + h)];
  }
  /* Responses after allowing for a design effect (Kish, 1965) and a finite population. */
  function effectiveN(n, deff, N) {
    let ne = n / (deff > 0 ? deff : 1);
    if (N && N > n) ne = ne / ((N - n) / (N - 1));
    return ne;
  }
  /* Newcombe (1998) interval for p1 - p2 from two independent samples. */
  function newcombe(p1, n1, p2, n2, z) {
    const a = wilson(p1, n1, z), b = wilson(p2, n2, z);
    const d = p1 - p2;
    return [d, d - Math.sqrt(Math.pow(p1 - a[0], 2) + Math.pow(b[1] - p2, 2)), d + Math.sqrt(Math.pow(a[1] - p1, 2) + Math.pow(p2 - b[0], 2))];
  }
  /* Rocks (2016) adjusted Wald interval for a Net Promoter Score: add 3 responses, 0.75 / 1.5 / 0.75. */
  function npsInterval(pro, pas, det, z) {
    const n = pro + pas + det;
    const nt = n + 3;
    const pp = (pro + 0.75) / nt, pd = (det + 0.75) / nt;
    const est = pp - pd;
    const se = Math.sqrt((pp + pd - est * est) / nt);
    return { n, nps: (pro - det) / n, est, se, lo: Math.max(-1, est - z * se), hi: Math.min(1, est + z * se) };
  }
  function nForMargin(e, p, z, N) {
    let n0 = z * z * p * (1 - p) / (e * e);
    if (N > 0) n0 = n0 / (1 + (n0 - 1) / N);
    return n0;
  }
  /* Two proportions, two-sided, normal approximation: the formula behind power.prop.test in R. */
  function nForDiff(p1, p2, z, zb) {
    const pb = (p1 + p2) / 2;
    return Math.pow(z * Math.sqrt(2 * pb * (1 - pb)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2)), 2) / Math.pow(p1 - p2, 2);
  }

  /* ---------- XmR (process behaviour) chart ---------- */
  function xmrCalc(values, baseN) {
    const n = values.length;
    const base = baseN && baseN >= 2 && baseN < n ? baseN : n;
    let sum = 0;
    for (let i = 0; i < base; i++) sum += values[i];
    const mean = sum / base;
    const mrs = [];
    for (let i = 1; i < n; i++) mrs.push(Math.abs(values[i] - values[i - 1]));
    let mrSum = 0;
    for (let i = 0; i < base - 1; i++) mrSum += mrs[i];
    const mrBar = base > 1 ? mrSum / (base - 1) : 0;
    const unpl = mean + 2.66 * mrBar, lnpl = mean - 2.66 * mrBar, url = 3.268 * mrBar;
    const two = (2 / 3) * 2.66 * mrBar;
    // Rule 1: a value outside the natural process limits
    const r1 = values.map((v) => v > unpl || v < lnpl);
    // Rule 2: eight or more in a row on one side of the average
    const r2 = new Array(n).fill(false);
    let run = 0, side = 0;
    values.forEach((v, i) => {
      const s = v > mean ? 1 : v < mean ? -1 : 0;
      if (s !== 0 && s === side) run += 1;
      else { run = s !== 0 ? 1 : 0; side = s; }
      if (run >= 8) for (let k = i - run + 1; k <= i; k++) r2[k] = true;
    });
    // Rule 3: two of three consecutive values beyond two sigma on the same side
    const r3 = new Array(n).fill(false);
    for (let i = 2; i < n; i++) {
      [1, -1].forEach((sgn) => {
        const idx = [i - 2, i - 1, i].filter((k) => (values[k] - mean) * sgn > two);
        if (idx.length >= 2) idx.forEach((k) => { r3[k] = true; });
      });
    }
    // Reported separately: a moving range above its upper limit
    const jump = [false].concat(mrs.map((m) => m > url));
    return { n, base, mean, mrBar, unpl, lnpl, url, two, mrs, r1, r2, r3, jump };
  }

  function parseNum(tok) {
    let s = String(tok === null || tok === undefined ? '' : tok).trim();
    if (!s) return NaN;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    s = s.replace(/[\u2212\u2013\u2014]/g, '-').replace(/[\u00a3$\u20ac\u00a5%\s\u00a0\u202f]/g, '').replace(/^\+/, '');
    if (s.charAt(0) === '-') { neg = !neg; s = s.slice(1); }
    let v = NaN;
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) v = parseFloat(s.replace(/,/g, ''));
    else if (/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) v = parseFloat(s);
    else if (/^\d+,\d{1,2}$/.test(s)) v = parseFloat(s.replace(',', '.'));
    else if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) v = parseFloat(s.replace(/\./g, '').replace(',', '.'));
    return isFinite(v) ? (neg ? -v : v) : NaN;
  }
  function splitCsv(line) {
    const out = [];
    let cur = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { quoted = !quoted; continue; }
      if (ch === ',' && !quoted) { out.push(cur); cur = ''; continue; }
      cur += ch;
    }
    out.push(cur);
    return out;
  }
  /* Pasted text to rows of { label, value }. One value per line, a label then a value, or one line of values. */
  function parseSeries(text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
    const rows = [], skipped = [];
    if (lines.length === 1) {
      const line = lines[0];
      let toks = line.split(/\s*[;\t]\s*|,\s+|\s+/).filter(Boolean);
      let vals = toks.map(parseNum);
      if (toks.length < 2 || vals.some(isNaN)) {
        toks = line.split(/[;,\s]+/).filter(Boolean);
        vals = toks.map(parseNum);
      }
      if (toks.length >= 2 && !vals.some(isNaN)) {
        vals.forEach((v) => rows.push({ label: '', value: v }));
        return { rows, skipped, labelled: false };
      }
    }
    lines.forEach((line, li) => {
      // A heading such as "Complaints per 1,000" ends in a number but is not data
      if (li === 0 && lines.length > 1 && /[a-z]/i.test(line) && /\bper\s+[\d,.]+\s*k?$/i.test(line)) { skipped.push(line); return; }
      let cells;
      if (line.indexOf('\t') >= 0) cells = line.split('\t');
      else if (line.indexOf(';') >= 0) cells = line.split(';');
      else if (line.indexOf('"') >= 0) cells = splitCsv(line);
      else {
        cells = line.split(/,\s+|\s+/).filter(Boolean);
        const last = cells[cells.length - 1];
        if (isNaN(parseNum(last)) && last.indexOf(',') >= 0) {
          cells.pop();
          last.split(',').filter(Boolean).forEach((c) => cells.push(c));
        }
        const v = parseNum(cells[cells.length - 1]);
        if (isNaN(v)) { skipped.push(line); return; }
        rows.push({ label: cells.slice(0, -1).join(' ').replace(/[,:]+$/, '').trim(), value: v, src: line });
        return;
      }
      cells = cells.map((c) => c.trim()).filter((c) => c !== '');
      let vi = -1;
      for (let i = cells.length - 1; i >= 0; i--) {
        if (!isNaN(parseNum(cells[i]))) { vi = i; break; }
      }
      if (vi < 0) { skipped.push(line); return; }
      rows.push({ label: vi > 0 ? cells[0] : '', value: parseNum(cells[vi]), src: line });
    });
    // A first line with words above a column of bare numbers is a heading
    if (rows.length > 2 && rows[0].label !== '' && /[a-z]/i.test(rows[0].label) && rows.slice(1).every((r) => r.label === '')) {
      skipped.unshift(rows[0].src);
      rows.shift();
    }
    return { rows, skipped, labelled: rows.some((r) => r.label !== '') };
  }

  /* The sums above, exposed so they can be checked against an independent calculation. */
  window.pbMath = { roundDp, nf, Z, ZPOWER, wilson, effectiveN, newcombe, npsInterval, nForMargin, nForDiff, xmrCalc, parseNum, parseSeries, normHex, contrastRatio, deltaE, simHex };

  /* ---------- Rules-only view ---------- */
  let compactOn = false;
  let activeId = '';
  const isHidden = (el) => !!el && el !== document.body && el !== document.documentElement && el.getClientRects().length === 0;
  /* Parts the rules-only view leaves out altogether. A link to one brings it back in full. */
  const RULES_OMIT = ['folder-00', '4-2-further-reading', 'sources', 'whats-new'];
  function setPart(el, open) {
    el.classList.toggle('pb-open', !!open);
    const label = el.querySelector(':scope > .pb-more > span');
    if (label) label.textContent = open ? 'Collapse' : 'Open in full';
  }
  const openParts = () => qsa('.pb-open');
  function setCompact(flag, opts) {
    const o = opts || {};
    compactOn = !!flag;
    document.body.classList.toggle('pb-compact', compactOn);
    openParts().forEach((el) => setPart(el, false));
    qsa('[data-view-toggle]').forEach((b) => {
      if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', compactOn ? 'true' : 'false');
    });
    const note = $('pbCompactNote');
    if (note) note.hidden = !compactOn;
    if (!o.keep) {
      if (compactOn) store.set(KEYS.view, 'rules');
      else store.del(KEYS.view);
    }
    if (o.scroll) {
      requestAnimationFrame(() => {
        const el = $(activeId);
        const target = el && !isHidden(el) ? el : (compactOn ? note : el);
        if (target) target.scrollIntoView({ block: 'start' });
      });
    }
  }
  /* A link to something the rules-only view hides opens that lesson in full and leaves the view on. */
  function reveal(target) {
    if (!target || !compactOn || !isHidden(target)) return;
    for (let n = target; n && n !== document.body; n = n.parentElement) {
      if (n.classList.contains('pb-card') || RULES_OMIT.indexOf(n.id) >= 0) setPart(n, true);
    }
    if (isHidden(target)) setCompact(false, { keep: true });
  }
  function initParts() {
    qsa('.pb-card[id]').forEach((card) => {
      if (card.classList.contains('pb-checklist-card') || RULES_OMIT.indexOf(card.id) >= 0 || card.closest('#folder-00')) return;
      const extra = Array.prototype.some.call(card.children, (k) => !/(^|\s)(pb-card-head|pb-leadline|pb-rules|pb-keep)(\s|$)/.test(k.className));
      const h = card.querySelector('h3');
      if (!extra || !h) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pb-more pb-keep';
      btn.innerHTML = `<span>Open in full</span><span class="visually-hidden">: ${esc(h.textContent.trim())}</span>`;
      btn.addEventListener('click', () => {
        const open = !card.classList.contains('pb-open');
        setPart(card, open);
        if (!open) card.scrollIntoView({ block: 'nearest' });
      });
      card.appendChild(btn);
    });
  }
  function focusHead(target) {
    const head = target.querySelector('h3, h2, dt') || target;
    if (!head.hasAttribute('tabindex')) head.setAttribute('tabindex', '-1');
    head.focus({ preventScroll: true });
  }
  function goTo(id, focusIt) {
    const target = $(id);
    if (!target) return;
    reveal(target);
    if (location.hash !== '#' + id) location.hash = '#' + id;
    target.scrollIntoView({ block: 'start' });
    if (focusIt) focusHead(target);
  }

  /* ---------- Contents rail, phone drawer, scroll position ---------- */
  let lastPlace = null;
  let closeDrawer = () => {};
  let openDrawer = () => {};

  function initNavigation() {
    const tocNav = $('pbTocNav'), mobList = $('pbMobTocList');
    const mobBtn = $('pbMobJumpBtn'), mobLabel = $('pbMobJumpLabel');
    const drawer = $('pbMobDrawer'), closeBtn = $('pbMobDrawerClose');

    if (tocNav && mobList) mobList.innerHTML = tocNav.querySelector('ul').innerHTML;
    if (tocNav) tocNav.classList.add('pb-toc-collapse');

    openDrawer = (toFind) => {
      if (!drawer) return;
      drawer.hidden = false;
      document.documentElement.classList.add('pb-drawer-open');
      if (mobBtn) mobBtn.setAttribute('aria-expanded', 'true');
      const first = toFind ? $('pbFindDrawer') : closeBtn;
      if (first) first.focus();
    };
    closeDrawer = (restoreFocus) => {
      if (!drawer || drawer.hidden) return;
      drawer.hidden = true;
      document.documentElement.classList.remove('pb-drawer-open');
      if (mobBtn) {
        mobBtn.setAttribute('aria-expanded', 'false');
        if (restoreFocus) mobBtn.focus();
      }
    };
    if (mobBtn && drawer) {
      mobBtn.addEventListener('click', () => { if (drawer.hidden) openDrawer(false); else closeDrawer(true); });
      on(closeBtn, 'click', () => closeDrawer(true));
      drawer.addEventListener('click', (ev) => {
        if (ev.target === drawer || ev.target.closest('a')) closeDrawer(false);
      });
      drawer.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Tab') return;
        const items = qsa('a[href], button, input', drawer).filter((el) => el.offsetParent !== null);
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
      });
      document.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape' && !drawer.hidden && !ev.defaultPrevented) closeDrawer(true);
      });
    }

    const links = qsa('.pb-toc-list a[data-toc]');
    const targets = [];
    const groupOf = {};
    links.forEach((a) => {
      const id = a.dataset.toc;
      if (a.parentNode.dataset.g) groupOf[id] = a.parentNode.dataset.g;
      const el = $(id);
      if (el && targets.indexOf(el) < 0) targets.push(el);
    });

    let placeReady = false, placeTimer = null;
    window.addEventListener('scroll', () => { placeReady = true; }, { once: true, passive: true });
    function rememberPlace(id, label) {
      if (!placeReady) return;
      clearTimeout(placeTimer);
      placeTimer = setTimeout(() => {
        if (/^(folder-00|0-1-|0-2-)/.test(id)) store.del(KEYS.last);
        else store.set(KEYS.last, { id, label });
      }, 900);
    }

    function setActive(id) {
      if (id === activeId) return;
      activeId = id;
      let label = '';
      links.forEach((a) => {
        const match = a.dataset.toc === id;
        a.classList.toggle('active', match);
        if (match) {
          a.setAttribute('aria-current', 'location');
          if (!label) label = a.textContent.trim().replace(/\s+/g, ' ');
        } else {
          a.removeAttribute('aria-current');
        }
      });
      if (label && mobLabel) mobLabel.textContent = label;
      const g = groupOf[id];
      if (g && tocNav) qsa('li[data-g]', tocNav).forEach((li) => li.classList.toggle('is-open', li.dataset.g === g));
      if (label) rememberPlace(id, label);
    }

    if ('IntersectionObserver' in window && targets.length) {
      const showing = new Set();
      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => { if (e.isIntersecting) showing.add(e.target); else showing.delete(e.target); });
        let best = -1;
        showing.forEach((el) => { best = Math.max(best, targets.indexOf(el)); });
        if (best >= 0) setActive(targets[best].id);
      }, { rootMargin: '-14% 0px -70% 0px', threshold: 0 });
      targets.forEach((t) => io.observe(t));
    } else if (tocNav) {
      tocNav.classList.remove('pb-toc-collapse');
    }
    if (!activeId && tocNav) qsa('li[data-g="folder-00"]', tocNav).forEach((li) => li.classList.add('is-open'));

    document.addEventListener('click', (ev) => {
      const btn = ev.target.closest('.pb-hash-btn');
      if (btn) {
        copyStr(`${pageUrl()}#${btn.dataset.hash}`, 'Link to this section copied.');
        return;
      }
      const a = ev.target.closest('a[href^="#"]');
      if (a) {
        const id = decodeURIComponent(a.getAttribute('href').slice(1));
        if (id) reveal($(id));
      }
    });

    qsa('[data-view-toggle]').forEach((b) => {
      if (b.classList.contains('pb-inline-btn')) b.removeAttribute('aria-pressed');
      b.addEventListener('click', () => {
        const wasDrawer = !!b.closest('.pb-drawer');
        setCompact(b.classList.contains('pb-inline-btn') ? false : !compactOn, { scroll: true });
        if (wasDrawer) closeDrawer(false);
      });
    });
    initParts();
    if (store.get(KEYS.view) === 'rules') setCompact(true, { keep: true });
  }

  /* ---------- Find a play ---------- */
  const STOP = ['a', 'an', 'the', 'of', 'to', 'for', 'in', 'on', 'and', 'or', 'is', 'my', 'i', 'how', 'what', 'do', 'does', 'with', 'it', 'which', 'should', 'can', 'me', 'we', 'our'];
  function words(s) {
    const out = [];
    (String(s).toLowerCase().match(/[a-z0-9]+(?:[.'-][a-z0-9]+)*/g) || []).forEach((w) => {
      out.push(w);
      if (/[.'-]/.test(w)) w.split(/[.'-]/).forEach((part) => { if (part) out.push(part); });
    });
    return out;
  }
  const firstSentence = (s) => {
    const t = String(s).trim().replace(/\s+/g, ' ');
    const m = t.match(/^.*?[.?!](?=\s|$)/);
    return shorten(m ? m[0] : t, 110);
  };
  /* Search words for each chart choice: the chart names its advice mentions, and other words people use for the same thing. */
  const CHART_KEYS = {
    compare: 'bars ranking rank magnitude league dot plot column horizontal categories',
    time: 'trend time series over time columns xmr',
    parts: 'share composition part-to-whole proportion percentage split',
    relationship: 'scatterplot correlation connected scatter two measures',
    spread: 'boxplot beeswarm distribution spread skew average mean',
    bridge: 'bridge walk diverging bars from to reconcile',
    target: 'target variance deviation bullet chart gauge dial budget',
    funnel: 'funnel conversion drop-off stages journey sankey',
    range: 'forecast range interval band fan chart error bars uncertainty scenario',
    geo: 'map tile-grid geography region places spatial rates',
    many: 'slope chart many lines segments panels',
    lookup: 'lookup exact values sparkline'
  };
  function buildIndex() {
    const items = [];
    qsa('.pb-card[id]').forEach((card) => {
      const h = card.querySelector('h3');
      if (!h) return;
      const full = h.textContent.trim();
      const m = full.match(/^(\d\.\d)\s+(.*)$/);
      const lead = card.querySelector('.pb-leadline');
      const leadTxt = lead ? lead.textContent : '';
      const rules = card.id === 'whats-new' || card.id === 'sources' ? '' : qsa('.pb-rules li', card).map((li) => li.textContent).join(' ');
      items.push({ id: card.id, num: m ? m[1] : '', title: m ? m[2] : full, sub: firstSentence(leadTxt), keys: card.dataset.keys || '', body: leadTxt + ' ' + rules, lesson: true });
    });
    /* The twelve chart choices in 2.1, so a search for a chart type opens its advice. */
    qsa('#pbChartTabs [data-chart]').forEach((b) => {
      const key = b.dataset.chart, c = CHARTS[key];
      if (!c) return;
      items.push({ id: 'chart-picker', chart: key, num: '2.1', title: c.title, sub: 'Chart for: ' + b.textContent.trim().replace(/\s+/g, ' '), keys: CHART_KEYS[key] || '', body: c.alt, lesson: true });
    });
    qsa('.pb-gloss > div[id]').forEach((d) => {
      const dt = d.querySelector('dt'), dd = d.querySelector('dd');
      if (!dt || !dd) return;
      items.push({ id: d.id, num: 'A-Z', title: dt.textContent.trim(), sub: shorten(dd.textContent.replace(/\s*\d\.\d\s*$/, ''), 110), keys: 'glossary definition meaning', body: '', lesson: false });
    });
    qsa('.pb-faq-item[id]').forEach((f) => {
      const h = f.querySelector('h3'), p = f.querySelector('p');
      if (!h || !p) return;
      items.push({ id: f.id, num: '?', title: h.textContent.trim(), sub: firstSentence(p.textContent), keys: 'question faq', body: p.textContent, lesson: false });
    });
    items.forEach((it) => {
      it.tw = words(it.title);
      it.kw = words(it.keys);
      it.bw = words(it.body + ' ' + it.sub);
    });
    return items;
  }
  function wordScore(it, t, whole) {
    if (it.num === t) return 14;
    if (it.tw.indexOf(t) >= 0) return 8;
    if (!whole && it.tw.some((w) => w.startsWith(t))) return 6;
    if (it.kw.indexOf(t) >= 0) return 5;
    if (!whole && it.kw.some((w) => w.startsWith(t))) return 4;
    if (t.length > 2 && it.bw.some((w) => (whole ? w === t : w.startsWith(t)))) return 1;
    return 0;
  }
  function searchIndex(index, q) {
    const raw = (String(q).toLowerCase().replace(/\u2019/g, "'").match(/[a-z0-9]+(?:[.'-][a-z0-9]+)*/g) || []).map((t) => t.replace(/'s$/, '')).filter((t, i, a) => a.indexOf(t) === i);
    const toks = raw.filter((t) => STOP.indexOf(t) < 0);
    if (!toks.length) return [];
    const res = [];
    index.forEach((it) => {
      let score = 0, weakest = 99;
      for (let i = 0; i < toks.length; i++) {
        const t = toks[i];
        let s = wordScore(it, t);
        if (!s && /[.'-]/.test(t)) {
          // "p-value" or "month-on-month" typed as one word: every part has to be there
          const parts = t.split(/[.'-]/).filter(Boolean);
          s = parts.length ? Math.min.apply(null, parts.map((part) => wordScore(it, part, true))) : 0;
        }
        if (!s) { score = 0; break; }
        score += s;
        weakest = Math.min(weakest, s);
      }
      // A lesson or chart choice that matches on its title or search words goes above a definition or a question.
      if (score) res.push({ it, score: score + (it.lesson && weakest >= 4 ? 8 : 0) });
    });
    res.sort((a, b) => b.score - a.score);
    return res.slice(0, 8).map((r) => r.it);
  }
  window.pbMath.findPlays = (q) => searchIndex(buildIndex(), q).map((it) => (it.chart ? 'chart=' + it.chart : it.id));

  function initFinder() {
    const index = buildIndex();
    qsa('[data-find]').forEach((box) => {
      const input = box.querySelector('.pb-find-input');
      const list = box.querySelector('.pb-find-list');
      const status = box.querySelector('[data-find-status]');
      if (!input || !list) return;
      let hits = [], sel = -1, hideTimer = null;

      function close() {
        list.hidden = true;
        list.innerHTML = '';
        hits = [];
        sel = -1;
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
      }
      function mark(i) {
        sel = i;
        qsa('li[role="option"]', list).forEach((li, k) => {
          li.setAttribute('aria-selected', k === i ? 'true' : 'false');
          if (k !== i) return;
          input.setAttribute('aria-activedescendant', li.id);
          // keep the chosen row in view inside the list without scrolling the page
          if (li.offsetTop < list.scrollTop) list.scrollTop = li.offsetTop;
          else if (li.offsetTop + li.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = li.offsetTop + li.offsetHeight - list.clientHeight;
        });
      }
      function update() {
        const q = input.value.trim();
        if (!q) { close(); if (status) status.textContent = ''; return; }
        hits = searchIndex(index, q);
        if (!hits.length) {
          list.innerHTML = '<li class="pb-find-none">Nothing matches. Try a chart type, a statistic or a job: waterfall, NPS, sample size, slide titles.</li>';
          sel = -1;
          input.removeAttribute('aria-activedescendant');
          if (status) status.textContent = 'No matches.';
        } else {
          list.innerHTML = hits.map((it, i) => `<li role="option" id="${list.id}-o${i}" data-i="${i}" aria-selected="false"><span class="pb-find-num">${esc(it.num)}</span><span class="pb-find-t">${esc(it.title)}</span><span class="pb-find-s">${esc(it.sub)}</span></li>`).join('');
          mark(0);
          if (status) status.textContent = `${hits.length} ${plural(hits.length, 'match', 'matches')}. Use the arrow keys, then Enter.`;
        }
        list.hidden = false;
        input.setAttribute('aria-expanded', 'true');
      }
      function choose(i) {
        const it = hits[i];
        if (!it) return;
        input.value = '';
        close();
        if (status) status.textContent = '';
        closeDrawer(false);
        if (it.chart && selectChart(it.chart)) {
          if (history.replaceState) history.replaceState(null, '', '#chart=' + it.chart);
          land('chart-picker', true);
          focusHead($('chart-picker'));
        } else {
          goTo(it.id, true);
        }
      }

      input.addEventListener('input', update);
      input.addEventListener('focus', () => { clearTimeout(hideTimer); if (input.value.trim() && list.hidden) update(); });
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          if (!hits.length) return;
          ev.preventDefault();
          mark((sel + (ev.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length);
        } else if (ev.key === 'Enter') {
          if (hits.length) { ev.preventDefault(); choose(sel >= 0 ? sel : 0); }
        } else if (ev.key === 'Escape') {
          if (input.value || !list.hidden) {
            ev.preventDefault();
            input.value = '';
            close();
            if (status) status.textContent = '';
          }
        }
      });
      list.addEventListener('mousedown', (ev) => ev.preventDefault());
      list.addEventListener('click', (ev) => {
        const li = ev.target.closest('li[role="option"]');
        if (li) choose(parseInt(li.dataset.i, 10));
      });
      box.addEventListener('focusout', () => {
        hideTimer = setTimeout(() => { if (!box.contains(document.activeElement)) close(); }, 220);
      });
    });

    document.addEventListener('keydown', (ev) => {
      if (ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const hero = $('pbFindHero'), rail = $('pbFindRail');
      const onScreen = (el) => {
        if (!el || isHidden(el)) return false;
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= window.innerHeight;
      };
      ev.preventDefault();
      if (onScreen(hero)) hero.focus();
      else if (rail && !isHidden(rail)) rail.focus();
      else openDrawer(true);
    });
  }

  /* ---------- Saved-work strip ---------- */
  function refreshWork() {
    const box = $('pbWork'), ul = $('pbWorkItems');
    if (!box || !ul) return;
    const items = [];
    if (lastPlace) items.push({ n: 'Pick up at', text: lastPlace.label, href: '#' + lastPlace.id });
    workSources.forEach((fn) => {
      const it = sharedOn[fn.k] ? null : fn();
      if (it) items.push(it);
    });
    ul.innerHTML = items.map((it) => `<li><a href="${esc(it.href)}"><b>${esc(it.n)}</b><span>${esc(it.text)}</span></a></li>`).join('');
    box.hidden = !items.length;
  }
  function initWork() {
    const lp = store.get(KEYS.last);
    if (lp && typeof lp.id === 'string' && typeof lp.label === 'string' && $(lp.id) && !location.hash) lastPlace = { id: lp.id, label: lp.label };
    twoStep($('pbWorkClear'), 'Clear it all? Press again', () => {
      Object.keys(sharedOn).forEach((k) => { delete sharedOn[k]; });
      Object.keys(KEYS).forEach((k) => store.del(KEYS[k]));
      Object.keys(backups).forEach((k) => { delete backups[k]; });
      lastPlace = null;
      setCompact(false);
      reloaders.forEach((fn) => fn());
      refreshWork();
      hideBanner();
      toast('Saved work cleared from this browser.');
      // The strip has just gone, so put keyboard focus somewhere that still exists.
      const h = $('pbStartH');
      if (h) {
        if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1');
        h.focus({ preventScroll: true });
      }
    });
    refreshWork();
  }

  /* ---------- Printing ---------- */
  let compactBeforePrint = null;
  let openBeforePrint = [];
  function printWith(cls) {
    if (cls) document.body.classList.add(cls);
    window.print();
    if (!('onafterprint' in window)) setTimeout(afterPrint, 60000);
  }
  let printOpened = [];
  function beforePrint() {
    printOpened = qsa('details.pb-evidence:not([open])');
    printOpened.forEach((d) => { d.open = true; });
  }
  function afterPrint() {
    printOpened.forEach((d) => { d.open = false; });
    printOpened = [];
    document.body.classList.remove('pb-print-checklist', 'pb-print-sheet-on');
    const sheet = $('pbPrintSheet');
    if (sheet) { sheet.hidden = true; sheet.innerHTML = ''; }
    if (compactBeforePrint !== null) {
      setCompact(compactBeforePrint, { keep: true });
      if (compactBeforePrint) openBeforePrint.forEach((el) => setPart(el, true));
      compactBeforePrint = null;
      openBeforePrint = [];
    }
  }
  function printSheet(html) {
    const sheet = $('pbPrintSheet');
    if (!sheet) return;
    sheet.innerHTML = html;
    sheet.hidden = false;
    printWith('pb-print-sheet-on');
  }
  function initPrint() {
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    /* Each print button gives what its label says, whichever view is on, then puts the view back. */
    const printAs = (rulesOnly) => {
      compactBeforePrint = compactOn;
      openBeforePrint = openParts();
      setCompact(rulesOnly, { keep: true });
      printWith('');
    };
    on($('pbPrintAll'), 'click', () => printAs(false));
    on($('pbPrintRules'), 'click', () => printAs(true));
  }

  /* ---------- 1.1 Decision sentence (shares its saved record with the 3.2 brief) ---------- */
  const BRIEF_DEFAULT = { action: '', owner: '', date: '', change: '', door: 'type2', nTitle: '', nProblem: '', nEvidence: '', nImplication: '', nDecision: '', nAction: '', nSure: '' };
  const BRIEF_TEXT = ['action', 'owner', 'date', 'change', 'nTitle', 'nProblem', 'nEvidence', 'nImplication', 'nDecision', 'nAction', 'nSure'];
  let brief = Object.assign({}, BRIEF_DEFAULT);
  let syncDecision = () => {};
  let syncBrief = () => {};

  function loadBrief() {
    brief = Object.assign({}, BRIEF_DEFAULT);
    const saved = store.get(KEYS.brief);
    if (saved && typeof saved === 'object') {
      Object.keys(BRIEF_DEFAULT).forEach((k) => { if (typeof saved[k] === 'string') brief[k] = saved[k]; });
    }
    if (brief.door !== 'type1') brief.door = 'type2';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(brief.date)) brief.date = '';
  }
  function saveBrief() {
    const empty = BRIEF_TEXT.every((k) => !brief[k].trim()) && brief.door === 'type2';
    if (empty) store.del(KEYS.brief);
    else store.set(KEYS.brief, brief);
    refreshWork();
  }
  const longDate = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const noStop = (s) => s.trim().replace(/[.\s]+$/, '');

  function decisionSentence(forBrief) {
    const act = noStop(brief.action) || '[the choice]';
    const own = noStop(brief.owner) || '[decision-maker]';
    const dt = brief.date ? longDate(brief.date) : '[date]';
    const chg = noStop(brief.change) || '[the result that would change the answer]';
    const door = brief.door === 'type1'
      ? 'One-way door: hard to undo, so agree the sign-off before committing.'
      : 'Two-way door: reversible, so set a good-enough bar and a review date.';
    if (forBrief) return `Decide whether to ${act} by ${dt}. Decision-maker: ${own}. ${door}`;
    return `We need to decide whether to ${act} by ${dt}. Decision-maker: ${own}. The analysis will change the answer if ${chg}. ${door}`;
  }

  function initDecisionBuilder() {
    const fAction = $('pbDecAction'), fOwner = $('pbDecOwner'), fDate = $('pbDecDate'), fChange = $('pbDecChange');
    const lintEl = $('pbDecLint'), prevEl = $('pbDecPreview');
    if (!fAction || !prevEl) return;

    function render() {
      const issues = [];
      const act = brief.action.trim().toLowerCase();
      if (!act) issues.push('State the choice. Start with a verb: cut, launch, pause, fund.');
      else if (/^(explore|review|look at|look into|understand|investigate|analyse|analyze|assess|consider)\b/.test(act)) issues.push('Verbs such as "explore" and "review" describe analysis. State the choice the decision-maker will make.');
      if (!brief.owner.trim()) issues.push('Add the one person who decides.');
      if (!brief.date) issues.push('Add the date the decision is due.');
      if (!brief.change.trim()) issues.push('Say what result would change the answer.');
      if (issues.length) {
        lintEl.innerHTML = `<span class="pb-lint-warn">To finish (${issues.length} left):</span> ${esc(issues[0])}`;
      } else {
        lintEl.innerHTML = '<span class="pb-lint-ok">Ready.</span> It states the choice, who decides, by when and what would change the answer.';
      }
      prevEl.textContent = decisionSentence(false);
    }
    const doorCtrl = wireComposite($('pbDoorGroup'), (btn) => {
      brief.door = btn.dataset.door === 'type1' ? 'type1' : 'type2';
      saveBrief();
      render();
    });
    syncDecision = () => {
      fAction.value = brief.action;
      fOwner.value = brief.owner;
      fDate.value = brief.date;
      fChange.value = brief.change;
      if (doorCtrl) doorCtrl.mark(brief.door === 'type1' ? 1 : 0);
      render();
    };
    [fAction, fOwner, fDate, fChange].forEach((el) => el.addEventListener('input', () => {
      brief.action = fAction.value;
      brief.owner = fOwner.value;
      brief.date = fDate.value;
      brief.change = fChange.value;
      saveBrief();
      render();
    }));
    on($('pbDecCopy'), 'click', () => copyStr(decisionSentence(false), 'Decision sentence copied.'));
    on($('pbDecShare'), 'click', copySharedBriefURL);
    addWork(KEYS.brief, () => (brief.action.trim() ? { n: '1.1', text: 'Decision: ' + shorten(brief.action, 44), href: '#1-1-start-with-decision' } : null));
    syncDecision();
  }

  /* ---------- 1.2 Driver tree ---------- */
  const TREE_DATA = {
    id: 'rev', name: 'Revenue', type: 'arith', op: 'Customers \u00d7 average spend',
    children: [
      {
        id: 'cust', name: 'Customers', type: 'arith', op: 'New + retained',
        children: [
          {
            id: 'newc', name: 'New customers', type: 'arith', op: 'Paid + organic + referrals',
            children: [
              { id: 'paid', name: 'Paid ads', type: 'arith', guard: 'cost per customer, 90-day churn' },
              { id: 'org', name: 'Organic content', type: 'arith' },
              { id: 'ref', name: 'Referrals', type: 'arith' }
            ]
          },
          {
            id: 'ret', name: 'Retained customers', type: 'arith', op: 'A belief to test',
            children: [
              { id: 'onb', name: 'Fixing the first 90 days keeps more customers', type: 'belief', guard: 'test against a holdout' }
            ]
          }
        ]
      },
      {
        id: 'asp', name: 'Average spend', type: 'arith', op: 'Price \u00d7 items per order',
        children: [
          { id: 'price', name: 'Price', type: 'arith', guard: 'conversion rate' },
          { id: 'ipo', name: 'Items per order', type: 'arith', guard: 'return rate' }
        ]
      }
    ]
  };

  function initDriverTree() {
    const stage = $('pbTreeStage'), status = $('pbTreeStatus');
    if (!stage) return;
    const expanded = new Set(['rev']);
    const say = (msg) => { if (status) status.textContent = msg; };

    function renderNode(node) {
      const kids = Array.isArray(node.children) && node.children.length > 0;
      const open = expanded.has(node.id);
      const belief = node.type === 'belief';
      const tag = belief ? 'pb-tag-belief' : 'pb-tag-arith';
      const meta = [];
      if (kids) meta.push(`<span class="${tag}">${open ? '\u2212 ' : '+ '}${esc(node.op || 'Split')}</span>`);
      else meta.push(`<span class="${tag}">${belief ? 'Belief' : 'Lever'}</span>`);
      if (node.guard) meta.push(`<span class="pb-tag-guard">${belief ? 'To do: ' : 'Counterweight: '}${esc(node.guard)}</span>`);
      const inner = `<span>${esc(node.name)}</span><span class="pb-tree-meta">${meta.join('')}</span>`;
      let html = '<div class="pb-tree-node">';
      if (kids) html += `<button type="button" class="pb-tree-btn${belief ? ' is-belief' : ''}" data-node="${node.id}" aria-expanded="${open ? 'true' : 'false'}">${inner}</button>`;
      else html += `<div class="pb-tree-btn is-leaf${belief ? ' is-belief' : ''}">${inner}</div>`;
      if (kids && open) {
        const allBelief = node.children.every((c) => c.type === 'belief');
        html += `<div class="pb-tree-children${allBelief ? ' is-belief' : ''}">${node.children.map(renderNode).join('')}</div>`;
      }
      return html + '</div>';
    }
    function draw(focusId) {
      stage.innerHTML = renderNode(TREE_DATA);
      if (focusId) {
        const again = stage.querySelector(`button[data-node="${focusId}"]`);
        if (again) again.focus();
      }
    }
    stage.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-node]');
      if (!btn) return;
      const id = btn.dataset.node;
      const name = btn.querySelector('span').textContent;
      if (expanded.has(id)) { expanded.delete(id); say(`${name} closed.`); }
      else { expanded.add(id); say(`${name} split into its parts.`); }
      draw(id);
    });
    on($('pbTreeExpandAll'), 'click', () => {
      ['rev', 'cust', 'newc', 'ret', 'asp'].forEach((id) => expanded.add(id));
      draw();
      say('Every branch is open.');
    });
    on($('pbTreeReset'), 'click', () => {
      expanded.clear();
      expanded.add('rev');
      draw();
      say('Tree reset to the first split.');
    });
    draw();
  }

  /* ---------- 1.4 XmR chart for pasted data, simulated demo, multiple-cuts simulator ---------- */
  function randNorm() {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }
  function erfcApprox(x) {
    const z = Math.abs(x);
    const t = 1 / (1 + 0.5 * z);
    const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 +
      t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 +
      t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? r : 2 - r;
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const XMR_EXAMPLE = {
    name: 'Complaints per 1,000 customers',
    values: [41.2, 39.8, 43.1, 40.4, 42.6, 38.9, 41.7, 44.0, 40.9, 42.2, 39.5, 43.4, 41.0, 40.2, 42.8, 41.5, 47.9, 49.3, 48.1, 50.6, 47.2, 49.8, 48.5, 50.1]
  };
  const exampleLabel = (i) => `${MONTHS[i % 12]} ${2025 + Math.floor(i / 12)}`;
  const exampleText = () => XMR_EXAMPLE.values.map((v, i) => `${exampleLabel(i)}, ${v.toFixed(1)}`).join('\n');
  const XMR_MIN = 6, XMR_MAX = 500;

  let xs = { t: '', n: '', b: '' };
  let syncXmr = () => {};
  function loadXmr() {
    xs = { t: '', n: '', b: '' };
    const saved = store.get(KEYS.xmr);
    if (saved && typeof saved === 'object') {
      if (typeof saved.t === 'string') xs.t = saved.t.slice(0, 40000);
      if (typeof saved.n === 'string') xs.n = saved.n.slice(0, 60);
      if (typeof saved.b === 'string') xs.b = saved.b.slice(0, 4);
    }
  }
  const xmrIsOwn = () => !!xs.t.trim() && xs.t.trim() !== exampleText();
  function saveXmr() {
    if (xmrIsOwn()) store.set(KEYS.xmr, xs);
    else store.del(KEYS.xmr);
    refreshWork();
  }

  function initSignalNoise() {
    const svg = $('pbXmrSvg'), readout = $('pbXmrReadout'), tbody = $('pbXmrTableBody');
    const fData = $('pbXmrData'), fName = $('pbXmrName'), fBase = $('pbXmrBase');
    const noteEl = $('pbXmrParseNote'), legendEl = $('pbXmrLegend'), statsEl = $('pbXmrStats');
    const sayBox = $('pbXmrSay'), sayEl = $('pbXmrSayText'), momChk = $('pbXmrMomToggle');
    const ownBox = $('pbXmrOwn'), demoBox = $('pbXmrDemo'), actions = $('pbXmrActions');
    if (!svg || !fData) return;

    let mode = 'own';
    let demo = [], demoShift = false;
    let cur = null;     // everything the drawing, the table and the exports need

    function series() {
      if (mode === 'demo') {
        return { rows: demo.map((v, i) => ({ label: String(i + 1), value: v })), name: 'Simulated measure', labelled: false, skipped: [], kind: 'demo', cut: 0 };
      }
      if (!xs.t.trim()) {
        return { rows: XMR_EXAMPLE.values.map((v, i) => ({ label: exampleLabel(i), value: v })), name: XMR_EXAMPLE.name, labelled: true, skipped: [], kind: 'example', cut: 0 };
      }
      const p = parseSeries(xs.t);
      const cut = Math.max(0, p.rows.length - XMR_MAX);
      return { rows: cut ? p.rows.slice(cut) : p.rows, name: xs.n.trim() || 'This measure', labelled: p.labelled, skipped: p.skipped, kind: 'own', cut };
    }
    const where = (S, i) => (S.labelled && S.rows[i].label ? S.rows[i].label : `value ${i + 1}`);

    function findings(S, c) {
      const runs = [];
      let i = 0;
      while (i < c.n) {
        if (!c.r2[i]) { i++; continue; }
        const side = S.rows[i].value > c.mean ? 1 : -1;
        let j = i;
        while (j + 1 < c.n && c.r2[j + 1] && (S.rows[j + 1].value > c.mean ? 1 : -1) === side) j++;
        runs.push({ a: i, b: j, side });
        i = j + 1;
      }
      const pick = (arr, test) => arr.map((f, k) => (test(f, k) ? k : -1)).filter((k) => k >= 0);
      return {
        runs,
        lastRun: runs.length && runs[runs.length - 1].b === c.n - 1 ? runs[runs.length - 1] : null,
        out: pick(c.r1, (f) => f),
        near: pick(c.r3, (f, k) => f && !c.r1[k] && !c.r2[k]),
        jumps: pick(c.jump, (f) => f)
      };
    }

    function verdictText(S, c, f, dp) {
      const parts = [];
      if (f.out.length) parts.push(`${f.out.length} ${plural(f.out.length, 'value', 'values')} outside the limits`);
      if (f.runs.length) parts.push(`${f.runs.length === 1 ? 'a run' : f.runs.length + ' runs'} of eight or more on one side of the average`);
      if (f.near.length) parts.push('two of three values close to a limit');
      let out;
      if (parts.length) out = `Signal: ${parts.join('; ')}.`;
      else out = `Routine variation: all ${c.n} values are inside the limits (${num(c.lnpl, dp)} to ${num(c.unpl, dp)}) and there is no long run.`;
      if (f.jumps.length) out += ` ${f.jumps.length === 1 ? 'One change' : f.jumps.length + ' changes'} between consecutive values ${plural(f.jumps.length, 'was', 'were')} unusually large.`;
      if (c.base < 15) out += ' Limits set from fewer than 15 values are provisional.';
      if (c.lnpl < 0 && S.rows.every((r) => r.value >= 0)) out += ' The lower limit is below zero, which this measure cannot reach: read it as zero.';
      if (c.mrBar === 0) out += ' The baseline values are identical, so the limits have no width.';
      return out;
    }

    function sayText(S, c, f, dp) {
      const v = (x) => num(x, dp);
      const last = c.n - 1, lastV = S.rows[last].value;
      const limits = `${v(c.lnpl)} to ${v(c.unpl)}`;
      let s;
      if (f.lastRun) {
        const r = f.lastRun, len = r.b - r.a + 1;
        s = `${S.name} has shifted ${r.side > 0 ? 'up' : 'down'}. The last ${len} values, from ${where(S, r.a)}, are all ${r.side > 0 ? 'above' : 'below'} the average of ${v(c.mean)}. A run that long is a signal, not routine variation. Find out what changed around ${where(S, r.a)}.`;
      } else if (f.out.length) {
        const shown = f.out.slice(0, 3).map((k) => `${v(S.rows[k].value)} (${where(S, k)})`).join(', ');
        const more = f.out.length > 3 ? ` and ${f.out.length - 3} more` : '';
        s = `${S.name} had ${f.out.length === 1 ? 'one value' : f.out.length + ' values'} outside its natural limits of ${limits}: ${shown}${more}. ${f.out.length === 1 ? 'That is' : 'Each is'} a signal. Find out what happened then.`;
        if (!c.r1[last]) s += ` The latest value, ${v(lastV)}, is back inside the limits.`;
      } else if (f.runs.length) {
        const r = f.runs[f.runs.length - 1];
        s = `${S.name} ran ${r.side > 0 ? 'above' : 'below'} its average of ${v(c.mean)} for ${r.b - r.a + 1} values in a row, from ${where(S, r.a)} to ${where(S, r.b)}. A run that long is a signal. It has ended, and the latest value, ${v(lastV)}, is routine.`;
      } else if (f.near.length) {
        s = `${S.name} had two of three consecutive values close to a limit around ${where(S, f.near[0])}. That is a weak signal. Check what happened then before reading anything into later changes.`;
      } else {
        s = `${S.name} is showing routine variation. All ${c.n} values are inside the natural limits of ${limits}, around an average of ${v(c.mean)}. The latest value, ${v(lastV)}, needs no special explanation.`;
        if (f.jumps.length) s += ` One change was unusually large, from ${where(S, f.jumps[0] - 1)} to ${where(S, f.jumps[0])}: check that one.`;
      }
      if (c.base < c.n) s += ` Limits are set from the first ${c.base} values.`;
      if (c.base < 15) s += ' With fewer than 15 values in the baseline, the limits are provisional.';
      return s;
    }

    function statusOf(c, i) {
      const bits = [];
      if (c.r1[i]) bits.push('Outside the limits');
      if (c.r2[i]) bits.push('Run of eight');
      if (c.r3[i] && !c.r1[i] && !c.r2[i]) bits.push('Two of three near a limit');
      if (c.jump[i]) bits.push('Large jump');
      return bits.length ? bits.join(', ') : 'Routine';
    }

    const ICON = {
      avg: `<line x1="1" y1="7" x2="21" y2="7" stroke="${AXIS}" stroke-width="2"/>`,
      lim: `<line x1="1" y1="7" x2="21" y2="7" stroke="${ROSE}" stroke-width="2" stroke-dasharray="5 3"/>`,
      dot: `<circle cx="11" cy="7" r="3.6" fill="${INK}"/>`,
      dia: `<polygon points="11,0.5 17.5,7 11,13.5 4.5,7" fill="${ROSE}"/>`,
      sq: `<rect x="6.5" y="2.5" width="9" height="9" fill="${TEAL}"/>`,
      tri: `<polygon points="11,1 17.5,12.5 4.5,12.5" fill="${AMBER}"/>`,
      jump: `<line x1="1" y1="11" x2="21" y2="3" stroke="${ROSE}" stroke-width="3.5" stroke-dasharray="4 2.5"/>`,
      ring: `<circle cx="11" cy="7" r="5.5" fill="none" stroke="${AMBER}" stroke-width="2" stroke-dasharray="2 2"/>`
    };

    function drawChart(W) {
      if (!cur) return;
      const S = cur.S, c = cur.c;
      if (!c) {
        paint(svg, W, 96, txt(W / 2, 52, cur.short, { anchor: 'middle', size: 13 }), cur.msg);
        return;
      }
      const n = c.n, dp = cur.dp, narrow = W < 540;
      const vals = S.rows.map((r) => r.value);
      let lo = Math.min(c.lnpl, Math.min.apply(null, vals)), hi = Math.max(c.unpl, Math.max.apply(null, vals));
      const span = (hi - lo) || Math.abs(hi) || 1;
      // On a narrow chart the limit labels sit inside the plot, above the upper line and below the lower one, so both ends need room.
      lo -= span * (narrow ? 0.16 : 0.08);
      hi += span * (narrow ? 0.16 : 0.08);
      const tk = niceTicks(lo, hi, narrow ? 4 : 5);
      const tickLabels = tk.ticks.map((t) => num(t, tk.dp));
      const endLabels = [`Upper ${num(c.unpl, dp)}`, `Average ${num(c.mean, dp)}`, `Lower ${num(c.lnpl, dp)}`];
      const padL = Math.max(30, 10 + Math.max.apply(null, tickLabels.map((t) => t.length)) * 6.8);
      const padR = narrow ? 10 : 12 + Math.max.apply(null, endLabels.map((t) => t.length)) * 6.7;
      const padT = c.base < n ? 46 : 34, padB = 30;
      const H = (narrow ? 262 : 320) + (c.base < n ? 12 : 0);
      const pw = W - padL - padR, ph = H - padT - padB;
      const X = (i) => padL + 7 + (n === 1 ? 0.5 : i / (n - 1)) * (pw - 14);
      const Y = (v) => padT + ph - ((v - lo) / (hi - lo)) * ph;
      let o = '';

      const title = S.kind === 'example' ? `${S.name} (made-up example)` : S.name;
      o += txt(padL, 16, shorten(title, Math.floor((W - padL) / 7.4)), { fill: INK, size: 13, bold: true });
      tk.ticks.forEach((t, k) => {
        o += `<line x1="${padL}" y1="${f1(Y(t))}" x2="${padL + pw}" y2="${f1(Y(t))}" stroke="${GRID}" stroke-width="1"/>`;
        o += txt(padL - 7, Y(t) + 4, tickLabels[k], { anchor: 'end' });
      });
      o += `<rect x="${padL}" y="${f1(Y(c.unpl))}" width="${f1(pw)}" height="${f1(Math.max(1, Y(c.lnpl) - Y(c.unpl)))}" fill="#eef0f6" opacity="0.7"/>`;
      [c.unpl, c.lnpl].forEach((v) => { o += `<line x1="${padL}" y1="${f1(Y(v))}" x2="${padL + pw}" y2="${f1(Y(v))}" stroke="${ROSE}" stroke-width="1.6" stroke-dasharray="6 4"/>`; });
      o += `<line x1="${padL}" y1="${f1(Y(c.mean))}" x2="${padL + pw}" y2="${f1(Y(c.mean))}" stroke="${AXIS}" stroke-width="1.6"/>`;

      if (c.base < n) {
        const xb = (X(c.base - 1) + X(c.base)) / 2;
        o += `<line x1="${f1(xb)}" y1="${padT - 6}" x2="${f1(xb)}" y2="${padT + ph}" stroke="${SLATE}" stroke-width="1.2" stroke-dasharray="3 3"/>`;
        const lab = narrow ? 'Baseline' : `Limits set from the first ${c.base}`;
        const fits = xb - padL > lab.length * 6.6;
        o += txt(fits ? xb - 5 : xb + 5, padT - 8, lab, { anchor: fits ? 'end' : 'start' });
      }

      const thin = n > 150;
      o += `<polyline fill="none" stroke="${INK}" stroke-width="${n > 80 ? 1.5 : 2.2}" stroke-linejoin="round" points="${vals.map((v, i) => `${f1(X(i))},${f1(Y(v))}`).join(' ')}"/>`;
      c.jump.forEach((j, i) => {
        if (j) o += `<line x1="${f1(X(i - 1))}" y1="${f1(Y(vals[i - 1]))}" x2="${f1(X(i))}" y2="${f1(Y(vals[i]))}" stroke="${ROSE}" stroke-width="4" stroke-dasharray="5 3"/>`;
      });
      const rr = n > 60 ? 2.4 : 3.5;
      vals.forEach((v, i) => {
        const cx = X(i), cy = Y(v);
        if (cur.mom && cur.mom[i] && !c.r1[i]) o += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="8.5" fill="none" stroke="${AMBER}" stroke-width="2" stroke-dasharray="2 2"/>`;
        if (c.r1[i]) o += `<polygon points="${f1(cx)},${f1(cy - 7)} ${f1(cx + 7)},${f1(cy)} ${f1(cx)},${f1(cy + 7)} ${f1(cx - 7)},${f1(cy)}" fill="${ROSE}" stroke="#ffffff" stroke-width="1.5"/>`;
        else if (c.r2[i]) o += `<rect x="${f1(cx - 4.5)}" y="${f1(cy - 4.5)}" width="9" height="9" fill="${TEAL}" stroke="#ffffff" stroke-width="1.2"/>`;
        else if (c.r3[i]) o += `<polygon points="${f1(cx)},${f1(cy - 6.5)} ${f1(cx + 6.5)},${f1(cy + 5.5)} ${f1(cx - 6.5)},${f1(cy + 5.5)}" fill="${AMBER}" stroke="#ffffff" stroke-width="1.2"/>`;
        else if (!thin) o += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${rr}" fill="${INK}"/>`;
      });

      if (narrow) {
        o += txt(padL + 4, Y(c.unpl) - 6, endLabels[0], { fill: ROSE_INK, bold: true, halo: true });
        o += txt(padL + pw - 4, Y(c.mean) - 6, endLabels[1], { anchor: 'end', bold: true, halo: true });
        o += txt(padL + 4, Y(c.lnpl) + 16, endLabels[2], { fill: ROSE_INK, bold: true, halo: true });
      } else {
        o += txt(padL + pw + 8, Y(c.unpl) + 4, endLabels[0], { fill: ROSE_INK, bold: true });
        o += txt(padL + pw + 8, Y(c.mean) + 4, endLabels[1], { bold: true });
        o += txt(padL + pw + 8, Y(c.lnpl) + 4, endLabels[2], { fill: ROSE_INK, bold: true });
      }

      const longest = Math.max.apply(null, S.rows.map((r) => String(r.label || '').length).concat([2]));
      const room = Math.max(2, Math.floor(pw / (Math.min(longest, 14) * 6.8 + 18)));
      const want = Math.min(n, narrow ? Math.min(room, 3) : Math.min(room, 7));
      const picks = [];
      for (let k = 0; k < want; k++) {
        const i = want === 1 ? 0 : Math.round((k / (want - 1)) * (n - 1));
        if (picks.indexOf(i) < 0) picks.push(i);
      }
      picks.forEach((i, k) => {
        const lab = shorten(S.labelled && S.rows[i].label ? S.rows[i].label : String(i + 1), 14);
        const anchor = k === 0 ? 'start' : k === picks.length - 1 ? 'end' : 'middle';
        const x = k === 0 ? Math.max(padL, X(i) - 8) : k === picks.length - 1 ? Math.min(padL + pw, X(i) + 8) : X(i);
        o += `<line x1="${f1(X(i))}" y1="${padT + ph}" x2="${f1(X(i))}" y2="${padT + ph + 5}" stroke="${AXIS}" stroke-width="1.2"/>`;
        o += txt(x, H - 8, lab, { anchor });
      });
      o += `<line x1="${padL}" y1="${padT + ph}" x2="${padL + pw}" y2="${padT + ph}" stroke="${AXIS}" stroke-width="1.2"/>`;

      paint(svg, W, H, o, `XmR chart of ${title}: ${n} values. Average ${num(c.mean, dp)}; natural limits ${num(c.lnpl, dp)} to ${num(c.unpl, dp)}. ${cur.verdict}`);
    }
    const redraw = plot(svg.parentNode, drawChart);

    function render() {
      const S = series();
      const n = S.rows.length;
      const own = mode === 'own';
      ownBox.hidden = !own;
      demoBox.hidden = own;
      $('pbXmrCopyLink').hidden = !own;

      // Notes about what was read from the pasted text
      const notes = [];
      if (own) {
        if (S.kind === 'example') notes.push('Showing a made-up example. Paste your own values to replace it.');
        else {
          notes.push(`${n} ${plural(n, 'value', 'values')} read${S.labelled ? ', with labels' : ''}.`);
          if (S.skipped.length) notes.push(`Skipped ${S.skipped.length} ${plural(S.skipped.length, 'line', 'lines')} with no number${S.skipped.length <= 2 ? ': ' + S.skipped.map((l) => '"' + shorten(l, 40) + '"').join(', ') : ''}.`);
          if (S.cut) notes.push(`Using the most recent ${XMR_MAX} values.`);
        }
      }
      let base = 0;
      const rawBase = xs.b.trim();
      if (own && rawBase) {
        const b = parseInt(rawBase, 10);
        if (/^\d+$/.test(rawBase) && b >= XMR_MIN && b < n) base = b;
        else if (n >= XMR_MIN) notes.push(`Baseline ignored: enter a whole number from ${XMR_MIN} to ${Math.max(XMR_MIN, n - 1)}, or leave it blank to use every value.`);
      }
      if (fBase) fBase.setAttribute('aria-invalid', own && rawBase && !base && n >= XMR_MIN ? 'true' : 'false');
      noteEl.textContent = notes.join(' ');

      if (n < XMR_MIN) {
        const msg = n === 0 ? 'No numbers found yet. Paste one value per line.' : `${n} ${plural(n, 'value', 'values')} so far. The chart needs at least ${XMR_MIN}.`;
        cur = { S, c: null, msg, short: n === 0 ? 'No numbers found yet' : `Needs ${XMR_MIN} values: ${n} so far` };
        readout.textContent = msg;
        readout.dataset.state = 'wait';
        sayBox.hidden = true;
        statsEl.innerHTML = '';
        legendEl.innerHTML = '';
        tbody.innerHTML = '';
        actions.hidden = true;
        redraw();
        return;
      }
      actions.hidden = false;

      const vals = S.rows.map((r) => r.value);
      const c = xmrCalc(vals, base);
      const dp = clamp(Math.max.apply(null, vals.map(decimalsOf)), 0, 4);
      const f = findings(S, c);
      const signal = f.out.length || f.runs.length || f.near.length;
      let verdict = verdictText(S, c, f, dp);

      let mom = null;
      if (!own && momChk && momChk.checked) {
        mom = vals.map((v, i) => i > 0 && Math.abs(v - vals[i - 1]) / Math.max(1e-9, Math.abs(vals[i - 1])) >= 0.08);
        const k = mom.filter(Boolean).length;
        verdict += ` The naive rule flagged ${k} ${plural(k, 'change', 'changes')} of 8% or more (amber rings)${demoShift || !k ? '.' : ', all of them routine variation.'}`;
      }
      cur = { S, c, f, dp, mom, verdict, say: sayText(S, c, f, dp) };

      readout.textContent = verdict;
      readout.dataset.state = signal ? 'signal' : 'routine';
      sayEl.textContent = cur.say;
      sayBox.hidden = false;

      const sdp = Math.min(dp + 1, 4);
      const stat = (k, v) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`;
      statsEl.innerHTML = stat('Average', num(c.mean, sdp)) + stat('Upper limit', num(c.unpl, sdp)) + stat('Lower limit', num(c.lnpl, sdp)) +
        stat('Average moving range', num(c.mrBar, sdp)) + stat('Values', whole(n)) + stat('Limits set from', c.base < n ? `first ${c.base}` : 'all values');

      const key = [['avg', 'Average'], ['lim', 'Natural limits'], ['dot', 'Routine value']];
      if (f.out.length) key.push(['dia', 'Outside the limits']);
      if (f.runs.length) key.push(['sq', 'Run of eight or more']);
      if (f.near.length) key.push(['tri', 'Two of three near a limit']);
      if (f.jumps.length) key.push(['jump', 'Large jump']);
      if (mom) key.push(['ring', 'Change of 8% or more']);
      legendEl.innerHTML = key.map(([k, label]) => `<li><svg viewBox="0 0 22 14" width="22" height="14" aria-hidden="true" focusable="false">${ICON[k]}</svg>${label}</li>`).join('');

      tbody.innerHTML = S.rows.map((r, i) => `<tr><td>${esc(S.labelled && r.label ? r.label : String(i + 1))}</td><td class="num">${num(r.value, dp)}</td><td class="num">${i === 0 ? '' : num(c.mrs[i - 1], dp)}</td><td>${statusOf(c, i)}</td></tr>`).join('');
      redraw();
    }

    /* Demo series: 24 values of routine noise, with an optional step of 3.6 standard deviations from period 13 */
    function generate(withShift) {
      demoShift = !!withShift;
      demo = [];
      for (let i = 0; i < 24; i++) demo.push(Math.round((100 + (withShift && i >= 12 ? 18 : 0) + randNorm() * 5) * 10) / 10);
      render();
    }
    const modeCtrl = wireComposite($('pbXmrModeGroup'), (btn) => {
      mode = btn.dataset.xmode === 'demo' ? 'demo' : 'own';
      if (mode === 'demo' && !demo.length) generate(false);
      else render();
    });
    on($('pbXmrRoll'), 'click', () => generate(false));
    on($('pbXmrShift'), 'click', () => generate(true));
    on(momChk, 'change', render);

    syncXmr = () => {
      fData.value = xs.t;
      fName.value = xs.n;
      fBase.value = xs.b;
      mode = 'own';
      if (modeCtrl) modeCtrl.mark(0);
      render();
    };
    let typing = null;
    const edited = () => {
      xs.t = fData.value;
      xs.n = fName.value;
      xs.b = fBase.value;
      saveXmr();
      clearTimeout(typing);
      typing = setTimeout(render, 140);
    };
    [fData, fName, fBase].forEach((el) => el.addEventListener('input', edited));
    on($('pbXmrExample'), 'click', () => {
      xs = { t: exampleText(), n: XMR_EXAMPLE.name, b: '' };
      saveXmr();
      syncXmr();
      toast('Example loaded. Edit it or paste over it.');
    });
    on($('pbXmrClear'), 'click', () => {
      xs = { t: '', n: '', b: '' };
      saveXmr();
      syncXmr();
      fData.focus();
    });

    /* Exports */
    const fileStem = () => 'xmr-' + ((cur && cur.S.name) || 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    function standaloneSvg() {
      const vb = (svg.getAttribute('viewBox') || '0 0 600 320').split(' ').map(Number);
      return { w: vb[2], h: vb[3], text: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb[2]} ${vb[3]}" width="${vb[2]}" height="${vb[3]}" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif"><rect width="100%" height="100%" fill="#ffffff"/>${svg.innerHTML}</svg>` };
    }
    on($('pbXmrCopySay'), 'click', () => { if (cur && cur.say) copyStr(cur.say, 'Sentence copied.'); });
    on($('pbXmrSvgDl'), 'click', () => {
      if (!cur || !cur.c) return;
      downloadBlob(new Blob([standaloneSvg().text], { type: 'image/svg+xml' }), fileStem() + '.svg');
      toast('Chart downloaded as SVG.');
    });
    on($('pbXmrPngDl'), 'click', () => {
      if (!cur || !cur.c) return;
      const s = standaloneSvg();
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement('canvas');
        cv.width = s.w * 2;
        cv.height = s.h * 2;
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        cv.toBlob((blob) => {
          if (!blob) { toast('This browser could not make the image. Try the SVG.'); return; }
          downloadBlob(blob, fileStem() + '.png');
          toast('Chart downloaded as PNG.');
        }, 'image/png');
      };
      img.onerror = () => toast('This browser could not make the image. Try the SVG.');
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s.text);
    });
    on($('pbXmrCopyTsv'), 'click', () => {
      if (!cur || !cur.c) return;
      const c = cur.c, S = cur.S;
      const lines = ['Period\tValue\tMoving range\tStatus'].concat(S.rows.map((r, i) => [S.labelled && r.label ? r.label : String(i + 1), r.value, i === 0 ? '' : Number(c.mrs[i - 1].toFixed(6)), statusOf(c, i)].join('\t')));
      lines.push('', `Average\t${Number(c.mean.toFixed(6))}`, `Upper natural limit\t${Number(c.unpl.toFixed(6))}`, `Lower natural limit\t${Number(c.lnpl.toFixed(6))}`, `Average moving range\t${Number(c.mrBar.toFixed(6))}`);
      copyStr(lines.join('\n'), 'Table copied. Paste it into a spreadsheet.');
    });
    on($('pbXmrCopyLink'), 'click', () => {
      const S = cur && cur.S;
      if (!S || S.kind === 'demo') return;
      const payload = S.kind === 'example' ? { t: exampleText(), n: XMR_EXAMPLE.name, b: xs.b.trim() } : { t: xs.t.trim(), n: xs.n.trim(), b: xs.b.trim() };
      const url = `${pageUrl()}#xmr=${b64uEncode(JSON.stringify(payload))}`;
      if (url.length > 7500) { toast('Too much data for a link. Send the SVG or the table.'); return; }
      copyStr(url, 'Link copied. The data travels in the link, not through a server.');
    });

    addWork(KEYS.xmr, () => {
      if (!xmrIsOwn()) return null;
      const k = parseSeries(xs.t).rows.length;
      return { n: '1.4', text: `XmR chart: ${k} ${plural(k, 'value', 'values')}`, href: '#signal-vs-noise' };
    });
    syncXmr();

    /* Multiple-cuts simulator: 40 looks at pure noise */
    const cutsSvg = $('pbCutsSvg'), cutsRead = $('pbCutsReadout');
    if (!cutsSvg) return;
    let cuts = [];
    function drawCuts(W) {
      const H = 168, padL = 44, padR = 12, padT = 14, padB = 30;
      const pw = W - padL - padR, ph = H - padT - padB;
      const X = (i) => padL + 6 + (i / 39) * (pw - 12);
      const Y = (z) => padT + ph / 2 - (clamp(z, -3.2, 3.2) / 3.4) * (ph / 2);
      let o = `<line x1="${padL}" y1="${f1(Y(0))}" x2="${padL + pw}" y2="${f1(Y(0))}" stroke="${AXIS}" stroke-width="1.2"/>`;
      [1.96, -1.96].forEach((z) => { o += `<line x1="${padL}" y1="${f1(Y(z))}" x2="${padL + pw}" y2="${f1(Y(z))}" stroke="${ROSE}" stroke-width="1.4" stroke-dasharray="5 4"/>`; });
      o += txt(padL - 6, Y(1.96) + 4, '+1.96', { anchor: 'end', fill: ROSE_INK, bold: true });
      o += txt(padL - 6, Y(0) + 4, '0', { anchor: 'end' });
      o += txt(padL - 6, Y(-1.96) + 4, MINUS + '1.96', { anchor: 'end', fill: ROSE_INK, bold: true });
      o += txt(padL + pw, H - 8, W < 430 ? 'Dashed lines: p < 0.05' : '40 cuts of pure noise. Dashed lines mark p < 0.05.', { anchor: 'end' });
      cuts.forEach((c, i) => {
        const cx = X(i), cy = Y(c.z);
        if (c.sig) o += `<polygon points="${f1(cx)},${f1(cy - 6.5)} ${f1(cx + 6.5)},${f1(cy)} ${f1(cx)},${f1(cy + 6.5)} ${f1(cx - 6.5)},${f1(cy)}" fill="${ROSE}"/>`;
        else o += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="3.4" fill="${AXIS}"/>`;
      });
      const k = cuts.filter((c) => c.sig).length;
      paint(cutsSvg, W, H, o, `Dot plot of 40 cuts of pure noise. ${k} crossed the 5% threshold by chance.`);
    }
    const redrawCuts = plot(cutsSvg.parentNode, drawCuts);
    function rollCuts() {
      cuts = [];
      for (let i = 0; i < 40; i++) {
        const z = randNorm();
        const p = erfcApprox(Math.abs(z) / Math.SQRT2);
        cuts.push({ i: i + 1, z, p, sig: p < 0.05 });
      }
      const sigs = cuts.filter((c) => c.sig);
      const list = sigs.length ? ` (${sigs.slice(0, 4).map((s) => `cut ${s.i}: p = ${s.p.toFixed(3)}`).join(', ')}${sigs.length > 4 ? ', and more' : ''})` : '';
      cutsRead.textContent = `${sigs.length} of 40 cuts crossed p < 0.05 by chance${list}. There is no effect anywhere in the data. Over many runs the average is 2 in 40.`;
      redrawCuts();
    }
    on($('pbCutsBtn'), 'click', rollCuts);
    rollCuts();
  }

  /* ---------- 1.6 Probability yardstick statement ---------- */
  const PHIA_BANDS = [
    { name: 'Remote chance', range: '>0% - \u22485%', say: 'more than 0% to about 5%', warn: 'Print the range with this phrase. In one study of 62 analysts and officer cadets, the median reading of "remote chance" was 30% (Dhami, Witt and De Werd, 2025).' },
    { name: 'Highly unlikely', range: '\u224810% - \u224820%', say: 'about 10% to 20%', warn: '' },
    { name: 'Unlikely', range: '\u224825% - \u224835%', say: 'about 25% to 35%', warn: '' },
    { name: 'Realistic possibility', range: '\u224840% - <50%', say: 'about 40% to less than 50%', warn: 'Print the range with this phrase. In one study the median reading of "realistic possibility" was 60% (Dhami, Witt and De Werd, 2025), and one Canadian military intelligence unit banned the phrase (Dhami, 2018).' },
    { name: 'Likely or probable', range: '\u224855% - \u224875%', say: 'about 55% to 75%', warn: '' },
    { name: 'Highly likely', range: '\u224880% - \u224890%', say: 'about 80% to 90%', warn: '' },
    { name: 'Almost certain', range: '\u224895% - <100%', say: 'about 95% to less than 100%', warn: '' }
  ];
  const ANCR = ['low', 'moderate', 'high'];
  let phia = { idx: 4, ancr: 'moderate', revise: '' };
  let syncPhia = () => {};

  function loadPhia() {
    phia = { idx: 4, ancr: 'moderate', revise: '' };
    const saved = store.get(KEYS.phia);
    if (saved && typeof saved === 'object') {
      if (Number.isInteger(saved.idx) && saved.idx >= 0 && saved.idx <= 6) phia.idx = saved.idx;
      if (ANCR.indexOf(saved.ancr) >= 0) phia.ancr = saved.ancr;
      if (typeof saved.revise === 'string') phia.revise = saved.revise.slice(0, 140);
    }
  }
  const phiaIsSet = () => phia.idx !== 4 || phia.ancr !== 'moderate' || !!phia.revise.trim();
  function savePhia() {
    if (phiaIsSet()) store.set(KEYS.phia, phia);
    else store.del(KEYS.phia);
    refreshWork();
  }
  function phiaStatement() {
    const band = PHIA_BANDS[phia.idx];
    const rev = noStop(phia.revise) || '[the evidence that would change this judgement]';
    return `Assessment: ${band.name.toLowerCase()} (${band.say}), with ${phia.ancr} confidence in the evidence. We would revise this if ${rev}.`;
  }

  function initPhiaBuilder() {
    const outEl = $('pbPhiaOut'), warnEl = $('pbPhiaWarn'), revIn = $('pbPhiaRevise');
    if (!outEl || !revIn) return;
    function render() {
      const band = PHIA_BANDS[phia.idx];
      warnEl.textContent = band.warn;
      warnEl.hidden = !band.warn;
      outEl.textContent = phiaStatement();
    }
    const bandCtrl = wireComposite($('pbPhiaGroup'), (btn) => {
      phia.idx = clamp(parseInt(btn.dataset.phia, 10) || 0, 0, 6);
      savePhia();
      render();
    });
    const ancrCtrl = wireComposite($('pbAncrGroup'), (btn) => {
      phia.ancr = ANCR.indexOf(btn.dataset.ancr) >= 0 ? btn.dataset.ancr : 'moderate';
      savePhia();
      render();
    });
    revIn.addEventListener('input', () => { phia.revise = revIn.value; savePhia(); render(); });
    on($('pbPhiaCopy'), 'click', () => copyStr(phiaStatement(), 'Statement copied.'));
    on($('pbPhiaPng'), 'click', () => exportCardPNG('phia', false));
    syncPhia = () => {
      if (bandCtrl) bandCtrl.mark(phia.idx);
      if (ancrCtrl) ancrCtrl.mark(Math.max(0, ANCR.indexOf(phia.ancr)));
      revIn.value = phia.revise;
      render();
    };
    addWork(KEYS.phia, () => (phiaIsSet() ? { n: '1.6', text: `${PHIA_BANDS[phia.idx].name}, ${phia.ancr} confidence`, href: '#communicating-uncertainty' } : null));
    syncPhia();
  }

  /* ---------- 1.7 Margins for survey results and NPS ---------- */
  const MOE_DEFAULT = {
    m: 'one', c: '95',
    one: { p: '62', n: '400', deff: '', N: '' },
    two: { p1: '62', n1: '400', p2: '58', n2: '380' },
    nps: { pro: '230', pas: '180', det: '90', pro2: '', pas2: '', det2: '' },
    size: { kind: 'margin', e: '3', p: '50', N: '', rr: '', p1: '50', p2: '55', pw: '80' }
  };
  const MOE_MODES = ['one', 'two', 'nps', 'size'];
  const moeFresh = () => JSON.parse(JSON.stringify(MOE_DEFAULT));
  let moe = moeFresh();
  let syncMoe = () => {};

  function mergeMoe(saved) {
    const out = moeFresh();
    if (!saved || typeof saved !== 'object') return out;
    if (MOE_MODES.indexOf(saved.m) >= 0) out.m = saved.m;
    if (Z[saved.c]) out.c = String(saved.c);
    MOE_MODES.forEach((m) => {
      if (saved[m] && typeof saved[m] === 'object') {
        Object.keys(out[m]).forEach((k) => { if (typeof saved[m][k] === 'string') out[m][k] = saved[m][k].slice(0, 14); });
      }
    });
    if (out.size.kind !== 'diff') out.size.kind = 'margin';
    if (!ZPOWER[out.size.pw]) out.size.pw = '80';
    return out;
  }
  function loadMoe() { moe = mergeMoe(store.get(KEYS.moe)); }
  const moeIsSet = () => JSON.stringify(moe) !== JSON.stringify(MOE_DEFAULT);
  function saveMoe() {
    if (moeIsSet()) store.set(KEYS.moe, moe);
    else store.del(KEYS.moe);
    refreshWork();
  }

  function initMoe() {
    const form = $('pbMoeForm'), out = $('pbMoeOut'), panel = $('pbMoePanel');
    const plotWrap = $('pbMoePlotWrap'), svg = $('pbMoeSvg'), sayBox = $('pbMoeSay'), sayEl = $('pbMoeSayText'), conf = $('pbMoeConf');
    if (!form || !out) return;
    let res = null;      // the current result: { big, sub, say, draw } or { error }

    const field = (k, label, opts) => {
      const o = opts || {};
      return `<label class="pb-lfield"><span>${label}</span><input class="pb-in" type="text" data-k="${k}" inputmode="${o.whole ? 'numeric' : 'decimal'}" autocomplete="off" maxlength="14" value="${esc(moe[moe.m][k])}"${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}></label>`;
    };
    function buildForm() {
      const m = moe.m, v = moe[m];
      let h = '';
      if (m === 'one') {
        h = field('p', 'Result (%)') + field('n', 'Responses', { whole: true }) +
          `<details class="pb-moe-more"${v.deff || v.N ? ' open' : ''}><summary>Weighted sample or small population</summary><div class="pb-moe-grid">` +
          field('deff', 'Design effect (1 if unweighted)', { ph: '1' }) + field('N', 'Population size, if small', { whole: true, ph: 'e.g. 2,500' }) + '</div></details>';
      } else if (m === 'two') {
        h = `<fieldset class="pb-moe-fs"><legend>Group or wave A</legend>${field('p1', 'Result (%)')}${field('n1', 'Responses', { whole: true })}</fieldset>` +
          `<fieldset class="pb-moe-fs"><legend>Group or wave B</legend>${field('p2', 'Result (%)')}${field('n2', 'Responses', { whole: true })}</fieldset>`;
      } else if (m === 'nps') {
        h = `<fieldset class="pb-moe-fs pb-moe-fs-3"><legend>Number of responses</legend>${field('pro', 'Promoters (9 or 10)', { whole: true })}${field('pas', 'Passives (7 or 8)', { whole: true })}${field('det', 'Detractors (0 to 6)', { whole: true })}</fieldset>` +
          `<details class="pb-moe-more"${v.pro2 || v.pas2 || v.det2 ? ' open' : ''}><summary>Compare with a second wave</summary><fieldset class="pb-moe-fs pb-moe-fs-3"><legend>Second wave</legend>${field('pro2', 'Promoters', { whole: true })}${field('pas2', 'Passives', { whole: true })}${field('det2', 'Detractors', { whole: true })}</fieldset></details>`;
      } else {
        const diff = v.kind === 'diff';
        h = `<div class="pb-seg-light pb-seg-compact pb-moe-kind" role="radiogroup" aria-label="What the sample has to do"><button type="button" role="radio" aria-checked="${!diff}" data-kind="margin"${diff ? '' : ' class="on"'}>Reach a margin</button><button type="button" role="radio" aria-checked="${diff}" data-kind="diff"${diff ? ' class="on"' : ''}>Detect a difference</button></div>`;
        if (diff) {
          h += field('p1', 'Result now, or in group A (%)') + field('p2', 'Result to detect, or group B (%)') +
            `<label class="pb-lfield"><span>Power</span><select class="pb-in" data-k="pw"><option value="80"${v.pw === '80' ? ' selected' : ''}>80%</option><option value="90"${v.pw === '90' ? ' selected' : ''}>90%</option></select></label>`;
        } else {
          h += field('e', 'Margin wanted (points either side)') + field('p', 'Expected result (%)', { ph: '50' }) +
            field('N', 'Population size (optional)', { whole: true, ph: 'e.g. 5,000' }) + field('rr', 'Response rate (%, optional)', { ph: 'e.g. 15' });
        }
      }
      form.innerHTML = h;
      const kind = form.querySelector('.pb-moe-kind');
      if (kind) wireComposite(kind, (btn) => { moe.size.kind = btn.dataset.kind === 'diff' ? 'diff' : 'margin'; saveMoe(); buildForm(); compute(); const again = form.querySelector('.pb-moe-kind button.on'); if (again) again.focus(); });
    }

    const pct = (x, dp) => num(x * 100, dp === undefined ? 1 : dp) + '%';
    const asTyped = (x) => num(x, Math.min(2, decimalsOf(x)));
    const bad = (key, msg) => ({ error: msg, key });

    function calcOne(z, c) {
      const v = moe.one;
      const p = parseNum(v.p), n = parseNum(v.n);
      const deff = v.deff.trim() ? parseNum(v.deff) : 1, N = v.N.trim() ? parseNum(v.N) : 0;
      if (!(p >= 0 && p <= 100)) return bad('p', 'Enter the result as a percentage from 0 to 100.');
      if (!(n >= 1)) return bad('n', 'Enter how many people answered.');
      if (!(deff > 0)) return bad('deff', 'The design effect is a number above 0. Use 1 for an unweighted sample.');
      if (v.N.trim() && !(N >= 1)) return bad('N', 'Enter the population as a number, or leave it blank.');
      if (N && N < n) return bad('N', 'The population cannot be smaller than the number of responses.');
      if (N && N === n) {
        return { big: pct(p / 100, Math.min(2, decimalsOf(p))), sub: 'You asked everyone in the population, so there is no sampling error. Non-response and wording still apply.', say: `${asTyped(p)}% of all ${whole(n)} people. Everyone was asked, so there is no sampling error.`, draw: null };
      }
      const ne = effectiveN(n, deff, N);
      const ci = wilson(p / 100, ne, z);
      const half = (ci[1] - ci[0]) * 50;
      let sub = `${c}% confidence interval for ${asTyped(p)}% from ${whole(n)} responses. About \u00b1${num(half, 1)} points.`;
      if (Math.abs(ne - n) > 0.5) sub += ` Effective sample size ${whole(ne)}.`;
      if (ne < 30) sub += ' Fewer than 30 effective responses: treat this as a rough guide.';
      return {
        big: `${pct(ci[0])} to ${pct(ci[1])}`, sub,
        say: `${asTyped(p)}%, with a ${c}% confidence interval of ${pct(ci[0])} to ${pct(ci[1])} (${whole(n)} responses). The interval covers sampling error only.`,
        draw: { lo: 0, hi: 100, unit: '%', rows: [{ label: '', a: ci[0] * 100, b: ci[1] * 100, mid: p, text: `${pct(ci[0])} to ${pct(ci[1])}` }], zero: false, alt: `Interval plot: ${asTyped(p)} per cent, with an interval from ${pct(ci[0])} to ${pct(ci[1])}.` }
      };
    }

    function gapVerdict(lo, hi) {
      return lo > 0 || hi < 0
        ? ['The interval excludes zero, so the gap is bigger than sampling error alone would produce.', 'which excludes zero: the gap is larger than sampling error would explain']
        : ['The interval includes zero, so a gap this size could be sampling error.', 'which includes zero: these samples cannot separate the two'];
    }
    function gapAxis(lo, hi) {
      const m = Math.max(Math.abs(lo), Math.abs(hi), 2) * 1.25;
      return [4, 8, 12, 16, 20, 30, 40, 60, 80, 100].find((x) => x >= m) || 100;
    }

    function calcTwo(z, c) {
      const v = moe.two;
      const p1 = parseNum(v.p1), n1 = parseNum(v.n1), p2 = parseNum(v.p2), n2 = parseNum(v.n2);
      if (!(p1 >= 0 && p1 <= 100)) return bad('p1', 'Enter the result for A as a percentage from 0 to 100.');
      if (!(n1 >= 1)) return bad('n1', 'Enter how many people answered in A.');
      if (!(p2 >= 0 && p2 <= 100)) return bad('p2', 'Enter the result for B as a percentage from 0 to 100.');
      if (!(n2 >= 1)) return bad('n2', 'Enter how many people answered in B.');
      const r = newcombe(p1 / 100, n1, p2 / 100, n2, z).map((x) => x * 100);
      const vd = gapVerdict(r[1], r[2]);
      const m = gapAxis(r[1], r[2]);
      const lead = Math.abs(r[0]) < 0.05 ? 'A and B are level' : `A is ${num(Math.abs(r[0]), 1)} points ${r[0] > 0 ? 'higher' : 'lower'} than B`;
      let sub = `${c}% confidence interval for A minus B: ${signed(r[1], 1)} to ${signed(r[2], 1)} points. ${vd[0]}`;
      if (Math.min(n1, n2) < 30) sub += ' One group has fewer than 30 responses: treat this as a rough guide.';
      return {
        big: `${signed(r[0], 1)} points`, sub,
        say: `${lead} (${asTyped(p1)}% against ${asTyped(p2)}%). The ${c}% confidence interval for the gap is ${signed(r[1], 1)} to ${signed(r[2], 1)} points, ${vd[1]}.`,
        draw: { lo: -m, hi: m, unit: '', rows: [{ label: '', a: r[1], b: r[2], mid: r[0], text: `${signed(r[1], 1)} to ${signed(r[2], 1)}` }], zero: true, alt: `Interval plot: a gap of ${signed(r[0], 1)} points, with an interval from ${signed(r[1], 1)} to ${signed(r[2], 1)}.` }
      };
    }

    function readWave(v, keys, which) {
      const x = keys.map((k) => parseNum(v[k]));
      for (let i = 0; i < 3; i++) {
        if (!(x[i] >= 0)) return bad(keys[i], `Enter the number of ${['promoters', 'passives', 'detractors'][i]}${which}. Use 0 if there are none.`);
      }
      if (!(x[0] + x[1] + x[2] >= 1)) return bad(keys[0], `Enter at least one response${which}.`);
      return x;
    }
    function calcNps(z, c) {
      const v = moe.nps;
      const a = readWave(v, ['pro', 'pas', 'det'], '');
      if (a.error) return a;
      const r = npsInterval(a[0], a[1], a[2], z);
      const s0 = (x) => signed(x * 100, 0);
      const row1 = { label: 'Wave 1', a: r.lo * 100, b: r.hi * 100, mid: r.nps * 100, text: `${s0(r.lo)} to ${s0(r.hi)}` };
      const second = v.pro2.trim() || v.pas2.trim() || v.det2.trim();
      if (!second) {
        let sub = `${c}% confidence interval ${s0(r.lo)} to ${s0(r.hi)}, from ${whole(r.n)} responses: ${pct(a[0] / r.n, 0)} promoters, ${pct(a[2] / r.n, 0)} detractors.`;
        if (r.n < 30) sub += ' Fewer than 30 responses: treat this as a rough guide.';
        row1.label = '';
        return {
          big: `NPS ${s0(r.nps)}`, sub,
          say: `NPS is ${s0(r.nps)}, with a ${c}% confidence interval of ${s0(r.lo)} to ${s0(r.hi)} (${whole(r.n)} responses).`,
          draw: { lo: -100, hi: 100, unit: '', rows: [row1], zero: true, alt: `Interval plot: NPS ${s0(r.nps)}, with an interval from ${s0(r.lo)} to ${s0(r.hi)}.` }
        };
      }
      const b = readWave(v, ['pro2', 'pas2', 'det2'], ' in the second wave');
      if (b.error) return b;
      const r2 = npsInterval(b[0], b[1], b[2], z);
      const d = (r2.nps - r.nps) * 100;
      const se = Math.sqrt(r.se * r.se + r2.se * r2.se);
      const lo = ((r2.est - r.est) - z * se) * 100, hi = ((r2.est - r.est) + z * se) * 100;
      const vd = gapVerdict(lo, hi);
      return {
        big: `Change ${signed(d, 0)} points`,
        sub: `From ${s0(r.nps)} (${whole(r.n)} responses) to ${s0(r2.nps)} (${whole(r2.n)}). ${c}% confidence interval for the change: ${signed(lo, 0)} to ${signed(hi, 0)} points. ${vd[0]}`,
        say: `NPS went from ${s0(r.nps)} to ${s0(r2.nps)}, a change of ${signed(d, 0)} points. The ${c}% confidence interval for the change is ${signed(lo, 0)} to ${signed(hi, 0)} points, ${vd[1]}.`,
        draw: { lo: -100, hi: 100, unit: '', rows: [row1, { label: 'Wave 2', a: r2.lo * 100, b: r2.hi * 100, mid: r2.nps * 100, text: `${s0(r2.lo)} to ${s0(r2.hi)}` }], zero: true, alt: `Interval plot: NPS ${s0(r.nps)} in wave 1 and ${s0(r2.nps)} in wave 2, with their intervals.` }
      };
    }

    function calcSize(z, c) {
      const v = moe.size;
      if (v.kind === 'diff') {
        const p1 = parseNum(v.p1), p2 = parseNum(v.p2);
        if (!(p1 > 0 && p1 < 100)) return bad('p1', 'Enter the first result as a percentage between 0 and 100.');
        if (!(p2 > 0 && p2 < 100)) return bad('p2', 'Enter the second result as a percentage between 0 and 100.');
        if (p1 === p2) return bad('p2', 'The two results are the same. Enter the smallest difference you need to detect.');
        const need = Math.ceil(nForDiff(p1 / 100, p2 / 100, z, ZPOWER[v.pw]) - 1e-9);
        return {
          big: `${whole(need)} in each group`,
          sub: `To detect ${asTyped(p1)}% against ${asTyped(p2)}% with ${v.pw}% power at ${c}% confidence, two-sided. ${whole(need * 2)} in total.`,
          say: `To detect a difference between ${asTyped(p1)}% and ${asTyped(p2)}% with ${v.pw}% power at ${c}% confidence, plan for ${whole(need)} responses in each group.`,
          draw: null
        };
      }
      const e = parseNum(v.e), p = v.p.trim() ? parseNum(v.p) : 50;
      const N = v.N.trim() ? parseNum(v.N) : 0, rr = v.rr.trim() ? parseNum(v.rr) : 0;
      if (!(e > 0 && e <= 50)) return bad('e', 'Enter the margin you want in points, such as 3.');
      if (!(p > 0 && p < 100)) return bad('p', 'Enter the expected result as a percentage between 0 and 100. Use 50 if you do not know.');
      if (v.N.trim() && !(N >= 1)) return bad('N', 'Enter the population as a number, or leave it blank.');
      if (v.rr.trim() && !(rr > 0 && rr <= 100)) return bad('rr', 'Enter the response rate as a percentage above 0, or leave it blank.');
      const need = Math.max(1, Math.ceil(nForMargin(e / 100, p / 100, z, N) - 1e-9));
      let sub = `For \u00b1${asTyped(e)} points at ${c}% confidence, expecting a result near ${asTyped(p)}%.`;
      if (N) sub += ` Population ${whole(N)}.`;
      let say = `To report a result within \u00b1${asTyped(e)} points at ${c}% confidence, plan for ${whole(need)} completed responses`;
      if (rr) {
        const invite = Math.ceil(need / (rr / 100));
        sub += ` At a ${asTyped(rr)}% response rate, invite about ${whole(invite)} people.`;
        if (N && invite > N) sub += ' That is more than the population, so this margin is out of reach.';
        say += `, which means inviting about ${whole(invite)} people at a ${asTyped(rr)}% response rate`;
      }
      return { big: `${whole(need)} responses`, sub, say: say + '.', draw: null };
    }

    function drawPlot(W) {
      if (!res || !res.draw) return;
      const d = res.draw;
      const rowsN = d.rows.length;
      const padL = d.rows[0].label ? 58 : 14, padR = 14, top = 30, rowH = 44, axisGap = 12;
      const H = top + rowsN * rowH + axisGap + 26;
      const pw = W - padL - padR;
      const X = (v) => padL + ((v - d.lo) / (d.hi - d.lo)) * pw;
      const axisY = top + rowsN * rowH + axisGap;
      let o = `<line x1="${padL}" y1="${axisY}" x2="${padL + pw}" y2="${axisY}" stroke="${AXIS}" stroke-width="1.5"/>`;
      const step = (d.hi - d.lo) / 4;
      for (let k = 0; k <= 4; k++) {
        const v = d.lo + k * step;
        o += `<line x1="${f1(X(v))}" y1="${axisY}" x2="${f1(X(v))}" y2="${axisY + 5}" stroke="${AXIS}" stroke-width="1.5"/>`;
        const lab = (d.zero ? signed(v, 0) : num(v, 0)) + d.unit;
        o += txt(X(v), axisY + 20, lab, { anchor: k === 0 ? 'start' : k === 4 ? 'end' : 'middle' });
      }
      if (d.zero) o += `<line x1="${f1(X(0))}" y1="${top - 14}" x2="${f1(X(0))}" y2="${axisY}" stroke="${SLATE}" stroke-width="1.3" stroke-dasharray="4 3"/>`;
      d.rows.forEach((r, i) => {
        const y = top + i * rowH + 22;
        const xa = X(clamp(r.a, d.lo, d.hi)), xb = X(clamp(r.b, d.lo, d.hi));
        if (r.label) o += txt(padL - 8, y + 4, r.label, { anchor: 'end', fill: INK, bold: true });
        o += `<rect x="${f1(xa)}" y="${y - 8}" width="${f1(Math.max(2, xb - xa))}" height="16" rx="8" fill="${ROSE_PLOT}" opacity="0.28" stroke="${ROSE}" stroke-width="2"/>`;
        o += `<circle cx="${f1(X(clamp(r.mid, d.lo, d.hi)))}" cy="${y}" r="6.5" fill="${ROSE}" stroke="#ffffff" stroke-width="2.5"/>`;
        const mid = (xa + xb) / 2, tw = r.text.length * 7.2 / 2;
        o += txt(clamp(mid, padL + tw, padL + pw - tw), y - 14, r.text, { anchor: 'middle', fill: ROSE_INK, bold: true, size: 13, halo: true });
      });
      paint(svg, W, H, o, d.alt);
    }
    const redraw = plot(plotWrap, drawPlot);

    function compute() {
      const c = Z[conf.value] ? conf.value : '95';
      const z = Z[c];
      res = moe.m === 'one' ? calcOne(z, c) : moe.m === 'two' ? calcTwo(z, c) : moe.m === 'nps' ? calcNps(z, c) : calcSize(z, c);
      qsa('[data-k]', form).forEach((el) => el.setAttribute('aria-invalid', res.error && el.dataset.k === res.key ? 'true' : 'false'));
      if (res.error) {
        out.innerHTML = `<p class="pb-moe-err">${esc(res.error)}</p>`;
        plotWrap.hidden = true;
        sayBox.hidden = true;
        return;
      }
      out.innerHTML = `<p class="pb-moe-big">${esc(res.big)}</p><p class="pb-moe-sub">${esc(res.sub)}</p>`;
      sayEl.textContent = res.say;
      sayBox.hidden = false;
      plotWrap.hidden = !res.draw;
      if (res.draw) redraw();
    }

    const tabs = wireComposite($('pbMoeTabs'), (btn) => {
      moe.m = MOE_MODES.indexOf(btn.dataset.moe) >= 0 ? btn.dataset.moe : 'one';
      if (panel) panel.setAttribute('aria-labelledby', btn.id);
      saveMoe();
      buildForm();
      compute();
    });
    const formEdit = (ev) => {
      const el = ev.target.closest('[data-k]');
      if (!el) return;
      moe[moe.m][el.dataset.k] = el.value;
      saveMoe();
      compute();
    };
    form.addEventListener('input', formEdit);
    form.addEventListener('change', formEdit);
    conf.addEventListener('change', () => { moe.c = Z[conf.value] ? conf.value : '95'; saveMoe(); compute(); });
    on($('pbMoeCopy'), 'click', () => {
      if (res && res.say) copyStr(res.say, 'Sentence copied.');
      else toast('Fix the highlighted field first.');
    });
    on($('pbMoeLink'), 'click', () => {
      const payload = { m: moe.m, c: moe.c };
      payload[moe.m] = moe[moe.m];
      copyStr(`${pageUrl()}#moe=${b64uEncode(JSON.stringify(payload))}`, 'Link copied. The figures travel in the link, not through a server.');
    });
    syncMoe = () => {
      conf.value = moe.c;
      const i = MOE_MODES.indexOf(moe.m);
      if (tabs) {
        tabs.mark(i);
        if (panel) panel.setAttribute('aria-labelledby', tabs.btns[i].id);
      }
      buildForm();
      compute();
    };
    addWork(KEYS.moe, () => (moeIsSet() ? { n: '1.7', text: { one: 'Survey margin', two: 'Gap between two results', nps: 'NPS interval', size: 'Sample size' }[moe.m], href: '#sampling-error' } : null));
    syncMoe();
  }

  /* ---------- 1.8 Audit request ---------- */
  function initAudit() {
    const line = $('pbAuditLine');
    on($('pbAuditCopy'), 'click', () => { if (line) copyStr(line.textContent.trim(), 'Audit request copied.'); });
  }

  /* ---------- 2.1 Chart picker ---------- */
  const CHARTS = {
    compare: {
      ft: 'Ranking, magnitude',
      title: 'Sorted bar chart (horizontal when labels are long)',
      why: 'People judge position along a common scale more accurately than angle or area. Sort the bars by value and colour the one the story is about.',
      alt: 'Dot plot, when the values are close together and a zero baseline would hide the differences.',
      avoid: 'Pie charts, bubbles and bars with a cut axis.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Sorted horizontal bar chart with the top bar, South, highlighted">
        <line x1="72" y1="18" x2="72" y2="144" stroke="#757c94" stroke-width="1.5"/>
        <text x="66" y="42" text-anchor="end" fill="#1c2240" font-size="12" font-weight="700">South</text>
        <rect x="72" y="26" width="166" height="22" rx="4" fill="#b03060"/>
        <text x="244" y="42" fill="#a32657" font-size="12" font-weight="700">1,615</text>
        <text x="66" y="84" text-anchor="end" fill="#4d5369" font-size="12">North</text>
        <rect x="72" y="68" width="128" height="22" rx="4" fill="#b8bece"/>
        <text x="206" y="84" fill="#4d5369" font-size="12">1,240</text>
        <text x="66" y="126" text-anchor="end" fill="#4d5369" font-size="12">Midlands</text>
        <rect x="72" y="110" width="100" height="22" rx="4" fill="#b8bece"/>
        <text x="178" y="126" fill="#4d5369" font-size="12">980</text>
      </svg>`
    },
    time: {
      ft: 'Change over time',
      title: 'Line chart (columns for five points or fewer)',
      why: 'A line shows direction and pace. Label each line at its right-hand end and annotate the date something changed.',
      alt: 'XmR chart, when the question is whether a change is more than routine variation (see 1.4).',
      avoid: 'Joining unordered categories with a line, or more than four or five lines on one chart.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Line chart of two groups over six months, with the rise in the test group annotated">
        <line x1="26" y1="134" x2="222" y2="134" stroke="#757c94" stroke-width="1.5"/>
        <polyline fill="none" stroke="#b8bece" stroke-width="2.5" points="32,102 70,98 108,104 146,99 184,101 218,100"/>
        <polyline fill="none" stroke="#b03060" stroke-width="3" points="32,96 70,94 108,92 146,66 184,50 218,42"/>
        <circle cx="146" cy="66" r="4.5" fill="#b03060"/>
        <text x="140" y="56" text-anchor="end" fill="#a32657" font-size="12" font-weight="700">New flow</text>
        <text x="224" y="46" fill="#a32657" font-size="12" font-weight="700">Test</text>
        <text x="224" y="104" fill="#4d5369" font-size="12">Holdout</text>
      </svg>`
    },
    parts: {
      ft: 'Part-to-whole',
      title: 'One stacked bar adding to 100% (or a pie with five slices at most)',
      why: 'A single stacked bar lines the shares up and leaves room for labels. For a pie, keep to five slices, start the largest at 12 o\'clock and merge the small ones into Other.',
      alt: 'Sorted bars of the shares, when the ranking is the message.',
      avoid: 'Exploded or tilted pies, and anything with eight slices.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="One horizontal bar split into three shares: direct 53 per cent, paid 29 per cent, other 18 per cent">
        <rect x="20" y="58" width="127" height="36" rx="4" fill="#1c2240"/>
        <rect x="150" y="58" width="67" height="36" fill="#d65a88"/>
        <rect x="220" y="58" width="40" height="36" rx="4" fill="#b8bece"/>
        <text x="84" y="48" text-anchor="middle" fill="#1c2240" font-size="12" font-weight="700">Direct 53%</text>
        <text x="184" y="114" text-anchor="middle" fill="#a32657" font-size="12" font-weight="700">Paid 29%</text>
        <text x="260" y="48" text-anchor="end" fill="#4d5369" font-size="12">Other 18%</text>
      </svg>`
    },
    relationship: {
      ft: 'Correlation',
      title: 'Scatter plot',
      why: 'Shows whether two measures rise and fall together, and makes clusters and outliers visible. Each axis has one scale, so there is no room for a dual-axis trick.',
      alt: 'Connected scatter, to trace how the pair changes over time.',
      avoid: 'Two lines on two axes to imply a link.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Scatter plot with a rising pattern and one highlighted outlier">
        <line x1="34" y1="132" x2="258" y2="132" stroke="#757c94" stroke-width="1.5"/>
        <line x1="34" y1="20" x2="34" y2="132" stroke="#757c94" stroke-width="1.5"/>
        <line x1="42" y1="120" x2="246" y2="38" stroke="#b8bece" stroke-width="1.6" stroke-dasharray="5 4"/>
        <circle cx="60" cy="112" r="5" fill="#1c2240"/><circle cx="88" cy="100" r="5" fill="#1c2240"/>
        <circle cx="116" cy="94" r="5" fill="#1c2240"/><circle cx="144" cy="76" r="5" fill="#1c2240"/>
        <circle cx="176" cy="68" r="5" fill="#1c2240"/><circle cx="208" cy="54" r="5" fill="#1c2240"/>
        <circle cx="228" cy="96" r="6.5" fill="#b03060"/>
        <text x="228" y="118" text-anchor="middle" fill="#a32657" font-size="12" font-weight="700">Outlier</text>
      </svg>`
    },
    spread: {
      ft: 'Distribution',
      title: 'Histogram, or a strip or box plot',
      why: 'An average can hide two very different groups. The distribution shows skew, long tails and clusters.',
      alt: 'Beeswarm or jittered dots for small samples (under about 150 observations).',
      avoid: 'One bar showing only the mean of a skewed measure.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Histogram skewed to the right, with the median marked and the long tail highlighted">
        <line x1="24" y1="134" x2="256" y2="134" stroke="#757c94" stroke-width="1.5"/>
        <rect x="30" y="96" width="26" height="38" fill="#b8bece"/><rect x="58" y="42" width="26" height="92" fill="#1c2240"/>
        <rect x="86" y="34" width="26" height="100" fill="#1c2240"/><rect x="114" y="64" width="26" height="70" fill="#b8bece"/>
        <rect x="142" y="88" width="26" height="46" fill="#b8bece"/><rect x="170" y="108" width="26" height="26" fill="#b8bece"/>
        <rect x="198" y="118" width="26" height="16" fill="#b03060"/><rect x="226" y="124" width="26" height="10" fill="#b03060"/>
        <line x1="99" y1="18" x2="99" y2="134" stroke="#b03060" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="105" y="26" fill="#a32657" font-size="12" font-weight="700">Median</text>
        <text x="252" y="108" text-anchor="end" fill="#a32657" font-size="12" font-weight="700">Long tail</text>
      </svg>`
    },
    bridge: {
      ft: 'Part-to-whole, flow',
      title: 'Waterfall chart',
      why: 'Shows how a starting figure becomes an ending figure through the increases and decreases between them. Suited to revenue, margin and customer-base bridges.',
      alt: 'Diverging bars, when there is no running total to show.',
      avoid: 'More than seven or eight steps, and bars without a plus or minus sign.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Waterfall chart: start 100, plus 28, minus 14, end 114">
        <line x1="20" y1="132" x2="260" y2="132" stroke="#757c94" stroke-width="1.5"/>
        <rect x="30" y="56" width="44" height="76" rx="3" fill="#1c2240"/>
        <rect x="92" y="34" width="44" height="22" rx="3" fill="#1e8f85"/>
        <rect x="154" y="34" width="44" height="12" rx="3" fill="#b03060"/>
        <rect x="216" y="46" width="44" height="86" rx="3" fill="#1c2240"/>
        <text x="52" y="150" text-anchor="middle" fill="#4d5369" font-size="12">Start 100</text>
        <text x="114" y="27" text-anchor="middle" fill="#006b4f" font-size="12" font-weight="700">+28</text>
        <text x="176" y="27" text-anchor="middle" fill="#a32657" font-size="12" font-weight="700">\u221214</text>
        <text x="238" y="150" text-anchor="middle" fill="#1c2240" font-size="12" font-weight="700">End 114</text>
      </svg>`
    },
    target: {
      ft: 'Deviation',
      title: 'Bars of the gap to target',
      why: 'If the question is who is ahead and who is behind, plot the gap itself from a zero line. The reader should not have to subtract.',
      alt: 'Bullet chart, for one measure against its target and last period (see 2.4).',
      avoid: 'Gauges and dials: they use a lot of space to show one number.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Diverging bars of the gap to target for four regions; West, 9 points short, is highlighted">
        <line x1="170" y1="20" x2="170" y2="152" stroke="#757c94" stroke-width="1.5"/>
        <text x="170" y="14" text-anchor="middle" fill="#4d5369" font-size="12">Target</text>
        <text x="10" y="42" fill="#4d5369" font-size="12">North</text>
        <rect x="170" y="27" width="48" height="20" rx="3" fill="#b8bece"/>
        <text x="224" y="42" fill="#4d5369" font-size="12">+6</text>
        <text x="10" y="74" fill="#4d5369" font-size="12">South</text>
        <rect x="170" y="59" width="16" height="20" rx="3" fill="#b8bece"/>
        <text x="192" y="74" fill="#4d5369" font-size="12">+2</text>
        <text x="10" y="106" fill="#4d5369" font-size="12">Midlands</text>
        <rect x="138" y="91" width="32" height="20" rx="3" fill="#b8bece"/>
        <text x="132" y="106" text-anchor="end" fill="#4d5369" font-size="12">\u22124</text>
        <text x="10" y="138" fill="#1c2240" font-size="12" font-weight="700">West</text>
        <rect x="98" y="123" width="72" height="20" rx="3" fill="#b03060"/>
        <text x="92" y="138" text-anchor="end" fill="#a32657" font-size="12" font-weight="700">\u22129</text>
      </svg>`
    },
    funnel: {
      ft: 'Flow',
      title: 'Bars for each stage, with the drop-off labelled',
      why: 'Horizontal bars from the same start let people compare stages by length. Print the share lost between each pair of stages, because that is the number people act on.',
      alt: 'Sankey diagram, when the journey branches.',
      avoid: 'Funnel drawings whose width or area does not match the numbers.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Four horizontal bars for the stages of a journey: visited 100 per cent, basket 46, checkout 31, paid 24. The loss of 54 per cent after the first stage is highlighted">
        <line x1="78" y1="14" x2="78" y2="150" stroke="#757c94" stroke-width="1.5"/>
        <text x="72" y="36" text-anchor="end" fill="#4d5369" font-size="12">Visited</text>
        <rect x="78" y="20" width="150" height="22" rx="3" fill="#1c2240"/>
        <text x="234" y="36" fill="#1c2240" font-size="12">100%</text>
        <text x="72" y="70" text-anchor="end" fill="#4d5369" font-size="12">Basket</text>
        <rect x="78" y="54" width="69" height="22" rx="3" fill="#1c2240"/>
        <rect x="147" y="54" width="81" height="22" rx="3" fill="#fae4ec" stroke="#b03060" stroke-width="1.5" stroke-dasharray="4 3"/>
        <text x="187" y="70" text-anchor="middle" fill="#a32657" font-size="12" font-weight="700">54% lost</text>
        <text x="234" y="70" fill="#1c2240" font-size="12">46%</text>
        <text x="72" y="104" text-anchor="end" fill="#4d5369" font-size="12">Checkout</text>
        <rect x="78" y="88" width="46" height="22" rx="3" fill="#1c2240"/>
        <text x="130" y="104" fill="#1c2240" font-size="12">31%</text>
        <text x="72" y="138" text-anchor="end" fill="#4d5369" font-size="12">Paid</text>
        <rect x="78" y="122" width="36" height="22" rx="3" fill="#1c2240"/>
        <text x="120" y="138" fill="#1c2240" font-size="12">24%</text>
      </svg>`
    },
    range: {
      ft: 'Change over time, distribution',
      title: 'Line with a shaded band, or a dot with an interval',
      why: 'The band shows the range you expect, so the reader sees the uncertainty along with the central estimate. For one estimate, a dot with a line either side does the same job.',
      alt: 'Scenario lines (low, central, high), when the cases rest on different assumptions.',
      avoid: 'A single forecast line with no range, and error bars with no note of what they show.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Line chart of actual values followed by a dashed forecast inside a shaded band that widens over time">
        <line x1="20" y1="134" x2="262" y2="134" stroke="#757c94" stroke-width="1.5"/>
        <polygon points="140,84 180,64 220,46 258,30 258,98 220,92 180,88" fill="#d65a88" opacity="0.26"/>
        <polyline fill="none" stroke="#1c2240" stroke-width="2.6" points="24,106 52,100 80,104 108,90 140,84"/>
        <polyline fill="none" stroke="#b03060" stroke-width="2.6" stroke-dasharray="6 4" points="140,84 180,76 220,68 258,62"/>
        <line x1="140" y1="30" x2="140" y2="134" stroke="#757c94" stroke-width="1.2" stroke-dasharray="3 3"/>
        <text x="134" y="24" text-anchor="end" fill="#4d5369" font-size="12">Actual</text>
        <text x="146" y="24" fill="#a32657" font-size="12" font-weight="700">Forecast</text>
        <text x="258" y="120" text-anchor="end" fill="#a32657" font-size="12" font-weight="700">Likely range</text>
      </svg>`
    },
    geo: {
      ft: 'Spatial',
      title: 'Choropleth map of rates (or sorted bars)',
      why: 'Use a map only when where is the message: neighbours, clusters or a north-south pattern. Shade by rate, not by count, or the map just shows where people live.',
      alt: 'Sorted bars by area, when readers need to rank or look up places. A tile-grid map, when large rural areas would dominate.',
      avoid: 'Raw counts on a choropleth, and rainbow colour scales.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Tile map of thirteen areas shaded from light to dark by rate, with a key">
        <rect x="74" y="10" width="26" height="26" rx="3" fill="#b8bece"/><rect x="104" y="10" width="26" height="26" rx="3" fill="#757c94"/>
        <rect x="44" y="40" width="26" height="26" rx="3" fill="#e3e6ee" stroke="#b8bece"/><rect x="74" y="40" width="26" height="26" rx="3" fill="#757c94"/><rect x="104" y="40" width="26" height="26" rx="3" fill="#1c2240"/><rect x="134" y="40" width="26" height="26" rx="3" fill="#1c2240"/>
        <rect x="14" y="70" width="26" height="26" rx="3" fill="#e3e6ee" stroke="#b8bece"/><rect x="44" y="70" width="26" height="26" rx="3" fill="#b8bece"/><rect x="74" y="70" width="26" height="26" rx="3" fill="#b8bece"/><rect x="104" y="70" width="26" height="26" rx="3" fill="#757c94"/><rect x="134" y="70" width="26" height="26" rx="3" fill="#1c2240"/>
        <rect x="44" y="100" width="26" height="26" rx="3" fill="#e3e6ee" stroke="#b8bece"/><rect x="74" y="100" width="26" height="26" rx="3" fill="#b8bece"/><rect x="104" y="100" width="26" height="26" rx="3" fill="#b8bece"/>
        <rect x="74" y="130" width="26" height="26" rx="3" fill="#e3e6ee" stroke="#b8bece"/>
        <text x="184" y="30" fill="#4d5369" font-size="12">Rate per 1,000</text>
        <rect x="184" y="42" width="18" height="18" rx="2" fill="#e3e6ee" stroke="#b8bece"/><text x="208" y="56" fill="#4d5369" font-size="12">Under 10</text>
        <rect x="184" y="66" width="18" height="18" rx="2" fill="#b8bece"/><text x="208" y="80" fill="#4d5369" font-size="12">10 to 19</text>
        <rect x="184" y="90" width="18" height="18" rx="2" fill="#757c94"/><text x="208" y="104" fill="#4d5369" font-size="12">20 to 29</text>
        <rect x="184" y="114" width="18" height="18" rx="2" fill="#1c2240"/><text x="208" y="128" fill="#1c2240" font-size="12" font-weight="700">30 or more</text>
      </svg>`
    },
    many: {
      ft: 'Change over time',
      title: 'Small multiples',
      why: 'Past four or five lines, one chart becomes unreadable. Give each segment its own small panel on the same scale and the patterns can be compared at a glance.',
      alt: 'Slope chart, when there are only two dates to compare.',
      avoid: 'A different vertical scale on each panel.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Four small line charts on the same scale, with the rising one highlighted">
        <rect x="14" y="14" width="118" height="60" rx="6" fill="#faeef3" stroke="#b03060" stroke-width="1.5"/>
        <polyline fill="none" stroke="#b03060" stroke-width="2.5" points="24,62 54,56 84,42 120,34"/>
        <text x="22" y="30" fill="#a32657" font-size="12" font-weight="700">App \u2191</text>
        <rect x="148" y="14" width="118" height="60" rx="6" fill="#f7f4ec" stroke="#d1d5e0"/>
        <polyline fill="none" stroke="#757c94" stroke-width="2" points="158,52 188,50 218,54 254,52"/>
        <text x="156" y="30" fill="#4d5369" font-size="12">Web</text>
        <rect x="14" y="86" width="118" height="60" rx="6" fill="#f7f4ec" stroke="#d1d5e0"/>
        <polyline fill="none" stroke="#757c94" stroke-width="2" points="24,124 54,128 84,122 120,126"/>
        <text x="22" y="102" fill="#4d5369" font-size="12">Phone</text>
        <rect x="148" y="86" width="118" height="60" rx="6" fill="#f7f4ec" stroke="#d1d5e0"/>
        <polyline fill="none" stroke="#757c94" stroke-width="2" points="158,132 188,130 218,134 254,131"/>
        <text x="156" y="102" fill="#4d5369" font-size="12">Store</text>
      </svg>`
    },
    lookup: {
      ft: 'Table (not in the Visual Vocabulary)',
      title: 'A table',
      why: 'When people need their own region, product or budget line, a table is faster than a chart. Right-align the numbers, keep the decimal places the same and highlight one row at most (see 2.5).',
      alt: 'A table with a small trend line in each row.',
      avoid: 'Red, amber and green shading in every cell.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Small table with right-aligned numbers and one highlighted row">
        <line x1="18" y1="42" x2="262" y2="42" stroke="#1c2240" stroke-width="1.5"/>
        <text x="24" y="32" fill="#4d5369" font-size="12" font-weight="700">Region</text>
        <text x="180" y="32" text-anchor="end" fill="#4d5369" font-size="12" font-weight="700">Sales</text>
        <text x="256" y="32" text-anchor="end" fill="#4d5369" font-size="12" font-weight="700">Change</text>
        <text x="24" y="68" fill="#1c2240" font-size="12">North</text><text x="180" y="68" text-anchor="end" fill="#1c2240" font-size="12">1,240</text><text x="256" y="68" text-anchor="end" fill="#4d5369" font-size="12">+4.1%</text>
        <text x="24" y="98" fill="#1c2240" font-size="12">Midlands</text><text x="180" y="98" text-anchor="end" fill="#1c2240" font-size="12">980</text><text x="256" y="98" text-anchor="end" fill="#4d5369" font-size="12">\u22122.6%</text>
        <rect x="18" y="110" width="244" height="32" rx="4" fill="#faeef3"/>
        <rect x="18" y="110" width="4" height="32" fill="#b03060"/>
        <text x="28" y="131" fill="#1c2240" font-size="12" font-weight="700">South</text><text x="180" y="131" text-anchor="end" fill="#1c2240" font-size="12" font-weight="700">1,615</text><text x="256" y="131" text-anchor="end" fill="#a32657" font-size="12" font-weight="700">+7.3%</text>
      </svg>`
    }
  };
  let selectChart = () => {};

  function initChartPicker() {
    const stage = $('pbChartStage'), tabs = $('pbChartTabs');
    if (!stage || !tabs) return;
    let activeKey = 'compare';
    function render(key) {
      const c = CHARTS[key] || CHARTS.compare;
      activeKey = CHARTS[key] ? key : 'compare';
      stage.innerHTML = `<div class="pb-plot-white">${c.svg}</div>
        <div class="pb-chart-info">
          <span class="pb-chart-ft">${esc(c.ft)}</span>
          <h4>${esc(c.title)}</h4>
          <p>${esc(c.why)}</p>
          <dl class="pb-chart-meta">
            <div><dt>Or use</dt><dd>${esc(c.alt)}</dd></div>
            <div><dt>Avoid</dt><dd>${esc(c.avoid)}</dd></div>
          </dl>
        </div>`;
    }
    const ctrl = wireComposite(tabs, (btn, idx, viaKeys) => {
      render(btn.dataset.chart);
      stage.setAttribute('aria-labelledby', btn.id);
      if (history.replaceState) history.replaceState(null, '', '#chart=' + btn.dataset.chart);
      // On a phone the twelve choices fill the screen, so a tap would change an answer the reader cannot see.
      if (!viaKeys && stage.getBoundingClientRect().top > window.innerHeight * 0.6) stage.scrollIntoView({ block: 'start' });
    });
    on($('pbChartLinkCopy'), 'click', () => copyStr(`${pageUrl()}#chart=${activeKey}`, 'Link to this chart choice copied.'));
    render('compare');
    selectChart = (key) => {
      const idx = ctrl ? ctrl.btns.findIndex((b) => b.dataset.chart === key) : -1;
      if (idx < 0) return false;
      ctrl.mark(idx);
      stage.setAttribute('aria-labelledby', ctrl.btns[idx].id);
      render(key);
      return true;
    };
  }

  /* ---------- 2.2 Credibility killers ---------- */
  function initKillers() {
    const stage = $('pbKillStage'), tabs = $('pbKillTabs');
    if (!stage || !tabs) return;
    let tab = 'axis';
    let axisStart = 0;
    let dualMode = 'separate';
    let dualA = [22, 24, 21, 25, 23, 27, 26, 28];
    let dualB = [840, 810, 860, 800, 870, 825, 890, 855];
    let pieMode = 'plain';
    let redraw = () => {};

    function rollDual() {
      dualA = [];
      dualB = [];
      let a = 20, b = 820;
      for (let i = 0; i < 8; i++) {
        a = Math.round(clamp(a + randNorm() * 3.5 + 1.1, 10, 48));
        b = Math.round(clamp(b + randNorm() * 28 + 9, 700, 990));
        dualA.push(a);
        dualB.push(b);
      }
    }
    const pill = (act, label, active) => `<button type="button" class="pb-light-btn${active ? ' pb-light-btn-hi' : ''}" data-act="${act}" aria-pressed="${active ? 'true' : 'false'}">${esc(label)}</button>`;

    function axisSvg(W) {
      const H = 214, padL = 40, top = 36, base = H - 26, ph = base - top;
      const max = axisStart === 0 ? 110 : 102;
      const hOf = (v) => ((v - axisStart) / (max - axisStart)) * ph;
      const inner = W - padL - 12;
      const bw = Math.min(112, inner * 0.3);
      const cx = [padL + inner * 0.3, padL + inner * 0.72];
      let o = `<line x1="${padL}" y1="${top - 12}" x2="${padL}" y2="${base}" stroke="${AXIS}" stroke-width="1.5"/>`;
      o += `<line x1="${padL}" y1="${base}" x2="${W - 12}" y2="${base}" stroke="${AXIS}" stroke-width="1.5"/>`;
      o += txt(padL - 8, base + 4, String(axisStart), { anchor: 'end', bold: true, fill: axisStart ? ROSE_INK : SLATE });
      o += txt(padL - 8, top + 4, String(max), { anchor: 'end' });
      [['Us: 96', 96, ROSE_PLOT, ROSE_INK], ['Rival: 100', 100, INK, INK]].forEach((b, i) => {
        const h = hOf(b[1]);
        o += `<rect x="${f1(cx[i] - bw / 2)}" y="${f1(base - h)}" width="${f1(bw)}" height="${f1(h)}" rx="5" fill="${b[2]}"/>`;
        o += txt(cx[i], base - h - 8, b[0], { anchor: 'middle', fill: b[3], size: 14, bold: true });
      });
      return svgTag(W, H, o, `Bar chart of Us at 96 and Rival at 100, with the axis starting at ${axisStart}`);
    }
    function dualSvg(W) {
      const nPts = dualA.length;
      const minA = Math.min.apply(null, dualA), maxA = Math.max.apply(null, dualA);
      const minB = Math.min.apply(null, dualB), maxB = Math.max.apply(null, dualB);
      const line = (arr, x0, w, y0, h, lo, hi) => arr.map((v, i) => `${f1(x0 + (i / (nPts - 1)) * w)},${f1(y0 + h - ((v - lo) / Math.max(1, hi - lo)) * h)}`).join(' ');
      if (dualMode === 'dual') {
        const H = 236, padL = 34, padR = 40, top = 18, ph = 140;
        const pw = W - padL - padR;
        let o = `<line x1="${padL}" y1="${top}" x2="${padL}" y2="${top + ph}" stroke="${INK}" stroke-width="1.5"/>`;
        o += `<line x1="${padL + pw}" y1="${top}" x2="${padL + pw}" y2="${top + ph}" stroke="${ROSE}" stroke-width="1.5"/>`;
        o += `<line x1="${padL}" y1="${top + ph}" x2="${padL + pw}" y2="${top + ph}" stroke="${AXIS}" stroke-width="1.2"/>`;
        o += txt(padL - 6, top + 8, String(maxA), { anchor: 'end', fill: INK, bold: true }) + txt(padL - 6, top + ph, String(minA), { anchor: 'end', fill: INK });
        o += txt(padL + pw + 6, top + 8, String(maxB), { fill: ROSE_INK, bold: true }) + txt(padL + pw + 6, top + ph, String(minB), { fill: ROSE_INK });
        o += `<polyline fill="none" stroke="${INK}" stroke-width="2.6" points="${line(dualA, padL + 8, pw - 16, top + 8, ph - 16, minA, maxA)}"/>`;
        o += `<polyline fill="none" stroke="${ROSE}" stroke-width="2.6" stroke-dasharray="6 4" points="${line(dualB, padL + 8, pw - 16, top + 8, ph - 16, minB, maxB)}"/>`;
        const ly = top + ph + 26;
        o += `<line x1="${padL}" y1="${ly - 4}" x2="${padL + 24}" y2="${ly - 4}" stroke="${INK}" stroke-width="2.6"/>` + txt(padL + 30, ly, 'Series A, left axis', { fill: INK, bold: true });
        o += `<line x1="${padL}" y1="${ly + 18}" x2="${padL + 24}" y2="${ly + 18}" stroke="${ROSE}" stroke-width="2.6" stroke-dasharray="6 4"/>` + txt(padL + 30, ly + 22, 'Series B, right axis', { fill: ROSE_INK, bold: true });
        return svgTag(W, H, o, 'Two unrelated series on one chart with two vertical axes, each stretched so the lines appear to follow each other');
      }
      const side = W >= 460;
      const pwid = side ? (W - 12) / 2 : W, phgt = 150;
      const H = side ? phgt : phgt * 2 + 12;
      const panel = (x0, y0, arr, max, label, stroke, ink) => {
        let p = `<rect x="${f1(x0)}" y="${y0}" width="${f1(pwid)}" height="${phgt}" rx="8" fill="#f7f4ec"/>`;
        p += `<line x1="${f1(x0 + 16)}" y1="${y0 + phgt - 18}" x2="${f1(x0 + pwid - 16)}" y2="${y0 + phgt - 18}" stroke="${AXIS}" stroke-width="1.2"/>`;
        p += `<polyline fill="none" stroke="${stroke}" stroke-width="2.6" points="${line(arr, x0 + 22, pwid - 44, y0 + 34, phgt - 52, 0, max)}"/>`;
        return p + txt(x0 + 14, y0 + 22, label, { fill: ink, bold: true });
      };
      const o = panel(0, 0, dualA, 55, 'Series A, scale 0 to 55', INK, INK) + panel(side ? pwid + 12 : 0, side ? 0 : phgt + 12, dualB, 1050, 'Series B, scale 0 to 1,050', ROSE, ROSE_INK);
      return svgTag(W, H, o, 'Two panels, each from zero on its own scale: series A and series B shown separately');
    }

    const PIES = {
      plain:    { label: 'Pie', err: 'Mean log error 1.151, the baseline', src: 'Kosara and Skau (2016)', note: 'The baseline. Fine for four or five parts of a whole, and still less exact than sorted bars.' },
      donut:    { label: 'Donut', err: 'Mean log error 1.000, against 1.032 for a pie', src: 'Skau and Kosara (2016)', note: 'A separate study found donuts were read as accurately as pies. The hole leaves room for the total.' },
      exploded: { label: 'Exploded slice', err: 'Mean log error 1.236', src: 'Kosara and Skau (2016)', note: 'Readers were less accurate than with the baseline pie, although pulling a slice out changes neither its angle nor its area.' },
      enlarged: { label: 'Enlarged slice', err: 'Mean log error 1.338', src: 'Kosara and Skau (2016)', note: 'Readers overestimated the enlarged slice by a factor of 1.6 on average.' },
      ellipse:  { label: 'Ellipse', err: 'Mean log error 1.570', src: 'Kosara and Skau (2016)', note: 'The least accurate variation tested. A tilted pie is drawn as an ellipse; the study did not test a 3D pie.' }
    };
    function pieSvg() {
      const cx = 100, cy = 92, r = 66;
      const arc = (a0, a1, rad, ox, oy) => {
        const x0 = cx + ox + rad * Math.cos(a0), y0 = cy + oy + rad * Math.sin(a0);
        const x1 = cx + ox + rad * Math.cos(a1), y1 = cy + oy + rad * Math.sin(a1);
        return `M${f1(cx + ox)},${f1(cy + oy)} L${f1(x0)},${f1(y0)} A${f1(rad)},${f1(rad)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${f1(x1)},${f1(y1)} Z`;
      };
      const shares = [0.38, 0.27, 0.20, 0.15];
      const cols = [INK, ROSE, AXIS, BAR];
      let ang = -Math.PI / 2, paths = '';
      shares.forEach((s, i) => {
        const next = ang + s * Math.PI * 2, mid = (ang + next) / 2;
        const out = pieMode === 'exploded' && i === 1 ? 13 : 0;
        paths += `<path d="${arc(ang, next, pieMode === 'enlarged' && i === 1 ? r * 1.2 : r, Math.cos(mid) * out, Math.sin(mid) * out)}" fill="${cols[i]}" stroke="#ffffff" stroke-width="2"/>`;
        ang = next;
      });
      const hole = pieMode === 'donut' ? `<circle cx="${cx}" cy="${cy}" r="34" fill="#ffffff"/>${txt(cx, cy + 5, '100%', { anchor: 'middle', fill: INK, size: 14, bold: true })}` : '';
      const tilt = pieMode === 'ellipse' ? ' transform="translate(0 38) scale(1 0.58)"' : '';
      return svgTag(200, 184, `<g${tilt}>${paths}${hole}</g>`, `${PIES[pieMode].label}: four slices of 38, 27, 20 and 15 per cent`);
    }

    function render() {
      if (tab === 'axis') {
        const note = axisStart === 0
          ? 'From zero, Us at 96 and Rival at 100 are nearly level. The gap is 4 points.'
          : 'Cut at 90, the same 4-point gap draws Rival\'s bar 67% taller than ours.';
        stage.innerHTML = `<div class="pb-kill-bar"><div class="pb-mini-btns">${pill('axis-0', 'Axis from zero', axisStart === 0)}${pill('axis-90', 'Axis from 90', axisStart === 90)}</div></div>
          <div class="pb-plot-white" data-plot></div><p class="pb-lab-readout" role="status">${esc(note)}</p>`;
        redraw = plot(stage.querySelector('[data-plot]'), (W) => { stage.querySelector('[data-plot]').innerHTML = axisSvg(W); });
      } else if (tab === 'dual') {
        const note = dualMode === 'dual'
          ? 'Each axis is stretched to its own minimum and maximum, so two unrelated series appear to track each other. Use separate panels or a scatter plot.'
          : 'On separate panels, each from zero, neither series borrows meaning from the other.';
        stage.innerHTML = `<div class="pb-kill-bar"><div class="pb-mini-btns">${pill('dual-separate', 'Separate panels', dualMode === 'separate')}${pill('dual-dual', 'Two axes on one chart', dualMode === 'dual')}<button type="button" class="pb-light-btn" data-act="dual-roll">New unrelated series</button></div></div>
          <div class="pb-plot-white" data-plot></div><p class="pb-lab-readout" role="status">${esc(note)}</p>`;
        redraw = plot(stage.querySelector('[data-plot]'), (W) => { stage.querySelector('[data-plot]').innerHTML = dualSvg(W); });
      } else {
        const cur = PIES[pieMode];
        stage.innerHTML = `<div class="pb-kill-bar"><div class="pb-mini-btns">${Object.keys(PIES).map((k) => pill('pie-' + k, PIES[k].label, pieMode === k)).join('')}</div></div>
          <div class="pb-pie-row"><div class="pb-plot-white pb-pie-plot">${pieSvg()}</div>
          <div class="pb-pie-info" role="status"><p class="pb-pie-name">${esc(cur.label)}</p><p class="pb-pie-err">${esc(cur.err)} <span>${esc(cur.src)}</span></p><p>${esc(cur.note)}</p><p class="pb-pie-same">Every version shows the same four shares: 38%, 27% (rose), 20% and 15%. The error shown is the mean log error from each study: lower is better.</p></div></div>`;
        redraw = () => {};
      }
    }
    /* The old stage boxes are replaced on every render, so drop their entries from the resize list first. */
    function rerender(focusAct) {
      for (let i = plots.length - 1; i >= 0; i--) {
        if (stage.contains(plots[i].host)) {
          if (resizeObs) resizeObs.unobserve(plots[i].host);
          plots.splice(i, 1);
        }
      }
      render();
      if (focusAct) {
        const again = stage.querySelector(`button[data-act="${focusAct}"]`);
        if (again) again.focus();
      }
    }
    wireComposite(tabs, (btn) => {
      tab = btn.dataset.kill;
      stage.setAttribute('aria-labelledby', btn.id);
      rerender();
    });
    stage.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'axis-0') axisStart = 0;
      else if (act === 'axis-90') axisStart = 90;
      else if (act === 'dual-separate') dualMode = 'separate';
      else if (act === 'dual-dual') dualMode = 'dual';
      else if (act === 'dual-roll') rollDual();
      else if (act.indexOf('pie-') === 0 && PIES[act.slice(4)]) pieMode = act.slice(4);
      rerender(act);
    });
    rerender();
  }

  /* ---------- 2.3 Guide the eye ---------- */
  function initGuideEye() {
    const wrap = $('pbEyeSvgWrap'), squintBtn = $('pbSquintBtn');
    if (!wrap) return;
    let mode = 'focus';
    const bars = [['Onboarding', 49], ['Billing', 21], ['Pricing', 14], ['Support', 10], ['Other', 6]];
    const loud = ['#e69f00', '#56b4e9', '#009e73', '#cc79a7', '#d55e00'];
    const redraw = plot(wrap, (W) => {
      const labW = 92, valW = 44, rowH = 38, top = 14;
      const bw = W - labW - valW;
      const H = top + bars.length * rowH + 6;
      const focus = mode === 'focus';
      let o = '';
      if (focus) o += `<line x1="${labW}" y1="${top - 6}" x2="${labW}" y2="${H - 6}" stroke="${AXIS}" stroke-width="1.5"/>`;
      else [0, 10, 20, 30, 40, 50].forEach((v) => { const x = labW + (v / 55) * bw; o += `<line x1="${f1(x)}" y1="${top - 6}" x2="${f1(x)}" y2="${H - 6}" stroke="#c5c9d6" stroke-width="1"/>`; });
      bars.forEach((b, i) => {
        const y = top + i * rowH, w = (b[1] / 55) * bw, hi = focus && i === 0;
        const ink = focus ? (hi ? ROSE_INK : SLATE) : INK;
        o += txt(labW - 10, y + 18, b[0], { anchor: 'end', fill: ink, size: 13, bold: hi });
        o += `<rect x="${labW}" y="${y}" width="${f1(w)}" height="24" rx="5" fill="${focus ? (hi ? ROSE : BAR) : loud[i]}"/>`;
        o += txt(labW + w + 8, y + 18, b[1] + '%', { fill: ink, size: 13, bold: hi });
      });
      wrap.innerHTML = svgTag(W, H, o, focus
        ? 'Bar chart of reasons for churn in grey, with onboarding at 49 per cent highlighted in deep rose'
        : 'Bar chart of reasons for churn with a different bright colour for every bar and heavy gridlines');
    });
    wireComposite($('pbEyeGroup'), (btn) => { mode = btn.dataset.eye; redraw(); });
    on(squintBtn, 'click', () => {
      const blur = squintBtn.getAttribute('aria-pressed') !== 'true';
      squintBtn.setAttribute('aria-pressed', blur ? 'true' : 'false');
      wrap.classList.toggle('pb-squint-on', blur);
    });
  }

  /* ---------- 2.6 Small multiples ---------- */
  function initSmallMultiples() {
    const wrap = $('pbMultSvgWrap');
    if (!wrap) return;
    let mode = 'multiples';
    const segs = [
      { name: 'App users', vals: [34, 40, 48, 57, 66, 74], hi: true, col: ROSE },
      { name: 'Direct web', vals: [58, 56, 59, 57, 60, 58], col: INK },
      { name: 'Paid search', vals: [52, 50, 47, 46, 44, 42], col: TEAL },
      { name: 'Referrals', vals: [38, 41, 39, 43, 42, 44], col: AMBER },
      { name: 'Email', vals: [31, 29, 32, 30, 31, 29], col: AXIS },
      { name: 'Partners', vals: [22, 24, 21, 23, 20, 22], col: '#0072b2' }
    ];
    const redraw = plot(wrap, (W) => {
      let o = '';
      if (mode === 'messy') {
        const H = 250, padL = 10, padR = 84, top = 14, ph = 206;
        const pw = W - padL - padR;
        const Y = (v) => top + ph - (v / 85) * ph;
        const ends = segs.map((s) => ({ s, y: Y(s.vals[5]) + 4 })).sort((a, b) => a.y - b.y);
        for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
        segs.forEach((s) => { o += `<polyline fill="none" stroke="${s.col}" stroke-width="2.4" points="${s.vals.map((v, i) => `${f1(padL + (i / 5) * pw)},${f1(Y(v))}`).join(' ')}"/>`; });
        ends.forEach((e) => { o += txt(padL + pw + 6, e.y, e.s.name, { fill: INK, bold: true }); });
        o += `<line x1="${padL}" y1="${top + ph}" x2="${padL + pw}" y2="${top + ph}" stroke="${AXIS}" stroke-width="1.4"/>`;
        wrap.innerHTML = svgTag(W, H, o, 'One chart with six overlapping lines, one for each channel');
        return;
      }
      const cols = W >= 520 ? 3 : 2, gap = 10, ph = 108;
      const pw = (W - gap * (cols - 1)) / cols;
      const stack = pw < 140;
      const rows = Math.ceil(segs.length / cols);
      segs.forEach((s, idx) => {
        const x0 = (idx % cols) * (pw + gap), y0 = Math.floor(idx / cols) * (ph + gap);
        const ink = s.hi ? ROSE_INK : INK;
        o += `<rect x="${f1(x0 + 1)}" y="${y0 + 1}" width="${f1(pw - 2)}" height="${ph - 2}" rx="10" fill="${s.hi ? '#faeef3' : '#f7f4ec'}" stroke="${s.hi ? ROSE : '#d8dce8'}" stroke-width="${s.hi ? 2 : 1}"/>`;
        o += txt(x0 + 12, y0 + 23, s.name, { fill: ink, bold: true });
        if (stack) o += txt(x0 + 12, y0 + 39, s.vals[5] + '%', { fill: s.hi ? ROSE_INK : SLATE, bold: true });
        else o += txt(x0 + pw - 12, y0 + 23, s.vals[5] + '%', { anchor: 'end', fill: s.hi ? ROSE_INK : SLATE, bold: true });
        o += `<line x1="${f1(x0 + 12)}" y1="${y0 + ph - 12}" x2="${f1(x0 + pw - 12)}" y2="${y0 + ph - 12}" stroke="#c9cedb" stroke-width="1"/>`;
        o += `<polyline fill="none" stroke="${s.hi ? ROSE : AXIS}" stroke-width="${s.hi ? 3 : 2.2}" points="${s.vals.map((v, i) => `${f1(x0 + 16 + (i / 5) * (pw - 32))},${f1(y0 + ph - 12 - (v / 85) * (ph - (stack ? 64 : 50)))}`).join(' ')}"/>`;
      });
      wrap.innerHTML = svgTag(W, rows * (ph + gap) - gap, o, 'Six small charts on the same scale, one for each channel. App users, rising to 74 per cent, is highlighted');
    });
    wireComposite($('pbMultGroup'), (btn) => { mode = btn.dataset.mult; redraw(); });
  }

  /* ---------- 2.7 Colour vision simulator, palette audit, palettes to copy ---------- */
  const PALETTES = [
    {
      id: 'okabe', title: 'Okabe-Ito (Color Universal Design)', bg: '#FFFFFF',
      note: 'Designed to stay distinguishable for the common types of colour blindness. On white, the orange, sky blue and yellow fall below 3:1, so outline or label them. In greyscale, orange and sky blue are almost identical.',
      cols: [['Orange', '#E69F00'], ['Sky blue', '#56B4E9'], ['Green', '#009E73'], ['Yellow', '#F0E442'], ['Blue', '#0072B2'], ['Vermilion', '#D55E00'], ['Purple', '#CC79A7']]
    },
    {
      id: 'govuk', title: 'UK Government Analysis Function, categorical', bg: '#FFFFFF',
      note: 'Use the colours in this order and stop at four where you can. Each reaches 3:1 on white and against the colour next to it in the sequence. Colours two apart, such as dark blue and dark pink, are equally dark and merge in greyscale, so label each series. For a focus chart the guidance pairs dark blue (#12436D) with grey (#BFBFBF), and notes that the grey falls below 3:1 on white.',
      cols: [['Dark blue', '#12436D'], ['Turquoise', '#28A197'], ['Dark pink', '#801650'], ['Orange', '#F46A25'], ['Dark grey', '#3D3D3D'], ['Light purple', '#A285D1']]
    },
    {
      id: 'brand-light', title: 'This page, on white or cream: roles, not six categories', bg: '#FFFFFF',
      note: 'One highlight, one grey for context, and ink for text. Deep rose (#B03060) or navy marks the series the story is about, grey (#B8BECE) is everything else and slate draws the axes. Rose (#D65A88) is the lighter highlight for large areas and rose ink (#A32657) is for text. The three roses are shades of one hue, so use one at a time: audited as a set of six, they clash. The grey is below 3:1 on white, so label it.',
      cols: [['Navy', '#1C2240'], ['Deep rose', '#B03060'], ['Grey', '#B8BECE'], ['Slate', '#757C94'], ['Rose', '#D65A88'], ['Rose ink', '#A32657']]
    },
    {
      id: 'brand-dark', title: 'This page, on navy', bg: '#1C2240',
      note: 'For dark slides. Pink (#F49AB8) on navy (#1C2240) has a contrast of 7.51:1 and stays apart from the blue-grey (#535C84) in greyscale. The blue-grey is 2.39:1 on navy, below 3:1, so keep it for context and label it.',
      cols: [['Pink', '#F49AB8'], ['Cream', '#F7F4EC'], ['Blue-grey', '#535C84']]
    }
  ];
  const PAL_DEFAULT = { cols: ['#B03060', '#B8BECE'], bg: '#FFFFFF' };
  const SURF_NAMES = { '#FFFFFF': 'white', '#F7F4EC': 'cream', '#1C2240': 'navy' };
  /* Rounded for display, but a value below a threshold never prints as the threshold. */
  const crTxt = (r) => { const t = r.toFixed(2); return r < 3 && t === '3.00' ? '2.99' : t; };
  const deTxt = (d) => { const t = d.toFixed(1); return d < 10 && t === '10.0' ? '9.9' : d < 15 && t === '15.0' ? '14.9' : t; };
  let pal = { cols: PAL_DEFAULT.cols.slice(), bg: PAL_DEFAULT.bg };
  let syncPal = () => {};

  function cleanPal(obj) {
    const out = { cols: PAL_DEFAULT.cols.slice(), bg: PAL_DEFAULT.bg };
    if (!obj || typeof obj !== 'object') return out;
    if (Array.isArray(obj.cols)) {
      const cols = [];
      obj.cols.forEach((c) => { const h = normHex(c); if (h && cols.indexOf(h) < 0 && cols.length < 8) cols.push(h); });
      if (cols.length >= 2) out.cols = cols;
    }
    const bg = normHex(obj.bg);
    if (bg && SURF_NAMES[bg]) out.bg = bg;
    return out;
  }
  function loadPal() { pal = cleanPal(store.get(KEYS.pal)); }
  const palIsSet = () => pal.bg !== PAL_DEFAULT.bg || pal.cols.join() !== PAL_DEFAULT.cols.join();
  function savePal() {
    if (palIsSet()) store.set(KEYS.pal, pal);
    else store.del(KEYS.pal);
    refreshWork();
  }

  function initColourLab() {
    const cvdStage = $('pbCvdStage'), cvdNote = $('pbCvdNote');
    const PAIRS = [['#D62728', '#2CA02C'], ['#D55E00', '#0072B2']];
    const CVD_TAIL = {
      typical: 'Typical colour vision. The first pair relies on hue alone; the second adds arrows and a hatch.',
      greyscale: 'Printed in black and white, both pairs lose most of their difference. The arrows, labels and hatch still tell the second pair apart.'
    };
    wireComposite($('pbCvdGroup'), (btn) => {
      const mode = btn.dataset.cvd;
      if (cvdStage) qsa('.pb-cvd-target', cvdStage).forEach((s) => { s.style.filter = mode === 'typical' ? 'none' : `url(#cvd-${mode})`; });
      if (!cvdNote) return;
      if (mode === 'typical') { cvdNote.textContent = CVD_TAIL.typical + ' This is a design check, not a clinical test.'; return; }
      const a = deltaE(PAIRS[0][0], PAIRS[0][1], mode), b = deltaE(PAIRS[1][0], PAIRS[1][1], mode);
      const label = btn.textContent.trim();
      cvdNote.textContent = `${label}: red and green are ${deVerdict(a)[2]} (\u0394E ${deTxt(a)}); blue and vermilion are ${deVerdict(b)[2]} (\u0394E ${deTxt(b)}). ${CVD_TAIL[mode] || 'Labels and markers keep working when colour does not.'}`;
    });

    /* Palette audit */
    const fText = $('pbPalText'), chips = $('pbPalChips'), noteEl = $('pbPalNote'), resEl = $('pbHexResults');
    if (!fText || !resEl) return;
    const sw = (hex, cls) => `<span class="pb-c${cls ? ' ' + cls : ''}" style="background:${hex}"></span>`;

    function audit() {
      const cols = pal.cols, bg = pal.bg, bgName = SURF_NAMES[bg] || bg;
      chips.innerHTML = cols.map((c, i) => {
        const r = contrastRatio(c, bg);
        return `<span class="pb-pal-chip">${sw(c, 'pb-pal-sw')}<b>${c}</b><span class="pb-badge ${r >= 3 ? 'pb-badge-ok' : 'pb-badge-fail'}">${crTxt(r)}:1</span>${cols.length > 2 ? `<button type="button" class="pb-pal-x" data-x="${i}" aria-label="Remove ${c}">\u00d7</button>` : ''}</span>`;
      }).join('');

      let worst = null;       // closest pair over every view
      let lowPair = null;     // lowest contrast between two of the colours
      const cards = VISION.map(([mode, label, phrase]) => {
        let min = null;
        for (let i = 0; i < cols.length; i++) {
          for (let j = i + 1; j < cols.length; j++) {
            const de = deltaE(cols[i], cols[j], mode);
            if (!min || de < min.de) min = { de, a: cols[i], b: cols[j] };
            if (mode === 'typical') {
              const cr = contrastRatio(cols[i], cols[j]);
              if (!lowPair || cr < lowPair.cr) lowPair = { cr, a: cols[i], b: cols[j] };
            }
          }
        }
        if (!worst || min.de < worst.de) worst = { de: min.de, a: min.a, b: min.b, phrase };
        const v = deVerdict(min.de);
        return `<div class="pb-sim-card"><strong>${label}</strong><div class="pb-sim-bars pb-c" style="background:${simHex(bg, mode)}">${cols.map((c) => sw(simHex(c, mode))).join('')}</div><span class="pb-badge ${v[0]}">${v[1]}</span><span class="pb-sim-de">closest pair \u0394E ${deTxt(min.de)}</span><span class="pb-sim-pair">${min.a} and ${min.b}</span></div>`;
      }).join('');

      const weak = cols.filter((c) => contrastRatio(c, bg) < 3);
      const wv = deVerdict(worst.de);
      let verdict;
      if (worst.de < 10) verdict = `Clash: ${worst.a} and ${worst.b} are hard to tell apart ${worst.phrase} (\u0394E ${deTxt(worst.de)}).`;
      else if (worst.de < 15) verdict = `Caution: ${worst.a} and ${worst.b} are close ${worst.phrase} (\u0394E ${deTxt(worst.de)}).`;
      else verdict = `Clear: every pair stays apart in all seven views. The closest is ${worst.a} and ${worst.b} ${worst.phrase} (\u0394E ${deTxt(worst.de)}).`;
      if (weak.length) verdict += ` ${weak.length === cols.length ? (cols.length === 2 ? 'Both colours fall' : 'All of the colours fall') : weak.length + ' of ' + cols.length + (weak.length === 1 ? ' colours falls' : ' colours fall')} below 3:1 against the ${bgName} background: outline ${plural(weak.length, 'it', 'them')} or label ${plural(weak.length, 'it', 'them')} directly.`;
      else verdict += ` Every colour reaches 3:1 against the ${bgName} background.`;

      resEl.innerHTML = `<p class="pb-lab-readout pb-verdict" data-state="${wv[2] === 'clear' && !weak.length ? 'routine' : 'signal'}">${esc(verdict)}</p><div class="pb-sim-strip">${cards}</div>` +
        `<p class="pb-lab-note">Lowest contrast between two of the colours: ${crTxt(lowPair.cr)}:1 (${lowPair.a} and ${lowPair.b}). Colours that touch, as in a stacked bar, need 3:1 or a white line between them.</p>`;
    }

    function readText() {
      const toks = fText.value.split(/[\s,;]+/).filter(Boolean);
      const cols = [], junk = [];
      let over = 0;
      toks.forEach((t) => {
        const h = normHex(t);
        if (!h) junk.push(t);
        else if (cols.indexOf(h) >= 0) return;
        else if (cols.length >= 8) over++;
        else cols.push(h);
      });
      const notes = [];
      if (junk.length) notes.push(`Not a hex code: ${junk.slice(0, 3).map((j) => '"' + shorten(j, 12) + '"').join(', ')}${junk.length > 3 ? ' and more' : ''}.`);
      if (over) notes.push('Using the first eight colours.');
      if (cols.length < 2) notes.push('Enter at least two hex codes, such as #1C2240 #D65A88.');
      noteEl.textContent = notes.join(' ');
      fText.setAttribute('aria-invalid', cols.length < 2 ? 'true' : 'false');
      return cols.length >= 2 ? cols : null;
    }
    fText.addEventListener('input', () => {
      const cols = readText();
      if (!cols) return;
      pal.cols = cols;
      savePal();
      audit();
    });
    chips.addEventListener('click', (ev) => {
      const x = ev.target.closest('button[data-x]');
      if (!x || pal.cols.length <= 2) return;
      pal.cols.splice(parseInt(x.dataset.x, 10), 1);
      savePal();
      syncPal();
      fText.focus();
    });
    const surf = wireComposite($('pbSurfGroup'), (btn) => {
      pal.bg = normHex(btn.dataset.surf) || '#FFFFFF';
      savePal();
      audit();
    });
    syncPal = () => {
      fText.value = pal.cols.join(' ');
      fText.setAttribute('aria-invalid', 'false');
      noteEl.textContent = '';
      if (surf) surf.mark(Math.max(0, surf.btns.findIndex((b) => normHex(b.dataset.surf) === pal.bg)));
      audit();
    };
    on($('pbPalLink'), 'click', () => {
      copyStr(`${pageUrl()}#pal=${pal.cols.map((c) => c.slice(1)).join(',')}&bg=${pal.bg.slice(1)}`, 'Link to this audit copied.');
    });
    addWork(KEYS.pal, () => (palIsSet() ? { n: '2.7', text: `Palette: ${pal.cols.length} colours`, href: '#colour-blind-palette' } : null));
    syncPal();

    /* Palettes to copy */
    const palWrap = $('pbPalettesWrap');
    if (!palWrap) return;
    let fmt = 'hex';
    const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    function formatSet(p) {
      if (fmt === 'css') return `:root {\n${p.cols.map(([n, h]) => `  --${p.id}-${slug(n)}: ${h};`).join('\n')}\n}`;
      if (fmt === 'r') return `${p.id.replace(/-/g, '_')} <- c(${p.cols.map(([n, h]) => `"${n}" = "${h}"`).join(', ')})`;
      if (fmt === 'py') return `${p.id.toUpperCase().replace(/-/g, '_')} = [${p.cols.map(([, h]) => `"${h}"`).join(', ')}]`;
      return p.cols.map(([n, h]) => `${n}: ${h}`).join(', ');
    }
    const fmtName = () => ({ hex: 'hex codes', css: 'CSS', r: 'R', py: 'Python' }[fmt]);
    function renderPalettes() {
      palWrap.innerHTML = PALETTES.map((p) => `<div class="pb-pal-block">
          <div class="pb-pal-top"><strong>${esc(p.title)}</strong><span class="pb-mini-btns"><button type="button" class="pb-light-btn" data-copy-pal="${p.id}">Copy as ${fmtName()}</button><button type="button" class="pb-light-btn" data-audit-pal="${p.id}">Audit</button></span></div>
          <p class="pb-pal-note">${esc(p.note)}</p>
          <div class="pb-swatches">${p.cols.map(([name, hex]) => `<button type="button" class="pb-swatch" data-copy-hex="${hex}" data-copy-name="${esc(name)}" aria-label="Copy ${esc(name)}, ${hex}">${sw(hex, 'pb-swatch-chip')}<b>${esc(name)}</b><span>${hex}</span></button>`).join('')}</div>
        </div>`).join('');
    }
    wireComposite($('pbPalFmtGroup'), (btn) => { fmt = btn.dataset.fmt; renderPalettes(); });
    palWrap.addEventListener('click', (ev) => {
      const one = ev.target.closest('button[data-copy-hex]');
      if (one) { copyStr(one.dataset.copyHex, `${one.dataset.copyName} copied: ${one.dataset.copyHex}`); return; }
      const set = ev.target.closest('button[data-copy-pal]');
      if (set) {
        const p = PALETTES.find((x) => x.id === set.dataset.copyPal);
        if (p) copyStr(formatSet(p), `${p.title} copied as ${fmtName()}.`);
        return;
      }
      const aud = ev.target.closest('button[data-audit-pal]');
      if (aud) {
        const p = PALETTES.find((x) => x.id === aud.dataset.auditPal);
        if (!p) return;
        pal = { cols: p.cols.map((c) => c[1]).slice(0, 8), bg: p.bg };
        savePal();
        syncPal();
        const tool = $('pbPalTool');
        if (tool) tool.scrollIntoView({ block: 'start' });
        toast(`${p.title} loaded into the audit.`);
      }
    });
    renderPalettes();
  }

  /* ---------- 3.1 Slide titles ---------- */
  const TITLE_PAIRS = [
    { topic: 'Customer churn by tenure', insight: 'Half of our churn happens in the first 90 days, so onboarding is the lever.' },
    { topic: 'Revenue by channel', insight: 'Paid search drove the growth, but each new customer now costs more.' },
    { topic: 'Satisfaction trend', insight: 'Satisfaction stayed flat, but only because our unhappiest customers left.' }
  ];
  const TOPIC_START = /^(overview|update|updates|summary|background|introduction|intro|agenda|context|next steps|appendix|results|findings|analysis|performance|trends?|kpis?|dashboard|review|report|data|insights?|key (findings|insights|takeaways)|executive summary|recommendations?|conclusions?|methodology|method|approach|objectives?|scope|timeline|q[1-4]|fy\d*)\b/i;
  const FINDING_VERB = /\b(is|are|was|were|has|have|had|will|would|should|can|could|must|needs?|rose|fell|grew|dropped|doubled|halved|tripled|drives?|drove|cuts?|costs?|lost|loses?|gained|gains?|won|wins?|beats?|leads?|lags?|explains?|accounts?|increase[sd]?|decrease[sd]?|reduce[sd]?|improve[sd]?|fix(es|ed)?|stops?|starts?|shift(s|ed)?|outperform(s|ed)?|exceed(s|ed)?|miss(es|ed)?|remain(s|ed)?|stay(s|ed)?|happens?|leaves?|left|comes?|came|makes?|made|takes?|took|shows?|means?|saves?|saved|adds?|added|pays?|paid|buys?|bought|spends?|spent|prefers?|preferred|wants?|wanted|churn(s|ed)|converts?|converted|rises?|falls?|grows?|drops?|doubles?|halves|outsells?|trails?|matches|matched|fails?|failed|works?|worked|delivers?|delivered|returns?|returned|keeps?|kept|gives?|gave|brings?|brought)\b/i;

  function judgeTitle(t) {
    const nWords = t.split(/\s+/).filter(Boolean).length;
    const verb = FINDING_VERB.test(t), digit = /\d/.test(t);
    if (/\?\s*$/.test(t)) return ['warn', 'Question', 'Answer it. The title is where the answer goes.'];
    if (TOPIC_START.test(t) && !verb) return ['warn', 'Topic', 'A section label. Say what the section found.'];
    if (!verb && (nWords <= 4 || /\b(by|per|vs\.?|versus|across|over time)\b/i.test(t))) return ['warn', 'Topic', 'It says what the slide is about. What did you find? Put the finding here, with its number.'];
    if (!verb) return ['warn', 'Topic', 'No verb, so it reads as a label. State what happened or what to do.'];
    if (nWords > 20 || t.length > 130) return ['warn', 'Long', 'Long for a title. Cut it to one idea.'];
    if (/\band\b/i.test(t) && nWords > 13) return ['ok', 'Finding', 'States a finding. "And" may mean two ideas: check whether it is two slides.'];
    if (!digit) return ['ok', 'Finding', 'States a finding. If there is a number behind it, add the number.'];
    return ['ok', 'Finding', 'States a finding with a number.'];
  }
  window.pbMath.judgeTitle = judgeTitle;

  let titlesText = '';
  let syncTitles = () => {};
  function loadTitles() {
    const saved = store.get(KEYS.titles);
    titlesText = typeof saved === 'string' ? saved.slice(0, 4000) : '';
  }
  const titleLines = () => titlesText.split('\n').map((l) => l.trim().replace(/^(\d+[.)]|[-*\u2022])\s+/, '')).filter(Boolean).slice(0, 40);

  function initTitles() {
    const list = $('pbTitleList'), orderBtn = $('pbTitleOrderBtn'), storyBox = $('pbTitleStoryBox');
    on(list, 'click', (ev) => {
      const btn = ev.target.closest('button[data-flip]');
      if (!btn) return;
      const pair = TITLE_PAIRS[parseInt(btn.dataset.flip, 10)];
      if (!pair) return;
      const flipped = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', flipped ? 'true' : 'false');
      btn.classList.toggle('is-insight', flipped);
      btn.querySelector('.pb-tbadge').textContent = flipped ? 'Insight title' : 'Topic title';
      btn.querySelector('.pb-ttext').textContent = flipped ? pair.insight : pair.topic;
      btn.querySelector('.pb-tact').textContent = flipped ? 'Show the topic title \u21ba' : 'Make it say so what \u2192';
    });
    if (orderBtn && storyBox) {
      orderBtn.addEventListener('click', () => {
        const open = storyBox.hidden;
        storyBox.hidden = !open;
        orderBtn.setAttribute('aria-pressed', open ? 'true' : 'false');
        if (open) {
          storyBox.innerHTML = `<div class="pb-story-col"><strong>Topic titles: no story</strong><ol>${TITLE_PAIRS.map((t) => `<li>${esc(t.topic)}</li>`).join('')}</ol></div>
            <div class="pb-story-col"><strong>Insight titles: the argument in three lines</strong><ol>${TITLE_PAIRS.map((t) => `<li>${esc(t.insight)}</li>`).join('')}</ol></div>`;
        }
      });
    }

    const fIn = $('pbTcIn'), outEl = $('pbTcOut');
    if (!fIn || !outEl) return;
    function render() {
      const lines = titleLines();
      if (!lines.length) { outEl.innerHTML = ''; return; }
      let good = 0;
      const rows = lines.map((t, i) => {
        const j = judgeTitle(t);
        if (j[0] === 'ok') good++;
        return `<li class="pb-tc-row"><span class="pb-tc-n">${i + 1}</span><div><p class="pb-tc-t">${esc(t)}</p><p class="pb-tc-tip"><span class="pb-tc-tag pb-tc-${j[0]}">${j[1]}</span> ${esc(j[2])}</p></div></li>`;
      }).join('');
      outEl.innerHTML = `<p class="pb-tc-sum">${good} of ${lines.length} ${plural(lines.length, 'title states', 'titles state')} a finding.</p><ol class="pb-tc-list">${rows}</ol>`;
    }
    syncTitles = () => { fIn.value = titlesText; render(); };
    fIn.addEventListener('input', () => {
      titlesText = fIn.value;
      if (titlesText.trim()) store.set(KEYS.titles, titlesText);
      else store.del(KEYS.titles);
      refreshWork();
      render();
    });
    on($('pbTcCopy'), 'click', () => {
      const lines = titleLines();
      if (!lines.length) { toast('Paste your titles first.'); return; }
      copyStr(lines.map((t) => (/[.?!]$/.test(t) ? t : t + '.')).join(' '), 'Titles copied as one paragraph. Read it aloud: does it make the argument?');
    });
    on($('pbTcClear'), 'click', () => {
      titlesText = '';
      store.del(KEYS.titles);
      refreshWork();
      syncTitles();
      fIn.focus();
    });
    addWork(KEYS.titles, () => { const k = titleLines().length; return k ? { n: '3.1', text: `${k} slide ${plural(k, 'title', 'titles')}`, href: '#3-1-insight-titles' } : null; });
    syncTitles();
  }

  /* ---------- 3.2 One-page brief ---------- */
  const BRIEF_PARTS = [
    ['nProblem', 'Problem', 'pbBrProblem', 'What is at stake, for whom, and how big.'],
    ['nEvidence', 'Evidence', 'pbBrEvidence', 'The two or three facts, each with its number.'],
    ['nImplication', 'Implication', 'pbBrImplication', 'What it costs or earns if nothing changes.'],
    ['nDecision', 'Decision', 'pbBrDecision', 'The choice, who makes it and by when.'],
    ['nAction', 'Action', 'pbBrAction', 'Who does what next, with dates.']
  ];
  const countWords = (s) => (String(s).trim().match(/\S+/g) || []).length;
  const briefFilled = () => BRIEF_PARTS.filter((p) => brief[p[0]].trim()).length;

  function briefText(md) {
    const out = [];
    const title = brief.nTitle.trim() || 'Untitled brief';
    out.push(md ? `# ${title}` : title.toUpperCase());
    BRIEF_PARTS.forEach((p) => {
      const body = brief[p[0]].trim();
      if (!body) return;
      out.push('', md ? `## ${p[1]}` : p[1].toUpperCase(), body);
    });
    if (brief.nSure.trim()) out.push('', md ? '## How sure we are' : 'HOW SURE WE ARE', brief.nSure.trim());
    return out.join('\n');
  }
  function briefPaper() {
    const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const part = (label, body, hint) => `<div class="pb-paper-part"><h5>${label}</h5>${body ? `<p>${esc(body).replace(/\n+/g, '<br>')}</p>` : `<p class="pb-paper-empty">${hint}</p>`}</div>`;
    return `<p class="pb-paper-kicker">One-page brief \u00b7 ${today}</p><h4>${esc(brief.nTitle.trim() || 'Title: say the answer')}</h4>` +
      BRIEF_PARTS.map((p) => part(p[1], brief[p[0]].trim(), p[3])).join('') +
      (brief.nSure.trim() ? part('How sure we are', brief.nSure.trim(), '') : '');
  }
  function blankForm() {
    const box = (label, hint, lines) => `<div class="pb-form-part"><h5>${label}</h5><p>${hint}</p><div class="pb-form-box" style="height:${lines * 7.4}mm"></div></div>`;
    return `<div class="pb-paper pb-paper-form"><p class="pb-paper-kicker">One-page brief \u00b7 philpegram.com/playbook</p>` +
      box('Title', 'Say the answer in one line.', 2) +
      BRIEF_PARTS.map((p, i) => box(`${i + 1}. ${p[1]}`, p[3], p[0] === 'nEvidence' ? 5 : 3)).join('') +
      box('How sure we are', 'Likelihood, confidence in the evidence, and what would change our mind.', 2) + '</div>';
  }

  function initBrief() {
    const fields = { nTitle: $('pbBrTitle'), nProblem: $('pbBrProblem'), nEvidence: $('pbBrEvidence'), nImplication: $('pbBrImplication'), nDecision: $('pbBrDecision'), nAction: $('pbBrAction'), nSure: $('pbBrSure') };
    const preview = $('pbBrPreview'), hint = $('pbBrHint'), count = $('pbBrCount');
    if (!fields.nTitle || !preview) return;
    const keys = Object.keys(fields);

    function render() {
      preview.innerHTML = briefPaper();
      const words = keys.reduce((n, k) => n + countWords(brief[k]), 0);
      count.textContent = `${words} ${plural(words, 'word', 'words')}`;
      const filled = briefFilled();
      let msg = '';
      if (!words) msg = '';
      else if (!brief.nTitle.trim()) msg = 'Add a title that states the answer.';
      else if (filled < 5) msg = `${5 - filled} of the five parts still to write: ${BRIEF_PARTS.filter((p) => !brief[p[0]].trim()).map((p) => p[1].toLowerCase()).join(', ')}.`;
      else if (!/\d/.test(brief.nEvidence)) msg = 'The evidence has no numbers in it. Add the two or three that decide it.';
      else if (!/\d/.test(brief.nAction)) msg = 'The action has no date. Say who does what by when.';
      else if (words > 320) msg = 'Long for one page. Cut the evidence to the facts the decision turns on and put the rest in an appendix.';
      else msg = 'All five parts are in. Read it once as the decision-maker, then send it.';
      hint.textContent = msg;
    }
    syncBrief = () => {
      keys.forEach((k) => { fields[k].value = brief[k]; });
      render();
    };
    keys.forEach((k) => fields[k].addEventListener('input', () => {
      brief[k] = fields[k].value;
      saveBrief();
      render();
    }));
    const setField = (k, text) => {
      brief[k] = text;
      fields[k].value = text;
      saveBrief();
      render();
      fields[k].focus();
    };
    on($('pbBrUseDec'), 'click', () => {
      if (!brief.action.trim()) { toast('Write the decision sentence in 1.1 first.'); return; }
      setField('nDecision', decisionSentence(true));
      toast('Decision sentence pulled in from 1.1.');
    });
    on($('pbBrUseSure'), 'click', () => {
      setField('nSure', phiaStatement());
      toast('Uncertainty statement pulled in from 1.6.');
    });
    const need = () => {
      if (keys.some((k) => brief[k].trim())) return true;
      toast('The brief is empty. Fill in at least one part.');
      return false;
    };
    on($('pbBrCopy'), 'click', () => { if (need()) copyStr(briefText(false), 'Brief copied as plain text.'); });
    on($('pbBrCopyMd'), 'click', () => { if (need()) copyStr(briefText(true), 'Brief copied as Markdown.'); });
    on($('pbBrPrint'), 'click', () => { if (need()) printSheet(`<div class="pb-paper">${briefPaper()}<p class="pb-paper-foot">Made with the Data Playbook, philpegram.com/playbook</p></div>`); });
    on($('pbBrBlank'), 'click', () => printSheet(blankForm()));
    on($('pbBrLink'), 'click', copySharedBriefURL);
    twoStep($('pbBrClear'), 'Clear the brief? Press again', () => {
      keys.forEach((k) => { brief[k] = ''; });
      saveBrief();
      syncBrief();
      toast('Brief cleared. The decision sentence in 1.1 is untouched.');
    });
    addWork(KEYS.brief, () => {
      const filled = briefFilled();
      return filled || brief.nTitle.trim() ? { n: '3.2', text: `Brief: ${filled} of 5 parts`, href: '#3-2-narrative-order' } : null;
    });
    syncBrief();

    const reLine = $('pbReanchorLine');
    on($('pbReanchorCopy'), 'click', () => { if (reLine) copyStr(reLine.textContent.replace(/^"|"$/g, ''), 'Line copied.'); });
  }

  /* ---------- 4.1 Pre-flight checklist ---------- */
  const CHECK_N = 12;
  let checks = new Array(CHECK_N).fill(false);
  let checkLabels = [];
  let syncChecks = () => {};
  function loadChecks() {
    const saved = store.get(KEYS.checks);
    checks = Array.isArray(saved) && saved.length === CHECK_N ? saved.map(Boolean) : new Array(CHECK_N).fill(false);
  }
  function saveChecks() {
    if (checks.some(Boolean)) store.set(KEYS.checks, checks);
    else store.del(KEYS.checks);
    refreshWork();
  }
  const checksDone = () => checks.filter(Boolean).length;

  function initChecklist() {
    const list = $('pbCheckList'), countEl = $('pbCheckCount'), fillEl = $('pbCheckFill');
    if (!list || !countEl) return;
    const inputs = qsa('input[type="checkbox"]', list);
    checkLabels = inputs.map((inp) => {
      const s = inp.parentNode.querySelector('span');
      return s ? s.textContent.replace(/^\s*\d+\s+/, '').trim() : '';
    });

    function render() {
      inputs.forEach((inp, i) => { inp.checked = !!checks[i]; });
      const n = checksDone();
      countEl.textContent = `${n} of ${CHECK_N} checked`;
      if (fillEl) fillEl.style.width = `${(n / CHECK_N) * 100}%`;
    }
    syncChecks = render;
    list.addEventListener('change', (ev) => {
      const inp = ev.target.closest('input[type="checkbox"]');
      if (!inp) return;
      const i = parseInt(inp.dataset.idx, 10);
      if (!(i >= 0 && i < CHECK_N)) return;
      checks[i] = inp.checked;
      saveChecks();
      render();
    });
    twoStep($('pbCheckReset'), 'Reset the ticks? Press again', () => {
      checks = new Array(CHECK_N).fill(false);
      saveChecks();
      render();
      toast('Checklist reset.');
    });
    on($('pbCheckCopyMd'), 'click', () => {
      const lines = [`### Pre-flight sign-off (${checksDone()} of ${CHECK_N})`];
      if (brief.action.trim()) lines.push(`- Decision: ${noStop(brief.action)}. Decision-maker: ${noStop(brief.owner) || 'to be confirmed'}. Due: ${brief.date ? longDate(brief.date) : 'to be confirmed'}.`);
      if (phiaIsSet()) lines.push(`- Uncertainty: ${PHIA_BANDS[phia.idx].name.toLowerCase()} (${PHIA_BANDS[phia.idx].say}), with ${phia.ancr} confidence in the evidence.`);
      lines.push('');
      checkLabels.forEach((l, i) => lines.push(`- [${checks[i] ? 'x' : ' '}] ${String(i + 1).padStart(2, '0')}. ${l}`));
      lines.push('', 'Checklist from philpegram.com/playbook');
      copyStr(lines.join('\n'), 'Sign-off copied as Markdown.');
    });
    on($('pbCheckLiCaption'), 'click', () => {
      const n = checksDone();
      const cap = [
        'Before a chart or a deck goes into a meeting, I run a 12-point pre-flight check.',
        '',
        'Three of the twelve:',
        '1. Write the decision, and who makes it, in one sentence before opening the data.',
        '2. Check that a change is bigger than routine variation, using XmR limits instead of month-on-month swings.',
        '3. Test every chart in greyscale and for colour-blind readers.',
        '',
        `The one-page card is attached${n ? ` (${n} of ${CHECK_N} ticked on my current piece of work)` : ''}. The free guide is at philpegram.com/playbook`
      ].join('\n');
      copyStr(cap, 'Caption copied. Attach the checklist card to the post.');
    });
    on($('pbCheckShareUrl'), 'click', copySharedBriefURL);
    on($('pbCheckPng'), 'click', () => exportCardPNG('checklist', false));
    on($('pbCheckPrint'), 'click', () => printWith('pb-print-checklist'));
    const shareBtn = $('pbCheckWebShare');
    if (shareBtn && navigator.share && navigator.canShare) {
      try {
        const probe = new File([new Uint8Array([1])], 't.png', { type: 'image/png' });
        if (navigator.canShare({ files: [probe] })) {
          shareBtn.hidden = false;
          shareBtn.addEventListener('click', () => exportCardPNG('checklist', true));
        }
      } catch (e) {}
    }
    addWork(KEYS.checks, () => { const n = checksDone(); return n ? { n: '4.1', text: `Checklist: ${n} of ${CHECK_N}`, href: '#preflight-checklist' } : null; });
    render();
  }

  /* ---------- Reference cards drawn to a canvas and saved as PNG ---------- */
  function wrapLines(ctx, text, maxW) {
    const ws = String(text || '').split(/\s+/);
    const lines = [];
    let cur = '';
    ws.forEach((w) => {
      const test = cur ? cur + ' ' + w : w;
      if (cur && ctx.measureText(test).width > maxW) { lines.push(cur); cur = w; }
      else cur = test;
    });
    if (cur) lines.push(cur);
    return lines;
  }
  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  async function renderCardBlob(kind) {
    if (document.fonts && document.fonts.load) {
      const want = Promise.all(['500', '600', '700'].map((w) => document.fonts.load(`${w} 24px "Switzer"`))).catch(() => {});
      await Promise.race([want, new Promise((done) => setTimeout(done, 1500))]);
    }
    const c = $('pbCanvas') || document.createElement('canvas');
    const W = 1080, H = 1350, scale = 2;
    c.width = W * scale;
    c.height = H * scale;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const fam = '"Switzer", system-ui, -apple-system, "Segoe UI", sans-serif';
    const font = (weight, size) => { ctx.font = `${weight} ${size}px ${fam}`; };
    const CREAM = '#f7f4ec', PINK = '#f49ab8', NAVY = '#1c2240', MUTED = '#bbc0d0', TILE = '#262d52';

    ctx.fillStyle = NAVY;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = PINK;
    ctx.fillRect(64, 58, 72, 6);
    font(700, 24);
    ctx.fillText('THE DATA PLAYBOOK \u00b7 PHIL PEGRAM', 64, 108);

    if (kind === 'phia') {
      font(700, 54);
      ctx.fillStyle = CREAM;
      ctx.fillText('Probability yardstick', 64, 178);
      font(500, 24);
      ctx.fillStyle = MUTED;
      ctx.fillText('UK PHIA scale. Say how likely, then how good the evidence is.', 64, 222);

      let y = 262;
      PHIA_BANDS.forEach((b, i) => {
        const sel = i === phia.idx;
        ctx.fillStyle = sel ? PINK : TILE;
        rrect(ctx, 64, y, W - 128, 100, 18);
        ctx.fill();
        const base = b.warn ? y + 46 : y + 61;
        font(700, 30);
        ctx.fillStyle = sel ? NAVY : CREAM;
        ctx.fillText(b.name, 94, base);
        font(700, 28);
        ctx.fillStyle = sel ? NAVY : PINK;
        ctx.textAlign = 'right';
        ctx.fillText(b.range, W - 94, base);
        ctx.textAlign = 'left';
        if (b.warn) {
          font(500, 20);
          ctx.fillStyle = sel ? NAVY : MUTED;
          ctx.fillText('Often misread. Always print the range beside the phrase.', 94, y + 78);
        }
        y += 112;
      });

      const band = PHIA_BANDS[phia.idx];
      let line = `Assessment: ${band.name.toLowerCase()} (${band.say}), with ${phia.ancr} confidence in the evidence.`;
      if (phia.revise.trim()) line += ` We would revise this if ${noStop(phia.revise)}.`;
      font(600, 24);
      ctx.fillStyle = CREAM;
      wrapLines(ctx, line, W - 128).slice(0, 4).forEach((l, k) => ctx.fillText(l, 64, 1094 + k * 34));
    } else {
      const done = checksDone();
      font(700, 56);
      ctx.fillStyle = CREAM;
      ctx.fillText('12-point pre-flight check', 64, 178);
      font(600, 24);
      ctx.fillStyle = MUTED;
      const tail = done ? ` ${done} of ${CHECK_N} checked.` : '';
      let sub = 'Run this before anything leaves your hands.' + tail;
      if (brief.action.trim()) {
        let cut = 72;
        do {
          sub = `Decision: ${shorten(noStop(brief.action), cut)}.${tail}`;
          cut -= 6;
        } while (ctx.measureText(sub).width > W - 128 && cut > 18);
      }
      ctx.fillText(sub, 64, 222);

      let y = 266;
      checkLabels.forEach((lbl, i) => {
        const ok = checks[i];
        ctx.fillStyle = ok ? TILE : '#151a32';
        rrect(ctx, 64, y, W - 128, 72, 14);
        ctx.fill();
        ctx.fillStyle = ok ? PINK : '#535c84';
        rrect(ctx, 84, y + 18, 36, 36, 10);
        ctx.fill();
        if (ok) {
          ctx.strokeStyle = NAVY;
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(93, y + 37);
          ctx.lineTo(100, y + 44);
          ctx.lineTo(112, y + 29);
          ctx.stroke();
        } else {
          font(700, 20);
          ctx.fillStyle = CREAM;
          ctx.textAlign = 'center';
          ctx.fillText(String(i + 1).padStart(2, '0'), 102, y + 43);
          ctx.textAlign = 'left';
        }
        font(500, 22);
        ctx.fillStyle = CREAM;
        const lines = wrapLines(ctx, lbl, W - 240);
        ctx.fillText(lines[0] || '', 138, lines.length > 1 ? y + 32 : y + 43);
        if (lines[1]) ctx.fillText(lines[1], 138, y + 58);
        y += 80;
      });
    }

    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(64, H - 96, W - 128, 1.5);
    font(600, 22);
    ctx.fillStyle = PINK;
    ctx.fillText('philpegram.com/playbook', 64, H - 52);
    ctx.fillStyle = MUTED;
    ctx.textAlign = 'right';
    ctx.fillText('Analyse it. Chart it. Land it.', W - 64, H - 52);
    ctx.textAlign = 'left';
    return new Promise((resolve) => c.toBlob((blob) => resolve(blob), 'image/png'));
  }

  async function exportCardPNG(kind, tryShare) {
    let blob = null;
    try { blob = await renderCardBlob(kind); } catch (e) {}
    if (!blob) { toast('This browser could not make the image.'); return; }
    const filename = kind === 'phia' ? 'philpegram-phia-yardstick.png' : 'philpegram-data-preflight-checklist.png';
    if (tryShare && navigator.share && navigator.canShare) {
      try {
        const data = { files: [new File([blob], filename, { type: 'image/png' })], title: 'The Data Playbook', text: '12-point pre-flight check for charts and decks: philpegram.com/playbook' };
        if (navigator.canShare(data)) {
          await navigator.share(data);
          return;
        }
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    downloadBlob(blob, filename);
    toast(kind === 'phia' ? 'Yardstick card downloaded.' : 'Checklist card downloaded.');
  }

  /* ---------- Links that carry work in the address, and opening them ---------- */
  const NOTE_KEYS = ['nTitle', 'nProblem', 'nEvidence', 'nImplication', 'nDecision', 'nAction', 'nSure'];
  const NOTE_MAX = [140, 700, 900, 700, 700, 700, 500];
  const LINK_MAX = 7500;

  function buildSharedBriefURL(from) {
    const payload = {
      a: brief.action.trim().slice(0, 140),
      o: brief.owner.trim().slice(0, 60),
      w: brief.date || '',
      t: brief.change.trim().slice(0, 160),
      r: brief.door,
      p: phia.idx,
      c: phia.ancr,
      v: phia.revise.trim().slice(0, 140),
      k: checks.map((x) => (x ? '1' : '0')).join('')
    };
    const notes = NOTE_KEYS.map((k, i) => brief[k].trim().slice(0, NOTE_MAX[i]));
    if (notes.some(Boolean)) payload.n = notes;
    if (from) payload.g = from;
    return `${pageUrl()}#brief=${b64uEncode(JSON.stringify(payload))}`;
  }
  function copySharedBriefURL(ev) {
    const id = ev && ev.currentTarget ? ev.currentTarget.id : '';
    const url = buildSharedBriefURL(id === 'pbBrLink' ? 'b' : id === 'pbDecShare' ? 'd' : 'c');
    if (url.length > LINK_MAX) { toast('Too long for a link. Copy the brief as text instead.'); return; }
    copyStr(url, 'Link copied. What you typed is inside the link, so send it only to people who should read it.');
  }

  const hasBackup = (k) => backups[k] !== null && backups[k] !== undefined;
  const listOut = (arr) => (arr.length <= 1 ? arr.join('') : arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1]);
  const SHARED_HASH = /^#(brief|xmr|moe|pal)=/;
  let bannerTarget = '';

  function dropSharedHash() {
    if (SHARED_HASH.test(location.hash) && history.replaceState) history.replaceState(null, '', location.pathname + location.search);
  }
  function sizeBanner() {
    const banner = $('pbSharedBanner');
    document.body.style.setProperty('--pb-banner-h', banner && !banner.hidden ? `${banner.offsetHeight}px` : '0px');
  }
  function showBanner(text, jumpId, undoLabel) {
    const banner = $('pbSharedBanner'), textEl = $('pbSharedText'), jump = $('pbSharedJump'), undo = $('pbSharedUndo');
    if (!banner || !textEl) return;
    textEl.textContent = text;
    if (jumpId) bannerTarget = jumpId;
    if (jump) jump.hidden = !jumpId;
    if (undo) {
      undo.hidden = !undoLabel;
      if (undoLabel) undo.textContent = undoLabel;
    }
    banner.hidden = false;
    document.body.classList.add('pb-banner-on');
    sizeBanner();
  }
  function hideBanner() {
    const banner = $('pbSharedBanner');
    if (!banner || banner.hidden) return;
    const hadFocus = banner.contains(document.activeElement);
    banner.hidden = true;
    document.body.classList.remove('pb-banner-on');
    sizeBanner();
    const back = hadFocus ? $(bannerTarget) : null;
    if (back) {
      if (!back.hasAttribute('tabindex')) back.setAttribute('tabindex', '-1');
      back.focus({ preventScroll: true });
    }
  }
  /* Scroll to what a link points at, opening its lesson first if the rules-only view has it closed. */
  function land(id, full) {
    const el = $(id);
    if (!el) return;
    reveal(el);
    if (full && compactOn) {
      // Shared work sits in the tool, so a link that lands on a lesson card opens the lesson.
      const card = el.closest('.pb-card');
      if (card && !card.classList.contains('pb-open') && card.querySelector(':scope > .pb-more')) setPart(card, true);
    }
    // Text reflows when the web font arrives, so aim again once the page has settled, unless the reader has taken over.
    let live = true;
    const stop = () => { live = false; };
    // Listen from the next tick, so the key press or click that brought the reader here does not count as taking over.
    setTimeout(() => ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach((t) => window.addEventListener(t, stop, { once: true, passive: true })), 0);
    const aim = () => { if (live) el.scrollIntoView({ block: 'start' }); };
    requestAnimationFrame(aim);
    if (document.readyState !== 'complete') window.addEventListener('load', () => setTimeout(aim, 80), { once: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => setTimeout(aim, 80));
    setTimeout(stop, 4000);
  }
  function afterShared(kind, keys, what, jumpId) {
    keys.forEach((k) => { sharedOn[k] = kind; });
    refreshWork();
    const mine = keys.some(hasBackup);
    showBanner(`Opened from a shared link: ${what}. ${mine ? 'Your own saved work is untouched unless you edit this.' : 'It is saved in this browser only if you edit it.'}`, jumpId, mine ? 'Put mine back' : 'Remove it');
    land(jumpId, true);
  }

  const cut = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  function openBrief(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('empty');
    const b = Object.assign({}, BRIEF_DEFAULT);
    b.action = cut(d.a, 140);
    b.owner = cut(d.o, 60);
    b.date = /^\d{4}-\d{2}-\d{2}$/.test(d.w) ? d.w : '';
    b.change = cut(d.t, 160);
    b.door = d.r === 'type1' ? 'type1' : 'type2';
    if (Array.isArray(d.n)) NOTE_KEYS.forEach((k, i) => { b[k] = cut(d.n[i], NOTE_MAX[i]); });
    const ph = {
      idx: Number.isInteger(d.p) && d.p >= 0 && d.p <= 6 ? d.p : 4,
      ancr: ANCR.indexOf(d.c) >= 0 ? d.c : 'moderate',
      revise: cut(d.v, 140)
    };
    const ck = typeof d.k === 'string' && /^[01]{12}$/.test(d.k) ? d.k.split('').map((ch) => ch === '1') : new Array(CHECK_N).fill(false);
    // A link with nothing in it should not wipe what is on screen.
    const filled = [b.action, b.owner, b.date, b.change, ph.revise].concat(NOTE_KEYS.map((k) => b[k])).some((v) => String(v).trim())
      || ph.idx !== 4 || ph.ancr !== 'moderate' || b.door === 'type1' || ck.some(Boolean);
    if (!filled) throw new Error('empty');
    const keys = [KEYS.brief, KEYS.phia, KEYS.checks];
    keys.forEach(takeBackup);
    brief = b;
    phia = ph;
    checks = ck;
    syncDecision();
    syncBrief();
    syncPhia();
    syncChecks();
    const what = [];
    if (brief.action.trim()) what.push('a decision sentence');
    if (NOTE_KEYS.some((k) => brief[k].trim())) what.push('a one-page brief');
    if (phiaIsSet()) what.push('an uncertainty statement');
    if (checksDone()) what.push(`${checksDone()} of ${CHECK_N} checks`);
    const to = d.g === 'b' ? 'pbBrief' : d.g === 'd' ? '1-1-start-with-decision' : 'preflight-checklist';
    afterShared('brief', keys, what.length ? listOut(what) : 'an empty brief', to);
  }
  function openXmr(d) {
    if (!d || typeof d !== 'object' || typeof d.t !== 'string' || !d.t.trim()) throw new Error('empty');
    takeBackup(KEYS.xmr);
    xs = { t: cut(d.t, 40000), n: cut(d.n, 60), b: cut(d.b, 4) };
    syncXmr();
    afterShared('xmr', [KEYS.xmr], `an XmR chart${xs.n.trim() ? ' of ' + shorten(xs.n, 40) : ''}`, 'pbXmrLab');
  }
  function openMoe(d) {
    if (!d || typeof d !== 'object' || MOE_MODES.indexOf(d.m) < 0) throw new Error('empty');
    takeBackup(KEYS.moe);
    moe = mergeMoe(Object.assign({}, moe, d));
    syncMoe();
    afterShared('moe', [KEYS.moe], { one: 'a survey margin', two: 'a comparison of two results', nps: 'an NPS interval', size: 'a sample size calculation' }[moe.m], 'pbMoe');
  }
  function openPal(body) {
    const bits = body.split('&');
    const cols = [];
    decodeURIComponent(bits[0]).split(',').forEach((t) => { const h = normHex(t); if (h && cols.indexOf(h) < 0 && cols.length < 8) cols.push(h); });
    if (cols.length < 2) throw new Error('empty');
    let bg = '';
    bits.slice(1).forEach((p) => { if (p.indexOf('bg=') === 0) bg = decodeURIComponent(p.slice(3)); });
    takeBackup(KEYS.pal);
    pal = cleanPal({ cols, bg });
    syncPal();
    afterShared('pal', [KEYS.pal], `a palette of ${pal.cols.length} colours`, 'pbPalTool');
  }

  function hydrateFromHash(firstLoad) {
    const h = location.hash || '';
    const eq = h.indexOf('=');
    if (eq < 2) {
      // A plain section link. If the rules-only view has its target closed, open it. On first load, aim again once
      // the web font has arrived, because the text above the target reflows and the browser's own jump lands short.
      let id = '';
      try { id = decodeURIComponent(h.slice(1)); } catch (e) { id = ''; }
      const t = id ? $(id) : null;
      if (t && (firstLoad === true || isHidden(t))) land(id);
      return;
    }
    const kind = h.slice(1, eq), body = h.slice(eq + 1);
    if (kind === 'chart') {
      if (selectChart(body)) land('chart-picker', true);
      return;
    }
    if (!SHARED_HASH.test(h)) return;
    try {
      if (kind === 'pal') openPal(body);
      else {
        const data = JSON.parse(b64uDecode(body));
        if (kind === 'brief') openBrief(data);
        else if (kind === 'xmr') openXmr(data);
        else openMoe(data);
      }
    } catch (e) {
      toast('That link is empty or incomplete, so nothing was loaded.');
    }
  }

  function initShared() {
    const SAVERS = {};
    SAVERS[KEYS.brief] = saveBrief;
    SAVERS[KEYS.phia] = savePhia;
    SAVERS[KEYS.checks] = saveChecks;
    SAVERS[KEYS.xmr] = saveXmr;
    SAVERS[KEYS.moe] = saveMoe;
    SAVERS[KEYS.pal] = savePal;

    /* The first edit to shared work saves all of it, and the link stops re-applying on reload. */
    store.onWrite = (key) => {
      const kind = sharedOn[key];
      if (!kind) return;
      const group = Object.keys(sharedOn).filter((k) => sharedOn[k] === kind);
      group.forEach((k) => { delete sharedOn[k]; });
      group.forEach((k) => { if (k !== key && SAVERS[k]) SAVERS[k](); });
      dropSharedHash();
      if (group.some(hasBackup)) showBanner('You edited the shared work, so it has replaced your saved version in this browser.', '', 'Put mine back');
      else hideBanner();
    };

    on($('pbSharedJump'), 'click', (ev) => {
      ev.preventDefault();
      land(bannerTarget, true);
    });
    on($('pbSharedUndo'), 'click', () => {
      const mine = Object.keys(backups).some(hasBackup);
      Object.keys(sharedOn).forEach((k) => { delete sharedOn[k]; });
      Object.keys(backups).forEach((k) => {
        if (hasBackup(k)) store.set(k, backups[k]);
        else store.del(k);
        delete backups[k];
      });
      reloaders.forEach((fn) => fn());
      refreshWork();
      dropSharedHash();
      hideBanner();
      toast(mine ? 'Your saved work is back.' : 'Shared work removed.');
    });
    on($('pbSharedClose'), 'click', () => {
      hideBanner();
      if (!Object.keys(sharedOn).length) Object.keys(backups).forEach((k) => { delete backups[k]; });
    });
    window.addEventListener('resize', sizeBanner);

    reloaders.push(
      () => { loadBrief(); syncDecision(); syncBrief(); },
      () => { loadXmr(); syncXmr(); },
      () => { loadPhia(); syncPhia(); },
      () => { loadMoe(); syncMoe(); },
      () => { loadPal(); syncPal(); },
      () => { loadTitles(); syncTitles(); },
      () => { loadChecks(); syncChecks(); }
    );
  }

  /* ---------- Start ---------- */
  function init() {
    const run = (fn) => {
      try { fn(); } catch (e) { if (window.console) console.error('[playbook] ' + fn.name, e); }
    };
    [loadBrief, loadXmr, loadPhia, loadMoe, loadPal, loadTitles, loadChecks,
      initDecisionBuilder, initDriverTree, initSignalNoise, initPhiaBuilder, initMoe, initAudit,
      initChartPicker, initKillers, initGuideEye, initSmallMultiples, initColourLab,
      initTitles, initBrief, initChecklist, initShared,
      initNavigation, initFinder, initWork, initPrint, function hydrateOnLoad() { hydrateFromHash(true); }].forEach(run);
    window.addEventListener('hashchange', () => hydrateFromHash(false));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
