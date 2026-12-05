/* The Data Playbook — zero-backend interactive engine
   Pure vanilla ES6, no external libraries, nothing leaves the browser. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const STORE_CHK = 'pb_preflight_v2';
  const STORE_BRIEF = 'pb_brief_v2';

  /* ---------- Toast (WCAG 2.2.1: >= 5s duration) ---------- */
  let toastTimer = null;
  function toast(msg) {
    const el = $('pbToast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 5200);
  }

  function copyStr(text, msg) {
    const ok = () => toast(msg || 'Copied to clipboard.');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, () => fallbackCopy(text, ok));
    } else {
      fallbackCopy(text, ok);
    }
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

  /* ---------- UTF-8 safe Base64URL helpers ---------- */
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

  /* ---------- WAI-ARIA APG roving-tabindex radiogroup / tablist ---------- */
  function wireComposite(container, onChange) {
    if (!container) return;
    const btns = Array.from(container.querySelectorAll('button[role="radio"], button[role="tab"]'));
    if (!btns.length) return;
    const isTab = btns[0].getAttribute('role') === 'tab';
    const attr = isTab ? 'aria-selected' : 'aria-checked';

    function activate(idx, focusIt) {
      btns.forEach((b, i) => {
        const active = i === idx;
        b.classList.toggle('on', active);
        b.setAttribute(attr, active ? 'true' : 'false');
        b.tabIndex = active ? 0 : -1;
      });
      if (focusIt) btns[idx].focus();
      onChange(btns[idx], idx);
    }

    const startIdx = Math.max(0, btns.findIndex((b) => b.classList.contains('on') || b.getAttribute(attr) === 'true'));
    btns.forEach((b, i) => { b.tabIndex = i === startIdx ? 0 : -1; });

    container.addEventListener('click', (ev) => {
      const b = ev.target.closest('button[role="radio"], button[role="tab"]');
      if (!b) return;
      const idx = btns.indexOf(b);
      if (idx >= 0) activate(idx, false);
    });
    container.addEventListener('keydown', (ev) => {
      const b = ev.target.closest('button[role="radio"], button[role="tab"]');
      if (!b) return;
      const idx = btns.indexOf(b);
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
    return { activate, btns };
  }

  /* ---------- Colour Science: WCAG 2.2 + Machado (2009) linearRGB + CIELAB Delta-E ---------- */
  const MACHADO = {
    protanopia:    [[ 0.152286,  1.052583, -0.204868], [ 0.114503,  0.786281,  0.099216], [-0.003882, -0.048116,  1.051998]],
    protanomaly:   [[ 0.385450,  0.769005, -0.154455], [ 0.100526,  0.829802,  0.069673], [-0.007442, -0.022190,  1.029632]],
    deuteranopia:  [[ 0.367322,  0.860646, -0.227968], [ 0.280085,  0.672501,  0.047413], [-0.011820,  0.042940,  0.968881]],
    deuteranomaly: [[ 0.498864,  0.674741, -0.173604], [ 0.205199,  0.754872,  0.039929], [-0.011131,  0.030969,  0.980162]],
    tritanopia:    [[ 1.255528, -0.076749, -0.178779], [-0.078411,  0.930809,  0.147602], [ 0.004733,  0.691367,  0.303900]],
    greyscale:     [[ 0.2126,    0.7152,    0.0722  ], [ 0.2126,    0.7152,    0.0722  ], [ 0.2126,    0.7152,    0.0722  ]]
  };

  function normHex(s) {
    const m = String(s || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!m) return null;
    let h = m[1].toUpperCase();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return '#' + h;
  }
  function hexToLin(hex) {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const f = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return [f(r), f(g), f(b)];
  }
  function linToHex(lin) {
    const f = (c) => {
      const x = clamp(c, 0, 1);
      const s = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
      return Math.round(clamp(s, 0, 1) * 255).toString(16).padStart(2, '0');
    };
    return '#' + f(lin[0]) + f(lin[1]) + f(lin[2]);
  }
  function lumLin(lin) { return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]; }
  function contrastRatio(h1, h2) {
    const l1 = lumLin(hexToLin(h1)), l2 = lumLin(hexToLin(h2));
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function simLin(hex, mode) {
    const v = hexToLin(hex);
    if (mode === 'typical' || !MACHADO[mode]) return v;
    const m = MACHADO[mode];
    return [
      clamp(m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2], 0, 1),
      clamp(m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2], 0, 1),
      clamp(m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2], 0, 1)
    ];
  }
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

  /* ---------- Wayfinding: Sticky TOC Scroll-Spy + Mobile Drawer + Permalinks ---------- */
  function initNavigation() {
    const tocNav = $('pbTocNav');
    const mobList = $('pbMobTocList');
    const mobBtn = $('pbMobJumpBtn');
    const mobLabel = $('pbMobJumpLabel');
    const drawer = $('pbMobDrawer');
    const closeBtn = $('pbMobDrawerClose');

    if (tocNav && mobList) {
      mobList.innerHTML = tocNav.querySelector('ul').innerHTML;
    }

    function closeDrawer(restoreFocus) {
      if (!drawer || drawer.hidden) return;
      drawer.hidden = true;
      if (mobBtn) mobBtn.setAttribute('aria-expanded', 'false');
      if (restoreFocus && mobBtn) mobBtn.focus();
    }
    if (mobBtn && drawer) {
      mobBtn.addEventListener('click', () => {
        const open = drawer.hidden;
        drawer.hidden = !open;
        mobBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open && closeBtn) closeBtn.focus();
      });
      if (closeBtn) closeBtn.addEventListener('click', () => closeDrawer(true));
      drawer.addEventListener('click', (ev) => {
        if (ev.target === drawer || ev.target.closest('a')) closeDrawer(false);
      });
      document.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape' && !drawer.hidden) closeDrawer(true);
      });
    }

    const links = Array.from(document.querySelectorAll('.pb-toc-list a[data-toc]'));
    const targets = [];
    const seen = new Set();
    links.forEach((a) => {
      const id = a.dataset.toc;
      if (!seen.has(id)) {
        seen.add(id);
        const el = $(id);
        if (el) targets.push(el);
      }
    });

    function setActive(id) {
      let label = '';
      links.forEach((a) => {
        const on = a.dataset.toc === id;
        a.classList.toggle('active', on);
        if (on && !label) label = a.textContent.trim();
      });
      if (label && mobLabel) mobLabel.textContent = label;
    }

    if ('IntersectionObserver' in window && targets.length) {
      const io = new IntersectionObserver((entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis.length) setActive(vis[0].target.id);
      }, { rootMargin: '-14% 0px -70% 0px', threshold: 0 });
      targets.forEach((t) => io.observe(t));
    }

    document.addEventListener('click', (ev) => {
      const btn = ev.target.closest('.pb-hash-btn');
      if (!btn) return;
      const hash = btn.dataset.hash;
      const url = `${location.origin}${location.pathname}#${hash}`;
      copyStr(url, `Copied section link (#${hash}).`);
    });
  }

  /* ---------- 1.1 Decision Sentence Builder ---------- */
  const briefState = { action: '', owner: '', date: '', change: '', door: 'type2' };

  function initDecisionBuilder() {
    const fAction = $('pbDecAction'), fOwner = $('pbDecOwner'), fDate = $('pbDecDate'), fChange = $('pbDecChange');
    const lintEl = $('pbDecLint'), prevEl = $('pbDecPreview');
    if (!fAction || !prevEl) return;

    try {
      const saved = JSON.parse(localStorage.getItem(STORE_BRIEF) || 'null');
      if (saved && typeof saved === 'object') Object.assign(briefState, saved);
    } catch (e) {}

    fAction.value = briefState.action || '';
    fOwner.value = briefState.owner || '';
    fDate.value = briefState.date || '';
    fChange.value = briefState.change || '';

    const doorCtrl = wireComposite($('pbDoorGroup'), (btn) => {
      briefState.door = btn.dataset.door;
      saveAndRender();
    });
    if (doorCtrl && briefState.door === 'type1') doorCtrl.activate(1, false);

    function formatSentence() {
      const act = briefState.action.trim() || '[state the concrete choice]';
      const own = briefState.owner.trim() || '[named decision-maker]';
      const dt = briefState.date ? new Date(briefState.date + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '[decision date]';
      const chg = briefState.change.trim() || '[what evidence would change the answer]';
      const doorTxt = briefState.door === 'type1'
        ? 'Type 1 (one-way door): slow down, check base rates and agree sign-off before committing.'
        : 'Type 2 (two-way door): set a good-enough threshold, ship and review on a fixed date.';
      return {
        plain: `We need to decide whether to ${act} by ${dt} (decision-maker: ${own}). The analysis will change the answer if ${chg}. [${doorTxt}]`,
        doorTxt
      };
    }

    function saveAndRender() {
      briefState.action = fAction.value;
      briefState.owner = fOwner.value;
      briefState.date = fDate.value;
      briefState.change = fChange.value;
      try { localStorage.setItem(STORE_BRIEF, JSON.stringify(briefState)); } catch (e) {}

      const issues = [];
      const actLow = briefState.action.trim().toLowerCase();
      if (!actLow) issues.push('Name the actual choice (start with a verb such as cut, launch, pause or fund).');
      else if (/^(explore|review|look at|understand|investigate|analyse|analyze)\b/.test(actLow)) {
        issues.push('Replace vague discovery verbs ("explore", "review") with the action the room will take.');
      }
      if (!briefState.owner.trim()) issues.push('Name one decision-maker so the brief cannot stall in committee.');
      if (!briefState.date) issues.push('Add a decision date so analysis stops on time.');
      if (!briefState.change.trim()) issues.push('State what result would flip the call.');

      if (!issues.length) {
        lintEl.innerHTML = `<span class="pb-lint-ok">✓ Decision-ready.</span> Clear choice, named owner, deadline and falsification bar.`;
      } else {
        lintEl.innerHTML = `<span class="pb-lint-warn">Needs tightening:</span> ${esc(issues[0])}`;
      }

      const s = formatSentence();
      prevEl.textContent = s.plain;
    }

    [fAction, fOwner, fDate, fChange].forEach((el) => el.addEventListener('input', saveAndRender));
    $('pbDecCopy').addEventListener('click', () => copyStr(formatSentence().plain, 'Decision sentence copied for Slack or email.'));
    $('pbDecShare').addEventListener('click', copySharedBriefURL);
    saveAndRender();

    window.__pbSyncBrief = () => {
      fAction.value = briefState.action || '';
      fOwner.value = briefState.owner || '';
      fDate.value = briefState.date || '';
      fChange.value = briefState.change || '';
      if (doorCtrl) doorCtrl.activate(briefState.door === 'type1' ? 1 : 0, false);
      saveAndRender();
    };
  }

  /* ---------- 1.2 Interactive Driver Tree ---------- */
  const TREE_DATA = {
    id: 'rev', name: 'Revenue', type: 'arith', op: 'Customers × Average spend',
    children: [
      {
        id: 'cust', name: 'Customers', type: 'arith', op: 'New + Retained',
        children: [
          {
            id: 'newc', name: 'New customers', type: 'arith', op: 'Paid + Organic + Referrals',
            children: [
              { id: 'paid', name: 'Paid ads', type: 'arith', guardrail: 'Watch CAC & 90-day churn' },
              { id: 'org', name: 'Organic content', type: 'arith' },
              { id: 'ref', name: 'Referrals', type: 'arith' }
            ]
          },
          {
            id: 'ret', name: 'Retained customers', type: 'arith', op: 'Hypothesis branch below',
            children: [
              { id: 'onb', name: 'First-90-day onboarding fixes', type: 'belief', guardrail: 'Hypothesis · test with holdout' }
            ]
          }
        ]
      },
      {
        id: 'asp', name: 'Average spend', type: 'arith', op: 'Price × Items per order',
        children: [
          { id: 'price', name: 'Price', type: 'arith', guardrail: 'Watch conversion rate' },
          { id: 'ipo', name: 'Items per order', type: 'arith', guardrail: 'Watch return rate' }
        ]
      }
    ]
  };

  function initDriverTree() {
    const stage = $('pbTreeStage'), status = $('pbTreeStatus');
    if (!stage) return;
    const expanded = new Set(['rev']);

    function renderNode(node) {
      const hasKids = Array.isArray(node.children) && node.children.length > 0;
      const isOpen = expanded.has(node.id);
      const isBelief = node.type === 'belief';
      const meta = [];
      if (hasKids) meta.push(`<span class="${isBelief ? 'pb-tag-belief' : 'pb-tag-arith'}">${isOpen ? '− ' : '+ '}${esc(node.op || 'Split')}</span>`);
      else meta.push(`<span class="${isBelief ? 'pb-tag-belief' : 'pb-tag-arith'}">${isBelief ? 'Belief (dashed)' : 'Leading lever'}</span>`);
      if (node.guardrail) meta.push(`<span class="pb-tag-guard">guardrail ! ${esc(node.guardrail)}</span>`);

      let html = `<div class="pb-tree-node">`;
      if (hasKids) {
        html += `<button type="button" class="pb-tree-btn${isBelief ? ' is-belief' : ''}" data-node="${node.id}" aria-expanded="${isOpen ? 'true' : 'false'}"><span>${esc(node.name)}</span><span class="pb-tree-meta">${meta.join('')}</span></button>`;
      } else {
        html += `<div class="pb-tree-btn is-leaf${isBelief ? ' is-belief' : ''}"><span>${esc(node.name)}</span><span class="pb-tree-meta">${meta.join('')}</span></div>`;
      }
      if (hasKids && isOpen) {
        const kidBelief = node.children.every((c) => c.type === 'belief');
        html += `<div class="pb-tree-children${kidBelief ? ' is-belief' : ''}">${node.children.map(renderNode).join('')}</div>`;
      }
      html += `</div>`;
      return html;
    }

    function draw() { stage.innerHTML = renderNode(TREE_DATA); }

    stage.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-node]');
      if (!btn) return;
      const id = btn.dataset.node;
      if (expanded.has(id)) {
        expanded.delete(id);
        if (status) status.textContent = `Collapsed ${btn.querySelector('span').textContent}.`;
      } else {
        expanded.add(id);
        if (status) status.textContent = `Expanded ${btn.querySelector('span').textContent}.`;
      }
      draw();
    });
    $('pbTreeExpandAll').addEventListener('click', () => {
      ['rev', 'cust', 'newc', 'ret', 'asp'].forEach((id) => expanded.add(id));
      draw();
      if (status) status.textContent = 'Expanded all driver tree branches.';
    });
    $('pbTreeReset').addEventListener('click', () => {
      expanded.clear();
      expanded.add('rev');
      draw();
      if (status) status.textContent = 'Reset driver tree to top split.';
    });
    draw();
  }

  /* ---------- 1.4 Wheeler XmR Lab + 40-Cuts Dredger ---------- */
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

  function initSignalNoise() {
    const svg = $('pbXmrSvg'), readout = $('pbXmrReadout'), tbody = $('pbXmrTableBody');
    const momChk = $('pbXmrMomToggle');
    if (!svg) return;

    let series = [];
    let hasShift = false;

    function generate(withShift) {
      hasShift = !!withShift;
      series = [];
      for (let i = 0; i < 24; i++) {
        const base = 100 + (withShift && i >= 14 ? 16 : 0);
        series.push(Math.round((base + randNorm() * 5) * 10) / 10);
      }
      renderXmr();
    }

    function renderXmr() {
      const n = series.length;
      const mean = series.reduce((a, b) => a + b, 0) / n;
      const mrs = [];
      for (let i = 1; i < n; i++) mrs.push(Math.abs(series[i] - series[i - 1]));
      const mrBar = mrs.reduce((a, b) => a + b, 0) / mrs.length;
      const unpl = mean + 2.66 * mrBar;
      const lnpl = mean - 2.66 * mrBar;

      // Rule 1: beyond natural process limits; Rule 4: 8 consecutive points on one side of mean
      const r1 = series.map((v) => v > unpl || v < lnpl);
      const r4 = new Array(n).fill(false);
      let run = 1;
      for (let i = 1; i < n; i++) {
        if ((series[i] > mean) === (series[i - 1] > mean) && series[i] !== mean) {
          run++;
          if (run >= 8) {
            for (let k = i - run + 1; k <= i; k++) r4[k] = true;
          }
        } else {
          run = 1;
        }
      }

      // Naive >= 8% month-on-month swing
      const mom = new Array(n).fill(false);
      let momCount = 0;
      for (let i = 1; i < n; i++) {
        if (Math.abs(series[i] - series[i - 1]) / Math.max(1, series[i - 1]) >= 0.08) {
          mom[i] = true;
          momCount++;
        }
      }

      const showMom = momChk && momChk.checked;
      const minV = Math.min(lnpl, ...series) - 6;
      const maxV = Math.max(unpl, ...series) + 6;
      const padL = 46, padR = 96, padT = 20, padB = 34;
      const W = 680, H = 250, pw = W - padL - padR, ph = H - padT - padB;
      const X = (i) => padL + (i / (n - 1)) * pw;
      const Y = (v) => padT + ph - ((v - minV) / (maxV - minV)) * ph;

      const pts = series.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
      let out = '';
      // Shaded routine band
      out += `<rect x="${padL}" y="${Y(unpl).toFixed(1)}" width="${pw}" height="${Math.max(1, Y(lnpl) - Y(unpl)).toFixed(1)}" fill="#eceef4" opacity="0.65"/>`;
      // Limit lines
      out += `<line x1="${padL}" y1="${Y(unpl).toFixed(1)}" x2="${padL + pw}" y2="${Y(unpl).toFixed(1)}" stroke="#b03060" stroke-width="1.6" stroke-dasharray="6 4"/>`;
      out += `<line x1="${padL}" y1="${Y(mean).toFixed(1)}" x2="${padL + pw}" y2="${Y(mean).toFixed(1)}" stroke="#757c94" stroke-width="1.5"/>`;
      out += `<line x1="${padL}" y1="${Y(lnpl).toFixed(1)}" x2="${padL + pw}" y2="${Y(lnpl).toFixed(1)}" stroke="#b03060" stroke-width="1.6" stroke-dasharray="6 4"/>`;
      // Direct right-side labels
      out += `<text x="${padL + pw + 6}" y="${(Y(unpl) + 4).toFixed(1)}" fill="#a32657" font-size="12" font-weight="700">UNPL ${unpl.toFixed(1)}</text>`;
      out += `<text x="${padL + pw + 6}" y="${(Y(mean) + 4).toFixed(1)}" fill="#4d5369" font-size="12" font-weight="600">Mean ${mean.toFixed(1)}</text>`;
      out += `<text x="${padL + pw + 6}" y="${(Y(lnpl) + 4).toFixed(1)}" fill="#a32657" font-size="12" font-weight="700">LNPL ${lnpl.toFixed(1)}</text>`;

      // Y ticks
      [minV + 6, mean, maxV - 6].forEach((v) => {
        out += `<text x="${padL - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" fill="#4d5369" font-size="12">${Math.round(v)}</text>`;
      });
      // X ticks
      [0, 5, 11, 17, 23].forEach((i) => {
        out += `<text x="${X(i).toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="#4d5369" font-size="12">P${i + 1}</text>`;
      });

      // Data line
      out += `<polyline fill="none" stroke="#1c2240" stroke-width="2.4" points="${pts}"/>`;

      // Points (distinct shapes for signals, not colour alone)
      let r1Count = 0, r4Any = r4.some(Boolean);
      series.forEach((v, i) => {
        const cx = X(i), cy = Y(v);
        if (showMom && mom[i] && !r1[i]) {
          out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="8.5" fill="none" stroke="#c77d00" stroke-width="2" stroke-dasharray="2 2"/>`;
        }
        if (r1[i]) {
          r1Count++;
          out += `<polygon points="${cx},${cy - 7} ${cx + 7},${cy} ${cx},${cy + 7} ${cx - 7},${cy}" fill="#b03060" stroke="#ffffff" stroke-width="1.5"/>`;
        } else if (r4[i]) {
          out += `<rect x="${(cx - 4.5).toFixed(1)}" y="${(cy - 4.5).toFixed(1)}" width="9" height="9" fill="#1e8f85" stroke="#ffffff" stroke-width="1.2"/>`;
        } else {
          out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.8" fill="#1c2240"/>`;
        }
      });

      svg.innerHTML = out;

      let summary = '';
      if (r1Count || r4Any) {
        const parts = [];
        if (r1Count) parts.push(`${r1Count} point${r1Count > 1 ? 's' : ''} outside XmR limits (diamonds)`);
        if (r4Any) parts.push('an 8-point run on one side of the mean (teal squares)');
        summary = `Signal detected: ${parts.join(' and ')}. Investigate what changed in the process.`;
      } else {
        summary = `Routine noise only: every period sits inside natural limits (${lnpl.toFixed(1)} to ${unpl.toFixed(1)}). Do not waste a meeting explaining normal wobble.`;
      }
      if (showMom) {
        const avoided = hasShift ? Math.max(0, momCount - (r1Count + (r4Any ? 1 : 0))) : momCount;
        summary += ` Naive >=8% MoM rule fired ${momCount} alarm${momCount === 1 ? '' : 's'} (amber rings) — XmR avoided ${avoided} false alarm${avoided === 1 ? '' : 's'}.`;
      }
      readout.textContent = summary;
      svg.setAttribute('aria-label', `XmR process behaviour chart of 24 periods. Mean ${mean.toFixed(1)}, limits ${lnpl.toFixed(1)} to ${unpl.toFixed(1)}. ${summary}`);

      if (tbody) {
        tbody.innerHTML = series.map((v, i) => {
          const mr = i === 0 ? '—' : mrs[i - 1].toFixed(1);
          const st = r1[i] ? 'Signal (outside limit)' : r4[i] ? 'Signal (8-pt run)' : 'Routine';
          return `<tr><td>Period ${i + 1}</td><td class="num">${v.toFixed(1)}</td><td class="num">${mr}</td><td>${st}</td></tr>`;
        }).join('');
      }
    }

    $('pbXmrRoll').addEventListener('click', () => generate(false));
    $('pbXmrShift').addEventListener('click', () => generate(true));
    if (momChk) momChk.addEventListener('change', renderXmr);
    generate(false);

    /* 40-Cuts Dredger */
    const cutsSvg = $('pbCutsSvg'), cutsRead = $('pbCutsReadout');
    function rollCuts() {
      const cuts = [];
      for (let i = 0; i < 40; i++) {
        const z = randNorm();
        const p = erfcApprox(Math.abs(z) / Math.SQRT2);
        cuts.push({ i: i + 1, z, p, sig: p < 0.05 });
      }
      const sigs = cuts.filter((c) => c.sig);
      const W = 680, H = 155, padL = 42, padR = 20, padT = 18, padB = 28;
      const pw = W - padL - padR, ph = H - padT - padB;
      const X = (idx) => padL + (idx / 39) * pw;
      const Y = (z) => padT + ph / 2 - clamp(z, -3.2, 3.2) / 3.4 * (ph / 2);

      let out = `<line x1="${padL}" y1="${Y(0).toFixed(1)}" x2="${padL + pw}" y2="${Y(0).toFixed(1)}" stroke="#757c94" stroke-width="1.2"/>`;
      [1.96, -1.96].forEach((thr) => {
        const y = Y(thr).toFixed(1);
        out += `<line x1="${padL}" y1="${y}" x2="${padL + pw}" y2="${y}" stroke="#b03060" stroke-width="1.4" stroke-dasharray="5 4"/>`;
      });
      out += `<text x="${padL - 6}" y="${(Y(1.96) + 4).toFixed(1)}" text-anchor="end" fill="#a32657" font-size="11" font-weight="700">+1.96</text>`;
      out += `<text x="${padL - 6}" y="${(Y(0) + 4).toFixed(1)}" text-anchor="end" fill="#4d5369" font-size="11">0</text>`;
      out += `<text x="${padL - 6}" y="${(Y(-1.96) + 4).toFixed(1)}" text-anchor="end" fill="#a32657" font-size="11" font-weight="700">−1.96</text>`;
      out += `<text x="${padL + pw}" y="${H - 6}" text-anchor="end" fill="#4d5369" font-size="11">40 independent pure-noise cuts (dashed lines = p &lt; 0.05)</text>`;

      cuts.forEach((c, idx) => {
        const cx = X(idx), cy = Y(c.z);
        if (c.sig) {
          out += `<polygon points="${cx},${cy - 6.5} ${cx + 6.5},${cy} ${cx},${cy + 6.5} ${cx - 6.5},${cy}" fill="#b03060"/>`;
        } else {
          out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.5" fill="#757c94"/>`;
        }
      });
      cutsSvg.innerHTML = out;
      const list = sigs.length ? ` (${sigs.map((s) => `Cut #${s.i}: p=${s.p.toFixed(3)}`).join(', ')})` : '';
      cutsRead.textContent = `${sigs.length} of 40 pure-noise cuts crossed p < 0.05${list}. Expected average across 40 cuts: 2.0 false discoveries.`;
    }
    $('pbCutsBtn').addEventListener('click', rollCuts);
    rollCuts();
  }

  /* ---------- 1.6 PHIA Probability Yardstick Builder ---------- */
  const PHIA_BANDS = [
    { name: 'Remote Chance', range: '>0% – ≈5%', warn: 'Always print the numeric range: in empirical studies, readers given only the phrase "Remote Chance" averaged ~28% interpretation.' },
    { name: 'Highly Unlikely', range: '≈10% – ≈20%', warn: '' },
    { name: 'Unlikely', range: '≈25% – ≈35%', warn: '' },
    { name: 'Realistic Possibility', range: '≈40% – <50%', warn: 'Caution: readers routinely over-read "Realistic Possibility" as ~60% (leading at least one military intelligence unit to ban the phrase). Always print the 40–50% range.' },
    { name: 'Likely (Probable)', range: '≈55% – ≈75%', warn: '' },
    { name: 'Highly Likely', range: '≈80% – ≈90%', warn: '' },
    { name: 'Almost Certain', range: '≈95% – <100%', warn: '' }
  ];
  const phiaState = { idx: 4, ancr: 'moderate', revise: '' };

  function initPhiaBuilder() {
    const outEl = $('pbPhiaOut'), warnEl = $('pbPhiaWarn'), revIn = $('pbPhiaRevise');
    if (!outEl) return;

    function buildText() {
      const band = PHIA_BANDS[phiaState.idx];
      const ancrCap = phiaState.ancr.charAt(0).toUpperCase() + phiaState.ancr.slice(1);
      const rev = (phiaState.revise || '').trim() || '[state the specific evidence that would revise this call]';
      return `Assessment: ${band.name} (${band.range}), with ${ancrCap} confidence in the evidence base. We would revise this judgement if ${rev}.`;
    }
    function render() {
      const band = PHIA_BANDS[phiaState.idx];
      if (band.warn) {
        warnEl.textContent = band.warn;
        warnEl.hidden = false;
      } else {
        warnEl.hidden = true;
      }
      outEl.textContent = buildText();
    }

    const phiaCtrl = wireComposite($('pbPhiaGroup'), (btn) => {
      phiaState.idx = parseInt(btn.dataset.phia, 10) || 0;
      render();
    });
    const ancrCtrl = wireComposite($('pbAncrGroup'), (btn) => {
      phiaState.ancr = btn.dataset.ancr;
      render();
    });
    revIn.addEventListener('input', () => { phiaState.revise = revIn.value; render(); });
    $('pbPhiaCopy').addEventListener('click', () => copyStr(buildText(), 'Executive uncertainty statement copied.'));
    $('pbPhiaPng').addEventListener('click', () => exportCardPNG('phia'));
    render();

    window.__pbSyncPhia = () => {
      if (phiaCtrl) phiaCtrl.activate(clamp(phiaState.idx, 0, 6), false);
      if (ancrCtrl) {
        const aIdx = ['low', 'moderate', 'high'].indexOf(phiaState.ancr);
        ancrCtrl.activate(aIdx >= 0 ? aIdx : 1, false);
      }
      revIn.value = phiaState.revise || '';
      render();
    };
  }

  /* ---------- 2.1 Deep-Linkable Chart Picker ---------- */
  const CHARTS = {
    compare: {
      ft: 'FT Visual Vocabulary: Ranking / Magnitude',
      title: 'Sorted bar chart (horizontal for long labels)',
      why: 'Position along a common zero baseline is nearly twice as accurate to read as angles or areas. Sort bars by value and highlight the one bar that carries the story.',
      alt: 'Dot plot (clears clutter when baseline is non-zero or many categories share similar values).',
      avoid: 'Do not use pie charts, bubble charts or truncated-axis bars.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Horizontal sorted bar chart with South highlighted in deep rose">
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
      ft: 'FT Visual Vocabulary: Change over time',
      title: 'Line chart (columns if 5 points or fewer)',
      why: 'Connected lines show direction and pace naturally. Label lines directly at the right end and annotate the event that drove the shift.',
      alt: 'Wheeler XmR process behaviour chart when separating routine wobble from real shifts.',
      avoid: 'Do not connect unordered categories with lines, or squeeze more than 4–5 lines on one pane.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Line chart of retention over six months with an annotated rise after launch">
        <line x1="26" y1="134" x2="226" y2="134" stroke="#757c94" stroke-width="1.5"/>
        <polyline fill="none" stroke="#b8bece" stroke-width="2.5" points="32,102 72,98 112,104 152,99 192,101 222,100"/>
        <polyline fill="none" stroke="#b03060" stroke-width="3" points="32,96 72,94 112,92 152,66 192,50 222,42"/>
        <circle cx="152" cy="66" r="4.5" fill="#b03060"/>
        <text x="148" y="42" text-anchor="end" fill="#a32657" font-size="11" font-weight="700">New flow</text>
        <text x="228" y="46" fill="#a32657" font-size="12" font-weight="700">Test</text>
        <text x="228" y="104" fill="#4d5369" font-size="12">Holdout</text>
      </svg>`
    },
    parts: {
      ft: 'FT Visual Vocabulary: Part-to-whole',
      title: '100% stacked bar (or plain pie/donut with ≤5 slices)',
      why: 'A single horizontal stacked bar aligns shares cleanly and allows direct labels. If using a plain pie or donut, cap at 5 categories, order largest clockwise from 12 o’clock, and merge tiny slices into "Other".',
      alt: 'Sorted bar chart of percentage shares when precise ranking matters.',
      avoid: 'Never explode slices, tilt into 3D ellipses or plot 8+ slices.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Horizontal 100 percent stacked bar splitting total share across three channels">
        <rect x="20" y="54" width="128" height="36" rx="4" fill="#1c2240"/>
        <rect x="150" y="54" width="68" height="36" fill="#d65a88"/>
        <rect x="220" y="54" width="40" height="36" rx="4" fill="#b8bece"/>
        <text x="84" y="44" text-anchor="middle" fill="#1c2240" font-size="12" font-weight="700">Direct 53%</text>
        <text x="184" y="110" text-anchor="middle" fill="#a32657" font-size="12" font-weight="700">Paid 29%</text>
        <text x="240" y="44" text-anchor="middle" fill="#4d5369" font-size="12">Other 18%</text>
      </svg>`
    },
    relationship: {
      ft: 'FT Visual Vocabulary: Correlation',
      title: 'Scatter plot',
      why: 'Shows whether two continuous metrics move together, reveals clusters and outliers, and prevents dual-axis scaling tricks.',
      alt: 'Connected scatter plot when tracing how two variables co-evolve over time.',
      avoid: 'Do not use dual-axis line charts to imply correlation.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Scatter plot showing positive relationship between spend and orders with one highlighted outlier">
        <line x1="34" y1="132" x2="258" y2="132" stroke="#757c94" stroke-width="1.5"/>
        <line x1="34" y1="20" x2="34" y2="132" stroke="#757c94" stroke-width="1.5"/>
        <line x1="42" y1="120" x2="246" y2="38" stroke="#b8bece" stroke-width="1.6" stroke-dasharray="5 4"/>
        <circle cx="60" cy="112" r="5" fill="#1c2240"/><circle cx="88" cy="100" r="5" fill="#1c2240"/>
        <circle cx="116" cy="94" r="5" fill="#1c2240"/><circle cx="144" cy="76" r="5" fill="#1c2240"/>
        <circle cx="176" cy="68" r="5" fill="#1c2240"/><circle cx="208" cy="54" r="5" fill="#1c2240"/>
        <circle cx="232" cy="92" r="6.5" fill="#b03060"/>
        <text x="232" y="112" text-anchor="middle" fill="#a32657" font-size="11" font-weight="700">Outlier</text>
      </svg>`
    },
    spread: {
      ft: 'FT Visual Vocabulary: Distribution',
      title: 'Histogram or strip / box plot',
      why: 'A comfortable average can hide two polarised groups. Showing the full distribution exposes skew, long tails and clusters.',
      alt: 'Beeswarm / jittered dot plot for smaller datasets (under 150 observations).',
      avoid: 'Do not summarise a skewed distribution with a single bar showing only the mean.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Histogram showing right-skewed distribution with median marker">
        <line x1="24" y1="134" x2="256" y2="134" stroke="#757c94" stroke-width="1.5"/>
        <rect x="30" y="96" width="26" height="38" fill="#b8bece"/><rect x="58" y="42" width="26" height="92" fill="#1c2240"/>
        <rect x="86" y="34" width="26" height="100" fill="#1c2240"/><rect x="114" y="64" width="26" height="70" fill="#b8bece"/>
        <rect x="142" y="88" width="26" height="46" fill="#b8bece"/><rect x="170" y="108" width="26" height="26" fill="#b8bece"/>
        <rect x="198" y="118" width="26" height="16" fill="#b03060"/><rect x="226" y="124" width="26" height="10" fill="#b03060"/>
        <line x1="99" y1="22" x2="99" y2="134" stroke="#b03060" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="105" y="28" fill="#a32657" font-size="11" font-weight="700">Median</text>
        <text x="226" y="108" text-anchor="middle" fill="#a32657" font-size="11" font-weight="700">Long tail</text>
      </svg>`
    },
    bridge: {
      ft: 'FT Visual Vocabulary: Deviation / Bridge',
      title: 'Waterfall chart',
      why: 'Decomposes how a starting figure becomes an ending figure through positive and negative drivers — ideal for revenue, margin and churn bridges.',
      alt: 'Diverging horizontal bar chart when comparing purely positive and negative variances.',
      avoid: 'Do not crowd more than 7–8 steps or omit explicit + / − signs on bars.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Waterfall bridge chart moving from Start 100 plus 28 minus 14 to End 114">
        <line x1="20" y1="132" x2="260" y2="132" stroke="#757c94" stroke-width="1.5"/>
        <rect x="30" y="56" width="44" height="76" rx="3" fill="#1c2240"/>
        <rect x="92" y="34" width="44" height="22" rx="3" fill="#1e8f85"/>
        <rect x="154" y="34" width="44" height="12" rx="3" fill="#b03060"/>
        <rect x="216" y="46" width="44" height="86" rx="3" fill="#1c2240"/>
        <text x="52" y="148" text-anchor="middle" fill="#4d5369" font-size="11">Start</text>
        <text x="114" y="28" text-anchor="middle" fill="#006b4f" font-size="11" font-weight="700">+28</text>
        <text x="176" y="28" text-anchor="middle" fill="#a32657" font-size="11" font-weight="700">−14</text>
        <text x="238" y="148" text-anchor="middle" fill="#1c2240" font-size="11" font-weight="700">End 114</text>
      </svg>`
    },
    many: {
      ft: 'FT Visual Vocabulary: Change over time / Comparison',
      title: 'Small multiples (trellis grid)',
      why: 'Once you exceed four or five series, spaghetti charts collapse. Splitting segments into identical panels on a shared scale restores instant pattern scanning.',
      alt: 'Slope chart when comparing only two points in time across 5–10 segments.',
      avoid: 'Never give panels different Y-axis scales — it destroys visual comparison.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Four small multiple mini line charts on matching scales with top-left highlighted">
        <rect x="14" y="14" width="118" height="60" rx="6" fill="#faeef3" stroke="#b03060" stroke-width="1.5"/>
        <polyline fill="none" stroke="#b03060" stroke-width="2.5" points="24,60 54,54 84,36 120,28"/>
        <text x="22" y="28" fill="#a32657" font-size="11" font-weight="700">Mobile ↑</text>
        <rect x="148" y="14" width="118" height="60" rx="6" fill="#f7f4ec" stroke="#d1d5e0"/>
        <polyline fill="none" stroke="#757c94" stroke-width="2" points="158,48 188,46 218,50 254,48"/>
        <text x="156" y="28" fill="#4d5369" font-size="11">Desktop</text>
        <rect x="14" y="86" width="118" height="60" rx="6" fill="#f7f4ec" stroke="#d1d5e0"/>
        <polyline fill="none" stroke="#757c94" stroke-width="2" points="24,122 54,126 84,120 120,124"/>
        <text x="22" y="100" fill="#4d5369" font-size="11">Tablet</text>
        <rect x="148" y="86" width="118" height="60" rx="6" fill="#f7f4ec" stroke="#d1d5e0"/>
        <polyline fill="none" stroke="#757c94" stroke-width="2" points="158,130 188,128 218,132 254,129"/>
        <text x="156" y="100" fill="#4d5369" font-size="11">Phone</text>
      </svg>`
    },
    lookup: {
      ft: 'FT Visual Vocabulary: Reference lookup',
      title: 'A clean, right-aligned table',
      why: 'When stakeholders need to look up their own region, SKU or budget line, a well-spaced table beats a busy chart every time. Right-align numbers with tabular digits and highlight at most one row.',
      alt: 'Table with inline sparklines if each row also needs a compact trend cue.',
      avoid: 'Do not fill every cell with traffic-light red/amber/green shading.',
      svg: `<svg viewBox="0 0 280 160" role="img" aria-label="Minimal clean data table with right-aligned numbers and one highlighted row">
        <line x1="18" y1="42" x2="262" y2="42" stroke="#1c2240" stroke-width="1.5"/>
        <text x="24" y="32" fill="#4d5369" font-size="11" font-weight="700">REGION</text>
        <text x="180" y="32" text-anchor="end" fill="#4d5369" font-size="11" font-weight="700">SALES</text>
        <text x="256" y="32" text-anchor="end" fill="#4d5369" font-size="11" font-weight="700">CHG</text>
        <text x="24" y="68" fill="#1c2240" font-size="12">North</text><text x="180" y="68" text-anchor="end" fill="#1c2240" font-size="12">1,240</text><text x="256" y="68" text-anchor="end" fill="#4d5369" font-size="12">+4.1%</text>
        <text x="24" y="98" fill="#1c2240" font-size="12">Midlands</text><text x="180" y="98" text-anchor="end" fill="#1c2240" font-size="12">980</text><text x="256" y="98" text-anchor="end" fill="#4d5369" font-size="12">−2.6%</text>
        <rect x="18" y="110" width="244" height="32" rx="4" fill="#faeef3"/>
        <rect x="18" y="110" width="4" height="32" fill="#b03060"/>
        <text x="28" y="131" fill="#1c2240" font-size="12" font-weight="700">South</text><text x="180" y="131" text-anchor="end" fill="#1c2240" font-size="12" font-weight="700">1,615</text><text x="256" y="131" text-anchor="end" fill="#a32657" font-size="12" font-weight="700">+7.3%</text>
      </svg>`
    }
  };

  function initChartPicker() {
    const stage = $('pbChartStage'), tabs = $('pbChartTabs');
    if (!stage || !tabs) return;
    let activeKey = 'compare';

    function render(key) {
      const c = CHARTS[key] || CHARTS.compare;
      activeKey = key;
      stage.innerHTML = `
        <div class="pb-plot-white">${c.svg}</div>
        <div class="pb-chart-info">
          <span class="pb-chart-ft">${esc(c.ft)}</span>
          <h4>${esc(c.title)}</h4>
          <p>${esc(c.why)}</p>
          <ul class="pb-chart-meta">
            <li><strong>Accessible alternative:</strong> ${esc(c.alt)}</li>
            <li><strong>Avoid:</strong> ${esc(c.avoid)}</li>
          </ul>
        </div>`;
    }

    const ctrl = wireComposite(tabs, (btn) => {
      render(btn.dataset.chart);
      if (history.replaceState) history.replaceState(null, '', '#chart=' + btn.dataset.chart);
    });
    $('pbChartLinkCopy').addEventListener('click', () => {
      copyStr(`${location.origin}${location.pathname}#chart=${activeKey}`, 'Copied direct link to this chart choice.');
    });
    render('compare');

    window.__pbSelectChart = (key) => {
      const idx = ctrl.btns.findIndex((b) => b.dataset.chart === key);
      if (idx >= 0) ctrl.activate(idx, false);
    };
  }

  /* ---------- 2.2 Credibility Killers Multi-Lab ---------- */
  function initKillers() {
    const stage = $('pbKillStage'), tabs = $('pbKillTabs');
    if (!stage || !tabs) return;

    let activeTab = 'axis';
    let axisStart = 0;
    let dualMode = 'honest';
    let dualA = [22, 24, 21, 25, 23, 27, 26, 28];
    let dualB = [840, 810, 860, 800, 870, 825, 890, 855];
    let pieMode = 'plain';

    function rollDual() {
      dualA = []; dualB = [];
      let a = 20, b = 820;
      for (let i = 0; i < 8; i++) {
        a = Math.round(clamp(a + randNorm() * 3.5 + 1.1, 10, 48));
        b = Math.round(clamp(b + randNorm() * 28 + 9, 700, 990));
        dualA.push(a); dualB.push(b);
      }
    }

    function renderAxis() {
      const usH = axisStart === 0 ? (96 / 110) * 140 : ((96 - 90) / 12) * 140;
      const rivH = axisStart === 0 ? (100 / 110) * 140 : ((100 - 90) / 12) * 140;
      const baseY = 166;
      const note = axisStart === 0
        ? 'Honest baseline (0): Us (96) and Rival (100) are virtually neck-and-neck — a 4% difference.'
        : 'Truncated at 90: the exact same 4-point gap now makes Rival look visually 67% taller than Us.';
      stage.innerHTML = `
        <div class="pb-kill-bar">
          <div class="pb-mini-btns">
            <button type="button" class="pb-light-btn${axisStart === 0 ? ' pb-light-btn-hi' : ''}" data-act="axis-0">Axis from zero</button>
            <button type="button" class="pb-light-btn${axisStart === 90 ? ' pb-light-btn-hi' : ''}" data-act="axis-90">Axis from 90</button>
          </div>
          <span class="pb-ink-rose" style="font-size:0.84rem;font-weight:700">Us: 96 · Rival: 100</span>
        </div>
        <div class="pb-plot-white">
          <svg viewBox="0 0 560 194" role="img" aria-label="Bar chart comparing Us at 96 and Rival at 100 with vertical axis starting at ${axisStart}">
            <line x1="60" y1="24" x2="60" y2="${baseY}" stroke="#757c94" stroke-width="1.5"/>
            <line x1="60" y1="${baseY}" x2="520" y2="${baseY}" stroke="#757c94" stroke-width="1.5"/>
            <text x="50" y="${baseY + 4}" text-anchor="end" fill="#4d5369" font-size="12" font-weight="700">${axisStart}</text>
            <text x="50" y="30" text-anchor="end" fill="#4d5369" font-size="12">${axisStart === 0 ? '110' : '102'}</text>
            <rect x="140" y="${(baseY - usH).toFixed(1)}" width="110" height="${usH.toFixed(1)}" rx="5" fill="#d65a88"/>
            <text x="195" y="${(baseY - usH - 8).toFixed(1)}" text-anchor="middle" fill="#a32657" font-size="14" font-weight="700">Us: 96</text>
            <rect x="320" y="${(baseY - rivH).toFixed(1)}" width="110" height="${rivH.toFixed(1)}" rx="5" fill="#1c2240"/>
            <text x="375" y="${(baseY - rivH - 8).toFixed(1)}" text-anchor="middle" fill="#1c2240" font-size="14" font-weight="700">Rival: 100</text>
          </svg>
        </div>
        <p class="pb-lab-readout" aria-live="polite">${esc(note)}</p>`;
    }

    function renderDual() {
      const minA = Math.min(...dualA), maxA = Math.max(...dualA) || 1;
      const minB = Math.min(...dualB), maxB = Math.max(...dualB) || 1;
      let svgHtml = '';
      if (dualMode === 'dual') {
        const ptsA = dualA.map((v, i) => `${(52 + i * 66).toFixed(1)},${(156 - ((v - minA) / Math.max(1, maxA - minA)) * 116).toFixed(1)}`).join(' ');
        const ptsB = dualB.map((v, i) => `${(52 + i * 66).toFixed(1)},${(156 - ((v - minB) / Math.max(1, maxB - minB)) * 116).toFixed(1)}`).join(' ');
        svgHtml = `<svg viewBox="0 0 560 190" role="img" aria-label="Manipulated dual-axis chart stretching two unrelated series so they visually overlap">
          <line x1="46" y1="24" x2="46" y2="164" stroke="#1c2240" stroke-width="1.5"/>
          <line x1="518" y1="24" x2="518" y2="164" stroke="#b03060" stroke-width="1.5"/>
          <line x1="46" y1="164" x2="518" y2="164" stroke="#757c94" stroke-width="1.2"/>
          <text x="42" y="28" text-anchor="end" fill="#1c2240" font-size="11" font-weight="700">${maxA}</text>
          <text x="42" y="164" text-anchor="end" fill="#1c2240" font-size="11">${minA}</text>
          <text x="524" y="28" fill="#a32657" font-size="11" font-weight="700">${maxB}</text>
          <text x="524" y="164" fill="#a32657" font-size="11">${minB}</text>
          <polyline fill="none" stroke="#1c2240" stroke-width="2.6" points="${ptsA}"/>
          <polyline fill="none" stroke="#b03060" stroke-width="2.6" stroke-dasharray="6 4" points="${ptsB}"/>
          <text x="56" y="182" fill="#1c2240" font-size="12" font-weight="700">— Series A (left axis)</text>
          <text x="240" y="182" fill="#a32657" font-size="12" font-weight="700">--- Series B (stretched right axis)</text>
        </svg>`;
      } else {
        const ptsA = dualA.map((v, i) => `${(36 + i * 32).toFixed(1)},${(150 - (v / 55) * 114).toFixed(1)}`).join(' ');
        const ptsB = dualB.map((v, i) => `${(316 + i * 32).toFixed(1)},${(150 - (v / 1050) * 114).toFixed(1)}`).join(' ');
        svgHtml = `<svg viewBox="0 0 560 190" role="img" aria-label="Honest side-by-side panels plotting Series A and Series B on zero-based independent scales">
          <rect x="14" y="12" width="256" height="162" rx="8" fill="#f7f4ec"/>
          <line x1="34" y1="150" x2="258" y2="150" stroke="#757c94" stroke-width="1.2"/>
          <polyline fill="none" stroke="#1c2240" stroke-width="2.6" points="${ptsA}"/>
          <text x="26" y="30" fill="#1c2240" font-size="12" font-weight="700">Series A (0–55 scale)</text>
          <rect x="290" y="12" width="256" height="162" rx="8" fill="#f7f4ec"/>
          <line x1="310" y1="150" x2="534" y2="150" stroke="#757c94" stroke-width="1.2"/>
          <polyline fill="none" stroke="#b03060" stroke-width="2.6" points="${ptsB}"/>
          <text x="302" y="30" fill="#a32657" font-size="12" font-weight="700">Series B (0–1,050 scale)</text>
        </svg>`;
      }
      stage.innerHTML = `
        <div class="pb-kill-bar">
          <div class="pb-mini-btns">
            <button type="button" class="pb-light-btn${dualMode === 'honest' ? ' pb-light-btn-hi' : ''}" data-act="dual-honest">Honest side-by-side</button>
            <button type="button" class="pb-light-btn${dualMode === 'dual' ? ' pb-light-btn-hi' : ''}" data-act="dual-mirage">Manipulated dual axes</button>
            <button type="button" class="pb-light-btn" data-act="dual-roll">Roll unrelated series</button>
          </div>
        </div>
        <div class="pb-plot-white">${svgHtml}</div>
        <p class="pb-lab-readout" aria-live="polite">${dualMode === 'dual' ? 'By zooming each Y-axis to its min/max, two unrelated metrics look linked. Use side-by-side panels or a scatter plot instead.' : 'Plotted honestly on separate panels from zero, both metrics stay legible without inventing a fake crossover.'}</p>`;
    }

    function renderPie() {
      const specs = {
        plain:    { label: 'Plain 4-slice pie', err: '1.151 baseline log error', note: 'Acceptable only for 4–5 simple parts-of-a-whole. Still less precise than a sorted bar chart.' },
        donut:    { label: 'Plain donut', err: '1.000 log error (matches plain pie)', note: 'Skau & Kosara (EuroVis 2016) found plain donuts read as accurately as plain pies, with room for the total in the middle.' },
        exploded: { label: 'Exploded slice', err: '1.236 log error (+7.4%)', note: 'Pulling a slice out introduces white space that disrupts area judgement — avoid decorative separation.' },
        enlarged: { label: 'Enlarged emphasis slice', err: '1.338 log error (1.6× overestimate)', note: 'Enlarging one slice radius makes readers overestimate its share by 1.6× on average.' },
        ellipse:  { label: 'Elliptical / 3D tilt', err: '1.570 log error (+36.4% worst)', note: 'Perspective tilt severely distorts arc length and area — front slices look artificially inflated.' }
      };
      const cur = specs[pieMode];
      const cx = 150, cy = 96, r = 68;
      // 4 slices: 38%, 27%, 20%, 15%
      function arcPath(a0, a1, rad, ox, oy) {
        const x0 = cx + ox + rad * Math.cos(a0), y0 = cy + oy + rad * Math.sin(a0);
        const x1 = cx + ox + rad * Math.cos(a1), y1 = cy + oy + rad * Math.sin(a1);
        const big = a1 - a0 > Math.PI ? 1 : 0;
        return `M${(cx + ox).toFixed(1)},${(cy + oy).toFixed(1)} L${x0.toFixed(1)},${y0.toFixed(1)} A${rad},${rad} 0 ${big} 1 ${x1.toFixed(1)},${y1.toFixed(1)} Z`;
      }
      const shares = [0.38, 0.27, 0.20, 0.15];
      const cols = ['#1c2240', '#b03060', '#757c94', '#b8bece'];
      let ang = -Math.PI / 2, paths = '';
      shares.forEach((s, i) => {
        const next = ang + s * Math.PI * 2;
        const mid = (ang + next) / 2;
        const ox = pieMode === 'exploded' && i === 1 ? Math.cos(mid) * 12 : 0;
        const oy = pieMode === 'exploded' && i === 1 ? Math.sin(mid) * 12 : 0;
        const rad = pieMode === 'enlarged' && i === 1 ? r * 1.18 : r;
        paths += `<path d="${arcPath(ang, next, rad, ox, oy)}" fill="${cols[i]}" stroke="#ffffff" stroke-width="2"/>`;
        ang = next;
      });
      const hole = pieMode === 'donut' ? `<circle cx="${cx}" cy="${cy}" r="36" fill="#ffffff"/><text x="${cx}" y="${cy + 5}" text-anchor="middle" fill="#1c2240" font-size="13" font-weight="700">100%</text>` : '';
      const transform = pieMode === 'ellipse' ? `transform="translate(0,38) scale(1,0.58)"` : '';

      stage.innerHTML = `
        <div class="pb-kill-bar">
          <div class="pb-mini-btns">
            ${Object.keys(specs).map((k) => `<button type="button" class="pb-light-btn${pieMode === k ? ' pb-light-btn-hi' : ''}" data-act="pie-${k}">${esc(specs[k].label)}</button>`).join('')}
          </div>
        </div>
        <div class="pb-plot-white">
          <svg viewBox="0 0 560 192" role="img" aria-label="${esc(cur.label)} showing 38, 27, 20 and 15 percent shares with ${esc(cur.err)}">
            <g ${transform}>${paths}${hole}</g>
            <text x="285" y="64" fill="#1c2240" font-size="15" font-weight="700">${esc(cur.label)}</text>
            <text x="285" y="88" fill="#a32657" font-size="13" font-weight="700">Kosara &amp; Skau (2016): ${esc(cur.err)}</text>
            <text x="285" y="116" fill="#4d5369" font-size="12">True shares: 38% · 27% (rose) · 20% · 15%</text>
            <text x="285" y="138" fill="#4d5369" font-size="12">All variants show the exact same underlying data.</text>
          </svg>
        </div>
        <p class="pb-lab-readout" aria-live="polite">${esc(cur.note)}</p>`;
    }

    function render() {
      if (activeTab === 'axis') renderAxis();
      else if (activeTab === 'dual') renderDual();
      else renderPie();
    }

    wireComposite(tabs, (btn) => { activeTab = btn.dataset.kill; render(); });
    stage.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'axis-0') { axisStart = 0; renderAxis(); }
      else if (act === 'axis-90') { axisStart = 90; renderAxis(); }
      else if (act === 'dual-honest') { dualMode = 'honest'; renderDual(); }
      else if (act === 'dual-mirage') { dualMode = 'dual'; renderDual(); }
      else if (act === 'dual-roll') { rollDual(); renderDual(); }
      else if (act.startsWith('pie-')) { pieMode = act.slice(4); renderPie(); }
    });
    render();
  }

  /* ---------- 2.3 Guide the Eye + Squint Test ---------- */
  function initGuideEye() {
    const wrap = $('pbEyeSvgWrap'), squintBtn = $('pbSquintBtn');
    if (!wrap) return;
    let mode = 'focus';
    const bars = [
      { k: 'Onboarding', v: 49, hi: true },
      { k: 'Billing', v: 21, hi: false },
      { k: 'Pricing', v: 14, hi: false },
      { k: 'Support', v: 10, hi: false },
      { k: 'Other', v: 6, hi: false }
    ];
    const loudCols = ['#e69f00', '#56b4e9', '#009e73', '#cc79a7', '#d55e00'];

    function draw() {
      const rows = bars.map((b, i) => {
        const y = 26 + i * 38;
        const w = (b.v / 55) * 410;
        const fill = mode === 'focus' ? (b.hi ? '#b03060' : '#b8bece') : loudCols[i];
        const tCol = mode === 'focus' ? (b.hi ? '#a32657' : '#4d5369') : '#1c2240';
        const fw = mode === 'focus' && b.hi ? '700' : '600';
        return `<text x="108" y="${y + 18}" text-anchor="end" fill="${tCol}" font-size="13" font-weight="${fw}">${b.k}</text>
          <rect x="118" y="${y}" width="${w.toFixed(1)}" height="24" rx="5" fill="${fill}"/>
          <text x="${(126 + w).toFixed(1)}" y="${y + 18}" fill="${tCol}" font-size="13" font-weight="${fw}">${b.v}%</text>`;
      }).join('');
      const grid = mode === 'loud'
        ? [0, 10, 20, 30, 40, 50].map((v) => `<line x1="${(118 + (v / 55) * 410).toFixed(1)}" y1="18" x2="${(118 + (v / 55) * 410).toFixed(1)}" y2="216" stroke="#c5c9d6" stroke-width="1"/>`).join('')
        : `<line x1="118" y1="18" x2="118" y2="216" stroke="#757c94" stroke-width="1.5"/>`;
      wrap.innerHTML = `<svg viewBox="0 0 600 226" role="img" aria-label="Horizontal bar chart of churn drivers in ${mode === 'focus' ? 'one-highlight mode emphasising Onboarding at 49 percent' : 'multi-coloured noisy mode'}">${grid}${rows}</svg>`;
    }

    wireComposite($('pbEyeGroup'), (btn) => { mode = btn.dataset.eye; draw(); });
    squintBtn.addEventListener('click', () => {
      const on = squintBtn.getAttribute('aria-pressed') !== 'true';
      squintBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      wrap.classList.toggle('pb-squint-on', on);
      squintBtn.textContent = on ? 'Clear Squint Test' : 'Run Squint Test (blur)';
    });
    draw();
  }

  /* ---------- 2.6 Small Multiples ---------- */
  function initSmallMultiples() {
    const wrap = $('pbMultSvgWrap');
    if (!wrap) return;
    let mode = 'multiples';
    const segs = [
      { name: 'App users', vals: [34, 40, 48, 57, 66, 74], hi: true, col: '#b03060' },
      { name: 'Direct web', vals: [58, 56, 59, 57, 60, 58], hi: false, col: '#1c2240' },
      { name: 'Paid search', vals: [52, 50, 47, 46, 44, 42], hi: false, col: '#1e8f85' },
      { name: 'Referrals', vals: [38, 41, 39, 43, 42, 44], hi: false, col: '#c77d00' },
      { name: 'Email', vals: [31, 29, 32, 30, 31, 29], hi: false, col: '#757c94' },
      { name: 'Partners', vals: [22, 24, 21, 23, 20, 22], hi: false, col: '#0072b2' }
    ];

    function draw() {
      if (mode === 'messy') {
        const lines = segs.map((s) => {
          const pts = s.vals.map((v, i) => `${(52 + i * 96).toFixed(1)},${(226 - (v / 85) * 184).toFixed(1)}`).join(' ');
          return `<polyline fill="none" stroke="${s.col}" stroke-width="2.4" points="${pts}"/>
            <text x="542" y="${(230 - (s.vals[5] / 85) * 184).toFixed(1)}" fill="${s.col}" font-size="11" font-weight="700">${s.name}</text>`;
        }).join('');
        wrap.innerHTML = `<svg viewBox="0 0 640 256" role="img" aria-label="Single overlapping chart with six tangled channel lines">${lines}<line x1="48" y1="226" x2="538" y2="226" stroke="#757c94" stroke-width="1.4"/></svg>`;
      } else {
        const panels = segs.map((s, idx) => {
          const col = idx % 3, row = Math.floor(idx / 3);
          const x0 = 12 + col * 208, y0 = 12 + row * 124;
          const pts = s.vals.map((v, i) => `${(x0 + 18 + i * 32).toFixed(1)},${(y0 + 100 - (v / 85) * 66).toFixed(1)}`).join(' ');
          const stroke = s.hi ? '#b03060' : '#757c94';
          const bg = s.hi ? '#faeef3' : '#f7f4ec';
          const bd = s.hi ? '#b03060' : '#d8dce8';
          return `<rect x="${x0}" y="${y0}" width="194" height="112" rx="10" fill="${bg}" stroke="${bd}" stroke-width="${s.hi ? 2 : 1}"/>
            <text x="${x0 + 14}" y="${y0 + 24}" fill="${s.hi ? '#a32657' : '#1c2240'}" font-size="12" font-weight="700">${s.name}</text>
            <text x="${x0 + 180}" y="${y0 + 24}" text-anchor="end" fill="${s.hi ? '#a32657' : '#4d5369'}" font-size="12" font-weight="700">${s.vals[5]}%</text>
            <line x1="${x0 + 14}" y1="${y0 + 100}" x2="${x0 + 180}" y2="${y0 + 100}" stroke="#c9cedb" stroke-width="1"/>
            <polyline fill="none" stroke="${stroke}" stroke-width="${s.hi ? 3 : 2.2}" points="${pts}"/>`;
        }).join('');
        wrap.innerHTML = `<svg viewBox="0 0 640 256" role="img" aria-label="Small multiples grid of six channels on an identical 0 to 85 percent scale highlighting App users rising to 74 percent">${panels}</svg>`;
      }
    }

    wireComposite($('pbMultGroup'), (btn) => { mode = btn.dataset.mult; draw(); });
    draw();
  }

  /* ---------- 2.7 Machado CVD Simulator + Custom Hex Checker + Multi-Format Palettes ---------- */
  const CVD_NOTES = {
    typical: 'Typical trichromatic vision. Notice how red and green rely on hue alone while the safer pair adds blue/vermilion contrast, symbols and hatching.',
    deuteranopia: 'Deuteranopia (complete green-blind, Machado 2009 linearRGB): red and green merge into muddy yellow-brown (ΔE = 7.3), while Okabe-Ito Blue vs Vermilion stays crisp (ΔE = 108.4).',
    deuteranomaly: 'Deuteranomaly (green-weak, severity 0.6 — the most common form of CVD): red and green lose separation while blue and vermilion remain distinct.',
    protanopia: 'Protanopia (complete red-blind): dark reds shift toward dark olive/black, while Okabe-Ito Blue vs Vermilion maintains ΔE = 91.9.',
    protanomaly: 'Protanomaly (red-weak, severity 0.6): red brightness drops noticeably; direct labels and patterns keep meaning intact.',
    tritanopia: 'Tritanopia (blue-yellow blind): rarer form tested alongside red-green. Okabe-Ito Blue vs Vermilion still holds ΔE = 101.6.',
    greyscale: 'Rec.709 Greyscale (black-and-white print): luminance contrast and pattern hatching carry the story when all hue disappears.'
  };

  const PALETTES = [
    {
      id: 'okabe',
      title: 'Okabe-Ito (Color Universal Design)',
      note: 'Distinguishable across red-green and blue-yellow CVD (min ΔE >= 16). On white or cream cards, Blue (#0072B2), Vermilion (#D55E00) and Green (#009E73) clear WCAG 1.4.11 (>=3:1); add dark outlines or direct labels when using Yellow, Orange or Sky.',
      cols: [
        ['Orange', '#E69F00'], ['Sky', '#56B4E9'], ['Green', '#009E73'], ['Yellow', '#F0E442'],
        ['Blue', '#0072B2'], ['Vermilion', '#D55E00'], ['Purple', '#CC79A7']
      ]
    },
    {
      id: 'govuk',
      title: 'UK Government Analysis Function (Categorical, Feb 2026)',
      note: 'Use the first four colours on pure white (#FFFFFF) for stacked or clustered charts — every colour and adjacent pair clears WCAG 1.4.11 (>=3:1). For Focus charts, pair Dark Blue (#12436D) with Light Grey (#BFBFBF) plus plain text.',
      cols: [
        ['Dark blue', '#12436D'], ['Turquoise', '#28A197'], ['Dark pink', '#801650'],
        ['Orange', '#F46A25'], ['Dark grey', '#3D3D3D'], ['Light purple', '#A285D1']
      ]
    },
    {
      id: 'brand-light',
      title: 'Dual-Surface Brand Palette — Light Charts (White / Cream)',
      note: 'Upgraded WCAG 1.4.11-compliant chart companions for light backgrounds: Navy + Brand Rose (#D65A88) clear >=3.3:1 on white, cream and against each other; Deep Rose (#B03060) vs Muted Bar (#B8BECE) passes Focus greyscale (ΔE = 35.5).',
      cols: [
        ['Navy', '#1C2240'], ['Brand Rose', '#D65A88'], ['Deep Rose', '#B03060'],
        ['Rose Ink', '#A32657'], ['Brand Slate', '#757C94'], ['Muted Bar', '#B8BECE']
      ]
    },
    {
      id: 'brand-dark',
      title: 'Dual-Surface Brand Palette — Dark UI / Navy Slides',
      note: 'Reserve bright Pink (#F49AB8) strictly for dark Navy (#1C2240) surfaces, where it achieves WCAG AAA (7.51:1) and separates cleanly from Dark Context (#535C84, ΔE = 33.6 in greyscale).',
      cols: [
        ['Navy', '#1C2240'], ['Brand Pink', '#F49AB8'], ['Cream', '#F7F4EC'], ['Dark Context', '#535C84']
      ]
    }
  ];

  function initColourLab() {
    const cvdStage = $('pbCvdStage'), cvdNote = $('pbCvdNote');
    wireComposite($('pbCvdGroup'), (btn) => {
      const mode = btn.dataset.cvd;
      const filt = mode === 'typical' ? 'none' : `url(#cvd-${mode})`;
      cvdStage.querySelectorAll('.pb-cvd-target').forEach((s) => { s.style.filter = filt; });
      if (cvdNote) cvdNote.textContent = CVD_NOTES[mode] || '';
    });

    /* Custom Hex Pair Checker */
    const p1 = $('pbHex1Picker'), t1 = $('pbHex1Text');
    const p2 = $('pbHex2Picker'), t2 = $('pbHex2Text');
    const resEl = $('pbHexResults');
    let bgHex = '#FFFFFF';

    function badgeFor(r) {
      if (r >= 7.0) return '<span class="pb-badge pb-badge-ok">AAA Text (&ge;7:1)</span>';
      if (r >= 4.5) return '<span class="pb-badge pb-badge-ok">AA Text (&ge;4.5:1)</span>';
      if (r >= 3.0) return '<span class="pb-badge pb-badge-ok">AA 1.4.11 UI/Chart (&ge;3:1)</span>';
      return '<span class="pb-badge pb-badge-fail">Fail WCAG (&lt;3:1)</span>';
    }

    function updateHexAudit() {
      const c1 = normHex(t1.value) || '#B03060';
      const c2 = normHex(t2.value) || '#B8BECE';
      const r1 = contrastRatio(c1, bgHex);
      const r2 = contrastRatio(c2, bgHex);
      const r12 = contrastRatio(c1, c2);

      const modes = [
        ['Typical', 'typical'],
        ['Deuteranopia', 'deuteranopia'],
        ['Protanopia', 'protanopia'],
        ['Tritanopia', 'tritanopia'],
        ['Greyscale', 'greyscale']
      ];
      const sims = modes.map(([label, m]) => {
        const s1 = linToHex(simLin(c1, m)), s2 = linToHex(simLin(c2, m)), sbg = linToHex(simLin(bgHex, m));
        const de = deltaE(c1, c2, m);
        const cls = de >= 15 ? 'pb-badge-ok' : de >= 10 ? 'pb-badge-warn' : 'pb-badge-fail';
        const verdict = de >= 15 ? 'Clear' : de >= 10 ? 'Caution' : 'Collision';
        return `<div class="pb-sim-card">
          <strong>${label}</strong>
          <div class="pb-sim-bars" style="background:${sbg}"><span style="background:${s1}"></span><span style="background:${s2}"></span></div>
          <span>&Delta;E ${de.toFixed(1)}</span> <span class="pb-badge ${cls}">${verdict}</span>
        </div>`;
      }).join('');

      resEl.innerHTML = `
        <div class="pb-hex-metrics">
          <div class="pb-hex-mcard"><small>Colour 1 (${c1}) vs ${bgHex}</small><strong>${r1.toFixed(2)}:1</strong>${badgeFor(r1)}</div>
          <div class="pb-hex-mcard"><small>Colour 2 (${c2}) vs ${bgHex}</small><strong>${r2.toFixed(2)}:1</strong>${badgeFor(r2)}</div>
          <div class="pb-hex-mcard"><small>Adjacent (${c1} vs ${c2})</small><strong>${r12.toFixed(2)}:1</strong>${badgeFor(r12)}</div>
        </div>
        <div class="pb-sim-strip">${sims}</div>`;
    }

    let rafId = 0;
    function scheduleAudit() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => { rafId = 0; updateHexAudit(); });
    }
    p1.addEventListener('input', () => { t1.value = p1.value.toUpperCase(); scheduleAudit(); });
    p2.addEventListener('input', () => { t2.value = p2.value.toUpperCase(); scheduleAudit(); });
    t1.addEventListener('input', () => { const h = normHex(t1.value); if (h) { p1.value = h.toLowerCase(); scheduleAudit(); } });
    t2.addEventListener('input', () => { const h = normHex(t2.value); if (h) { p2.value = h.toLowerCase(); scheduleAudit(); } });
    wireComposite($('pbSurfGroup'), (btn) => { bgHex = btn.dataset.surf.toUpperCase(); updateHexAudit(); });
    updateHexAudit();

    /* Multi-format Palettes */
    const palWrap = $('pbPalettesWrap');
    let fmt = 'hex';

    function formatWhole(pal) {
      if (fmt === 'css') return `:root {\n${pal.cols.map(([n, h]) => `  --${pal.id}-${n.toLowerCase().replace(/\s+/g, '-')}: ${h};`).join('\n')}\n}`;
      if (fmt === 'r') return `${pal.id.replace('-', '_')} <- c(${pal.cols.map(([n, h]) => `"${n}" = "${h}"`).join(', ')})`;
      if (fmt === 'py') return `${pal.id.toUpperCase().replace('-', '_')} = [${pal.cols.map(([, h]) => `"${h}"`).join(', ')}]`;
      return pal.cols.map(([n, h]) => `${n}: ${h}`).join(' · ');
    }

    function renderPalettes() {
      palWrap.innerHTML = PALETTES.map((pal) => `
        <div class="pb-pal-block">
          <div class="pb-pal-top">
            <strong>${esc(pal.title)}</strong>
            <button type="button" class="pb-light-btn" data-copy-pal="${pal.id}">Copy set (${fmt.toUpperCase()})</button>
          </div>
          <p class="pb-pal-note">${esc(pal.note)}</p>
          <div class="pb-swatches">
            ${pal.cols.map(([name, hex]) => `<button type="button" class="pb-swatch" data-copy-hex="${hex}" data-copy-name="${esc(name)}" aria-label="Copy ${esc(name)} ${hex}">
              <span class="pb-swatch-chip" style="background:${hex}"></span>
              <b>${esc(name)}</b><span>${hex}</span>
            </button>`).join('')}
          </div>
        </div>`).join('');
    }

    wireComposite($('pbPalFmtGroup'), (btn) => { fmt = btn.dataset.fmt; renderPalettes(); });
    palWrap.addEventListener('click', (ev) => {
      const sw = ev.target.closest('button[data-copy-hex]');
      if (sw) {
        copyStr(sw.dataset.copyHex, `Copied ${sw.dataset.copyName} (${sw.dataset.copyHex}) to clipboard.`);
        return;
      }
      const pb = ev.target.closest('button[data-copy-pal]');
      if (pb) {
        const pal = PALETTES.find((p) => p.id === pb.dataset.copyPal);
        if (pal) copyStr(formatWhole(pal), `Copied ${pal.title} as ${fmt.toUpperCase()}.`);
      }
    });
    renderPalettes();
  }

  /* ---------- 3.1 Slide Titles & 3.5 Re-anchor Script ---------- */
  const TITLE_PAIRS = [
    { topic: 'Customer churn by tenure', insight: 'Half of our churn happens in the first 90 days, so onboarding is the lever.' },
    { topic: 'Revenue by channel', insight: 'Paid search drove the growth, but each new customer now costs more.' },
    { topic: 'Satisfaction trend', insight: 'Satisfaction held steady, but only because our unhappiest customers left.' }
  ];

  function initLandingSection() {
    const list = $('pbTitleList'), orderBtn = $('pbTitleOrderBtn'), storyBox = $('pbTitleStoryBox');
    if (list) {
      list.addEventListener('click', (ev) => {
        const btn = ev.target.closest('button[data-flip]');
        if (!btn) return;
        const idx = parseInt(btn.dataset.flip, 10);
        const on = btn.getAttribute('aria-pressed') !== 'true';
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.classList.toggle('is-insight', on);
        btn.querySelector('.pb-tbadge').textContent = on ? 'Insight title' : 'Topic title';
        btn.querySelector('.pb-ttext').textContent = on ? TITLE_PAIRS[idx].insight : TITLE_PAIRS[idx].topic;
        btn.querySelector('.pb-tact').textContent = on ? 'Show topic title ↺' : 'Make it say so what →';
      });
    }
    if (orderBtn && storyBox) {
      orderBtn.addEventListener('click', () => {
        const open = storyBox.hidden;
        storyBox.hidden = !open;
        orderBtn.setAttribute('aria-pressed', open ? 'true' : 'false');
        orderBtn.textContent = open ? 'Hide deck comparison' : 'Read titles in order';
        if (open) {
          storyBox.innerHTML = `
            <div class="pb-story-col"><strong>Topic titles (no story)</strong><ol>${TITLE_PAIRS.map((t) => `<li>${esc(t.topic)}</li>`).join('')}</ol></div>
            <div class="pb-story-col"><strong>Insight titles (complete board brief)</strong><ol>${TITLE_PAIRS.map((t) => `<li>${esc(t.insight)}</li>`).join('')}</ol></div>`;
        }
      });
    }
    const reCopy = $('pbReanchorCopy'), reLine = $('pbReanchorLine');
    if (reCopy && reLine) {
      reCopy.addEventListener('click', () => copyStr(reLine.textContent.replace(/^"|"$/g, ''), 'Re-anchoring line copied to clipboard.'));
    }
  }

  /* ---------- 4.1 Pre-Flight Checklist, URL Hash State & 2x HiDPI Canvas Export ---------- */
  const CHECK_LABELS = [
    'I can state the decision this supports in one sentence.',
    'Totals reconcile to a trusted source.',
    'Definitions and time periods are stated.',
    'I have checked that the movement is bigger than normal noise.',
    'My claim matches my evidence (association, likely driver or cause).',
    'I have named the main alternative explanation.',
    'Bar charts start at zero and axes are labelled with units.',
    'One thing is highlighted. Everything else is quiet.',
    'Every title says so what.',
    'The chart works in greyscale or for a colour-blind reader.',
    'I have put the recommendation and next step up front.',
    'I have stated the limits of the analysis.'
  ];
  let checks = new Array(12).fill(false);

  function buildSharedBriefURL() {
    const payload = {
      a: briefState.action.trim().slice(0, 140),
      o: briefState.owner.trim().slice(0, 60),
      w: briefState.date || '',
      t: briefState.change.trim().slice(0, 160),
      r: briefState.door,
      p: phiaState.idx,
      c: phiaState.ancr,
      v: phiaState.revise.trim().slice(0, 140),
      k: checks.map((x) => (x ? '1' : '0')).join('')
    };
    const encoded = b64uEncode(JSON.stringify(payload));
    return `${location.origin}${location.pathname}#brief=${encoded}`;
  }

  function copySharedBriefURL() {
    copyStr(buildSharedBriefURL(), 'Shareable pre-flight brief link copied (client-side only — nothing sent to a server).');
  }

  function wrapLines(ctx, text, maxW) {
    const words = String(text || '').split(/\s+/);
    const lines = [];
    let cur = '';
    for (let i = 0; i < words.length; i++) {
      const test = cur ? cur + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = words[i];
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  async function renderCardBlob(kind) {
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (e) {}
    }
    const c = $('pbCanvas');
    const W = 1080, H = 1350, scale = 2;
    c.width = W * scale;
    c.height = H * scale;
    const ctx = c.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    const fontFam = '"Switzer", system-ui, -apple-system, sans-serif';
    // Background
    ctx.fillStyle = '#1c2240';
    ctx.fillRect(0, 0, W, H);

    // Subtle header accent bar
    ctx.fillStyle = '#f49ab8';
    ctx.fillRect(64, 58, 72, 6);

    ctx.font = `700 24px ${fontFam}`;
    ctx.fillStyle = '#f49ab8';
    ctx.fillText('THE DATA PLAYBOOK · PHIL PEGRAM', 64, 108);

    if (kind === 'phia') {
      ctx.font = `700 54px ${fontFam}`;
      ctx.fillStyle = '#f7f4ec';
      ctx.fillText('UK PHIA Probability Yardstick', 64, 178);
      ctx.font = `500 24px ${fontFam}`;
      ctx.fillStyle = '#a9aecb';
      ctx.fillText('Separate probability from evidence confidence (AnCR).', 64, 222);

      let y = 290;
      PHIA_BANDS.forEach((b, idx) => {
        const sel = idx === phiaState.idx;
        ctx.fillStyle = sel ? '#f49ab8' : '#262d52';
        ctx.beginPath();
        ctx.roundRect(64, y, W - 128, 102, 18);
        ctx.fill();

        ctx.font = `700 30px ${fontFam}`;
        ctx.fillStyle = sel ? '#1c2240' : '#f7f4ec';
        ctx.fillText(b.name, 94, y + 46);

        ctx.font = `700 28px ${fontFam}`;
        ctx.fillStyle = sel ? '#1c2240' : '#f49ab8';
        ctx.textAlign = 'right';
        ctx.fillText(b.range, W - 94, y + 46);
        ctx.textAlign = 'left';

        ctx.font = `500 20px ${fontFam}`;
        ctx.fillStyle = sel ? '#1c2240' : '#a9aecb';
        const note = idx === 3 ? 'Always print the 40–50% range (readers over-read the phrase alone)' : idx === 0 ? 'Always print >0%–5% beside the phrase' : 'Deliberate gap between bands prevents false precision';
        ctx.fillText(note, 94, y + 80);
        y += 118;
      });

      const band = PHIA_BANDS[phiaState.idx];
      ctx.font = `600 22px ${fontFam}`;
      ctx.fillStyle = '#f7f4ec';
      const foot = `Selected: ${band.name} (${band.range}) · ${phiaState.ancr.toUpperCase()} confidence`;
      ctx.fillText(foot, 64, 1170);
    } else {
      const done = checks.filter(Boolean).length;
      ctx.font = `700 56px ${fontFam}`;
      ctx.fillStyle = '#f7f4ec';
      ctx.fillText('12-Point Data Pre-Flight', 64, 178);
      ctx.font = `600 24px ${fontFam}`;
      ctx.fillStyle = '#a9aecb';
      const subtitle = briefState.action.trim()
        ? `Decision: ${briefState.action.trim().slice(0, 72)} (${done}/12 checked)`
        : `Run this before any chart or deck leaves your hands (${done}/12 checked).`;
      ctx.fillText(subtitle, 64, 222);

      let y = 266;
      CHECK_LABELS.forEach((lbl, i) => {
        const ok = checks[i];
        ctx.fillStyle = ok ? '#262d52' : '#141830';
        ctx.beginPath();
        ctx.roundRect(64, y, W - 128, 72, 14);
        ctx.fill();

        ctx.fillStyle = ok ? '#f49ab8' : '#535c84';
        ctx.beginPath();
        ctx.roundRect(84, y + 18, 36, 36, 10);
        ctx.fill();

        ctx.font = `700 22px ${fontFam}`;
        ctx.fillStyle = ok ? '#1c2240' : '#f7f4ec';
        ctx.textAlign = 'center';
        ctx.fillText(ok ? '✓' : String(i + 1).padStart(2, '0'), 102, y + 44);
        ctx.textAlign = 'left';

        ctx.font = `500 22px ${fontFam}`;
        ctx.fillStyle = '#f7f4ec';
        const lines = wrapLines(ctx, lbl, W - 240);
        ctx.fillText(lines[0], 138, lines.length > 1 ? y + 32 : y + 43);
        if (lines[1]) ctx.fillText(lines[1], 138, y + 58);
        y += 80;
      });
    }

    // Footer watermark
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(64, H - 96, W - 128, 1.5);
    ctx.font = `600 22px ${fontFam}`;
    ctx.fillStyle = '#f49ab8';
    ctx.fillText('philpegram.com/playbook', 64, H - 52);
    ctx.fillStyle = '#a9aecb';
    ctx.textAlign = 'right';
    ctx.fillText('Analyse it. Chart it. Land it.', W - 64, H - 52);
    ctx.textAlign = 'left';

    return new Promise((resolve) => c.toBlob((blob) => resolve(blob), 'image/png'));
  }

  async function exportCardPNG(kind, tryShare) {
    const blob = await renderCardBlob(kind);
    if (!blob) { toast('Could not generate image in this browser.'); return; }
    const filename = kind === 'phia' ? 'philpegram-phia-yardstick.png' : 'philpegram-data-preflight-checklist.png';

    if (tryShare && navigator.share && navigator.canShare) {
      const file = new File([blob], filename, { type: 'image/png' });
      const data = {
        files: [file],
        title: 'The Data Playbook — Phil Pegram',
        text: '12-point pre-flight check before any chart or deck leaves your hands (philpegram.com/playbook).'
      };
      if (navigator.canShare(data)) {
        try {
          await navigator.share(data);
          toast('Shared reference card.');
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') return;
        }
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
    toast(`Downloaded ${filename}.`);
  }

  function initChecklist() {
    const list = $('pbCheckList'), countEl = $('pbCheckCount'), fillEl = $('pbCheckFill');
    const shareBtn = $('pbCheckWebShare');
    if (!list) return;

    try {
      const saved = JSON.parse(localStorage.getItem(STORE_CHK) || 'null');
      if (Array.isArray(saved) && saved.length === 12) checks = saved.map(Boolean);
    } catch (e) {}

    const inputs = Array.from(list.querySelectorAll('input[type="checkbox"]'));

    function renderChecks() {
      let n = 0;
      inputs.forEach((inp, i) => {
        inp.checked = !!checks[i];
        if (checks[i]) n++;
      });
      countEl.textContent = `${n} of 12 checked`;
      fillEl.style.width = `${(n / 12) * 100}%`;
    }

    list.addEventListener('change', (ev) => {
      const inp = ev.target.closest('input[type="checkbox"]');
      if (!inp) return;
      checks[parseInt(inp.dataset.idx, 10)] = inp.checked;
      try { localStorage.setItem(STORE_CHK, JSON.stringify(checks)); } catch (e) {}
      renderChecks();
    });

    $('pbCheckReset').addEventListener('click', () => {
      checks = new Array(12).fill(false);
      try { localStorage.removeItem(STORE_CHK); } catch (e) {}
      renderChecks();
      toast('Pre-flight checklist reset.');
    });

    $('pbCheckCopyMd').addEventListener('click', () => {
      const done = checks.filter(Boolean).length;
      const lines = [
        `### Data Pre-Flight Sign-Off (${done}/12)`,
        briefState.action.trim() ? `- **Decision:** ${briefState.action.trim()} (Owner: ${briefState.owner.trim() || 'TBC'}, By: ${briefState.date || 'TBC'})` : null,
        `- **Uncertainty:** ${PHIA_BANDS[phiaState.idx].name} (${PHIA_BANDS[phiaState.idx].range}), ${phiaState.ancr} confidence`,
        '',
        ...CHECK_LABELS.map((l, i) => `- [${checks[i] ? 'x' : ' '}] ${String(i + 1).padStart(2, '0')}. ${l}`),
        '',
        'Source: philpegram.com/playbook'
      ].filter((x) => x !== null);
      copyStr(lines.join('\n'), 'Copied Markdown sign-off summary.');
    });

    $('pbCheckShareUrl').addEventListener('click', copySharedBriefURL);
    $('pbCheckPng').addEventListener('click', () => exportCardPNG('checklist', false));

    if (shareBtn && navigator.share && navigator.canShare) {
      try {
        const probe = new File([new Uint8Array([1])], 't.png', { type: 'image/png' });
        if (navigator.canShare({ files: [probe] })) {
          shareBtn.hidden = false;
          shareBtn.addEventListener('click', () => exportCardPNG('checklist', true));
        }
      } catch (e) {}
    }

    $('pbCheckLiCaption').addEventListener('click', () => {
      const done = checks.filter(Boolean).length;
      const cap = `Before a chart or insight deck goes into a meeting, I run a 12-point pre-flight check.\n\nThe three items that save the most time:\n1. State the decision and decision-maker in one sentence before opening the data.\n2. Check whether a metric move is outside routine noise (Wheeler XmR limits, not month-on-month swings).\n3. Make sure every chart survives greyscale and colour-blind readers.\n\nAttached the 1-page checklist card (${done}/12 ticked on my current piece of work) — full free guide at philpegram.com/playbook.`;
      copyStr(cap, 'Link-free LinkedIn caption copied. Pair it with the downloaded PNG card.');
    });

    $('pbCheckPrint').addEventListener('click', () => {
      document.body.classList.add('pb-print-checklist');
      const cleanup = () => document.body.classList.remove('pb-print-checklist');
      window.addEventListener('afterprint', cleanup, { once: true });
      window.print();
      setTimeout(cleanup, 1500);
    });

    renderChecks();
    window.__pbSyncChecks = () => {
      try { localStorage.setItem(STORE_CHK, JSON.stringify(checks)); } catch (e) {}
      renderChecks();
    };
  }

  /* ---------- Hash Hydrator (#brief=... and #chart=...) ---------- */
  function hydrateFromHash() {
    const h = location.hash || '';
    if (h.startsWith('#chart=')) {
      const key = h.slice(7);
      if (CHARTS[key] && window.__pbSelectChart) {
        window.__pbSelectChart(key);
        const sec = $('chart-picker');
        if (sec) sec.scrollIntoView({ behavior: 'smooth' });
      }
      return;
    }
    if (h.startsWith('#brief=')) {
      try {
        const data = JSON.parse(b64uDecode(h.slice(7)));
        if (data && typeof data === 'object') {
          if (typeof data.a === 'string') briefState.action = data.a.slice(0, 140);
          if (typeof data.o === 'string') briefState.owner = data.o.slice(0, 60);
          if (typeof data.w === 'string') briefState.date = /^\d{4}-\d{2}-\d{2}$/.test(data.w) ? data.w : '';
          if (typeof data.t === 'string') briefState.change = data.t.slice(0, 160);
          if (data.r === 'type1' || data.r === 'type2') briefState.door = data.r;
          if (Number.isInteger(data.p) && data.p >= 0 && data.p <= 6) phiaState.idx = data.p;
          if (data.c === 'low' || data.c === 'moderate' || data.c === 'high') phiaState.ancr = data.c;
          if (typeof data.v === 'string') phiaState.revise = data.v.slice(0, 140);
          if (typeof data.k === 'string' && /^[01]{12}$/.test(data.k)) {
            checks = data.k.split('').map((ch) => ch === '1');
          }
          if (window.__pbSyncBrief) window.__pbSyncBrief();
          if (window.__pbSyncPhia) window.__pbSyncPhia();
          if (window.__pbSyncChecks) window.__pbSyncChecks();

          const banner = $('pbSharedBanner'), txt = $('pbSharedText');
          if (banner && txt) {
            const done = checks.filter(Boolean).length;
            const who = briefState.owner ? ` (${briefState.owner})` : '';
            txt.textContent = `Shared pre-flight brief loaded${who} · ${done}/12 checklist items ticked. Stored in this URL only — nothing sent to any server.`;
            banner.hidden = false;
            $('pbSharedClose').addEventListener('click', () => { banner.hidden = true; });
          }
        }
      } catch (e) {}
    }
  }

  function init() {
    initNavigation();
    initDecisionBuilder();
    initDriverTree();
    initSignalNoise();
    initPhiaBuilder();
    initChartPicker();
    initKillers();
    initGuideEye();
    initSmallMultiples();
    initColourLab();
    initLandingSection();
    initChecklist();
    hydrateFromHash();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
