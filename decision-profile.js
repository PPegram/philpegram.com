(function () {
  'use strict';

  const TIER_TIME = { 1: 30, 2: 45, 3: 60 };
  const DAILY_EPOCH_UTC = Date.UTC(2026, 11, 1); /* 1 Dec 2026 */
  const STORE_KEY = 'dp_active_v2';
  const CBM_SCORE = {
    1: { ok: 1, no: 0, label: 'Hunch', exp: 0.50 },
    2: { ok: 2, no: -2, label: 'Likely', exp: 0.75 },
    3: { ok: 3, no: -6, label: 'Certain', exp: 0.90 }
  };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uniq = (a) => Array.from(new Set(a));
  const fmt = (n) => Number(n).toLocaleString('en-GB');
  const opt = (label, ok, extra) => Object.assign({ label: String(label), ok: !!ok, lure: false }, extra || {});
  const mk = (o) => Object.assign({ stimulusHTML: '', visual: false, scored: true, tier: 2, diff: 2, construct: 'gc', explainHTML: '', playbookLink: null }, o);
  const show = (id, on) => { const el = $(id); if (el) el.hidden = !on; };
  const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

  /* ---------- Deterministic PRNG (Mulberry32) + separate local shuffle ---------- */
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    const s = String(str);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 1;
  }
  function mulberry32(a) {
    let t = a >>> 0;
    return function () {
      t = (t + 0x6D2B79F5) >>> 0;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }
  function makeRng(seedStr) {
    const next = mulberry32(hashSeed(seedStr));
    const rnd = (n) => Math.floor(next() * n);
    const pick = (a) => a[rnd(a.length)];
    const shuffle = (a) => {
      const b = a.slice();
      for (let i = b.length - 1; i > 0; i--) {
        const j = rnd(i + 1);
        const tmp = b[i]; b[i] = b[j]; b[j] = tmp;
      }
      return b;
    };
    const seen = {};
    const draw = (key, arr) => {
      if (!seen[key]) seen[key] = [];
      let pool = [];
      for (let i = 0; i < arr.length; i++) if (seen[key].indexOf(i) < 0) pool.push(i);
      if (!pool.length) { seen[key] = []; pool = arr.map((_, i) => i); }
      const idx = pool[rnd(pool.length)];
      seen[key].push(idx);
      return arr[idx];
    };
    return { rnd: rnd, pick: pick, shuffle: shuffle, draw: draw, esc: esc, fmt: fmt, opt: opt, mk: mk, uniq: uniq };
  }
  function localShuffle(a) {
    const b = a.slice();
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = b[i]; b[i] = b[j]; b[j] = tmp;
    }
    return b;
  }
  function randomSeedCode() {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let s = '';
    for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }
  function getDailyInfo() {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, '0');
    const d = String(now.getUTCDate()).padStart(2, '0');
    const seed = `${y}${m}${d}`;
    const midnight = Date.UTC(y, now.getUTCMonth(), now.getUTCDate());
    const num = Math.max(1, Math.floor((midnight - DAILY_EPOCH_UTC) / 86400000) + 1);
    return { seed: seed, num: num, label: `Daily Check #${num}` };
  }

  /* ---------- WCAG-compliant SVG helpers ---------- */
  const POS = [[30, 30], [70, 30], [70, 62], [30, 62]];
  const POSNAME = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
  function tileSVG(pos, filled, bars, size) {
    const p = POS[pos];
    const node = filled
      ? `<circle cx='${p[0]}' cy='${p[1]}' r='10' fill='#1c2240'/>`
      : `<circle cx='${p[0]}' cy='${p[1]}' r='9' fill='#fff' stroke='#1c2240' stroke-width='3'/>`;
    let b = '';
    for (let i = 0; i < bars; i++) {
      const x = 20 + i * 14;
      b += `<line x1='${x}' y1='80' x2='${x}' y2='91' stroke='#b45309' stroke-width='3.5' stroke-linecap='round'/>`;
    }
    /* Gridlines darkened to #7c8299 (3.85:1 on white, clearing WCAG 1.4.11 >= 3.0:1) */
    return `<svg width='${size}' height='${size}' viewBox='0 0 100 100' fill='none' aria-hidden='true' focusable='false'><rect x='4' y='4' width='92' height='92' rx='12' fill='#fff' stroke='#7c8299' stroke-width='1.5'/><line x1='14' y1='74' x2='86' y2='74' stroke='#7c8299' stroke-width='1.5'/><line x1='50' y1='14' x2='50' y2='70' stroke='#7c8299' stroke-width='1.2' stroke-dasharray='3 3'/><line x1='16' y1='46' x2='84' y2='46' stroke='#7c8299' stroke-width='1.2' stroke-dasharray='3 3'/>${node}${b}</svg>`;
  }
  const SHAPES = {
    triangle: { sides: 3, svg: `<polygon points='50,14 88,82 12,82' fill='#f7f4ec' stroke='#1c2240' stroke-width='2.8' stroke-linejoin='round'/>` },
    square: { sides: 4, svg: `<rect x='18' y='18' width='64' height='64' fill='#f7f4ec' stroke='#1c2240' stroke-width='2.8' stroke-linejoin='round'/>` },
    pentagon: { sides: 5, svg: `<polygon points='50,14 86,40 72,82 28,82 14,40' fill='#f7f4ec' stroke='#1c2240' stroke-width='2.8' stroke-linejoin='round'/>` },
    hexagon: { sides: 6, svg: `<polygon points='50,12 84,31 84,69 50,88 16,69 16,31' fill='#f7f4ec' stroke='#1c2240' stroke-width='2.8' stroke-linejoin='round'/>` }
  };
  const DOTS = {
    1: [[50, 54]], 2: [[40, 54], [60, 54]], 3: [[50, 44], [38, 64], [62, 64]],
    4: [[39, 44], [61, 44], [39, 64], [61, 64]], 5: [[50, 36], [38, 52], [62, 52], [42, 68], [58, 68]]
  };
  function polySVG(shape, dots, size) {
    const d = (DOTS[dots] || []).map((p) => `<circle cx='${p[0]}' cy='${p[1]}' r='4.8' fill='#4f46e5'/>`).join('');
    return `<svg width='${size}' height='${size}' viewBox='0 0 100 100' fill='none' aria-hidden='true' focusable='false'><rect x='4' y='4' width='92' height='92' rx='12' fill='#fff' stroke='#7c8299' stroke-width='1.5'/>${SHAPES[shape].svg}${d}</svg>`;
  }
  function trioSVG(items) {
    const slots = [28, 75, 122];
    const m = items.map((it, i) => {
      const cx = slots[i], f = it.f ? '#1c2240' : '#fff';
      if (it.s === 'circle') return `<circle cx='${cx}' cy='26' r='11' fill='${f}' stroke='#1c2240' stroke-width='2.5'/>`;
      if (it.s === 'square') return `<rect x='${cx - 10}' y='16' width='20' height='20' rx='2' fill='${f}' stroke='#1c2240' stroke-width='2.5'/>`;
      return `<polygon points='${cx},14 ${cx + 12},36 ${cx - 12},36' fill='${f}' stroke='#1c2240' stroke-width='2.5' stroke-linejoin='round'/>`;
    }).join('');
    return `<svg width='150' height='52' viewBox='0 0 150 52' fill='none' aria-hidden='true' focusable='false'><rect x='1' y='1' width='148' height='50' rx='10' fill='#fff' stroke='#7c8299' stroke-width='1.5'/>${m}</svg>`;
  }

  /* ---------- Core bank (exploit-free, deterministic via R) ---------- */
  function buildCoreBank(R) {
    const rnd = R.rnd, pick = R.pick, shuffle = R.shuffle, draw = R.draw;

    /* Fixed genPair: 4 words in A and 4 in B; all 4 options use completely disjoint pairs -> zero word-frequency leak */
    const PAIRS = [
      { a: ['rigorous', 'tentative', 'partial', 'abrupt'], b: ['exacting', 'decisive', 'lavish', 'gradual'], ok: 'rigorous and exacting', bad: ['tentative and decisive', 'partial and lavish', 'abrupt and gradual'], why: '"Rigorous" (thorough, strict) and "exacting" (demanding precision) are near-synonyms. The other three pairs are opposites or unrelated.' },
      { a: ['candid', 'volatile', 'meagre', 'obscure'], b: ['frank', 'serene', 'abundant', 'renowned'], ok: 'candid and frank', bad: ['volatile and serene', 'meagre and abundant', 'obscure and renowned'], why: '"Candid" and "frank" both mean direct and open. All three distractors pair opposites.' },
      { a: ['frugal', 'hostile', 'trivial', 'rigid'], b: ['thrifty', 'cordial', 'pivotal', 'supple'], ok: 'frugal and thrifty', bad: ['hostile and cordial', 'trivial and pivotal', 'rigid and supple'], why: '"Frugal" and "thrifty" both mean economical with resources. The other three pairs are opposites.' },
      { a: ['impartial', 'obsolete', 'brittle', 'scarce'], b: ['unbiased', 'modern', 'flexible', 'plentiful'], ok: 'impartial and unbiased', bad: ['obsolete and modern', 'brittle and flexible', 'scarce and plentiful'], why: '"Impartial" and "unbiased" share the same meaning. The remaining pairs are opposites.' },
      { a: ['lucid', 'tenuous', 'benign', 'sluggish'], b: ['clear', 'substantial', 'harmful', 'brisk'], ok: 'lucid and clear', bad: ['tenuous and substantial', 'benign and harmful', 'sluggish and brisk'], why: '"Lucid" means clearly expressed, matching "clear". Each other pair contrasts opposites.' },
      { a: ['meticulous', 'reluctant', 'ephemeral', 'erratic'], b: ['careful', 'eager', 'permanent', 'steady'], ok: 'meticulous and careful', bad: ['reluctant and eager', 'ephemeral and permanent', 'erratic and steady'], why: '"Meticulous" means careful about detail. The remaining three pairs are opposites.' },
      { a: ['pragmatic', 'verbose', 'covert', 'novel'], b: ['practical', 'concise', 'overt', 'stale'], ok: 'pragmatic and practical', bad: ['verbose and concise', 'covert and overt', 'novel and stale'], why: '"Pragmatic" and "practical" both describe focusing on workable results. The other pairs are opposites.' },
      { a: ['cogent', 'flippant', 'redundant', 'dormant'], b: ['persuasive', 'earnest', 'essential', 'active'], ok: 'cogent and persuasive', bad: ['flippant and earnest', 'redundant and essential', 'dormant and active'], why: '"Cogent" means clear, logical and convincing. The other three pairs are opposites.' }
    ];
    function genPair() {
      const it = draw('pair', PAIRS);
      return mk({
        battery: 'verbal', tier: 1, diff: 1, construct: 'gc', sub: 'Word meaning',
        stimulusHTML: `<div class='dp-pair'><div><small>Group A</small><b>(${shuffle(it.a).join(', ')})</b></div><div><small>Group B</small><b>(${shuffle(it.b).join(', ')})</b></div></div>`,
        prompt: 'Choose the pair, one word from each group, that are closest in meaning.',
        options: [opt(it.ok, 1)].concat(it.bad.map((l) => opt(l, 0))),
        why: it.why
      });
    }

    const ANTS = [
      { w: 'TACITURN', ok: 'Forthcoming', bad: ['Reticent', 'Methodical', 'Equivocal'], why: '"Taciturn" means reserved and uncommunicative. "Forthcoming" (willing to share information) is its opposite. "Reticent" is a near-synonym.' },
      { w: 'EXTRAVAGANT', ok: 'Economical', bad: ['Lavish', 'Austere', 'Flamboyant'], why: '"Extravagant" means spending freely; "economical" means careful with money. "Lavish" is a near-synonym.' },
      { w: 'AMBIGUOUS', ok: 'Unequivocal', bad: ['Vague', 'Nuanced', 'Tentative'], why: '"Ambiguous" means open to more than one reading; "unequivocal" means leaving no doubt.' },
      { w: 'TRANSIENT', ok: 'Permanent', bad: ['Fleeting', 'Gradual', 'Erratic'], why: '"Transient" means lasting only a short time; "permanent" is its opposite.' },
      { w: 'FORTHRIGHT', ok: 'Evasive', bad: ['Frank', 'Blunt', 'Informal'], why: '"Forthright" means direct and honest; "evasive" means avoiding a direct answer.' },
      { w: 'SCANT', ok: 'Ample', bad: ['Slight', 'Modest', 'Sparing'], why: '"Scant" means barely enough; "ample" means more than enough.' },
      { w: 'CORROBORATE', ok: 'Refute', bad: ['Confirm', 'Compile', 'Qualify'], why: '"Corroborate" means to support with evidence; "refute" means to prove wrong.' },
      { w: 'PRUDENT', ok: 'Reckless', bad: ['Cautious', 'Frugal', 'Deliberate'], why: '"Prudent" means showing care for future consequences; "reckless" is its opposite.' },
      { w: 'MITIGATE', ok: 'Aggravate', bad: ['Alleviate', 'Measure', 'Transfer'], why: '"Mitigate" means to make less severe; "aggravate" means to make worse.' },
      { w: 'COHESIVE', ok: 'Fragmented', bad: ['Unified', 'Dense', 'Consistent'], why: '"Cohesive" means forming a united whole; "fragmented" means broken into disconnected parts.' }
    ];
    function genAnt() {
      const it = draw('ant', ANTS);
      return mk({
        battery: 'verbal', tier: 1, diff: 1, construct: 'gc', sub: 'Opposites',
        prompt: `Select the word most nearly OPPOSITE in meaning to: ${it.w}`,
        options: [opt(it.ok, 1)].concat(it.bad.map((l) => opt(l, 0))),
        why: it.why
      });
    }

    const DEDS = [
      { p: 'Organisations rarely fail because they lack data; they fail because analytical output is divorced from decision ownership. Commissioning additional research when governance is unclear increases reporting volume without improving commercial outcomes.', q: 'Assuming the passage is strictly true, which conclusion necessarily follows?', ok: 'Commissioning new research under unclear governance will increase reporting output without improving commercial results.', bad: ['Increasing data volume automatically improves commercial outcomes when governance is clear.', 'Most organisations need fewer analysts and more senior commercial managers.', 'Commercial outcomes depend entirely on research commissioning budgets.'], lureIdx: 0, why: 'Only the first option restates what the passage supports. The lure reverses the condition, and the others introduce claims never made.' },
      { p: 'Every dashboard on the platform is built from the central data model. No dashboard built from the central data model uses unaudited sources.', q: 'Which conclusion must be true?', ok: 'No dashboard on the platform uses unaudited sources.', bad: ['Every audited source feeds a dashboard on the platform.', 'The central data model can only be used by dashboards.', 'Some dashboards on the platform use unaudited sources.'], lureIdx: 0, why: 'Platform dashboards all come from the central model, and none of those use unaudited sources. The other options reverse or contradict the premises.' },
      { p: 'If a test is underpowered, its result cannot be trusted. The result of the pricing test can be trusted.', q: 'Which conclusion must be true?', ok: 'The pricing test was not underpowered.', bad: ['Any test that is not underpowered can be trusted.', 'The pricing test used a sample larger than 10,000 customers.', 'The pricing test result must be rolled out immediately.'], lureIdx: 0, why: 'If being underpowered rules out trust, a trusted result cannot come from an underpowered test (modus tollens). The first distractor reverses the implication.' },
      { p: 'Team A delivers more projects than Team B. Team C delivers fewer projects than Team B. Team D delivers fewer projects than Team B but more than Team C.', q: 'Which statement must be true?', ok: 'Team A delivers more projects than Team D.', bad: ['Team D delivers more projects than Team A.', 'Team C delivers more projects than Team D.', 'Team B delivers fewer projects than Team D.'], lureIdx: -1, why: 'The strict order is A > B > D > C. Only the first option matches it.' },
      { p: 'Of the 200 customers who contacted support and answered the survey, 80 rated their experience as poor. Customers who did not contact support were not surveyed.', q: 'Which conclusion is supported by the passage?', ok: '40% of surveyed customers who contacted support rated their experience as poor.', bad: ['40% of all customers rated their experience as poor.', 'Contacting support makes customers rate their experience as poor.', 'Most customers who did not contact support had a good experience.'], lureIdx: 0, why: '80 of 200 is 40%, strictly among support contacts who responded. The other options overgeneralise, infer causation, or speak about unsurveyed customers.' },
      { p: 'No analyst who has completed the audit course has missed a compliance deadline. Priya is an analyst and has missed a compliance deadline.', q: 'Which conclusion must be true?', ok: 'Priya has not completed the audit course.', bad: ['Every analyst who has not completed the course misses deadlines.', 'Priya will complete the audit course next quarter.', 'Priya is the only analyst to have missed a deadline.'], lureIdx: 0, why: 'If completing the course rules out missing a deadline, missing one proves Priya has not completed it. The lure reverses the rule.' },
      { p: 'A model update is only promoted to production if it improves accuracy on holdout data and passes latency checks. Model v4 was promoted to production on Tuesday.', q: 'Which conclusion must be true?', ok: 'Model v4 both improved holdout accuracy and passed latency checks.', bad: ['Any model that improves holdout accuracy is promoted to production.', 'Model v4 runs faster than every previous version.', 'Models that fail latency checks never improve holdout accuracy.'], lureIdx: 0, why: '"Only if" states necessary conditions for promotion. Since v4 was promoted, both conditions must have been met.' }
    ];
    function genDed() {
      const it = draw('ded', DEDS);
      return mk({
        battery: 'verbal', tier: 3, diff: 3, construct: 'gc', sub: 'Deductive reasoning',
        stimulusHTML: `<div class='dp-passage'><small>Passage</small><p>${esc(it.p)}</p></div>`,
        prompt: it.q,
        options: [opt(it.ok, 1)].concat(it.bad.map((l, i) => opt(l, 0, { lure: i === it.lureIdx }))),
        why: it.why,
        playbookLink: { label: 'Data Playbook 1.5: Precision in commercial claims', href: '/playbook' }
      });
    }

    function numOpts(ok, cands, f, lureVal) {
      f = f || fmt;
      const w = uniq(cands.filter((n) => Number.isFinite(n) && Number.isInteger(n) && n > 0 && n !== ok));
      for (let d = 1; w.length < 3; d++) { const c = ok + 10 * d; if (!w.includes(c)) w.push(c); }
      return [opt(f(ok), 1)].concat(w.slice(0, 3).map((n) => opt(f(n), 0, { lure: lureVal !== undefined && n === lureVal })));
    }

    function genSeq() {
      const kind = rnd(3);
      let t = [], next, cands, why;
      if (kind === 0) {
        const k = pick([1, 2, 3, -1]);
        t = [2 + rnd(8)];
        for (let i = 0; i < 4; i++) t.push(2 * t[i] + k);
        next = 2 * t[4] + k;
        cands = [t[4] + (t[4] - t[3]), 2 * t[4], next + 10, Math.max(1, next - 10)];
        why = `Each term is double the one before ${k > 0 ? 'plus ' + k : 'minus ' + (-k)}, so the next is 2 × ${t[4]} ${k > 0 ? '+' : '−'} ${Math.abs(k)} = ${next}.`;
      } else if (kind === 1) {
        const s = 1 + rnd(8), d0 = 2 + rnd(4), e = 1 + rnd(3);
        t = [s];
        for (let i = 0; i < 4; i++) t.push(t[i] + d0 + i * e);
        const nd = d0 + 4 * e;
        next = t[4] + nd;
        cands = [t[4] + nd - e, t[4] + nd + e, next + 10, Math.max(1, next - 10)];
        why = `The gaps grow by ${e} each step (${[0, 1, 2, 3].map((i) => d0 + i * e).join(', ')}), so the next gap is ${nd} and the next term is ${t[4]} + ${nd} = ${next}.`;
      } else {
        const s = 4 + rnd(6), k = 1 + rnd(3);
        const t1 = 2 * s, t2 = t1 - k, t3 = 2 * t2, t4 = t3 - k;
        t = [s, t1, t2, t3, t4];
        next = 2 * t4;
        cands = [t4 - k, 2 * t4 - k, 2 * t4 + k, next + 10];
        why = `The rule alternates: double, then subtract ${k}. The last step subtracted ${k}, so the next step doubles: 2 × ${t4} = ${next}.`;
      }
      return mk({
        battery: 'numerical', tier: 2, diff: 2, construct: 'gq', sub: 'Number sequence',
        stimulusHTML: `<div class='dp-seq' role='img' aria-label='Sequence: ${t.join(', ')}, then a question mark'>${t.map((n) => `<span>${n}</span>`).join('')}<span class='dp-qm'>?</span></div>`,
        prompt: 'Find the next number in the sequence.',
        options: numOpts(next, cands),
        why: why
      });
    }

    /* Fixed genTable: ZERO repeated £diff across options! Four distinct amounts and balanced channel labels */
    function genTable() {
      let S1, S2, c1, c2, a1, a2, o1, o2, R1, R2;
      do {
        S1 = pick([6000, 8000, 10000, 12000, 14000, 16000]); S2 = pick([6000, 8000, 10000, 12000, 14000, 16000]);
        c1 = pick([2.5, 3, 3.5, 4, 4.5, 5]); c2 = pick([2.5, 3, 3.5, 4, 4.5, 5]);
        a1 = pick([30, 35, 40, 45, 50, 55, 60]); a2 = pick([30, 35, 40, 45, 50, 55, 60]);
        o1 = Math.round(S1 * c1 / 100); o2 = Math.round(S2 * c2 / 100);
        R1 = o1 * a1; R2 = o2 * a2;
      } while (Math.abs(R1 - R2) < 800);
      const diff = Math.abs(R1 - R2), win = R1 > R2 ? 'Alpha' : 'Beta', lose = R1 > R2 ? 'Beta' : 'Alpha';
      const step = Math.max(200, Math.round(diff * 0.25 / 100) * 100);
      const d1 = diff + step;
      const d2 = Math.max(200, diff - step);
      const d3 = diff + 2 * step;
      return mk({
        battery: 'numerical', tier: 3, diff: 3, construct: 'gq', sub: 'Commercial data table',
        stimulusHTML: `<div class='dp-tablewrap'><table class='dp-table'><thead><tr><th>Channel</th><th>Sessions</th><th>Conversion</th><th>Average order</th></tr></thead><tbody><tr><td>Alpha</td><td>${fmt(S1)}</td><td>${c1}%</td><td>£${a1}</td></tr><tr><td>Beta</td><td>${fmt(S2)}</td><td>${c2}%</td><td>£${a2}</td></tr></tbody></table></div>`,
        prompt: 'What is the difference in total revenue between the two channels?',
        options: [
          opt(`£${fmt(diff)} more for Channel ${win}`, 1),
          opt(`£${fmt(d1)} more for Channel ${lose}`, 0),
          opt(`£${fmt(d2)} more for Channel ${win}`, 0),
          opt(`£${fmt(d3)} more for Channel ${lose}`, 0)
        ],
        why: `Alpha: ${fmt(S1)} × ${c1}% = ${fmt(o1)} orders × £${a1} = £${fmt(R1)}. Beta: ${fmt(S2)} × ${c2}% = ${fmt(o2)} orders × £${a2} = £${fmt(R2)}. Channel ${win} generates £${fmt(diff)} more.`
      });
    }

    /* Fixed genDelta: randomised rank position among distractors so answer is NOT always second-smallest */
    function genDelta() {
      const S = pick([20000, 40000, 50000, 80000]), a = pick([4, 4.5, 5, 5.5, 6]), d = pick([0.5, 1]);
      const ok = Math.round(S * d / 100), b = a - d;
      const rankTarget = rnd(4); /* 0=smallest, 1=2nd, 2=3rd, 3=largest */
      let cands;
      if (rankTarget === 0) cands = [Math.round(ok * 1.5), ok * 2, ok * 4];
      else if (rankTarget === 1) cands = [Math.round(ok / 2), ok * 2, Math.round(ok * 2.5)];
      else if (rankTarget === 2) cands = [Math.round(ok / 4), Math.round(ok / 2), ok * 2];
      else cands = [Math.round(ok / 5), Math.round(ok / 2), Math.round(ok * 0.75)];
      return mk({
        battery: 'numerical', tier: 1, diff: 1, construct: 'gq', sub: 'Percentage change',
        prompt: `Conversion falls from ${a}% to ${b}% on ${fmt(S)} sessions. How many fewer orders is that?`,
        options: numOpts(ok, cands),
        why: `The drop is ${d} percentage points. ${d}% of ${fmt(S)} sessions equals ${fmt(ok)} fewer orders.`
      });
    }

    function genRate() {
      const n1 = pick([2, 3, 4, 5]), m1 = pick([10, 12, 15, 20]), r = pick([5000, 8000, 10000, 12000]);
      let n2, m2;
      do { n2 = pick([2, 3, 4, 5, 6, 8]); m2 = pick([10, 12, 15, 20, 30]); } while (n2 === n1 || m2 === m1);
      const e1 = n1 * m1 * r, ok = n2 * m2 * r;
      return mk({
        battery: 'numerical', tier: 2, diff: 2, construct: 'gq', sub: 'Rate problem',
        prompt: `A pipeline processes ${fmt(e1)} events in ${m1} minutes using ${n1} worker nodes. At the same rate per node, how many events will ${n2} nodes process in ${m2} minutes?`,
        options: numOpts(ok, [n2 * m1 * r, n1 * m2 * r, ok + r * 10, Math.max(r, ok - r * 10)]),
        why: `${fmt(e1)} ÷ ${n1} nodes ÷ ${m1} minutes = ${fmt(r)} events per node per minute. Then ${n2} × ${m2} × ${fmt(r)} = ${fmt(ok)}.`
      });
    }

    function genPercent() {
      const p = pick([10, 20, 25, 30, 40]), net = p * p / 100;
      return mk({
        battery: 'numerical', tier: 1, diff: 1, construct: 'gq', sub: 'Compound change',
        prompt: `Revenue rises ${p}% in one quarter, then falls ${p}% the next. Compared with the start, revenue is now:`,
        options: [opt(`${net}% lower`, 1), opt('Unchanged', 0, { lure: true }), opt(`${p}% lower`, 0), opt(`${net}% higher`, 0)],
        why: `A ${p}% rise multiplies revenue by ${(1 + p / 100).toFixed(2)}, and a ${p}% fall multiplies by ${(1 - p / 100).toFixed(2)}. Together that gives ${(1 - net / 100).toFixed(4).replace(/0+$/, '')}, which is ${net}% lower.`
      });
    }

    /* Fixed genSeries: strict 2x2 symmetric distractor pairing -> blind modal voting drops from 100% to 25% pure chance! */
    function genSeries() {
      const pos0 = rnd(4), dir = pick([1, -1]), f0 = pick([true, false]), alt = pick([true, false]), up = pick([true, false]);
      const step = (i) => ({ pos: ((pos0 + dir * i) % 4 + 4) % 4, f: alt ? (i % 2 === 0 ? f0 : !f0) : f0, bars: up ? 1 + i : 5 - i });
      const s = [0, 1, 2, 3].map(step), ans = step(4);
      const altPos = (ans.pos + pick([1, 2, 3])) % 4;
      const altFill = !ans.f;
      const altBars = ans.bars === 5 ? 4 : ans.bars === 1 ? 2 : (up ? ans.bars - 1 : ans.bars + 1);
      const lab = (x) => `${POSNAME[x.pos][0].toUpperCase()}${POSNAME[x.pos].slice(1)}, ${x.f ? 'filled' : 'hollow'}, ${x.bars} ${x.bars === 1 ? 'bar' : 'bars'}`;
      /* Balanced 2-and-2 attribute counts across all 4 options:
         pos: ans.pos (2), altPos (2)
         fill: ans.f (2), altFill (2)
         bars: ans.bars (2), altBars (2) */
      const opts = [
        { pos: ans.pos, f: ans.f, bars: ans.bars, ok: 1 },
        { pos: ans.pos, f: altFill, bars: altBars, ok: 0 },
        { pos: altPos, f: ans.f, bars: altBars, ok: 0 },
        { pos: altPos, f: altFill, bars: ans.bars, ok: 0 }
      ];
      return mk({
        battery: 'abstract', tier: 2, diff: 2, construct: 'gf', sub: 'Visual series', visual: true,
        stimulusHTML: `<div class='dp-series'>${s.map((x, i) => `<div>${tileSVG(x.pos, x.f, x.bars, 76)}<small>Step ${i + 1}</small></div>`).join('')}<div><div class='dp-blank'>?</div><small>Step 5</small></div></div>`,
        prompt: 'Which figure completes Step 5?',
        options: opts.map((x) => opt(lab(x), x.ok, { svg: tileSVG(x.pos, x.f, x.bars, 84) })),
        why: `Three rules run together. The circle moves a quarter-turn ${dir > 0 ? 'clockwise' : 'anticlockwise'} each step. Its fill ${alt ? 'alternates between filled and hollow' : 'stays constant'}. The bars ${up ? 'increase' : 'decrease'} by one each step. Step 5 is therefore: ${lab(ans).toLowerCase()}.`
      });
    }

    function oddOK(tiles, odd) {
      for (let a = -1; a <= 2; a++) for (let b = -5; b <= 6; b++) {
        const fit = tiles.map((t, i) => (t.dots === a * t.sides + b ? i : -1)).filter((i) => i >= 0);
        if (fit.length === 4) return false;
        if (fit.length === 3 && fit.indexOf(odd) !== -1) return false;
      }
      return true;
    }
    function genOdd() {
      for (;;) {
        const k = pick([1, 2]), names = shuffle(Object.keys(SHAPES));
        const tiles = names.map((n) => ({ shape: n, sides: SHAPES[n].sides, dots: SHAPES[n].sides - k }));
        const odd = rnd(4), t = tiles[odd];
        const wrong = pick([1, 2, 3, 4, 5].filter((x) => x !== t.dots && (t.shape !== 'triangle' || x <= 4)));
        const shown = tiles.map((x, i) => (i === odd ? { shape: x.shape, sides: x.sides, dots: wrong } : x));
        if (!oddOK(shown, odd)) continue;
        const lab = (x) => `${x.shape[0].toUpperCase()}${x.shape.slice(1)} with ${x.dots} ${x.dots === 1 ? 'dot' : 'dots'}`;
        return mk({
          battery: 'abstract', tier: 2, diff: 2, construct: 'gf', sub: 'Odd one out', visual: true,
          prompt: 'Three of these tiles follow the same rule linking the shape to its dots. Which is the odd one out?',
          options: shown.map((x, i) => opt(lab(x), i === odd, { svg: polySVG(x.shape, x.dots, 92) })),
          why: `Three tiles follow dots = sides − ${k}. The ${t.shape} has ${t.sides} sides, so it should have ${t.dots} ${t.dots === 1 ? 'dot' : 'dots'}, not ${wrong}.`
        });
      }
    }

    /* Fixed genFlow: includes position-specific gate (flipFirst) and ensures gates do NOT commute so order genuinely matters */
    const GATES = {
      invert: { say: 'inverts the fill of every shape (filled becomes hollow, hollow becomes filled)', fn: (a) => a.map((x) => ({ s: x.s, f: !x.f })) },
      flipFirst: { say: 'inverts the fill of the first shape only', fn: (a) => [{ s: a[0].s, f: !a[0].f }, a[1], a[2]] },
      swap: { say: 'swaps the first and third shapes', fn: (a) => [a[2], a[1], a[0]] },
      shift: { say: 'moves the first shape to the end', fn: (a) => [a[1], a[2], a[0]] }
    };
    const words = (a) => a.map((x) => `${x.f ? 'filled' : 'hollow'} ${x.s}`).join(', ');
    const ser = (a) => a.map((x) => x.s + x.f).join('|');
    function genFlow() {
      const keys = Object.keys(GATES);
      let input, g, s1, out, rev;
      for (let guard = 0; guard < 100; guard++) {
        input = shuffle(['circle', 'square', 'triangle']).map((s) => ({ s: s, f: rnd(2) === 0 }));
        g = shuffle(keys).slice(0, 2);
        s1 = GATES[g[0]].fn(input);
        out = GATES[g[1]].fn(s1);
        rev = GATES[g[0]].fn(GATES[g[1]].fn(input));
        if (ser(out) !== ser(rev) && ser(out) !== ser(input)) break;
      }
      const pool = [rev, s1, GATES[g[1]].fn(input), input];
      let wrong = [], seen = [ser(out)];
      pool.forEach((p) => { if (seen.indexOf(ser(p)) === -1) { seen.push(ser(p)); wrong.push(p); } });
      while (wrong.length < 3) {
        const r = shuffle(input).map((x) => ({ s: x.s, f: rnd(2) === 0 }));
        if (seen.indexOf(ser(r)) === -1) { seen.push(ser(r)); wrong.push(r); }
      }
      wrong = wrong.slice(0, 3);
      const mkOpt = (a, ok, isLure) => opt(words(a), ok, { svg: trioSVG(a), lure: !!isLure });
      return mk({
        battery: 'abstract', tier: 2, diff: 2, construct: 'gf', sub: 'Operator flow', visual: true,
        stimulusHTML: `<div class='dp-flow'><div class='dp-flow-in'><small>Input</small>${trioSVG(input)}</div><div class='dp-rules'><p><b>Gate Alpha</b> ${GATES[g[0]].say}.</p><p><b>Gate Beta</b> ${GATES[g[1]].say}.</p></div></div>`,
        prompt: 'Which output results after the input passes through Gate Alpha, then Gate Beta?',
        options: [mkOpt(out, 1, false)].concat(wrong.map((a, idx) => mkOpt(a, 0, idx === 0 && ser(a) === ser(rev)))),
        why: `Order matters here. Input: ${words(input)}. After Gate Alpha: ${words(s1)}. After Gate Beta: ${words(out)}.`
      });
    }

    return {
      verbal: [genPair, genAnt, genDed],
      numerical: [genSeq, genTable, genDelta, genRate, genPercent],
      abstract: [genSeries, genOdd, genFlow]
    };
  }

  /* ---------- 12 Commercial Decision Scenarios (6 Type 1 One-Way Doors + 6 Type 2 Two-Way Doors) ---------- */
  /* Each option: [text (15-21 words, matched executive polish), e (0|1), g (0|1), shortQuote] */
  const SCEN = [
    /* TYPE 1: IRREVERSIBLE / ONE-WAY DOORS */
    {
      id: 't1_launch', rev: 'type1', label: 'Product launch risk',
      t: 'A flagship product launch is 48 hours away. Telemetry shows a 4% checkout drop-off in a secondary browser, and user testing suggests customers misread a pricing tier. Fixing either delays the launch by a week.',
      o: [
        ['Pause the launch to isolate both root causes, validate the fixes, and obtain formal release sign-off first.', 1, 1, 'paused the launch to validate both fixes before release'],
        ['Launch on schedule while gating the affected browser behind a feature flag so you can test live fixes.', 1, 0, 'launched on schedule behind a feature flag to test fixes live'],
        ['Patch the pricing copy tonight, launch on time, and resolve the browser bug in the first post-launch sprint.', 0, 0, 'patched the copy and launched on time to fix bugs post-launch'],
        ['Launch on time once product and commercial directors sign a written risk acceptance with a revenue trigger.', 0, 1, 'launched on time after securing a signed risk acceptance']
      ]
    },
    {
      id: 't1_pricing', rev: 'type1', label: 'Annual pricing shift',
      t: 'A permanent annual tariff increase goes live on Monday and cannot easily be rolled back once customer notices send. Early data from 600 accounts favours it, yet the sample excludes your largest customer tier.',
      o: [
        ['Hold the tariff change until a representative test covering the largest tier finishes and clears commercial review.', 1, 1, 'held the tariff change for a representative test and review'],
        ['Roll out to tested tiers now, keep the largest tier as a live holdout, and decide after two weeks.', 1, 0, 'rolled out to tested tiers while holding back the largest tier'],
        ['Publish the new tariff across all tiers on Monday, monitor churn daily, and offer targeted retention credits if needed.', 0, 0, 'published the tariff everywhere and planned to manage churn in flight'],
        ['Proceed on Monday once the commercial director signs off the untested-tier risk and owns the churn variance.', 0, 1, 'proceeded on Monday with formal director sign-off on the gap']
      ]
    },
    {
      id: 't1_vendor', rev: 'type1', label: 'Three-year platform contract',
      t: 'Procurement can lock a 22% discount on a three-year analytics platform contract if you sign by Friday. Your team has only run a two-day sandbox demo and has not stress-tested migration costs.',
      o: [
        ['Pass on the Friday discount until engineering completes a full migration audit and security signs off the architecture.', 1, 1, 'passed on the deadline to finish a full migration and security audit'],
        ['Ask for a 14-day extension to run one real production pipeline through the platform before committing your budget.', 1, 0, 'pushed for a 14-day live pipeline proof before signing'],
        ['Sign by Friday to bank the 22% saving, and task engineering with solving migration snags during Q1 onboarding.', 0, 0, 'signed by Friday to capture the discount and handle migration later'],
        ['Sign by Friday once finance and IT sign a joint risk memo documenting the unverified migration cost.', 0, 1, 'signed by Friday with a formal finance and IT risk memo']
      ]
    },
    {
      id: 't1_reorg', rev: 'type1', label: 'Executive budget challenge',
      t: 'In a quarterly board review, a senior director cites a strong headline conversion rate to lock £1.2m into an annual media contract. Your cohort analysis shows the lift came from seasonal repeat buyers.',
      o: [
        ['Present the cohort split in the room and recommend freezing the contract until true incrementality is verified.', 1, 1, 'raised the cohort split in the room and advised freezing the spend'],
        ['Propose committing 20% as a geo-holdout experiment first so live incremental data settles the contract within a month.', 1, 0, 'proposed a 20% geo-holdout test before locking the full year'],
        ['Back the media buy while seasonal demand is peaking, and set automated pacing rules to reallocate weak weeks.', 0, 0, 'backed the buy while demand was warm with automated pacing'],
        ['Flag the attribution flaw privately after the board, and agree a formal reporting standard with the director.', 0, 1, 'flagged the flaw privately and agreed a formal attribution standard']
      ]
    },
    {
      id: 't1_sunset', rev: 'type1', label: 'Retiring a legacy metric',
      t: 'Your team discovered a tracking error inflating a flagship KPI reported to investors for two years. Correcting it drops the headline figure by 9% right before the annual trading update.',
      o: [
        ['Audit the full two-year series, restate the historical baseline transparently, and route the correction through audit governance.', 1, 1, 'audited the full series and restated the baseline through governance'],
        ['Publish the corrected method alongside the old figure in parallel this quarter so stakeholders see the exact bridge.', 1, 0, 'ran corrected and legacy figures in parallel to show the bridge'],
        ['Switch cleanly to the corrected definition from this quarter onward and add a brief footnote to keep momentum.', 0, 0, 'switched cleanly to the new definition with a brief footnote'],
        ['Escalate immediately to the CFO and investor relations so the named disclosure owners decide the timing and wording.', 0, 1, 'escalated immediately to named disclosure owners for the call']
      ]
    },
    {
      id: 't1_ai', rev: 'type1', label: 'Automated customer decisions',
      t: 'Operations wants to replace manual credit-review queues with an AI scoring model next week. Backtesting looks promising, but your analysts have not checked error rates across older or rural customer segments.',
      o: [
        ['Block full deployment until fairness testing across every segment is documented and signed off by risk compliance.', 1, 1, 'blocked deployment until segment fairness cleared risk compliance'],
        ['Run the model in shadow mode on live cases for two weeks to measure real-world errors before switching decisions.', 1, 0, 'ran the model in shadow mode for two weeks before switching'],
        ['Turn on automation for low-value cases straight away and expand thresholds each week as complaint rates stay low.', 0, 0, 'switched on low-value automation now and planned to tune thresholds live'],
        ['Approve launch once operations accepts written accountability for complaint spikes and agrees an instant manual rollback.', 0, 1, 'approved launch with written operational accountability and rollback']
      ]
    },

    /* TYPE 2: REVERSIBLE / TWO-WAY DOORS */
    {
      id: 't2_churn', rev: 'type2', label: 'Next-day churn brief',
      t: 'A senior leader asks for a one-page read by tomorrow on why weekly churn ticked up. Your first pass points to three plausible drivers, none yet proven, and the team can adjust campaign messaging easily.',
      o: [
        ['State that the driver is not yet proven and propose a formal two-week diagnostic plan with agreed milestones.', 1, 1, 'held off naming a cause and proposed a formal diagnostic plan'],
        ['Share all three hypotheses with explicit confidence ratings and suggest cheap messaging tests teams can start tomorrow.', 1, 0, 'shared three rated hypotheses with cheap immediate tests'],
        ['Back the most plausible driver, recommend updating the retention message today, and refine it as fresh data arrives.', 0, 0, 'backed the leading driver now and planned to refine in flight'],
        ['Submit your best-supported view and route the proposed message tweak through the weekly churn steering group.', 0, 1, 'routed the best-supported recommendation through the steering group']
      ]
    },
    {
      id: 't2_triage', rev: 'type2', label: 'Monday sprint triage',
      t: 'Your analytics team receives three competing briefs on Monday morning: a routine retention forecast, a churn root-cause check, and an internal self-serve dashboard. Priorities can be rebalanced next week.',
      o: [
        ['Run a structured intake review scored by commercial value and have sponsors formally trade off scope before starting.', 1, 1, 'ran a formal value-scored intake review with sponsors first'],
        ['Put senior capacity on the churn root cause first because verifying the driver sharpens both the forecast and dashboard.', 1, 0, 'prioritised verifying the churn driver first to inform the rest'],
        ['Ship lean 80/20 versions of the forecast and churn read within 48 hours to unlock immediate action this week.', 0, 0, 'shipped 80/20 outputs within 48 hours to keep teams moving'],
        ['Agree delivery dates and a named sponsor for each brief, then publish a weekly status tracker against commitments.', 0, 1, 'agreed named owners, dates and a weekly tracking cadence']
      ]
    },
    {
      id: 't2_tool', rev: 'type2', label: 'New analyst workflow tool',
      t: 'Two analysts want to try a new open-source forecasting package on an internal non-sensitive project. It could halve turnaround time, though it is not yet on the approved software list.',
      o: [
        ['Complete a formal review of accuracy, security and maintenance cost before anyone installs or runs the package.', 1, 1, 'required a formal security and accuracy review before any trial'],
        ['Let them benchmark it on non-sensitive historical data for two weeks and compare accuracy against your current method.', 1, 0, 'ran a two-week non-sensitive benchmark against current methods'],
        ['Approve a two-week live trial on internal work now and revert immediately if outputs diverge from expectations.', 0, 0, 'approved a live two-week trial with an easy revert path'],
        ['Approve the trial straight away once the standard IT exception form is logged under a named team owner.', 0, 1, 'approved the trial once logged under a formal exception owner']
      ]
    },
    {
      id: 't2_copy', rev: 'type2', label: 'Landing-page headline test',
      t: 'Marketing wants to swap a webpage headline before a Friday newsletter send. Historical traffic is modest, so a fully powered A/B test would take five weeks, while reverting the copy takes two minutes.',
      o: [
        ['Keep the current headline and wait to run a formally sized experiment with sign-off from brand and UX.', 1, 1, 'kept the current headline to run a formally sized test'],
        ['Run a 50/50 split on Friday\'s newsletter traffic to gather directional signal while keeping the change contained.', 1, 0, 'ran a contained 50/50 split on Friday\'s traffic for signal'],
        ['Ship the clearer headline before Friday, watch click-through over the weekend, and switch back if it underperforms.', 0, 0, 'shipped the headline now with a quick weekend check-and-revert'],
        ['Approve the swap once the campaign owner signs off the copy and records the change in the release log.', 0, 1, 'approved the swap once the owner signed off and logged it']
      ]
    },
    {
      id: 't2_dash', rev: 'type2', label: 'Self-serve dashboard request',
      t: 'Regional managers ask for five extra filters on an internal weekly dashboard. Adding them takes an afternoon and is easy to hide later, though you suspect two filters will never be clicked.',
      o: [
        ['Audit how managers actually make weekly calls first and require a formal metric specification before adding filters.', 1, 1, 'audited weekly decision usage before approving any new filters'],
        ['Add the top two requested filters as a prototype, log click usage for a fortnight, and prune unused controls.', 1, 0, 'prototyped two filters and measured actual click usage'],
        ['Ship all five filters this afternoon so regional leads stay unblocked, then tidy the layout next quarter.', 0, 0, 'shipped all five filters today to unblock regional managers'],
        ['Add the filters once the regional head signs off ownership for keeping the underlying definitions consistent.', 0, 1, 'added the filters once the regional head owned the definitions']
      ]
    },
    {
      id: 't2_survey', rev: 'type2', label: 'Pulse survey timing',
      t: 'Product wants to add a two-question in-app pulse survey after onboarding to catch early friction. It can be toggled off within seconds, though UX worries it might nudge completion down slightly.',
      o: [
        ['Hold the survey until UX completes usability testing and research governance signs off the sampling frame.', 1, 1, 'held the survey for UX testing and research governance sign-off'],
        ['Show the survey to a random 10% slice for seven days and check both onboarding completion and response quality.', 1, 0, 'tested the survey on a random 10% slice to watch completion'],
        ['Switch it on for new sign-ups today, inspect the first 200 responses by Friday, and switch it off if drop-off rises.', 0, 0, 'switched it on today with a quick Friday check and kill switch'],
        ['Enable it once product and UX agree a written drop-off threshold and assign a named owner to monitor it.', 0, 1, 'enabled it with a written threshold and named monitoring owner']
      ]
    }
  ];

  const optTag = (e, g) => `${e ? 'Evidence-first' : 'Speed-first'} · ${g ? 'Governance-led' : 'Autonomy-led'}`;

  /* ---------- Archetypes & Decision Hygiene (Kahneman/Sibony/Sunstein + GDMS) ---------- */
  const ARCH = {
    architect: {
      name: 'The Bayesian Architect', quad: 'Evidence-first · Governance-led',
      lean: 'Across these six dilemmas, you leaned toward checking first and making decisions traceable.',
      tag: 'You verify before committing, and you build controls that make decisions repeatable.',
      how: 'You ask what must be true for a call to hold up, then verify it. Named owners, recorded rationales, and agreed thresholds matter to you because good judgement should survive personnel changes.',
      up: 'Your calls withstand executive scrutiny, and your team learns from clean audit trails rather than folklore.',
      down: 'The hidden cost of delay. On reversible two-way doors, waiting for airtight certainty can cost more than testing and adjusting.',
      hygiene: 'Decision-hygiene habit: before your next big call, write down the minimum evidence threshold AND a hard decision date. If data is still incomplete on that date, decide on what you have and log the assumption.'
    },
    experimenter: {
      name: 'The Field Experimenter', quad: 'Evidence-first · Autonomy-led',
      lean: 'Across these six dilemmas, you leaned toward running small live tests without waiting for committee sign-off.',
      tag: 'You would rather run a contained test than win a boardroom debate.',
      how: 'You treat executive disagreements as testable hypotheses. You look for the smallest holdout, shadow mode, or 10% slice that settles an argument with data in days rather than weeks.',
      up: 'You replace opinion battles with fast empirical feedback, keeping both rigour and momentum high.',
      down: 'Tests without pre-agreed decision ownership drift. If nobody commits in advance to act on a negative read, experiments become theatre.',
      hygiene: 'Decision-hygiene habit: write three lines before launching your next test: who owns the final call, what number means go, and what number means stop.'
    },
    operator: {
      name: 'The Fast Operator', quad: 'Speed-first · Autonomy-led',
      lean: 'Across these six dilemmas, you leaned toward acting on your best read and adjusting in flight.',
      tag: 'You move on the best signal on the table, keep momentum, and correct quickly.',
      how: 'You treat delay itself as an active commercial bet, usually an expensive one. You prefer shipping an 80/20 answer and watching live customer behaviour over polishing a slide deck.',
      up: 'You break deadlocks when others stall, and teams rely on you to get things off the whiteboard.',
      down: 'Speed hides unstated assumptions. Without pre-written reversal triggers, sunk-cost bias quietly turns quick bets into permanent mistakes.',
      hygiene: 'Decision-hygiene habit: run a five-minute pre-mortem on irreversible bets and attach a one-line kill trigger ("we undo this if X happens by Friday").'
    },
    steward: {
      name: 'The Accountable Steward', quad: 'Speed-first · Governance-led',
      lean: 'Across these six dilemmas, you leaned toward moving promptly once a named owner accepts the risk.',
      tag: 'You keep pace high while ensuring accountability is explicit and written down.',
      how: 'You treat a decision as a commitment someone must own. Once the right commercial or operational leader accepts the risk in writing, you stop debating and execute.',
      up: 'Decisions move on time and remain traceable six months later, preventing blame-shifting when conditions change.',
      down: 'A signature can stand in for evidence. Sign-off clarifies who is accountable, not whether the underlying assumption holds.',
      hygiene: 'Decision-hygiene habit: whenever you collect a risk sign-off, add one mandatory sentence stating what evidence the signatory actually reviewed.'
    },
    balanced: {
      name: 'The Situational Balancer', quad: 'Balanced · Context-adaptive',
      lean: 'Across these six dilemmas, you split evenly on at least one axis rather than sticking to a single default.',
      tag: 'You refuse a one-size-fits-all playbook and shift your standard to fit the stakes.',
      how: 'Rather than defaulting automatically to speed or verification, you weigh whether a call is reversible, how noisy the evidence is, and who carries the downside.',
      up: 'Situational range is a genuine strength when it tracks decision reversibility rather than who happens to be loudest in the room.',
      down: 'Without explicit criteria, flexibility can look inconsistent to your team, leaving colleagues unsure what standard you expect.',
      hygiene: 'Decision-hygiene habit: state out loud at the start of a meeting whether a call is a one-way door (slow, governed) or a two-way door (fast, reversible) so your team knows which mode applies.'
    }
  };

  function classifyStyle(e, g) {
    if (e === 3 || g === 3) {
      const eTxt = e >= 4 ? 'Evidence-first' : e <= 2 ? 'Speed-first' : 'Evidence/Speed balanced';
      const gTxt = g >= 4 ? 'Governance-led' : g <= 2 ? 'Autonomy-led' : 'Governance/Autonomy balanced';
      return { key: 'balanced', quad: `${eTxt} · ${gTxt}` };
    }
    const key = e >= 4 ? (g >= 4 ? 'architect' : 'experimenter') : (g >= 4 ? 'steward' : 'operator');
    return { key: key, quad: ARCH[key].quad };
  }

  const BAT = { verbal: 'Verbal', numerical: 'Numerical', abstract: 'Abstract', style: 'Decision style' };
  const CONSTRUCT_LABEL = { gc: 'Verbal logic', gq: 'Numerical', gf: 'Abstract pattern', crt: 'Cognitive reflection', bayes: 'Base-rate reasoning', causal: 'Commercial data trap' };
  const TIPS = {
    verbal: 'Verbal: restate the passage in plain terms before reading options, and watch for statements that sound sensible in real life but do not follow logically.',
    numerical: 'Numerical: check the denominator and base rate first, write down the unit you need, and sanity-check the scale before picking.',
    abstract: 'Abstract: isolate one rule at a time (position, fill, count, or gate order) and eliminate options sequentially rather than eyeballing the whole tile.'
  };

  /* ---------- Question Set Builders (Daily/Fresh balanced 420s vs Adaptive MST 1-3) ---------- */
  function getAllGenerators(R) {
    const core = buildCoreBank(R);
    const extra = (window.DPBankExtra && typeof window.DPBankExtra.build === 'function')
      ? window.DPBankExtra.build(R)
      : { verbal: [], numerical: [], abstract: [] };
    return {
      verbal: core.verbal.concat(extra.verbal || []),
      numerical: core.numerical.concat(extra.numerical || []),
      abstract: core.abstract.concat(extra.abstract || [])
    };
  }

  function generatePoolByTier(gens, R) {
    /* Generate one instance from each generator function so we know its tier deterministically */
    const items = gens.map((fn) => fn());
    return {
      1: R.shuffle(items.filter((q) => q.tier === 1)),
      2: R.shuffle(items.filter((q) => q.tier === 2)),
      3: R.shuffle(items.filter((q) => q.tier === 3))
    };
  }

  function pickQuota(byTier, quotas) {
    const out = [];
    const used = [];
    quotas.forEach((t) => {
      let q = byTier[t].shift();
      if (!q) q = byTier[2].shift() || byTier[3].shift() || byTier[1].shift();
      if (q) { out.push(q); used.push(q); }
    });
    return out;
  }

  function buildScenarios(R) {
    const t1 = R.shuffle(SCEN.filter((s) => s.rev === 'type1')).slice(0, 3);
    const t2 = R.shuffle(SCEN.filter((s) => s.rev === 'type2')).slice(0, 3);
    const ordered = [t1[0], t2[0], t1[1], t2[1], t1[2], t2[2]];
    return ordered.map((sc, idx) => mk({
      battery: 'style', sub: sc.label, scored: false, tier: 0, rev: sc.rev, scenId: sc.id,
      stimulusHTML: `<div class='dp-passage'><small>Scenario ${idx + 1} of 6</small><p>${esc(sc.t)}</p></div>`,
      prompt: 'Which response is closest to what you would actually do?',
      options: sc.o.map((o) => opt(o[0], 0, { e: o[1], g: o[2], short: o[3], tag: optTag(o[1], o[2]) })),
      why: `This was a ${sc.rev === 'type1' ? 'Type 1 (irreversible, one-way door)' : 'Type 2 (reversible, two-way door)'} decision. Each option maps to one quadrant without a single "correct" answer.`
    }));
  }

  function shuffleOptionsLocally(qs) {
    qs.forEach((q) => { if (!q.keepOrder) q.options = localShuffle(q.options); });
    return qs;
  }

  function buildStandardSet(seedStr) {
    const R = makeRng(seedStr);
    const all = getAllGenerators(R);
    const vPool = generatePoolByTier(all.verbal, R);
    const nPool = generatePoolByTier(all.numerical, R);
    const aPool = generatePoolByTier(all.abstract, R);
    /* Exact 420-second (7m 0s) balanced draw:
       Verbal: T1 (30s) + T2 (45s) + T3 (60s) = 135s
       Numerical: T1 (30s) + T2 (45s) + T3 (60s) = 135s
       Abstract: T2 (45s) + T2 (45s) + T3 (60s) = 150s
       Total = 420s exact! */
    const qs = []
      .concat(pickQuota(vPool, [1, 2, 3]))
      .concat(pickQuota(nPool, [1, 2, 3]))
      .concat(pickQuota(aPool, [2, 2, 3]))
      .concat(buildScenarios(R));
    return shuffleOptionsLocally(qs);
  }

  /* Adaptive Mastery (MST 1-3): Stage 1 = 3 Tier-2 routing items (1V, 1N, 1A) */
  function buildAdaptiveStage1(seedStr) {
    const R = makeRng(seedStr);
    const all = getAllGenerators(R);
    const vPool = generatePoolByTier(all.verbal, R);
    const nPool = generatePoolByTier(all.numerical, R);
    const aPool = generatePoolByTier(all.abstract, R);
    const stage1 = [
      pickQuota(vPool, [2])[0],
      pickQuota(nPool, [2])[0],
      pickQuota(aPool, [2])[0]
    ];
    return {
      stage1: shuffleOptionsLocally(stage1),
      pools: { verbal: vPool, numerical: nPool, abstract: aPool },
      scenarios: shuffleOptionsLocally(buildScenarios(R))
    };
  }
  function buildAdaptiveStage2(pools, s1Score) {
    let tierName, vQ, nQ, aQ;
    if (s1Score <= 1) {
      tierName = 'Core';
      vQ = [1, 1]; nQ = [1, 1]; aQ = [2, 2];
    } else if (s1Score === 2) {
      tierName = 'Standard';
      vQ = [1, 3]; nQ = [1, 3]; aQ = [2, 3];
    } else {
      tierName = 'Executive Stretch';
      vQ = [3, 3]; nQ = [3, 3]; aQ = [3, 3];
    }
    const s2 = []
      .concat(pickQuota(pools.verbal, vQ))
      .concat(pickQuota(pools.numerical, nQ))
      .concat(pickQuota(pools.abstract, aQ));
    return { tierName: tierName, items: shuffleOptionsLocally(s2) };
  }

  /* ---------- Zero-Backend URL Codec (Legacy ?s=&a=&n= + v2 ?v=2&seed=...&t=...) ---------- */
  const VALID_KEYS = ['architect', 'experimenter', 'operator', 'steward', 'balanced'];
  function b64uEncode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64uDecode(b64) {
    const pad = b64.replace(/-/g, '+').replace(/_/g, '/');
    const full = pad + '==='.slice((pad.length + 3) % 4);
    const bin = atob(full);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function clampInt(v, lo, hi, fallback) {
    const n = parseInt(v, 10);
    return Number.isFinite(n) && n >= lo && n <= hi ? n : fallback;
  }
  function cleanName(raw) {
    return String(raw || '').replace(/[\r\n\t|~]/g, ' ').trim().slice(0, 24);
  }
  function encodeTeam(list) {
    /* Compact pipe-delimited rows separated by ~: name|score|v,n,a|cbm|e|g|keyIdx|adaptCode */
    const rows = list.slice(0, 10).map((m) => {
      const kIdx = Math.max(0, VALID_KEYS.indexOf(m.key));
      return [
        cleanName(m.name || 'Player'),
        clampInt(m.score, 0, 9, 0),
        `${clampInt(m.v, 0, 3, 0)},${clampInt(m.n, 0, 3, 0)},${clampInt(m.a, 0, 3, 0)}`,
        clampInt(m.cbm, -54, 27, 0),
        clampInt(m.e, 0, 6, 3),
        clampInt(m.g, 0, 6, 3),
        kIdx,
        m.adapt ? m.adapt.slice(0, 1) : 'c'
      ].join('|');
    });
    return b64uEncode(rows.join('~'));
  }
  function decodeTeam(token) {
    if (!token || token.length > 1600) return [];
    try {
      const raw = b64uDecode(token);
      if (!raw) return [];
      return raw.split('~').slice(0, 10).map((row) => {
        const p = row.split('|');
        if (p.length < 7) return null;
        const sub = (p[2] || '0,0,0').split(',');
        const kIdx = clampInt(p[6], 0, VALID_KEYS.length - 1, 4);
        return {
          name: cleanName(p[0]) || 'Colleague',
          score: clampInt(p[1], 0, 9, 0),
          v: clampInt(sub[0], 0, 3, 0),
          n: clampInt(sub[1], 0, 3, 0),
          a: clampInt(sub[2], 0, 3, 0),
          cbm: clampInt(p[3], -54, 27, 0),
          e: clampInt(p[4], 0, 6, 3),
          g: clampInt(p[5], 0, 6, 3),
          key: VALID_KEYS[kIdx],
          adapt: p[7] || 'c'
        };
      }).filter(Boolean);
    } catch (err) {
      return [];
    }
  }
  function parseIncomingURL() {
    const p = new URLSearchParams(location.search);
    const v = p.get('v');
    const seed = (p.get('seed') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
    if (v === '2' && seed) {
      const team = decodeTeam(p.get('t') || '');
      return { kind: team.length >= 2 ? 'team' : (team.length === 1 ? 'challenge_v2' : 'seeded'), seed: seed, team: team };
    }
    /* Legacy backward compatibility: ?s=&a=&n= */
    const s = parseInt(p.get('s'), 10);
    const a = p.get('a');
    if (s >= 0 && s <= 9 && Object.prototype.hasOwnProperty.call(ARCH, a)) {
      return {
        kind: 'legacy',
        seed: '',
        challenger: { name: cleanName(p.get('n')) || 'Your challenger', score: s, key: a }
      };
    }
    return null;
  }

  /* ---------- Runtime State ---------- */
  let S = null;
  let INCOMING = null;
  let ADAPT_CTX = null;
  let SHARE_FORMAT = 'link'; /* 'link' | 'linkedin' */
  const LET4 = ['A', 'B', 'C', 'D'];
  const DAILY = getDailyInfo();

  function getItemBudget(q) {
    const base = TIER_TIME[q.tier] || 45;
    if (S.pace === 'extended') return Math.round(base * 1.5);
    return base;
  }

  function saveSession() {
    if (!S || S.finished) return;
    try {
      const snap = {
        runMode: S.runMode, pace: S.pace, learnMode: S.learnMode, seed: S.seed,
        qs: S.qs, i: S.i, ans: S.ans, hideClock: S.hideClock,
        t0: S.t0, elapsedBefore: (Date.now() - S.t0) / 1000,
        mstTier: S.mstTier || ''
      };
      if (S.runMode !== 'adaptive' || S.mstTier) {
        sessionStorage.setItem(STORE_KEY, JSON.stringify(snap));
      }
    } catch (e) { /* ignore private-mode quota */ }
  }
  function clearSession() {
    try { sessionStorage.removeItem(STORE_KEY); } catch (e) {}
  }
  function loadSession() {
    try {
      const raw = sessionStorage.getItem(STORE_KEY);
      if (!raw) return null;
      const snap = JSON.parse(raw);
      if (!snap || !Array.isArray(snap.qs) || snap.i >= snap.qs.length) return null;
      return snap;
    } catch (e) { return null; }
  }

  /* ---------- Mode & Pacing UI helpers ---------- */
  function activeRunMode() {
    if ($('dpModeDaily').getAttribute('aria-checked') === 'true') return 'daily';
    if ($('dpModeAdaptive').getAttribute('aria-checked') === 'true') return 'adaptive';
    return 'fresh';
  }
  function activePace() {
    if ($('dpPaceTimed').getAttribute('aria-checked') === 'true') return 'timed';
    if ($('dpPaceExt').getAttribute('aria-checked') === 'true') return 'extended';
    return 'untimed';
  }
  function setRunMode(mode) {
    [['dpModeDaily', 'daily'], ['dpModeFresh', 'fresh'], ['dpModeAdaptive', 'adaptive']].forEach((pair) => {
      const on = pair[1] === mode;
      const el = $(pair[0]);
      el.classList.toggle('on', on);
      el.setAttribute('aria-checked', String(on));
      el.tabIndex = on ? 0 : -1;
    });
    const hasSeededInvite = INCOMING && INCOMING.seed && !S_IGNORE_INVITE;
    if (hasSeededInvite) {
      $('dpSetHint').textContent = INCOMING.team && INCOMING.team.length >= 2
        ? `Team link active (seed ${INCOMING.seed}). You will play the exact same 9 reasoning items and 6 scenarios as your colleagues.`
        : `Challenge link active (seed ${INCOMING.seed}). You will face the exact same questions, with option letters shuffled locally.`;
      $('dpStart').innerHTML = `${INCOMING.team && INCOMING.team.length >= 2 ? 'Join Team Map' : 'Accept Challenge'} <span aria-hidden="true">→</span>`;
      return;
    }
    if (mode === 'daily') {
      $('dpSetHint').textContent = `${DAILY.label} (UTC ${DAILY.seed}): everyone playing today gets the exact same 9 tiered questions and 6 scenarios, with answer positions shuffled locally.`;
      $('dpStart').innerHTML = `Start ${DAILY.label} <span aria-hidden="true">→</span>`;
    } else if (mode === 'adaptive') {
      $('dpSetHint').textContent = 'Two-stage adaptive mastery: 3 medium routing questions unlock either the Core, Standard, or Executive Stretch stage.';
      $('dpStart').innerHTML = 'Begin Adaptive Run <span aria-hidden="true">→</span>';
    } else {
      $('dpSetHint').textContent = 'A freshly generated 7-minute balanced draw from the full commercial rationality and reasoning bank.';
      $('dpStart').innerHTML = 'Begin Fresh Set <span aria-hidden="true">→</span>';
    }
  }
  function setPace(pace) {
    [['dpPaceTimed', 'timed'], ['dpPaceExt', 'extended'], ['dpPaceUntimed', 'untimed']].forEach((pair) => {
      const on = pair[1] === pace;
      const el = $(pair[0]);
      el.classList.toggle('on', on);
      el.setAttribute('aria-checked', String(on));
      el.tabIndex = on ? 0 : -1;
    });
    if (pace === 'timed') {
      $('dpModeHint').textContent = 'Tiered clock: 30s (fast), 45s (structured), 60s (multi-step). Exact 7:00 reasoning ceiling. Scenarios are never timed.';
    } else if (pace === 'extended') {
      $('dpModeHint').textContent = 'Neuro-inclusive +50% time adjustment: 45s / 68s / 90s per tier. Scenarios are never timed.';
    } else {
      $('dpModeHint').textContent = 'No countdown. A quiet count-up stopwatch tracks elapsed time. Scenarios are never timed.';
    }
    show('dpLearnWrap', pace === 'untimed');
  }

  let S_IGNORE_INVITE = false;

  /* ---------- Start / Resume ---------- */
  function start(resumeSnap) {
    clearInterval(S && S.timer);
    ADAPT_CTX = null;
    if (resumeSnap) {
      S = {
        runMode: resumeSnap.runMode, pace: resumeSnap.pace, learnMode: !!resumeSnap.learnMode,
        seed: resumeSnap.seed, qs: resumeSnap.qs, i: resumeSnap.i, ans: resumeSnap.ans,
        sel: -1, left: 0, itemStart: Date.now(), t0: Date.now() - (resumeSnap.elapsedBefore || 0) * 1000,
        took: 0, timer: null, hideClock: !!resumeSnap.hideClock, mstTier: resumeSnap.mstTier || '',
        waitingNext: false, finished: false
      };
    } else {
      clearSession();
      const useInvite = INCOMING && INCOMING.seed && !S_IGNORE_INVITE;
      const runMode = useInvite ? 'challenge' : activeRunMode();
      const pace = activePace();
      const learnMode = pace === 'untimed' && $('dpLearnMode').checked;
      let seed, qs;
      if (useInvite) {
        seed = INCOMING.seed;
        qs = buildStandardSet(seed);
      } else if (runMode === 'daily') {
        seed = DAILY.seed;
        qs = buildStandardSet(seed);
      } else if (runMode === 'adaptive') {
        seed = randomSeedCode();
        ADAPT_CTX = buildAdaptiveStage1(seed);
        qs = ADAPT_CTX.stage1.slice();
      } else {
        seed = randomSeedCode();
        qs = buildStandardSet(seed);
      }
      S = {
        runMode: runMode, pace: pace, learnMode: learnMode, seed: seed,
        qs: qs, i: 0, ans: [], sel: -1, left: 0, itemStart: Date.now(),
        t0: Date.now(), took: 0, timer: null, hideClock: false, mstTier: '',
        waitingNext: false, finished: false
      };
    }
    show('dpLanding', false); show('dpResults', false); show('dpQuiz', true);
    render();
    window.scrollTo({ top: $('dpTop').offsetTop, behavior: 'smooth' });
  }

  /* ---------- Quiz Rendering & Keyboard Accessibility ---------- */
  function render() {
    const q = S.qs[S.i];
    const totalN = S.runMode === 'adaptive' ? 15 : S.qs.length;
    const isTimed = S.pace !== 'untimed' && q.scored;
    const isUntimedScored = S.pace === 'untimed' && q.scored;
    S.sel = -1;
    S.waitingNext = false;
    S.itemStart = Date.now();

    $('dpBattery').textContent = BAT[q.battery];
    const tierTag = $('dpTierTag');
    if (q.scored) {
      const budget = getItemBudget(q);
      const mstLabel = S.mstTier ? ` · ${S.mstTier}` : (S.runMode === 'adaptive' && S.i < 3 ? ' · Routing' : '');
      tierTag.textContent = S.pace === 'untimed' ? `Tier ${q.tier}${mstLabel}` : `Tier ${q.tier} · ${budget}s${mstLabel}`;
      tierTag.hidden = false;
    } else {
      tierTag.textContent = 'Untimed';
      tierTag.hidden = false;
    }
    $('dpSub').textContent = q.sub;
    $('dpCount').textContent = `${S.i + 1} / ${totalN}`;

    /* 15-step progress dots with visual gap between reasoning (0..8) and scenarios (9..14) */
    let dotsHTML = '';
    for (let k = 0; k < totalN; k++) {
      const cls = k < S.i ? 'done' : k === S.i ? 'now' : '';
      const sep = k === 9 ? ' sep' : '';
      dotsHTML += `<span class='${cls}${sep}'></span>`;
    }
    $('dpDots').innerHTML = dotsHTML;

    show('dpCbmBrief', q.scored && S.i === 0);
    show('dpStyleNote', !q.scored && S.i === 9);
    show('dpLearnFeedback', false);
    show('dpNotice', false);

    $('dpStim').innerHTML = q.stimulusHTML;
    show('dpStim', !!q.stimulusHTML);
    $('dpPrompt').textContent = q.prompt;

    const vis = q.options.some((o) => o.svg);
    $('dpOpts').className = 'dp-opts' + (vis ? ' visual' : '');
    $('dpOpts').innerHTML = q.options.map((o, idx) =>
      `<button type='button' class='dp-opt' role='radio' aria-checked='false' tabindex='${idx === 0 ? 0 : -1}' data-i='${idx}'><span class='dp-letter' aria-hidden='true'>${LET4[idx]}</span>${o.svg ? `<span class='dp-vis'>${o.svg}</span><span class='dp-vlabel'>${esc(o.label)}</span>` : `<span>${esc(o.label)}</span>`}</button>`
    ).join('');

    /* Action bar: one-tap certainty commit for scored reasoning, single Confirm for scenarios */
    show('dpConfBar', q.scored);
    show('dpGo', !q.scored);
    if (!q.scored) $('dpGoText').textContent = S.i === totalN - 1 ? 'See results' : 'Confirm';
    setConfButtonsEnabled(false);

    /* Clock & Hide-Clock control */
    clearInterval(S.timer);
    show('dpHideClock', isTimed);
    $('dpHideClock').textContent = S.hideClock ? 'Show clock' : 'Hide clock';
    $('dpHideClock').setAttribute('aria-pressed', String(S.hideClock));

    if (isTimed) {
      const budget = getItemBudget(q);
      S.left = budget;
      show('dpClockWrap', !S.hideClock);
      show('dpTrack', !S.hideClock);
      tick(budget);
      const end = Date.now() + budget * 1000;
      S.timer = setInterval(() => {
        S.left = Math.max(0, (end - Date.now()) / 1000);
        tick(budget);
        if (S.left <= 0) { clearInterval(S.timer); commit(true, 1); }
      }, 200);
    } else if (isUntimedScored) {
      show('dpClockWrap', true);
      show('dpTrack', false);
      $('dpClock').textContent = '0:00';
      S.timer = setInterval(() => {
        $('dpClock').textContent = fmtT((Date.now() - S.itemStart) / 1000);
      }, 500);
    } else {
      show('dpClockWrap', false);
      show('dpTrack', false);
    }

    $('dpLive').textContent = `Question ${S.i + 1} of ${totalN}. ${BAT[q.battery]}: ${q.sub}. ${q.prompt}`;
    saveSession();
    /* Shift focus to prompt for keyboard & screen-reader continuity (skip on initial page load scroll race) */
    try { $('dpPrompt').focus({ preventScroll: true }); } catch (e) {}
  }

  function tick(budget) {
    $('dpClock').textContent = fmtT(Math.ceil(S.left));
    $('dpBar').style.width = (S.left / budget * 100) + '%';
    $('dpBar').classList.toggle('low', S.left <= 10);
  }

  function setConfButtonsEnabled(on) {
    Array.prototype.forEach.call($('dpConfBar').querySelectorAll('button'), (b) => {
      b.classList.toggle('ready', on);
      b.setAttribute('aria-disabled', String(!on));
    });
  }

  function choose(idx, moveFocus) {
    if (S.waitingNext) return;
    S.sel = idx;
    Array.prototype.forEach.call($('dpOpts').children, (b, k) => {
      const active = k === idx;
      b.classList.toggle('sel', active);
      b.setAttribute('aria-checked', String(active));
      b.tabIndex = active ? 0 : -1;
      if (active && moveFocus) b.focus();
    });
    setConfButtonsEnabled(true);
    show('dpNotice', false);
  }

  function commit(timedOut, confLevel) {
    if (S.waitingNext) { advance(); return; }
    const q = S.qs[S.i];
    if (S.sel < 0 && !timedOut) {
      $('dpNotice').textContent = 'Pick an answer first, then tap Hunch, Likely, or Certain.';
      if (!q.scored) $('dpNotice').textContent = 'Pick an answer first.';
      show('dpNotice', true);
      return;
    }
    clearInterval(S.timer);
    const elapsed = Math.round((Date.now() - S.itemStart) / 100) / 10;
    const isOut = !!timedOut && S.sel < 0;
    const c = q.scored ? (isOut ? 0 : (confLevel || 1)) : 0;
    const rec = { sel: isOut ? -1 : S.sel, out: isOut, c: c, sec: elapsed };
    S.ans.push(rec);

    /* Adaptive MST 1-3 routing right after Q3 (index 2) */
    if (S.runMode === 'adaptive' && S.i === 2 && ADAPT_CTX) {
      let s1 = 0;
      for (let k = 0; k < 3; k++) {
        const a = S.ans[k], qq = S.qs[k];
        if (a.sel >= 0 && qq.options[a.sel] && qq.options[a.sel].ok) s1++;
      }
      const s2 = buildAdaptiveStage2(ADAPT_CTX.pools, s1);
      S.mstTier = s2.tierName;
      S.qs = S.qs.concat(s2.items).concat(ADAPT_CTX.scenarios);
      ADAPT_CTX = null;
    }

    /* Practice mode immediate explanation (Untimed only, scored items only) */
    if (S.learnMode && q.scored) {
      S.waitingNext = true;
      const chosen = rec.sel >= 0 ? q.options[rec.sel] : null;
      const right = q.options.find((o) => o.ok);
      const ok = !!(chosen && chosen.ok);
      const pts = c ? (ok ? CBM_SCORE[c].ok : CBM_SCORE[c].no) : 0;
      const lureNote = (!ok && chosen && chosen.lure) ? `<p class='dp-lure-note'><b>System 1 trap:</b> That option was the intuitive lure designed to catch quick assumptions.</p>` : '';
      const linkHTML = q.playbookLink ? `<p><a href='${q.playbookLink.href}' target='_blank' rel='noopener'>Read more: ${esc(q.playbookLink.label)} ↗</a></p>` : '';
      $('dpLearnFeedback').innerHTML = `<p class='dp-fb-head ${ok ? 'ok' : 'no'}'>${ok ? '✓ Correct' : '✕ Missed'} (${pts >= 0 ? '+' : ''}${pts} calibration pts)</p>${!ok ? `<p><b>Correct answer:</b> ${esc(right.label)}</p>` : ''}${lureNote}<p>${esc(q.why)}</p>${q.explainHTML || ''}${linkHTML}`;
      show('dpLearnFeedback', true);
      show('dpConfBar', false);
      show('dpGo', true);
      $('dpGoText').textContent = S.i === S.qs.length - 1 ? 'See results' : 'Next question';
      saveSession();
      return;
    }

    advance();
  }

  function advance() {
    if (S.i < S.qs.length - 1) {
      S.i++;
      render();
    } else {
      S.took = (Date.now() - S.t0) / 1000;
      S.finished = true;
      clearSession();
      finish();
    }
  }

  /* ---------- Calibration & Adaptability Calculations ---------- */
  function evaluateCalibration(qs, ans) {
    let cbm = 0, confMisses = 0, luresCaught = 0, luresMissed = 0;
    let expSum = 0, actSum = 0, answered = 0;
    const grid = [];
    const perBat = { verbal: [], numerical: [], abstract: [] };
    const missItems = [];

    qs.forEach((q, i) => {
      if (!q.scored) return;
      const a = ans[i];
      const chosen = a.sel >= 0 ? q.options[a.sel] : null;
      const ok = !!(chosen && chosen.ok);
      const hasLure = q.options.some((o) => o.lure);
      if (hasLure) {
        if (ok) luresCaught++;
        else if (chosen && chosen.lure) luresMissed++;
      }
      let code = 'out';
      let pts = 0;
      if (!a.out && a.c >= 1 && a.c <= 3) {
        answered++;
        expSum += CBM_SCORE[a.c].exp;
        actSum += ok ? 1 : 0;
        pts = ok ? CBM_SCORE[a.c].ok : CBM_SCORE[a.c].no;
        cbm += pts;
        if (ok) code = a.c >= 2 ? 'hi_ok' : 'lo_ok';
        else {
          code = a.c === 3 ? 'conf_no' : 'lo_no';
          if (a.c === 3) { confMisses++; missItems.push({ idx: i, q: q, a: a, chosen: chosen }); }
        }
      }
      grid.push({ code: code, battery: q.battery, c: a.c, ok: ok, pts: pts });
      perBat[q.battery].push(code);
    });

    const gap = answered > 0 ? (expSum - actSum) / answered : 0;
    let verdict, desc;
    if (answered === 0) {
      verdict = 'Not rated';
      desc = 'No scored questions were answered before time ran out.';
    } else if (confMisses >= 2 || (gap >= 0.14 && confMisses >= 1)) {
      verdict = 'Overconfident';
      desc = `Your stated certainty ran ahead of your accuracy (${confMisses} high-certainty ${confMisses === 1 ? 'miss' : 'misses'}). Slow down before committing at 4-to-1 odds.`;
    } else if (gap >= 0.16) {
      verdict = 'Slightly overconfident';
      desc = 'Your certainty ratings sat above your actual hit rate on this 9-question set. Dropping borderline guesses from Likely to Hunch protects your score.';
    } else if (gap <= -0.16 && confMisses === 0) {
      verdict = 'Cautious';
      desc = 'You knew more than you trusted yourself for. You answered accurately while holding back certainty points on questions you actually solved.';
    } else if (confMisses === 0) {
      verdict = 'Well-Calibrated';
      desc = 'Zero high-certainty misses: your confidence tracked your actual accuracy closely across this 9-question snapshot.';
    } else {
      verdict = 'Mostly calibrated';
      desc = 'Your overall confidence tracked accuracy reasonably well, aside from one high-certainty trap worth inspecting below.';
    }
    return {
      cbm: cbm, confMisses: confMisses, luresCaught: luresCaught, luresMissed: luresMissed,
      verdict: verdict, desc: desc, grid: grid, perBat: perBat, confMissItems: missItems
    };
  }

  function evaluateAdaptability(qs, ans) {
    let t1 = 0, t2 = 0;
    qs.forEach((q, i) => {
      if (q.scored) return;
      const o = ans[i] && ans[i].sel >= 0 ? q.options[ans[i].sel] : null;
      if (!o) return;
      if (q.rev === 'type1') t1 += (o.e + o.g);
      else if (q.rev === 'type2') t2 += (o.e + o.g);
    });
    const diff = t1 - t2;
    if (diff >= 2) {
      return {
        code: 'a', label: 'Context-Adaptive',
        text: `You shifted gears cleanly between decision types: ${t1}/6 caution on irreversible one-way doors versus ${t2}/6 on reversible two-way doors.`
      };
    }
    if (diff <= -2) {
      return {
        code: 'i', label: 'Inverted Caution',
        text: `Unusual pattern: you showed more caution on reversible two-way doors (${t2}/6) than on irreversible one-way doors (${t1}/6). Worth checking what pulled you toward speed on the high-stakes calls.`
      };
    }
    if (t1 + t2 >= 8) {
      return {
        code: 'r', label: 'Consistently Rigorous',
        text: `You kept high verification across both one-way doors (${t1}/6) and reversible calls (${t2}/6). Watch for two-way doors where a quick test beats a week of review.`
      };
    }
    if (t1 + t2 <= 4) {
      return {
        code: 'f', label: 'Consistently Fast',
        text: `You favoured speed on both reversible calls (${t2}/6) and irreversible bets (${t1}/6). Adding a short pre-mortem before one-way doors lowers downside without slowing routine work.`
      };
    }
    return {
      code: 's', label: 'Steady Middle Pace',
      text: `You held a similar middle balance across both irreversible (${t1}/6) and reversible (${t2}/6) scenarios.`
    };
  }

  const EMOJI = { hi_ok: '🟩', lo_ok: '🟦', lo_no: '🟧', conf_no: '🟥', out: '⬜' };

  /* ---------- Results Screen ---------- */
  function finish() {
    show('dpQuiz', false); show('dpResults', true);
    const per = { verbal: 0, numerical: 0, abstract: 0 };
    let score = 0, e = 0, g = 0;
    const missedConstructs = {};
    const scenChoices = [];

    S.qs.forEach((q, i) => {
      const a = S.ans[i], o = a.sel >= 0 ? q.options[a.sel] : null;
      if (q.scored) {
        if (o && o.ok) { score++; per[q.battery]++; }
        else { missedConstructs[q.construct] = (missedConstructs[q.construct] || 0) + 1; }
      } else if (o) {
        e += o.e; g += o.g;
        scenChoices.push({ q: q, o: o, idx: i });
      }
    });

    const cal = evaluateCalibration(S.qs, S.ans);
    const style = classifyStyle(e, g);
    const A = ARCH[style.key];
    const adapt = evaluateAdaptability(S.qs, S.ans);
    S.result = {
      score: score, per: per, key: style.key, quad: style.quad,
      e: e, g: g, cal: cal, adapt: adapt, missedConstructs: missedConstructs, scenChoices: scenChoices
    };

    /* Header metadata */
    const modeTag = S.runMode === 'daily' ? DAILY.label
      : S.runMode === 'adaptive' ? `Adaptive Mastery (${S.mstTier || 'Standard'})`
      : S.runMode === 'challenge' ? `Challenge seed ${S.seed}`
      : 'Fresh Practice Set';
    $('rRunMeta').textContent = `${modeTag} · ${S.pace === 'timed' ? 'Timed' : S.pace === 'extended' ? 'Extended (+50%)' : 'Untimed'}`;

    /* 1. Reasoning Score */
    $('rScore').textContent = score;
    const tierBadge = $('rTierBadge');
    if (S.mstTier) { tierBadge.textContent = `Stage 2 unlocked: ${S.mstTier}`; tierBadge.hidden = false; }
    else { tierBadge.hidden = true; }
    $('rTime').textContent = `Total time ${fmtT(S.took)}.`;
    $('rPips').innerHTML = ['verbal', 'numerical', 'abstract'].map((b) =>
      `<span class='grp' title='${BAT[b]}'>${[0, 1, 2].map((k) => `<i class='${k < per[b] ? 'ok' : ''}'></i>`).join('')}</span>`
    ).join('');
    $('rRows').innerHTML = ['verbal', 'numerical', 'abstract'].map((b) =>
      `<li><span>${BAT[b]}</span><b>${per[b]} / 3</b></li>`
    ).join('');

    /* 2. Epistemic Calibration */
    $('rCbmScore').textContent = cal.cbm >= 0 ? `+${cal.cbm}` : String(cal.cbm);
    const vEl = $('rCbmVerdict');
    vEl.textContent = cal.verdict;
    vEl.className = 'dp-verdict ' + (cal.confMisses >= 1 ? 'warn' : 'ok');
    $('rCbmSummary').textContent = cal.desc;
    $('rGrid').innerHTML = ['verbal', 'numerical', 'abstract'].map((b) =>
      `<div class='dp-grid-row'><span>${BAT[b]}</span><div class='dp-sq-row'>${cal.perBat[b].map((code) => `<span class='dp-sq ${code}' title='${code.replace('_', ' ')}'></span>`).join('')}</div></div>`
    ).join('');
    const lureTotal = cal.luresCaught + cal.luresMissed;
    $('rMissStats').innerHTML = `<li><span>High-certainty misses (Certain & wrong)</span><b>${cal.confMisses}</b></li>`
      + (lureTotal > 0 ? `<li><span>System 1 traps spotted</span><b>${cal.luresCaught} / ${lureTotal}</b></li>` : '');

    /* 3. Decision Style + Reversibility + Anti-Barnum Quotes */
    $('rLean').textContent = A.lean;
    $('rStyle').textContent = A.name;
    $('rQuad').textContent = style.quad;
    $('rTag').textContent = A.tag;
    $('rHow').textContent = A.how;
    $('rAdaptBox').innerHTML = `<p class='dp-adapt-label'>Reversibility signal: <b>${esc(adapt.label)}</b></p><p>${esc(adapt.text)}</p>`;
    $('rMap').innerHTML = mapSVG(e, g, style.key, null);

    /* Falsifiable behaviour quotes (pick 1 Type 1 and 1 Type 2 actual choice, contrast opposing quadrant) */
    const q1 = scenChoices.find((x) => x.q.rev === 'type1') || scenChoices[0];
    const q2 = scenChoices.find((x) => x.q.rev === 'type2') || scenChoices[1];
    const contrastOpt = (sc) => sc.q.options.find((optItem) => optItem.e !== sc.o.e && optItem.g !== sc.o.g) || sc.q.options[0];
    $('rEvidenceQuotes').innerHTML = [q1, q2].filter(Boolean).map((item) => {
      const opp = contrastOpt(item);
      return `<li><b>${esc(item.q.sub)}</b> (${item.q.rev === 'type1' ? 'one-way door' : 'two-way door'}): you ${esc(item.o.short)}. <span>An opposing style would have ${esc(opp.short)}.</span></li>`;
    }).join('');

    /* 4. Actionable Plan & Contextual philpegram.com Bridges */
    const weakest = ['verbal', 'numerical', 'abstract'].sort((a, b) => per[a] - per[b])[0];
    const bridges = [];
    if (missedConstructs.causal || missedConstructs.bayes) {
      bridges.push({ title: 'The Data Playbook (Sections 1.4 & 1.5)', desc: 'Signal vs noise, Simpson\'s Paradox, survivorship bias and base rates.', href: '/playbook' });
    }
    if (cal.confMisses > 0 || cal.verdict.indexOf('Overconfident') >= 0) {
      bridges.push({ title: 'The Data Playbook (Section 1.6: Say how sure you are)', desc: 'Communicating confidence ranges and stating what would change your mind.', href: '/playbook' });
    }
    if (style.key === 'operator' || style.key === 'experimenter') {
      bridges.push({ title: 'KPI Tree Workshop', desc: 'Attach a named owner, an action trigger and a Goodhart guardrail to fast bets.', href: '/kpi-tree' });
    } else {
      bridges.push({ title: 'Organisational Evidence Capacity Research', desc: 'How insight leaders balance governance, speed and decision ownership.', href: '/writing' });
    }
    if (bridges.length < 2) {
      bridges.push({ title: 'The Data Playbook', desc: 'A plain-English field guide to turning data into better commercial calls.', href: '/playbook' });
    }
    $('dpPlan').innerHTML = `<p><b>Reasoning.</b> ${score >= 7 ? 'A sharp practice score.' : score >= 4 ? 'A solid base with clear room to gain.' : 'A demanding set; the worked explanations below carry the real value.'} ${per[weakest] < 3 ? TIPS[weakest] : 'You cleared every battery; try Adaptive Mastery or Timed mode for extra stretch.'}</p>`
      + `<p><b>Style strength.</b> ${esc(A.up)}</p>`
      + `<p><b>Watch for.</b> ${esc(A.down)}</p>`
      + `<p><b>${esc(A.hygiene)}</b></p>`
      + `<div class='dp-bridges'><p class='dp-lab'>Recommended on philpegram.com</p>${bridges.slice(0, 3).map((b) => `<a class='dp-bridge' href='${b.href}'><strong>${esc(b.title)} ↗</strong><span>${esc(b.desc)}</span></a>`).join('')}</div>`;

    /* 5. Pin Confident Misses (if any) & Full Review */
    buildConfMisses(cal.confMissItems);
    buildReview();

    /* 6. Compare / Team Constellation + Live Share Box */
    renderCompareAndTeam();
    updateShareOutputs();
    window.scrollTo({ top: $('dpTop').offsetTop, behavior: 'smooth' });
  }

  function mapSVG(e, g, key, teamList) {
    const q = { experimenter: [10, 10], architect: [150, 10], operator: [10, 115], steward: [150, 115] };
    const label = { experimenter: ['Evidence-first', 'Autonomy-led'], architect: ['Evidence-first', 'Governance-led'], operator: ['Speed-first', 'Autonomy-led'], steward: ['Speed-first', 'Governance-led'] };
    const rects = Object.keys(q).map((k) =>
      `<rect x='${q[k][0]}' y='${q[k][1]}' width='130' height='95' rx='14' class='${k === key ? 'on' : ''}'/><text x='${q[k][0] + 65}' y='${q[k][1] + 44}' text-anchor='middle' class='${k === key ? 'on' : ''}'>${label[k][0]}</text><text x='${q[k][0] + 65}' y='${q[k][1] + 60}' text-anchor='middle' class='${k === key ? 'on' : ''}'>${label[k][1]}</text>`
    ).join('');
    let dots = '';
    if (teamList && teamList.length) {
      const palette = ['#f7f4ec', '#a9e5c0', '#fde047', '#93c5fd', '#fdba74', '#d8b4fe', '#67e8f9', '#fca5a5', '#bef264', '#f9a8d4'];
      dots = teamList.map((m, idx) => {
        const jx = ((idx % 3) - 1) * 5, jy = (Math.floor(idx / 3) - 1) * 5;
        const cx = Math.max(22, Math.min(268, 30 + (m.g / 6) * 230 + jx));
        const cy = Math.max(22, Math.min(198, 195 - (m.e / 6) * 168 + jy));
        const col = palette[idx % palette.length];
        return `<g><circle cx='${cx}' cy='${cy}' r='11' fill='${col}' stroke='#1c2240' stroke-width='2.5'/><text x='${cx}' y='${cy + 4}' text-anchor='middle' font-size='10' font-weight='700' fill='#1c2240'>${idx + 1}</text></g>`;
      }).join('');
    } else {
      const cx = 30 + (g / 6) * 230;
      const cy = 195 - (e / 6) * 168;
      dots = `<circle class='pt' cx='${cx}' cy='${cy}' r='9'/>`;
    }
    return `<svg viewBox='0 0 290 220' width='290' height='220' role='img' aria-label='Decision style map. Evidence ${e} of 6, governance ${g} of 6.'>${rects}${dots}</svg>`;
  }

  function buildConfMisses(items) {
    const panel = $('dpConfMissPanel');
    if (!items.length) { panel.hidden = true; return; }
    panel.hidden = false;
    $('dpConfMissList').innerHTML = items.map((m) => {
      const right = m.q.options.find((o) => o.ok);
      const lureNote = m.chosen && m.chosen.lure ? `<p class='dp-lure-note'><b>System 1 trap:</b> This was the designed intuitive lure.</p>` : '';
      return `<div class='dp-blind-card'><p class='dp-blind-q'><b>Q${m.idx + 1} (${esc(BAT[m.q.battery])} · ${esc(m.q.sub)}):</b> ${esc(m.q.prompt)}</p><p><b>You backed at Certain (−6 pts):</b> ${esc(m.chosen.label)}</p><p><b>Correct answer:</b> ${esc(right.label)}</p>${lureNote}<p>${esc(m.q.why)}</p>${m.q.explainHTML || ''}</div>`;
    }).join('');
  }

  function buildReview() {
    $('dpReview').innerHTML = S.qs.map((q, i) => {
      const a = S.ans[i], chosen = a.sel >= 0 ? q.options[a.sel] : null, right = q.options.find((o) => o.ok);
      let st = '<span class="s">◆ Style</span>';
      if (q.scored) {
        if (a.out) st = '<span class="s no">⏱ Timed out</span>';
        else if (chosen && chosen.ok) st = `<span class="s ok">✓ Correct (${CBM_SCORE[a.c].label} +${CBM_SCORE[a.c].ok})</span>`;
        else if (a.c === 3) st = `<span class="s trap">✕ Confident miss (−6)</span>`;
        else st = `<span class="s no">✕ Missed (${CBM_SCORE[a.c].label} ${CBM_SCORE[a.c].no})</span>`;
      }
      const you = chosen ? esc(chosen.label) + (chosen.tag ? ` <i>(${esc(chosen.tag)})</i>` : '') : 'No answer';
      const lureNote = (q.scored && chosen && !chosen.ok && chosen.lure) ? `<p class='dp-lure-note'><b>System 1 trap:</b> That option was the intuitive lure.</p>` : '';
      const linkHTML = (q.scored && q.playbookLink) ? `<p><a href='${q.playbookLink.href}'>Related guide: ${esc(q.playbookLink.label)} ↗</a></p>` : '';
      return `<details class='dp-item'><summary><span class='n'>${i + 1}</span><span class='t'>${esc(BAT[q.battery])} · ${esc(q.sub)}</span>${st}</summary><div class='b'><p class='q'>${esc(q.prompt)}</p><p><b>Your answer:</b> ${you}</p>${q.scored ? `<p><b>Correct answer:</b> ${esc(right.label)}</p>` : ''}${lureNote}<p>${esc(q.why)}</p>${q.explainHTML || ''}${linkHTML}</div></details>`;
    }).join('');
  }

  /* ---------- Team Constellation & Head-to-Head Comparison ---------- */
  function currentPlayerEntry() {
    const r = S.result;
    return {
      name: cleanName($('dpName').value) || 'You',
      score: r.score, v: r.per.verbal, n: r.per.numerical, a: r.per.abstract,
      cbm: r.cal.cbm, e: r.e, g: r.g, key: r.key, adapt: r.adapt.code
    };
  }

  function activeTeamList() {
    const me = currentPlayerEntry();
    if (INCOMING && INCOMING.team && INCOMING.team.length && !S_IGNORE_INVITE) {
      return INCOMING.team.concat([me]).slice(-10);
    }
    return [me];
  }

  function renderCompareAndTeam() {
    show('dpCompare', false);
    show('dpTeamPanel', false);
    if (!INCOMING || S_IGNORE_INVITE) return;

    if (INCOMING.kind === 'legacy' && INCOMING.challenger) {
      const c = INCOMING.challenger, d = S.result.score - c.score;
      $('dpCompare').innerHTML = `<h3>${esc(c.name)} scored ${c.score}/9</h3><p>You scored ${S.result.score}/9 (${S.result.cal.cbm >= 0 ? '+' : ''}${S.result.cal.cbm} calibration). ${d > 0 ? `You are ${d} ahead on accuracy.` : d < 0 ? `They are ${-d} ahead on accuracy.` : 'Accuracy is tied.'}</p><p>${esc(c.name)}'s style: ${esc(ARCH[c.key].name)}. Yours: ${esc(ARCH[S.result.key].name)}. Neither is better.</p>`;
      show('dpCompare', true);
      return;
    }

    if (INCOMING.team && INCOMING.team.length >= 1) {
      const team = activeTeamList();
      if (team.length === 2) {
        const opp = team[0], me = team[1], d = me.score - opp.score, cd = me.cbm - opp.cbm;
        $('dpCompare').innerHTML = `<h3>Head-to-head vs ${esc(opp.name)} (same set)</h3><p><b>Accuracy:</b> You ${me.score}/9 vs ${esc(opp.name)} ${opp.score}/9 (${d > 0 ? `you lead by ${d}` : d < 0 ? `they lead by ${-d}` : 'tie'}). <b>Calibration:</b> You ${me.cbm >= 0 ? '+' : ''}${me.cbm} vs ${opp.cbm >= 0 ? '+' : ''}${opp.cbm} (${cd > 0 ? 'better calibrated' : cd < 0 ? 'they were better calibrated' : 'tied'}).</p><p><b>Style:</b> ${esc(opp.name)} is ${esc(ARCH[opp.key].name)}; you are ${esc(ARCH[me.key].name)}.</p>`;
        show('dpCompare', true);
      }
      if (team.length >= 2) {
        const quads = uniq(team.map((m) => m.key));
        const evAvg = (team.reduce((acc, m) => acc + m.e, 0) / team.length).toFixed(1);
        const gvAvg = (team.reduce((acc, m) => acc + m.g, 0) / team.length).toFixed(1);
        let teamInsight;
        if (quads.length === 1) {
          teamInsight = `<b>Tight cluster alert:</b> All ${team.length} colleagues landed in ${esc(ARCH[quads[0]].name)}. Scott Page's Diversity Bonus research shows homogeneous groups share blind spots. Rotate a designated pre-mortem sceptic on irreversible one-way doors.`;
        } else if (quads.length >= 3) {
          teamInsight = `<b>High cognitive range (${quads.length} styles):</b> Your group spans contrasting decision preferences (mean Evidence ${evAvg}/6, Governance ${gvAvg}/6). To turn that spread into a genuine diversity bonus rather than friction, collect independent estimates before group discussion (estimate-talk-estimate from Kahneman, Sibony and Sunstein's Noise).`;
        } else {
          teamInsight = `<b>Two-pole group (${quads.map((k) => esc(ARCH[k].name)).join(' & ')}):</b> Useful tension between styles (mean Evidence ${evAvg}/6, Governance ${gvAvg}/6). Agree upfront whether each call is a reversible two-way door or a one-way door so neither pole dominates by default.`;
        }
        const rows = team.map((m, idx) =>
          `<tr><td><b>${idx + 1}. ${esc(m.name)}</b></td><td>${m.score}/9</td><td>${m.cbm >= 0 ? '+' : ''}${m.cbm}</td><td>${esc(ARCH[m.key].name)}</td></tr>`
        ).join('');
        $('dpTeamBody').innerHTML = `<div class='dp-team-grid'><div class='dp-map'>${mapSVG(S.result.e, S.result.g, '', team)}</div><div><p class='dp-team-note'>${teamInsight}</p><div class='dp-tablewrap dp-team-tbl'><table class='dp-table'><thead><tr><th>Colleague</th><th>Score</th><th>Calib.</th><th>Style</th></tr></thead><tbody>${rows}</tbody></table></div><p class='dp-hint'>Zero-backend privacy: this constellation lives purely in the URL link. Forward the Team Map link below to add up to 10 colleagues.</p></div></div>`;
        show('dpTeamPanel', true);
      }
    }
  }

  /* ---------- Share URLs, Spoiler-Free Grid, HiDPI Switzer Scorecards & Web Share API ---------- */
  function buildShareURL(includeTeam) {
    const list = includeTeam ? activeTeamList() : [currentPlayerEntry()];
    const p = new URLSearchParams({ v: '2', seed: S.seed, t: encodeTeam(list) });
    return `${location.origin}${location.pathname}?${p.toString()}`;
  }

  function buildSpoilerFreeGrid() {
    const pb = S.result.cal.perBat;
    return [
      `Verbal:    ${pb.verbal.map((c) => EMOJI[c]).join('')}`,
      `Numerical: ${pb.numerical.map((c) => EMOJI[c]).join('')}`,
      `Abstract:  ${pb.abstract.map((c) => EMOJI[c]).join('')}`
    ].join('\n');
  }

  function buildCaption(withLink) {
    const r = S.result, A = ARCH[r.key];
    const header = S.runMode === 'daily' ? DAILY.label : (S.mstTier ? `Adaptive Diagnostic (${S.mstTier})` : 'Decision Diagnostic');
    const trapTxt = r.cal.confMisses > 0 ? ` (${r.cal.confMisses} high-certainty ${r.cal.confMisses === 1 ? 'trap' : 'traps'})` : ' (0 high-certainty misses)';
    const lines = [
      `${header} · ${r.score}/9 · ${r.cal.verdict}${trapTxt}`,
      buildSpoilerFreeGrid(),
      `Style: ${A.name} (${r.adapt.label})`
    ];
    if (withLink) {
      lines.push(`Take this exact set: ${buildShareURL(false)}`);
    } else {
      lines.push('Attach your downloaded scorecard PNG directly to this post, and drop the challenge link in the comments if you want colleagues to try today\'s exact set.');
    }
    return lines.join('\n');
  }

  function updateShareOutputs() {
    if (!S || !S.result) return;
    $('dpShare').value = buildCaption(SHARE_FORMAT === 'link');
    renderCompareAndTeam();
  }

  function toast(msg) {
    const t = $('dpToast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.h);
    toast.h = setTimeout(() => { t.hidden = true; }, 3200);
  }
  function copyText(txt, msg) {
    const done = () => toast(msg);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done, () => { $('dpShare').select(); document.execCommand('copy'); done(); });
    } else {
      $('dpShare').select(); document.execCommand('copy'); done();
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  async function renderScorecardCanvas(format) {
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (e) {}
    }
    const isPort = format === 'portrait';
    const W = isPort ? 1080 : 1200;
    const H = isPort ? 1350 : 630;
    const scale = 2; /* 2x HiDPI crisp export */
    const c = $('dpCanvas');
    c.width = W * scale;
    c.height = H * scale;
    const x = c.getContext('2d');
    x.setTransform(scale, 0, 0, scale, 0, 0);

    const r = S.result, A = ARCH[r.key];
    const who = cleanName($('dpName').value) || 'Decision Profile';
    const fontFam = 'Switzer, system-ui, -apple-system, sans-serif';
    const modeLine = S.runMode === 'daily' ? `${DAILY.label} · ${DAILY.seed}` : (S.mstTier ? `Adaptive Mastery · ${S.mstTier}` : 'Reasoning & Calibration Diagnostic');

    /* Background */
    x.fillStyle = '#1c2240';
    x.fillRect(0, 0, W, H);

    /* Subtle accent frame */
    x.fillStyle = '#262d52';
    roundRect(x, 36, 36, W - 72, H - 72, 28);
    x.fill();

    const SQ_COL = { hi_ok: '#4ade80', lo_ok: '#60a5fa', lo_no: '#fb923c', conf_no: '#f43f5e', out: '#475569' };

    if (!isPort) {
      /* LANDSCAPE 1200x630 */
      x.fillStyle = '#f49ab8';
      x.font = `600 22px ${fontFam}`;
      x.fillText(modeLine.toUpperCase(), 76, 94);

      x.fillStyle = '#f7f4ec';
      x.font = `700 36px ${fontFam}`;
      x.fillText(who, 76, 146);

      /* Score */
      x.fillStyle = '#f49ab8';
      x.font = `800 132px ${fontFam}`;
      x.fillText(String(r.score), 76, 286);
      x.fillStyle = '#a9aecb';
      x.font = `500 44px ${fontFam}`;
      x.fillText('/ 9', 170, 286);

      /* Calibration pill */
      x.fillStyle = '#1c2240';
      roundRect(x, 280, 184, 340, 110, 18);
      x.fill();
      x.fillStyle = '#f49ab8';
      x.font = `600 17px ${fontFam}`;
      x.fillText('EPISTEMIC CALIBRATION', 304, 218);
      x.fillStyle = '#f7f4ec';
      x.font = `700 30px ${fontFam}`;
      x.fillText(`${r.cal.verdict} (${r.cal.cbm >= 0 ? '+' : ''}${r.cal.cbm})`, 304, 260);
      x.fillStyle = '#a9aecb';
      x.font = `500 17px ${fontFam}`;
      x.fillText(`${r.cal.confMisses} high-certainty ${r.cal.confMisses === 1 ? 'miss' : 'misses'}`, 304, 284);

      /* 3x3 Calibration Grid */
      ['verbal', 'numerical', 'abstract'].forEach((b, row) => {
        const y = 342 + row * 40;
        x.fillStyle = '#a9aecb';
        x.font = `600 20px ${fontFam}`;
        x.fillText(`${BAT[b]} (${r.per[b]}/3)`, 76, y + 22);
        r.cal.perBat[b].forEach((code, col) => {
          x.fillStyle = SQ_COL[code];
          roundRect(x, 260 + col * 38, y, 28, 28, 7);
          x.fill();
        });
      });

      /* Style title */
      x.fillStyle = '#f7f4ec';
      x.font = `700 34px ${fontFam}`;
      x.fillText(A.name, 76, 514);
      x.fillStyle = '#a9aecb';
      x.font = `500 20px ${fontFam}`;
      x.fillText(`${r.quad} · ${r.adapt.label}`, 76, 548);
      x.fillStyle = '#f49ab8';
      x.font = `600 18px ${fontFam}`;
      x.fillText('philpegram.com/decision-profile', 76, 578);

      /* Right side 2x2 Quadrant Map */
      drawCanvasQuadrant(x, 700, 120, 424, 340, r.e, r.g, r.key, fontFam);
    } else {
      /* PORTRAIT 1080x1350 (ideal for LinkedIn mobile & WhatsApp) */
      x.fillStyle = '#f49ab8';
      x.font = `600 26px ${fontFam}`;
      x.fillText(modeLine.toUpperCase(), 84, 114);

      x.fillStyle = '#f7f4ec';
      x.font = `700 46px ${fontFam}`;
      x.fillText(who, 84, 178);

      /* Top Score + Calibration cards */
      x.fillStyle = '#1c2240';
      roundRect(x, 84, 224, 436, 220, 22); x.fill();
      roundRect(x, 560, 224, 436, 220, 22); x.fill();

      x.fillStyle = '#f49ab8';
      x.font = `600 20px ${fontFam}`;
      x.fillText('1 · REASONING SCORE', 116, 268);
      x.font = `800 120px ${fontFam}`;
      x.fillText(String(r.score), 116, 396);
      x.fillStyle = '#a9aecb';
      x.font = `500 44px ${fontFam}`;
      x.fillText('/ 9', 208, 396);

      x.fillStyle = '#f49ab8';
      x.font = `600 20px ${fontFam}`;
      x.fillText('2 · CALIBRATION', 592, 268);
      x.fillStyle = '#f7f4ec';
      x.font = `700 40px ${fontFam}`;
      x.fillText(r.cal.verdict, 592, 336);
      x.fillStyle = '#f49ab8';
      x.font = `700 32px ${fontFam}`;
      x.fillText(`Score ${r.cal.cbm >= 0 ? '+' : ''}${r.cal.cbm} / 27`, 592, 384);
      x.fillStyle = '#a9aecb';
      x.font = `500 22px ${fontFam}`;
      x.fillText(`${r.cal.confMisses} high-certainty ${r.cal.confMisses === 1 ? 'miss' : 'misses'}`, 592, 420);

      /* 3x3 Calibration Grid panel */
      x.fillStyle = '#1c2240';
      roundRect(x, 84, 476, 912, 194, 22); x.fill();
      ['verbal', 'numerical', 'abstract'].forEach((b, row) => {
        const y = 510 + row * 50;
        x.fillStyle = '#f7f4ec';
        x.font = `600 24px ${fontFam}`;
        x.fillText(`${BAT[b]}`, 120, y + 28);
        x.fillStyle = '#a9aecb';
        x.fillText(`${r.per[b]}/3`, 280, y + 28);
        r.cal.perBat[b].forEach((code, col) => {
          x.fillStyle = SQ_COL[code];
          roundRect(x, 380 + col * 52, y, 38, 38, 9);
          x.fill();
        });
      });
      /* Mini legend on right of grid panel */
      [['hi_ok', 'Certain/Likely hit'], ['lo_ok', 'Hunch hit'], ['lo_no', 'Hunch/Likely miss'], ['conf_no', 'Confident miss']].forEach((pair, idx) => {
        const y = 508 + idx * 36;
        x.fillStyle = SQ_COL[pair[0]];
        roundRect(x, 600, y, 22, 22, 5); x.fill();
        x.fillStyle = '#a9aecb';
        x.font = `500 20px ${fontFam}`;
        x.fillText(pair[1], 634, y + 18);
      });

      /* 3. Decision Style + Quadrant Map */
      x.fillStyle = '#f49ab8';
      x.font = `600 22px ${fontFam}`;
      x.fillText('3 · DECISION STYLE (NOT A SCORE)', 84, 730);
      x.fillStyle = '#f7f4ec';
      x.font = `700 48px ${fontFam}`;
      x.fillText(A.name, 84, 788);
      x.fillStyle = '#a9aecb';
      x.font = `500 24px ${fontFam}`;
      x.fillText(`${r.quad} · ${r.adapt.label}`, 84, 828);

      drawCanvasQuadrant(x, 84, 864, 912, 340, r.e, r.g, r.key, fontFam);

      x.fillStyle = '#f49ab8';
      x.font = `600 24px ${fontFam}`;
      x.fillText('philpegram.com/decision-profile', 84, 1272);
      x.fillStyle = '#a9aecb';
      x.font = `500 20px ${fontFam}`;
      x.fillText('Zero tracking · Free six-minute diagnostic', 610, 1272);
    }

    return new Promise((resolve) => c.toBlob((blob) => resolve(blob), 'image/png'));
  }

  function drawCanvasQuadrant(x, ox, oy, w, h, e, g, key, fontFam) {
    const gap = 14, qw = (w - gap) / 2, qh = (h - gap) / 2;
    const boxes = [
      { k: 'experimenter', bx: ox, by: oy, l1: 'Evidence-first', l2: 'Autonomy-led' },
      { k: 'architect', bx: ox + qw + gap, by: oy, l1: 'Evidence-first', l2: 'Governance-led' },
      { k: 'operator', bx: ox, by: oy + qh + gap, l1: 'Speed-first', l2: 'Autonomy-led' },
      { k: 'steward', bx: ox + qw + gap, by: oy + qh + gap, l1: 'Speed-first', l2: 'Governance-led' }
    ];
    boxes.forEach((b) => {
      const on = b.k === key;
      x.fillStyle = on ? '#f49ab8' : '#1c2240';
      roundRect(x, b.bx, b.by, qw, qh, 18);
      x.fill();
      x.fillStyle = on ? '#1c2240' : '#a9aecb';
      x.font = `600 20px ${fontFam}`;
      x.textAlign = 'center';
      x.fillText(b.l1, b.bx + qw / 2, b.by + qh / 2 - 6);
      x.fillText(b.l2, b.bx + qw / 2, b.by + qh / 2 + 20);
    });
    x.textAlign = 'left';
    const px = ox + 28 + (g / 6) * (w - 56);
    const py = oy + h - 28 - (e / 6) * (h - 56);
    x.beginPath();
    x.arc(px, py, 14, 0, Math.PI * 2);
    x.fillStyle = '#f7f4ec';
    x.fill();
    x.lineWidth = 4;
    x.strokeStyle = '#1c2240';
    x.stroke();
  }

  async function downloadPNG(format) {
    const blob = await renderScorecardCanvas(format);
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `decision-profile-${format}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2500);
    toast(`${format === 'portrait' ? 'Portrait' : 'Landscape'} scorecard downloaded.`);
  }

  async function nativeShareScorecard() {
    const blob = await renderScorecardCanvas('portrait');
    const url = buildShareURL(false);
    const text = buildCaption(true);
    if (blob && navigator.share && typeof File !== 'undefined') {
      const file = new File([blob], 'decision-profile-scorecard.png', { type: 'image/png' });
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: 'Reasoning & Calibration Diagnostic', text: text, files: [file] });
          return;
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
      try {
        await navigator.share({ title: 'Reasoning & Calibration Diagnostic', text: text, url: url });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    /* Graceful fallback on unsupported desktop browsers */
    await downloadPNG('portrait');
    copyText(buildCaption(SHARE_FORMAT === 'link'), 'Scorecard PNG downloaded and caption copied.');
  }

  /* ---------- Incoming Challenge / Team Banner Wiring on Page Load ---------- */
  function initIncomingBanner() {
    INCOMING = parseIncomingURL();
    if (!INCOMING) return;
    const banner = $('dpBanner');
    const txt = $('dpBannerText');
    if (INCOMING.kind === 'team' && INCOMING.team.length >= 2) {
      const names = INCOMING.team.slice(0, 2).map((m) => m.name).join(', ');
      const extra = INCOMING.team.length > 2 ? ` and ${INCOMING.team.length - 2} more` : '';
      txt.textContent = `Team Map invite: ${names}${extra} completed this exact set. Take it to plot yourself on their shared decision map.`;
      $('dpAccept').textContent = 'Join Team Map';
    } else if (INCOMING.kind === 'challenge_v2' && INCOMING.team.length === 1) {
      const c = INCOMING.team[0];
      txt.textContent = `${c.name} challenged you on this exact set: ${c.score}/9 (${c.cbm >= 0 ? '+' : ''}${c.cbm} calibration, ${ARCH[c.key].name}).`;
      $('dpAccept').textContent = 'Accept challenge';
    } else if (INCOMING.kind === 'seeded') {
      txt.textContent = `Shared set active (seed ${INCOMING.seed}). Take the exact same questions to compare results.`;
      $('dpAccept').textContent = 'Start this set';
    } else if (INCOMING.kind === 'legacy' && INCOMING.challenger) {
      const c = INCOMING.challenger;
      txt.textContent = `${c.name} scored ${c.score}/9 (${ARCH[c.key].name}) and challenged you to beat it.`;
      $('dpAccept').textContent = 'Accept challenge';
    } else {
      return;
    }
    banner.hidden = false;
  }

  /* ---------- Radiogroup Roving Tabindex Helper ---------- */
  function wireSegmentedGroup(ids, handler) {
    ids.forEach((id, idx) => {
      const el = $(id);
      el.addEventListener('click', () => handler(idx));
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
          ev.preventDefault();
          const nxt = (idx + 1) % ids.length;
          handler(nxt);
          $(ids[nxt]).focus();
        } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
          ev.preventDefault();
          const prv = (idx - 1 + ids.length) % ids.length;
          handler(prv);
          $(ids[prv]).focus();
        }
      });
    });
  }

  /* ---------- Init ---------- */
  function init() {
    initIncomingBanner();

    const dailyTag = $('dpDailyNum');
    if (dailyTag) dailyTag.textContent = `#${DAILY.num}`;

    wireSegmentedGroup(['dpModeDaily', 'dpModeFresh', 'dpModeAdaptive'], (idx) => {
      S_IGNORE_INVITE = true;
      setRunMode(['daily', 'fresh', 'adaptive'][idx]);
    });
    wireSegmentedGroup(['dpPaceTimed', 'dpPaceExt', 'dpPaceUntimed'], (idx) => {
      setPace(['timed', 'extended', 'untimed'][idx]);
    });

    /* Check sessionStorage for interrupted attempt */
    const snap = loadSession();
    if (snap) {
      show('dpResumeBox', true);
      $('dpResumeBtn').addEventListener('click', () => { show('dpResumeBox', false); start(snap); });
      $('dpDiscardBtn').addEventListener('click', () => { clearSession(); show('dpResumeBox', false); });
    }

    $('dpStart').addEventListener('click', () => start(null));
    $('dpAccept').addEventListener('click', () => {
      S_IGNORE_INVITE = false;
      show('dpBanner', false);
      start(null);
    });
    $('dpClose').addEventListener('click', () => {
      S_IGNORE_INVITE = true;
      show('dpBanner', false);
      setRunMode(activeRunMode());
    });

    /* Option radiogroup clicks + WAI-ARIA arrow-key roving tabindex */
    $('dpOpts').addEventListener('click', (ev) => {
      const b = ev.target.closest('.dp-opt');
      if (b) choose(+b.dataset.i, false);
    });
    $('dpOpts').addEventListener('keydown', (ev) => {
      const b = ev.target.closest('.dp-opt');
      if (!b || !S) return;
      const len = S.qs[S.i].options.length;
      const cur = +b.dataset.i;
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') {
        ev.preventDefault(); choose((cur + 1) % len, true);
      } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') {
        ev.preventDefault(); choose((cur - 1 + len) % len, true);
      }
    });

    /* One-tap Confidence-Based Marking buttons */
    $('dpConfBar').addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-c]');
      if (b) commit(false, +b.dataset.c);
    });
    $('dpGo').addEventListener('click', () => commit(false, 0));

    $('dpHideClock').addEventListener('click', () => {
      if (!S) return;
      S.hideClock = !S.hideClock;
      show('dpClockWrap', !S.hideClock);
      show('dpTrack', !S.hideClock);
      $('dpHideClock').textContent = S.hideClock ? 'Show clock' : 'Hide clock';
      $('dpHideClock').setAttribute('aria-pressed', String(S.hideClock));
      saveSession();
    });

    $('dpRestart').addEventListener('click', () => {
      clearInterval(S && S.timer);
      clearSession();
      show('dpQuiz', false);
      show('dpLanding', true);
    });

    /* Results progressive profiling & share wiring */
    $('dpName').addEventListener('input', updateShareOutputs);
    $('dpCapLink').addEventListener('click', () => {
      SHARE_FORMAT = 'link';
      $('dpCapLink').classList.add('on'); $('dpCapLI').classList.remove('on');
      $('dpCapLink').setAttribute('aria-pressed', 'true'); $('dpCapLI').setAttribute('aria-pressed', 'false');
      updateShareOutputs();
    });
    $('dpCapLI').addEventListener('click', () => {
      SHARE_FORMAT = 'linkedin';
      $('dpCapLI').classList.add('on'); $('dpCapLink').classList.remove('on');
      $('dpCapLI').setAttribute('aria-pressed', 'true'); $('dpCapLink').setAttribute('aria-pressed', 'false');
      updateShareOutputs();
    });

    $('dpNativeShare').addEventListener('click', nativeShareScorecard);
    $('dpCopy2').addEventListener('click', () => copyText($('dpShare').value, 'Caption copied to clipboard.'));
    $('dpCopy').addEventListener('click', () => copyText(buildShareURL(false), 'Seeded challenge link copied.'));
    $('dpTeamCopy').addEventListener('click', () => copyText(buildShareURL(true), 'Team Map link copied. Share it with colleagues to plot everyone on one map.'));
    $('dpPngPort').addEventListener('click', () => downloadPNG('portrait'));
    $('dpPngLand').addEventListener('click', () => downloadPNG('landscape'));
    $('dpWA').addEventListener('click', () => window.open('https://wa.me/?text=' + encodeURIComponent(buildCaption(true)), '_blank', 'noopener'));
    $('dpX').addEventListener('click', () => window.open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(buildCaption(true)), '_blank', 'noopener'));
    $('dpLI').addEventListener('click', async () => {
      await downloadPNG('portrait');
      copyText(buildCaption(false), 'Portrait PNG downloaded + link-free caption copied. Upload the PNG directly to your LinkedIn post.');
      window.open('https://www.linkedin.com/feed/?shareActive=true', '_blank', 'noopener');
    });

    $('dpRetakeFresh').addEventListener('click', () => {
      S_IGNORE_INVITE = true;
      setRunMode('fresh');
      show('dpResults', false); show('dpLanding', true);
      window.scrollTo({ top: $('dpTop').offsetTop, behavior: 'smooth' });
    });
    $('dpTryAdaptive').addEventListener('click', () => {
      S_IGNORE_INVITE = true;
      setRunMode('adaptive');
      start(null);
    });

    $('dpOpen').addEventListener('click', () => $('dpReview').querySelectorAll('details').forEach((d) => { d.open = true; }));
    $('dpShut').addEventListener('click', () => $('dpReview').querySelectorAll('details').forEach((d) => { d.open = false; }));

    /* Global keyboard shortcuts during quiz */
    document.addEventListener('keydown', (ev) => {
      if ($('dpQuiz').hidden || !S) return;
      if (ev.target && /INPUT|TEXTAREA/.test(ev.target.tagName)) return;
      const q = S.qs[S.i];
      const num = parseInt(ev.key, 10);
      if (num >= 1 && num <= q.options.length && !S.waitingNext) {
        choose(num - 1, false);
        return;
      }
      if (q.scored && !S.waitingNext && S.sel >= 0) {
        const k = ev.key.toLowerCase();
        if (k === 'h') { ev.preventDefault(); commit(false, 1); }
        else if (k === 'l') { ev.preventDefault(); commit(false, 2); }
        else if (k === 'c') { ev.preventDefault(); commit(false, 3); }
      } else if (ev.key === 'Enter' && !(ev.target && ev.target.tagName === 'BUTTON')) {
        if (!q.scored || S.waitingNext) commit(false, 0);
      }
    });

    setRunMode('daily');
    setPace('timed');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
