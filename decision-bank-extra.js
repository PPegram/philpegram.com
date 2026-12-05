/* Commercial rationality, data-trap, and extended reasoning bank
   for philpegram.com/decision-profile.
   Exposes window.DPBankExtra.build(R), taking the caller's deterministic RNG
   toolkit so Daily Check, Rematch, and Team links reproduce identical items
   while option positions shuffle locally. Zero external dependencies. */
(function () {
  'use strict';

  function build(R) {
    const rnd = R.rnd;
    const pick = R.pick;
    const shuffle = R.shuffle;
    const draw = R.draw;
    const esc = R.esc;
    const fmt = R.fmt;
    const opt = R.opt;
    const mk = R.mk;
    const uniq = R.uniq;

    const gbp = (n) => '£' + fmt(n);
    const strOpts = (ok, bad, lureIdx) => {
      const list = [opt(ok, 1)].concat(bad.map((b, i) => opt(b, 0, { lure: i === lureIdx })));
      return list;
    };
    const ordinal = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

    function intNums(ok, cands, f, lureVal) {
      f = f || fmt;
      const w = [];
      cands.forEach((c) => {
        if (Number.isFinite(c) && Number.isInteger(c) && c > 0 && c !== ok && w.indexOf(c) < 0) w.push(c);
      });
      for (let d = 1; w.length < 3; d++) {
        [ok + d, ok - d].forEach((c) => {
          if (c > 0 && c !== ok && w.indexOf(c) < 0 && w.length < 3) w.push(c);
        });
      }
      return [opt(f(ok), 1)].concat(w.slice(0, 3).map((n) => opt(f(n), 0, { lure: lureVal !== undefined && n === lureVal })));
    }

    /* ================================================================
       VERBAL BATTERY (Tier 1: 30s, Tier 2: 45s, Tier 3: 60s)
       ================================================================ */

    const BRACKET = [
      { l: 'SUN', r: 'OUT', ok: 'BURN', bad: ['LIGHT', 'WORK', 'ROOM'], w: 'sunburn and burnout' },
      { l: 'BOOK', r: 'LOAD', ok: 'CASE', bad: ['MARK', 'WORM', 'PAY'], w: 'bookcase and caseload' },
      { l: 'HAND', r: 'PIPE', ok: 'BAG', bad: ['BOOK', 'RAIL', 'WIND'], w: 'handbag and bagpipe' },
      { l: 'FIRE', r: 'SHOP', ok: 'WORK', bad: ['PLACE', 'FLY', 'TALK'], w: 'firework and workshop' },
      { l: 'SKY', r: 'UP', ok: 'LINE', bad: ['DIVE', 'BLUE', 'SET'], w: 'skyline and lineup' },
      { l: 'BLACK', r: 'BOX', ok: 'MAIL', bad: ['BOARD', 'TOP', 'POST'], w: 'blackmail and mailbox' },
      { l: 'OVER', r: 'LINE', ok: 'HEAD', bad: ['COAT', 'TAKE', 'SHOT'], w: 'overhead and headline' },
      { l: 'DOOR', r: 'HOP', ok: 'BELL', bad: ['MAT', 'WAY', 'BUNNY'], w: 'doorbell and bellhop' },
      { l: 'AIR', r: 'HOLE', ok: 'PORT', bad: ['LINE', 'BAG', 'KEY'], w: 'airport and porthole' },
      { l: 'WATER', r: 'OUT', ok: 'FALL', bad: ['MARK', 'MELON', 'LOOK'], w: 'waterfall and fallout' },
      { l: 'BACK', r: 'AGE', ok: 'PACK', bad: ['HAND', 'LOG', 'FIRE'], w: 'backpack and package' },
      { l: 'CROSS', r: 'PLAY', ok: 'WORD', bad: ['BOW', 'ROAD', 'CHECK'], w: 'crossword and wordplay' }
    ];
    function genBracket() {
      const it = draw('bracket', BRACKET);
      return mk({
        battery: 'verbal', tier: 1, diff: 1, construct: 'gc', sub: 'Bridge word',
        stimulusHTML: `<div class='dp-pair'><div><small>Left word</small><b>${it.l}</b></div><div><small>Right word</small><b>${it.r}</b></div></div>`,
        prompt: 'Which word completes a new word or phrase after the left word, and another before the right word?',
        options: strOpts(it.ok, it.bad),
        why: `${it.ok[0] + it.ok.slice(1).toLowerCase()} gives ${it.w}. Each other option works on one side only.`
      });
    }

    const ANALOGY = [
      { s: 'thermometer is to temperature as barometer is to', ok: 'pressure', bad: ['weather', 'altitude', 'storm'], why: 'A thermometer measures temperature, and a barometer measures air pressure.' },
      { s: 'cartographer is to map as composer is to', ok: 'score', bad: ['orchestra', 'audience', 'conductor'], why: 'A cartographer produces a map. A composer produces a score.' },
      { s: 'fission is to split as fusion is to', ok: 'join', bad: ['burn', 'break', 'release'], why: 'Fission means splitting a nucleus, and fusion means joining nuclei.' },
      { s: 'ornithology is to birds as entomology is to', ok: 'insects', bad: ['plants', 'fish', 'rocks'], why: 'Ornithology is the study of birds. Entomology is the study of insects.' },
      { s: 'gram is to kilogram as millimetre is to', ok: 'metre', bad: ['centimetre', 'litre', 'micrometre'], why: 'There are 1,000 grams in a kilogram and 1,000 millimetres in a metre.' },
      { s: 'meticulous is to careless as frugal is to', ok: 'wasteful', bad: ['thrifty', 'poor', 'mean'], why: 'Meticulous and careless are opposites. The opposite of frugal is wasteful. "Thrifty" is a synonym.' },
      { s: 'scalpel is to surgeon as chisel is to', ok: 'sculptor', bad: ['hospital', 'stone', 'patient'], why: 'A surgeon uses a scalpel. A sculptor uses a chisel.' },
      { s: 'hypothesis is to experiment as forecast is to', ok: 'actuals', bad: ['spreadsheet', 'optimism', 'budget'], why: 'An experiment tests a hypothesis against reality; actuals test a forecast against reality.' },
      { s: 'denominator is to rate as baseline is to', ok: 'uplift', bad: ['target', 'revenue', 'sample'], why: 'A rate cannot be interpreted without its denominator, and an uplift cannot be interpreted without its baseline.' },
      { s: 'proxy is to target as symptom is to', ok: 'cause', bad: ['treatment', 'chart', 'diagnosis'], why: 'A proxy stands in for an underlying target, just as a symptom stands in for an underlying cause.' }
    ];
    function genAnalogy() {
      const it = draw('analogy', ANALOGY);
      return mk({
        battery: 'verbal', tier: 1, diff: 1, construct: 'gc', sub: 'Analogy',
        prompt: `Complete the analogy: ${it.s} ...`,
        options: strOpts(it.ok, it.bad),
        why: it.why
      });
    }

    /* Balanced 12-item T/F/Cannot Say bank: 4 True, 4 False, 4 Cannot say */
    const TFC = [
      { p: 'Every campaign launched this year was tested on a holdout group. Campaigns tested on a holdout group are reported with confidence intervals. The spring campaign launched this year.', s: 'The spring campaign is reported with a confidence interval.', a: 'True', lure: '', why: 'Launched this year means tested on a holdout group, which means reported with confidence intervals.' },
      { p: 'No survey with fewer than 100 responses is published. Some surveys with more than 100 responses are not published.', s: 'Every survey with more than 100 responses is published.', a: 'False', lure: 'Cannot say', why: 'The second sentence explicitly states that some larger surveys are not published.' },
      { p: 'Most customers who churn contacted support in their final month. Priya\'s account churned last month.', s: 'Priya contacted support in her final month.', a: 'Cannot say', lure: 'True', why: '"Most" leaves room for exceptions, so Priya may or may not have contacted support.' },
      { p: 'Any discount above 15% needs pricing team approval. The loyalty offer is a 20% discount.', s: 'The loyalty offer needs pricing team approval.', a: 'True', lure: '', why: '20% is above 15%, so the approval rule applies directly.' },
      { p: 'Revenue per customer rose 6% while the number of customers fell 8%.', s: 'Total revenue fell.', a: 'True', lure: 'Cannot say', why: 'Total revenue multiplies by 1.06 × 0.92 = 0.9752, a drop of about 2.5%.' },
      { p: 'Teams that adopted the new tool shipped faster than teams that did not. Team Orion shipped faster than Team Vega.', s: 'Team Orion adopted the new tool.', a: 'Cannot say', lure: 'True', why: 'This affirms the consequent. Team Orion could be faster for other reasons.' },
      { p: 'Only people with an audit badge can open the vault. Sam opened the vault.', s: 'Sam holds an audit badge.', a: 'True', lure: '', why: '"Only" makes the audit badge a necessary condition for opening the vault.' },
      { p: 'If the sample is biased, the average is unreliable. The average is unreliable.', s: 'The sample is biased.', a: 'Cannot say', lure: 'True', why: 'The rule runs one way. An unreliable average can come from small sample size or outliers rather than bias.' },
      { p: 'Every pilot in the study passed the medical. Sam did not pass the medical.', s: 'Sam is a pilot in the study.', a: 'False', lure: 'Cannot say', why: 'By contrapositive, if Sam were a pilot in the study, Sam would have passed the medical.' },
      { p: 'All quarterly forecasts submitted after Friday are excluded from the board pack. Region North submitted its forecast on Saturday.', s: 'Region North\'s forecast is included in the board pack.', a: 'False', lure: '', why: 'Saturday is after Friday, so the forecast is excluded rather than included.' },
      { p: 'None of the legacy billing scripts run on the new cloud cluster. Script 14 runs on the new cloud cluster.', s: 'Script 14 is a legacy billing script.', a: 'False', lure: '', why: 'Since no legacy script runs on the new cluster, Script 14 cannot be a legacy billing script.' },
      { p: 'Every region that met its retention target also reduced call wait times. Region West reduced call wait times.', s: 'Region West met its retention target.', a: 'Cannot say', lure: 'True', why: 'Reducing call wait times is a consequence of meeting the target in this rule, not proof that the target was met.' }
    ];
    function genTFC() {
      const it = draw('tfc', TFC);
      return mk({
        keepOrder: true, battery: 'verbal', tier: 2, diff: 2, construct: 'gc', sub: 'True, false or cannot say',
        stimulusHTML: `<div class='dp-passage'><small>Passage</small><p>${esc(it.p)}</p><small>Statement</small><p><b>${esc(it.s)}</b></p></div>`,
        prompt: 'Using only the passage, is the statement true, false, or cannot say?',
        options: ['True', 'False', 'Cannot say'].map((x) => opt(x, x === it.a, { lure: x === it.lure })),
        why: it.why,
        playbookLink: { label: 'Data Playbook 1.5: What you can and cannot claim', href: '/playbook' }
      });
    }

    /* Belief-Bias Syllogisms (Stanovich & West CART) */
    const BELIEF = [
      {
        p: 'All evidence-led teams keep decision logs. Some slow teams keep decision logs.',
        q: 'Assuming the premises are strictly true, does it logically follow that some slow teams are evidence-led?',
        ok: 'No, it does not follow logically.',
        bad: [
          'Yes, because both groups share the habit of keeping decision logs.',
          'Yes, provided the slow teams review their logs quarterly.',
          'Only if most evidence-led teams are also slow.'
        ],
        lureIdx: 0,
        why: 'Sharing a property (keeping logs) does not guarantee overlap between the two categories. This is the undistributed middle fallacy; it feels plausible in real life, which is why belief bias pulls readers toward "Yes".'
      },
      {
        p: 'No well-governed project misses a legal deadline. Some profitable projects miss a legal deadline.',
        q: 'Assuming only these two premises, which conclusion must follow?',
        ok: 'Some profitable projects are not well-governed.',
        bad: [
          'Most profitable projects are well-governed.',
          'No well-governed project is profitable.',
          'Missing a legal deadline makes a project more profitable.'
        ],
        lureIdx: 0,
        why: 'The profitable projects that missed a legal deadline cannot belong to the well-governed group. The lure ("most profitable projects are well-governed") sounds sensible in practice, yet nothing in the premises supports it.'
      },
      {
        p: 'All things that run on clean data are accurate. No executive slide deck is accurate.',
        q: 'Assuming these premises are strictly true (even if exaggerated), which conclusion is logically valid?',
        ok: 'No executive slide deck runs on clean data.',
        bad: [
          'Some executive slide decks run on clean data, because executives use real metrics.',
          'Nothing that is accurate can appear in a slide deck.',
          'No conclusion follows because the second premise is unrealistic.'
        ],
        lureIdx: 0,
        why: 'Logical validity depends strictly on structure, not whether a premise matches everyday life. If every clean-data output is accurate and no deck is accurate, no deck can run on clean data.'
      },
      {
        p: 'All mature analytics functions measure incrementality. Some teams that measure incrementality have small budgets.',
        q: 'Assuming only the premises above, which conclusion necessarily follows?',
        ok: 'None of the other statements necessarily follows.',
        bad: [
          'Some mature analytics functions have small budgets.',
          'All teams with small budgets measure incrementality.',
          'No team with a large budget fails to measure incrementality.'
        ],
        lureIdx: 0,
        why: 'Even though mature teams with small budgets certainly exist in the real world, the premises allow the "small-budget incrementality" teams to be entirely outside the "mature analytics" group.'
      },
      {
        p: 'Every metric that gets tied to executive bonuses becomes distorted. Customer satisfaction is tied to executive bonuses.',
        q: 'Assuming the premises are strictly true, which statement must follow?',
        ok: 'Customer satisfaction becomes distorted.',
        bad: [
          'Customer satisfaction remains reliable if audited independently.',
          'Only metrics tied to executive bonuses become distorted.',
          'Removing bonuses guarantees customer satisfaction will improve.'
        ],
        lureIdx: 0,
        why: 'Under strict deduction, the conclusion follows directly by modus ponens. Adding real-world caveats like "if audited independently" breaks the premise "Every metric...".'
      },
      {
        p: 'Some customer surveys have high response rates. All tools with high response rates are short.',
        q: 'Assuming only these premises, which statement necessarily follows?',
        ok: 'Some customer surveys are short.',
        bad: [
          'All short customer surveys have high response rates.',
          'Most customer surveys are too long to get responses.',
          'No long survey is read by customers.'
        ],
        lureIdx: 0,
        why: 'The customer surveys that have high response rates must also be short. Reversing the second rule ("all short surveys have high response rates") is an invalid converse, even though it sounds plausible.'
      }
    ];
    function genBeliefBias() {
      const it = draw('belief', BELIEF);
      return mk({
        battery: 'verbal', tier: 2, diff: 2, construct: 'crt', sub: 'Belief-bias logic',
        stimulusHTML: `<div class='dp-passage'><small>Premises (treat as strictly true)</small><p>${esc(it.p)}</p></div>`,
        prompt: it.q,
        options: strOpts(it.ok, it.bad, it.lureIdx),
        why: it.why,
        playbookLink: { label: 'Data Playbook 1.5: Separating plausible stories from logic', href: '/playbook' }
      });
    }

    /* Verbal Cognitive Reflection (CRT-2 inspired, unexposed commercial framing) */
    const CRTV = [
      {
        p: 'In a quarterly sales league table, you overtake the regional manager currently sitting in second place.',
        q: 'What place are you in now?',
        ok: 'Second place',
        bad: ['First place', 'Third place', 'Tied for first'],
        lureIdx: 0,
        why: 'If you pass the person in second place, you take their spot in second place. "First place" is the classic intuitive snap answer (System 1 lure).'
      },
      {
        p: 'An analyst runs a backup script that takes 6 minutes for 6 regional tables running in parallel on separate workers. Each table runs independently at the same speed.',
        q: 'How long will 60 regional tables take running in parallel on 60 identical workers?',
        ok: '6 minutes',
        bad: ['60 minutes', '36 minutes', '10 minutes'],
        lureIdx: 0,
        why: 'Because each worker handles one table in parallel, adding workers scales capacity 1-for-1: every table still takes 6 minutes.'
      },
      {
        p: 'A product team notices that the final week of a 4-week migration doubles the total records moved each day. The migration finishes completely on Day 28.',
        q: 'On which day was the migration halfway done?',
        ok: 'Day 27',
        bad: ['Day 14', 'Day 21', 'Day 26'],
        lureIdx: 0,
        why: 'If the total doubles every day, reaching 100% on Day 28 means it was at 50% exactly one day earlier, on Day 27. "Day 14" treats exponential growth as linear.'
      },
      {
        p: 'A director asks: "How many cubic metres of soil are inside an empty cable trench measuring 2 metres wide, 3 metres long, and 1 metre deep?"',
        q: 'What is the correct answer?',
        ok: '0 cubic metres',
        bad: ['6 cubic metres', '3 cubic metres', '12 cubic metres'],
        lureIdx: 0,
        why: 'An empty trench contains no soil. Multiplying 2 × 3 × 1 = 6 calculates the volume of the hole, not the soil inside it.'
      },
      {
        p: 'A SaaS vendor buys a legacy tool for £60,000, sells it for £70,000, buys it back a year later for £80,000, and finally sells it for £90,000.',
        q: 'Ignoring tax and financing, how much net profit did the vendor make across all four transactions?',
        ok: '£20,000 profit',
        bad: ['£10,000 profit', '£30,000 profit', 'Broke even (£0)'],
        lureIdx: 0,
        why: 'Treat it as two separate trades: £70k − £60k = +£10k, and £90k − £80k = +£10k. Total cash out is £140k and cash in is £160k, giving £20,000 profit. Many people wrongly subtract £10k on the buy-back.'
      },
      {
        p: 'Two analysts, Hannah and Dev, check the same customer table. Hannah finds 12 formatting errors and Dev finds 12 formatting errors. Together they log 18 distinct errors in total.',
        q: 'How many errors did both Hannah and Dev find?',
        ok: '6 errors',
        bad: ['12 errors', '0 errors', '9 errors'],
        lureIdx: 0,
        why: 'By inclusion-exclusion, Overlap = 12 + 12 − 18 = 6 errors found by both.'
      }
    ];
    function genCRTV() {
      const it = draw('crtv', CRTV);
      return mk({
        battery: 'verbal', tier: 2, diff: 2, construct: 'crt', sub: 'Cognitive reflection',
        stimulusHTML: `<div class='dp-passage'><small>Quick check</small><p>${esc(it.p)}</p></div>`,
        prompt: it.q,
        options: strOpts(it.ok, it.bad, it.lureIdx),
        why: it.why,
        playbookLink: { label: 'Data Playbook 1.5: Slowing down intuitive reads', href: '/playbook' }
      });
    }

    /* Commercial Causal & Statistical Traps (Tier 3: 60s) */
    const TRAPS = [
      {
        tag: 'Survivorship bias',
        p: 'After a rocky billing migration, your quarterly satisfaction survey stays flat at 78% among active customers. Leadership concludes the migration caused no lasting harm. Meanwhile, 14% of affected customers cancelled before the survey went out.',
        q: 'What is the sharpest methodological flaw in leadership\'s conclusion?',
        ok: 'Survivorship bias: the most dissatisfied customers left the base before they could be surveyed.',
        bad: [
          'The 78% score is still valid as a measure of how the migration felt to the whole cohort.',
          'Quarterly surveys should be switched to a 10-point scale to detect migration issues.',
          'A 14% cancellation rate is too small to alter an average satisfaction score.'
        ],
        lureIdx: 0,
        why: 'Measuring only remaining customers systematically removes the people hurt most by the migration. Even a steep drop in experience can leave active-base satisfaction flat when unhappy customers exit.',
        link: { label: 'Data Playbook 1.4: Checking who is missing from the sample', href: '/playbook' }
      },
      {
        tag: 'Multiple comparisons',
        p: 'A marketing team runs an A/B test with zero overall lift. Determined to find an insight, an analyst slices the data across 40 customer segments and discovers one sub-segment with a statistically significant lift (p = 0.03). They propose rolling out a bespoke campaign for that segment.',
        q: 'What is the main statistical risk in acting on this finding straight away?',
        ok: 'Multiple comparisons: testing 40 slices at p < 0.05 produces about two false positives by chance alone.',
        bad: [
          'A p-value of 0.03 guarantees a 97% probability that the segment lift is real.',
          'Segment cuts are only valid when the overall test is also statistically significant.',
          'The team should lower the confidence threshold to p < 0.10 to find more winning segments.'
        ],
        lureIdx: 0,
        why: 'At a 5% false-positive threshold, running 40 post-hoc cuts yields an expected 2 spurious "wins" even if the change does nothing. And p = 0.03 is the probability of data this extreme under the null, not a 97% chance the effect is real.',
        link: { label: 'Data Playbook 1.4: Separate signal from noise', href: '/playbook' }
      },
      {
        tag: 'Goodhart\'s Law',
        p: 'To cut customer support costs, a contact centre starts rewarding agents solely on Average Handling Time (AHT). Within six weeks, AHT drops 28%, yet total weekly call volume climbs 19% and customer churn edges up.',
        q: 'Which mechanism best explains this pattern?',
        ok: 'Goodhart\'s Law: optimising a speed proxy encouraged premature hang-ups and repeat callbacks.',
        bad: [
          'Lower handling time proves the agents resolved issues faster, so the extra calls must be seasonal.',
          'AHT is an invalid metric and should be replaced by total hours logged.',
          'Customers are calling more often because shorter calls made the service more enjoyable.'
        ],
        lureIdx: 0,
        why: 'When a measure becomes a solo target, it stops being a good measure. Without a guardrail metric (such as 7-day repeat contact rate or first-contact resolution), chasing speed creates hidden rework.',
        link: { label: 'KPI Tree Workshop: Adding guardrail metrics', href: '/kpi-tree' }
      },
      {
        tag: 'Regression to the mean',
        p: 'After your worst checkout conversion week in two years, operations launches an emergency banner change on Monday. Conversion rebounds 11% the following week, and the team credits the new banner.',
        q: 'Why should you hesitate before attributing the 11% rebound to the banner?',
        ok: 'Regression to the mean: an extreme outlier week is likely to move back toward normal even with no change.',
        bad: [
          'An 11% weekly jump is far too large to happen without a product intervention.',
          'Banners only influence repeat buyers, not first-time checkout traffic.',
          'Conversion metrics cannot be compared across consecutive weeks.'
        ],
        lureIdx: 0,
        why: 'Intervening right after a record low creates a classic before-and-after illusion. Without a holdout control group, natural reversion toward the historical average looks identical to a successful fix.',
        link: { label: 'Data Playbook 1.5: Correlation, cause and what you can claim', href: '/playbook' }
      },
      {
        tag: 'Selection bias',
        p: 'Customers who download your mobile app renew at 84%, compared with 62% for web-only customers. A product lead proposes spending £400,000 on paid ads pushing every customer to install the app, projecting a 22-percentage-point jump in renewal.',
        q: 'What assumption makes that £400,000 projection unreliable?',
        ok: 'Self-selection: customers who choose to install the app are already more engaged before downloading it.',
        bad: [
          'App users are always younger, so the lift will actually be higher than 22 percentage points.',
          'A 22-point gap across a large customer base is mathematically guaranteed to be causal.',
          'Paid ads cannot drive app installs among existing customers.'
        ],
        lureIdx: 0,
        why: 'Observational correlation mixes the effect of the app with the pre-existing loyalty of the people who voluntarily download it. Only an incremental experiment shows how much renewal the app itself causes.',
        link: { label: 'Data Playbook 1.5: Avoiding self-selection traps', href: '/playbook' }
      },
      {
        tag: 'Denominator neglect',
        p: 'An incident report notes that Device A logged 450 crash tickets last month while Device B logged 150 crash tickets. Engineering proposes halting Device A updates immediately because it is "three times less stable".',
        q: 'What critical piece of information is missing before you can judge relative stability?',
        ok: 'The active user base (denominator) for each device; raw ticket counts ignore exposure.',
        bad: [
          'The average ticket text length submitted by Device A users.',
          'Whether Device A launched earlier in the calendar year than Device B.',
          'Nothing: 450 crashes against 150 proves Device A fails three times more often.'
        ],
        lureIdx: 0,
        why: 'If Device A has 900,000 active users (0.05% crash rate) and Device B has 100,000 (0.15% crash rate), Device B is actually three times less stable. Raw counts without denominators mislead.',
        link: { label: 'Data Playbook 1.4: Denominators and rates', href: '/playbook' }
      }
    ];
    function genDataTrapV() {
      const it = draw('trapv', TRAPS);
      return mk({
        battery: 'verbal', tier: 3, diff: 3, construct: 'causal', sub: 'Commercial data trap',
        stimulusHTML: `<div class='dp-passage'><small>Commercial brief</small><p>${esc(it.p)}</p></div>`,
        prompt: it.q,
        options: strOpts(it.ok, it.bad, it.lureIdx),
        why: it.why,
        playbookLink: it.link
      });
    }

    /* ================================================================
       NUMERICAL BATTERY (Tier 1: 30s, Tier 2: 45s, Tier 3: 60s)
       ================================================================ */

    function genRatio() {
      const r = pick([[2, 3], [3, 5], [4, 5], [3, 7], [2, 5], [5, 7]]);
      const u = pick([20, 30, 40, 50, 60, 80]);
      const second = r[1] * u, total = (r[0] + r[1]) * u;
      return mk({
        battery: 'numerical', tier: 1, diff: 1, construct: 'gq', sub: 'Ratio',
        prompt: `Two regional teams split a bonus pool in the ratio ${r[0]} : ${r[1]}. The second team receives ${gbp(second)}. How large is the whole pool?`,
        options: intNums(total, [r[0] * u, second * 2, total + u, total - u], gbp, second * 2),
        why: `${r[1]} parts equal ${gbp(second)}, so one part is ${gbp(u)}. The pool has ${r[0]} + ${r[1]} = ${r[0] + r[1]} parts, which is ${gbp(total)}.`
      });
    }

    /* Fixed genPercentOf: realistic order-of-magnitude distractors, zero absurd part/p or part*p leaks */
    function genPercentOf() {
      const p = pick([8, 12, 15, 16, 20, 24, 25]);
      const total = 100 * (4 + rnd(26));
      const part = Math.round(total * p / 100);
      const cands = [
        Math.round(total * 0.8),
        Math.round(total * 1.25),
        total - part,
        total + part,
        Math.round(part * (100 + p) / 10)
      ];
      return mk({
        battery: 'numerical', tier: 1, diff: 1, construct: 'gq', sub: 'Percentage of a whole',
        prompt: `${fmt(part)} orders in a batch failed validation. That is ${p}% of the batch. How many orders were in the batch?`,
        options: intNums(total, cands, fmt),
        why: `${p}% of the batch is ${fmt(part)}, so 1% is ${fmt(part / p)} and 100% of the batch is ${fmt(part / p)} × 100 = ${fmt(total)}.`
      });
    }

    /* Fixed genAvgSpeed: integer-only harmonic AND arithmetic means, metric (km/h), marks AM as System 1 lure */
    function genAvgSpeed() {
      const p = pick([[60, 40], [30, 20], [60, 30], [40, 24], [20, 30], [12, 4], [70, 30], [90, 60], [80, 20]]);
      const ok = Math.round(2 * p[0] * p[1] / (p[0] + p[1]));
      const am = Math.round((p[0] + p[1]) / 2);
      return mk({
        battery: 'numerical', tier: 2, diff: 2, construct: 'gq', sub: 'Average speed',
        prompt: `A delivery van drives to a depot at ${p[0]} km/h and returns by the same route at ${p[1]} km/h. What is the average speed for the whole round trip?`,
        options: intNums(ok, [am, ok + 4, Math.max(4, ok - 4), Math.max(p[0], p[1])], (n) => `${fmt(n)} km/h`, am),
        why: `Average speed is total distance divided by total time, not the simple midpoint (${am} km/h). Because you spend longer driving at the slower speed, the true round-trip average is 2 × ${p[0]} × ${p[1]} ÷ (${p[0]} + ${p[1]}) = ${ok} km/h.`
      });
    }

    function genWork() {
      let n, d, m, P;
      do {
        n = pick([3, 4, 5, 6, 8]);
        d = pick([10, 12, 15, 18, 20, 24]);
        P = n * d;
        m = pick([2, 3, 4, 5, 6, 8, 9, 10, 12, 15]);
      } while (m === n || P % m !== 0);
      const ok = P / m;
      const directLure = Math.round(d * m / n);
      return mk({
        battery: 'numerical', tier: 2, diff: 2, construct: 'gq', sub: 'Work rate',
        prompt: `${n} analysts clear a data backlog in ${d} days, all working at the same rate. How many days would ${m} analysts need?`,
        options: intNums(ok, [directLure, ok + 2, d, Math.max(1, ok - 2)], fmt, directLure),
        why: `The job takes ${n} × ${d} = ${P} analyst-days. With ${m} analysts it takes ${P} ÷ ${m} = ${ok} days. More people means fewer days, so direct proportion (${directLure}) runs the wrong way.`
      });
    }

    function genAvg3() {
      let A, B, third;
      do { A = 40 + rnd(21); B = A + 3 + rnd(9); third = 3 * A - 2 * B; } while (third < 5);
      const lure = A - (B - A);
      return mk({
        battery: 'numerical', tier: 2, diff: 2, construct: 'gq', sub: 'Averages',
        prompt: `The mean of three weekly figures is ${A}. The mean of two of them is ${B}. What is the third figure?`,
        options: intNums(third, [lure, 3 * A - B, 2 * B - A, B - A], fmt, lure),
        why: `The three sum to 3 × ${A} = ${3 * A}. The two sum to 2 × ${B} = ${2 * B}. The third is ${3 * A} − ${2 * B} = ${third}.`
      });
    }

    function genAvgUpdate() {
      const n = 4 + rnd(6), M = 1000 + 100 * rnd(10), dl = pick([100, 150, 200, 250, 300]);
      const ok = M + (n + 1) * dl;
      const lure = M + n * dl;
      return mk({
        battery: 'numerical', tier: 2, diff: 2, construct: 'gq', sub: 'Moving average',
        prompt: `A salesperson's average deal size over ${n} deals is ${gbp(M)}. Their next deal lifts the average to ${gbp(M + dl)}. How large was that deal?`,
        options: intNums(ok, [lure, M + dl, M + (n + 2) * dl, M + 2 * dl], gbp, lure),
        why: `After ${n + 1} deals the total is ${n + 1} × ${gbp(M + dl)} = ${gbp((n + 1) * (M + dl))}. Before, it was ${n} × ${gbp(M)} = ${gbp(n * M)}. The new deal is the difference: ${gbp(ok)}.`
      });
    }

    function genPigeon() {
      const b = 8 + rnd(10), k = 6 + rnd(10), g = 6 + rnd(8);
      return mk({
        battery: 'numerical', tier: 2, diff: 2, construct: 'gq', sub: 'Worst-case logic',
        prompt: `A box holds ${b} blue, ${k} black and ${g} grey network cables. They feel identical and you cannot see inside. What is the smallest number you must pull out to be certain of holding at least two grey ones?`,
        options: intNums(b + k + 2, [b + k + 1, b + k, g + 2, b + k + g], fmt, b + k + 1),
        why: `In the worst case you pull out every blue and every black cable first (${b} + ${k} = ${b + k}). The next two must both be grey, giving ${b + k + 2}.`
      });
    }

    function genHandshake() {
      const n = 6 + rnd(9);
      const ok = n * (n - 1) / 2;
      return mk({
        battery: 'numerical', tier: 2, diff: 2, construct: 'gq', sub: 'Counting pairs',
        prompt: `${n} leads at a planning workshop each hold one 1-to-1 sync with every other lead. How many syncs take place in total?`,
        options: intNums(ok, [n * (n - 1), n * n, n * (n + 1) / 2, ok + n], fmt, n * (n - 1)),
        why: `Each lead meets ${n - 1} others, which counts every pair twice. Divide by 2: ${n} × ${n - 1} ÷ 2 = ${ok}.`
      });
    }

    /* Fixed genAwards: guaranteed distinct realistic distractors even for (3, 2) */
    function genAwards() {
      const n = 3 + rnd(3), k = 2 + rnd(2), ok = Math.pow(n, k);
      const cands = [n * k, Math.pow(k, n), ok + n, Math.max(2, ok - n), n * (n + 1), ok * 2];
      return mk({
        battery: 'numerical', tier: 2, diff: 2, construct: 'gq', sub: 'Combinations',
        prompt: `${n} regions compete for ${k} separate quarterly awards. Each award is judged independently, and one region can win more than one. How many different sets of winners are possible?`,
        options: intNums(ok, cands, fmt, n * k),
        why: `Each of the ${k} awards has ${n} possible winners, independently. That gives ${Array(k).fill(n).join(' × ')} = ${ok}.`
      });
    }

    function genOverlap() {
      let a, b, c;
      do { a = 70 + rnd(23); b = 70 + rnd(23); c = 70 + rnd(23); } while (a + b + c - 200 < 5);
      const ok = a + b + c - 200;
      return mk({
        battery: 'numerical', tier: 2, diff: 2, construct: 'gq', sub: 'Minimum overlap',
        prompt: `100 customers were surveyed. ${a} use mobile, ${b} use desktop and ${c} use a tablet. What is the smallest number who could use all three?`,
        options: intNums(ok, [Math.min(a, b, c) - 50, ok + 10, 100 - ok, Math.max(1, ok - 5)], fmt),
        why: `The non-users are ${100 - a}, ${100 - b} and ${100 - c}, totalling ${300 - a - b - c}. At most that many customers lack at least one device, so at least 100 − ${300 - a - b - c} = ${ok} use all three.`
      });
    }

    /* Numerical Cognitive Reflection (Procedural commercial CRT) */
    function genCRTN() {
      const variant = rnd(3);
      if (variant === 0) {
        /* Pricing bundle difference (parameterised non-standard bat-and-ball structure) */
        const base = pick([5, 10, 15, 20, 25]);
        const gap = pick([100, 120, 160, 200]);
        const total = 2 * base + gap;
        const lure = total - gap; /* i.e., 2 * base! Wait: total - gap = 2*base; intuitive lure is total - gap = 2*base? Let's check classic: £110 total, £100 more -> lure is £10, answer is £5. Yes: lure = total - gap = 2 * base! */
        return mk({
          battery: 'numerical', tier: 2, diff: 2, construct: 'crt', sub: 'Pricing reflection',
          prompt: `A software licence and onboarding fee cost ${gbp(total)} together. The licence costs ${gbp(gap)} more than the onboarding fee. How much is the onboarding fee?`,
          options: intNums(base, [lure, Math.round(gap / 2), base + 10, Math.max(1, base - 5)], gbp, lure),
          why: `Call the onboarding fee x. Then x + (x + ${gbp(gap)}) = ${gbp(total)}, so 2x = ${gbp(total - gap)} and x = ${gbp(base)}. The quick answer (${gbp(lure)}) leaves a gap of only ${gbp(total - 2 * lure)} instead of ${gbp(gap)}.`,
          playbookLink: { label: 'Data Playbook 1.5: Checking intuitive arithmetic', href: '/playbook' }
        });
      } else if (variant === 1) {
        /* Margin / break-even recovery percentage */
        const drop = pick([20, 25, 50]);
        const ok = Math.round((drop / (100 - drop)) * 100);
        const lure = drop;
        const cands = [lure, ok + 10, Math.max(5, ok - 10), drop * 2];
        return mk({
          battery: 'numerical', tier: 2, diff: 2, construct: 'crt', sub: 'Recovery rate',
          prompt: `A product line's monthly revenue drops by ${drop}%. By what percentage must it now rise to get back to its starting level?`,
          options: intNums(ok, cands, (n) => `${n}%`, lure),
          why: `After a ${drop}% drop, revenue sits at ${100 - drop}% of its start. To recover ${drop} points from a base of ${100 - drop}, it must grow by ${drop} ÷ ${100 - drop} = ${ok}%. Rising by ${drop}% leaves you short.`,
          playbookLink: { label: 'Data Playbook 1.4: Watch the shifting base', href: '/playbook' }
        });
      } else {
        /* Price cut vs volume needed to hold gross profit */
        const margin = pick([40, 50]);
        const cut = 10;
        const newM = margin - cut;
        /* Margin 40 -> 30: need 40/30 = +33% (skip non-int). Use clean integers:
           margin 40, cut 20 -> newM 20 -> +100%
           margin 50, cut 10 -> newM 40 -> +25%
           margin 60, cut 20 -> newM 40 -> +50%
           margin 30, cut 10 -> newM 20 -> +50%
           margin 50, cut 25 -> newM 25 -> +100% */
        const spec = pick([[50, 10, 25], [60, 20, 50], [30, 10, 50], [40, 20, 100]]);
        const m0 = spec[0], dc = spec[1], ok = spec[2];
        return mk({
          battery: 'numerical', tier: 2, diff: 2, construct: 'crt', sub: 'Margin reflection',
          prompt: `An item sells for £100 with a £${m0} gross margin. You cut the selling price by £${dc} (cost stays unchanged). By what percentage must unit volume rise just to keep total gross profit flat?`,
          options: intNums(ok, [dc, dc * 2, ok + 25, Math.max(5, ok - 15)], (n) => `${n}%`, dc),
          why: `Gross margin per unit drops from £${m0} to £${m0 - dc}. To earn the same total profit, volume must multiply by ${m0} ÷ ${m0 - dc}, which is a ${ok}% increase (far larger than the ${dc}% price cut).`,
          playbookLink: { label: 'KPI Tree Workshop: Connecting price, margin and volume', href: '/kpi-tree' }
        });
      }
    }

    /* Tier 3 Numerical (60s) */
    const NAMES = ['Asha', 'Ben', 'Chloe', 'Dev', 'Elin', 'Femi', 'Gus', 'Hana'];
    function genAges() {
      const n = shuffle(NAMES).slice(0, 3);
      let a, b, c;
      do { a = 4 + rnd(25); b = 4 + rnd(25); c = 4 + rnd(25); } while (a === b || b === c || a === c);
      const oldest = Math.max(a, b, c), total = a + b + c;
      return mk({
        battery: 'numerical', tier: 3, diff: 3, construct: 'gq', sub: 'Linked totals',
        prompt: `Three analysts are ${n[0]}, ${n[1]} and ${n[2]}. ${n[0]} and ${n[1]} have ${a + b} years of service between them, ${n[1]} and ${n[2]} have ${b + c}, and ${n[0]} and ${n[2]} have ${a + c}. How many years has the longest-serving analyst?`,
        options: intNums(oldest, [Math.min(a, b, c), total - oldest, oldest + 2, Math.round(total / 3)]),
        why: `Add all three pair totals: ${a + b} + ${b + c} + ${a + c} = ${2 * total}, so all three together have ${total} years. Subtract the smallest pair (${total - oldest}) to get the longest-serving analyst: ${oldest}.`
      });
    }

    function genPyramid() {
      const b = [0, 0, 0, 0].map(() => 2 + rnd(10));
      const r2 = [b[0] + b[1], b[1] + b[2], b[2] + b[3]];
      const r3 = [r2[0] + r2[1], r2[1] + r2[2]];
      const top = r3[0] + r3[1];
      const row = (cells) => `<div style="display:flex;justify-content:center;gap:.4rem;margin:.25rem 0">${cells.map((c) => `<span style="min-width:3rem;padding:.35rem .5rem;border:1.5px solid #1c2240;border-radius:8px;text-align:center;background:#fff;font-weight:600">${c}</span>`).join('')}</div>`;
      return mk({
        battery: 'numerical', tier: 3, diff: 3, construct: 'gq', sub: 'Number pyramid',
        stimulusHTML: `<div role="img" aria-label="Number pyramid. Top ${top}. Bottom row ${b[0]}, ${b[1]}, a missing number, ${b[3]}.">${row([top])}${row(['?', '?'])}${row(['?', '?', '?'])}${row([b[0], b[1], '▢', b[3]])}</div>`,
        prompt: 'Each number is the sum of the two numbers directly beneath it. What number belongs in the empty box?',
        options: intNums(b[2], [b[2] + 1, Math.max(1, b[2] - 1), b[2] + 3, b[1] + b[2]]),
        why: `The top equals ${b[0]} + 3×${b[1]} + 3×(box) + ${b[3]} = ${top}. That leaves 3×(box) = ${top - b[0] - 3 * b[1] - b[3]}, so the box is ${b[2]}.`
      });
    }

    /* Fixed genClock: strictly integer distractors (zero .5 or .333 leaks) */
    function genClock() {
      const m = 8 + rnd(38), d = 180 - 3 * m;
      const cands = [m + 6, Math.max(2, m - 6), Math.round(d / 2), 180 - d, m + 12];
      return mk({
        battery: 'numerical', tier: 3, diff: 3, construct: 'gq', sub: 'Time logic',
        prompt: `It is now a certain number of minutes before noon. ${d} minutes ago, the time was twice that many minutes after 9:00 am. How many minutes before noon is it now?`,
        options: intNums(m, cands, fmt),
        why: `Call the answer m. Now is 12:00 minus m. ${d} minutes earlier is 9:00 plus 2m, so 180 − m − ${d} = 2m. That gives 3m = ${180 - d}, so m = ${m}.`
      });
    }

    /* NEW: Natural-Frequency Bayesian Updating (Gigerenzer & Hoffrage / Berlin Numeracy) */
    const BAYES_CASES = [
      {
        ctx: 'churn', noun: 'accounts', event: 'cancel within 30 days', flag: 'flagged high-risk by your model',
        basePct: 2, sensPct: 80, fpPct: 10, /* Out of 1,000: 20 churn -> 16 flagged; 980 stay -> 98 flagged; 16/114 = 14.0% */
        ok: 'About 14%', lure: 'About 80%', bad: ['About 50%', 'About 90%'],
        tp: 16, fp: 98, ev: 20, nonEv: 980
      },
      {
        ctx: 'fraud', noun: 'transactions', event: 'are genuinely fraudulent', flag: 'blocked by the fraud alert',
        basePct: 1, sensPct: 90, fpPct: 5, /* Out of 1,000: 10 fraud -> 9 flagged; 990 valid -> 50 (49.5 -> use 10,000 -> 100 -> 90; 9900 -> 495; 90/585 = 15.4%) */
        ok: 'About 15%', lure: 'About 90%', bad: ['About 45%', 'About 85%'],
        tp: 90, fp: 495, ev: 100, nonEv: 9900, pop: 10000
      },
      {
        ctx: 'defect', noun: 'routers', event: 'have a hardware fault', flag: 'fail the automated bench test',
        basePct: 5, sensPct: 80, fpPct: 10, /* Out of 1,000: 50 faulty -> 40 fail; 950 fine -> 95 fail; 40/135 = 29.6% -> ~30% */
        ok: 'About 30%', lure: 'About 80%', bad: ['About 70%', 'About 10%'],
        tp: 40, fp: 95, ev: 50, nonEv: 950
      },
      {
        ctx: 'upgrade', noun: 'leads', event: 'convert to enterprise plans', flag: 'score "Hot" in your CRM',
        basePct: 4, sensPct: 75, fpPct: 10, /* Out of 1,000: 40 convert -> 30 Hot; 960 do not -> 96 Hot; 30/126 = 23.8% -> ~24% */
        ok: 'About 24%', lure: 'About 75%', bad: ['About 65%', 'About 4%'],
        tp: 30, fp: 96, ev: 40, nonEv: 960
      },
      {
        ctx: 'outage', noun: 'service alerts', event: 'signal a real customer outage', flag: 'trigger a P1 pager warning',
        basePct: 2, sensPct: 90, fpPct: 10, /* Out of 1,000: 20 real -> 18 P1; 980 benign -> 98 P1; 18/116 = 15.5% -> ~16% */
        ok: 'About 16%', lure: 'About 90%', bad: ['About 80%', 'About 50%'],
        tp: 18, fp: 98, ev: 20, nonEv: 980
      }
    ];
    function genBayes() {
      const c = draw('bayes', BAYES_CASES);
      const pop = c.pop || 1000;
      const totFlag = c.tp + c.fp;
      const exact = ((c.tp / totFlag) * 100).toFixed(1);
      const treeHTML = `<div class='dp-tree'><p><b>Natural-frequency breakdown (imagine ${fmt(pop)} ${c.noun}):</b></p><ul><li><b>${fmt(c.ev)}</b> actually ${c.event} → <b>${fmt(c.tp)}</b> are flagged (${c.sensPct}%).</li><li><b>${fmt(c.nonEv)}</b> do not → <b>${fmt(c.fp)}</b> are wrongly flagged (${c.fpPct}%).</li><li>Total flagged: ${fmt(c.tp)} + ${fmt(c.fp)} = <b>${fmt(totFlag)}</b>. True positives: ${fmt(c.tp)} ÷ ${fmt(totFlag)} = <b>${exact}%</b>.</li></ul></div>`;
      return mk({
        battery: 'numerical', tier: 3, diff: 3, construct: 'bayes', sub: 'Base-rate reasoning',
        stimulusHTML: `<div class='dp-passage'><small>Monitoring metrics</small><p>In your customer base, <b>${c.basePct}%</b> of ${c.noun} ${c.event}. When one truly does, it is ${c.flag} <b>${c.sensPct}%</b> of the time. When it does not, it is still wrongly flagged <b>${c.fpPct}%</b> of the time.</p></div>`,
        prompt: `An item has just been ${c.flag}. Roughly what is the probability that it truly belongs to the ${c.basePct}% group?`,
        options: [opt(c.ok, 1), opt(c.lure, 0, { lure: true }), opt(c.bad[0], 0), opt(c.bad[1], 0)],
        why: `Because the base rate is low (${c.basePct}%), false alarms from the large normal group outnumber true hits. Out of ${fmt(pop)} ${c.noun}, ${fmt(c.tp)} true cases and ${fmt(c.fp)} false alarms get flagged, so ${c.tp} ÷ ${totFlag} = ${exact}% (${c.ok}). Picking ${c.lure} is classic base-rate neglect.`,
        explainHTML: treeHTML,
        playbookLink: { label: 'Data Playbook 1.6: Base rates and communicating uncertainty', href: '/playbook' }
      });
    }

    /* NEW: Procedural Simpson's Paradox Commercial Table (Tier 3: 60s) */
    const SIMPSON_TEMPLATES = [
      /* Variant A beats Variant B in BOTH Mobile and Desktop, yet Variant B has higher blended conversion */
      { seg1: 'Mobile', seg2: 'Desktop', a1n: 800, a1r: 10, b1n: 200, b1r: 5, a2n: 200, a2r: 40, b2n: 800, b2r: 30 },
      { seg1: 'Paid social', seg2: 'Direct', a1n: 900, a1r: 10, b1n: 100, b1r: 8, a2n: 100, a2r: 50, b2n: 900, b2r: 40 },
      { seg1: 'New visitors', seg2: 'Returning', a1n: 800, a1r: 15, b1n: 200, b1r: 10, a2n: 200, a2r: 50, b2n: 800, b2r: 40 },
      { seg1: 'SMB', seg2: 'Enterprise', a1n: 750, a1r: 20, b1n: 250, b1r: 16, a2n: 250, a2r: 60, b2n: 750, b2r: 48 }
    ];
    function genSimpson() {
      const s = draw('simpson', SIMPSON_TEMPLATES);
      const a1c = Math.round(s.a1n * s.a1r / 100), b1c = Math.round(s.b1n * s.b1r / 100);
      const a2c = Math.round(s.a2n * s.a2r / 100), b2c = Math.round(s.b2n * s.b2r / 100);
      const aTot = ((a1c + a2c) / (s.a1n + s.a2n) * 100).toFixed(1);
      const bTot = ((b1c + b2c) / (s.b1n + s.b2n) * 100).toFixed(1);
      const tbl = `<div class='dp-tablewrap'><table class='dp-table'><thead><tr><th>Segment</th><th>Page A</th><th>Page B</th></tr></thead><tbody><tr><td>${s.seg1}</td><td>${s.a1r}% (${a1c}/${s.a1n})</td><td>${s.b1r}% (${b1c}/${s.b1n})</td></tr><tr><td>${s.seg2}</td><td>${s.a2r}% (${a2c}/${s.a2n})</td><td>${s.b2r}% (${b2c}/${s.b2n})</td></tr><tr><td><b>Combined total</b></td><td><b>${aTot}%</b> (${a1c + a2c}/${s.a1n + s.a2n})</td><td><b>${bTot}%</b> (${b1c + b2c}/${s.b1n + s.b2n})</td></tr></tbody></table></div>`;
      return mk({
        battery: 'numerical', tier: 3, diff: 3, construct: 'causal', sub: 'Mix-shift paradox',
        stimulusHTML: tbl,
        prompt: 'Traffic was split unevenly across segments. Which page actually performs better within customer segments, and why does the combined total point the other way?',
        options: [
          opt('Page A performs better in both segments; Page B wins the total only because it received more high-converting traffic.', 1),
          opt('Page B is the stronger page overall because its combined conversion rate is higher on the same total volume.', 0, { lure: true }),
          opt('The table contains an arithmetic error because a page cannot win both halves and lose the total.', 0),
          opt('Both pages perform identically once you average the two segment percentages.', 0)
        ],
        why: `This is Simpson's Paradox. Page A beats Page B on ${s.seg1} (${s.a1r}% vs ${s.b1r}%) AND on ${s.seg2} (${s.a2r}% vs ${s.b2r}%). Page B looks stronger overall (${bTot}% vs ${aTot}%) solely because ${s.b2n} of its 1,000 visits came from the higher-converting ${s.seg2} segment.`,
        playbookLink: { label: 'Data Playbook 1.4: Mix shifts and Simpson\'s Paradox', href: '/playbook' }
      });
    }

    /* ================================================================
       ABSTRACT BATTERY (Tier 2: 45s, Tier 3: 60s)
       ================================================================ */

    const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const shiftWord = (w, sh) => w.split('').map((ch, i) => LET[((LET.indexOf(ch) + sh[i]) % 26 + 26) % 26]).join('');
    function genCipher() {
      const pool = 'BCDFGHJKLMNPRSTWZ'.split('');
      const word = () => shuffle(pool).slice(0, 3).join('');
      for (;;) {
        const sh = [0, 0, 0].map(() => pick([-3, -2, -1, 1, 2, 3, 4]));
        if (uniq(sh).length < 2) continue;
        const w1 = word(), w2 = word();
        const ok = shiftWord(w2, sh);
        const cands = uniq([
          shiftWord(w2, sh.map((s, i) => (i === 0 ? -s : s))),
          shiftWord(w2, sh.map((s, i) => (i === 2 ? -s : s))),
          shiftWord(w2, [sh[0], sh[0], sh[0]]),
          shiftWord(w2, sh.map((s, i) => (i === 1 ? s + 1 : s)))
        ]).filter((x) => x !== ok);
        if (cands.length < 3) continue;
        return mk({
          battery: 'abstract', tier: 2, diff: 2, construct: 'gf', sub: 'Code analogy',
          stimulusHTML: `<div class='dp-seq' role='img' aria-label='${w1} becomes ${shiftWord(w1, sh)}. ${w2} becomes a missing code.'><span>${w1}</span><span>→</span><span>${shiftWord(w1, sh)}</span><span>${w2}</span><span>→</span><span class='dp-qm'>?</span></div>`,
          prompt: 'The same coding rule is applied to both words. What does the second word become?',
          options: strOpts(ok, cands.slice(0, 3)),
          why: `Compare ${w1} with ${shiftWord(w1, sh)} letter by letter. The alphabet shifts by ${sh.map((s) => (s > 0 ? '+' + s : '−' + Math.abs(s))).join(', ')} at positions 1, 2 and 3. Apply the same shifts to ${w2} to get ${ok}.`
        });
      }
    }

    function genGridPos() {
      const row = 'ABCDEFGH'.split('');
      for (;;) {
        const s = rnd(8), offs = [0, 0, 0].map(() => (rnd(2) ? 1 : -1) * (1 + rnd(4)));
        let p = s, okRange = true; const trail = [row[s]];
        offs.forEach((o) => { p += o; if (p < 0 || p > 7) okRange = false; trail.push(row[Math.max(0, Math.min(7, p))]); });
        if (!okRange || p === s) continue;
        const rel = (n) => `${Math.abs(n) === 1 ? 'immediately' : ordinal[Math.abs(n)] + ' places'} to the ${n > 0 ? 'right' : 'left'}`;
        const text = `${rel(offs[2])} of the letter ${rel(offs[1])} of the letter ${rel(offs[0])} of ${row[s]}`;
        const wrong = shuffle(row.filter((x, i) => i !== p)).slice(0, 3);
        return mk({
          battery: 'abstract', tier: 2, diff: 2, construct: 'gf', sub: 'Position logic',
          stimulusHTML: `<div class='dp-seq' role='img' aria-label='Letters A to H in a row'>${row.map((l) => `<span>${l}</span>`).join('')}</div>`,
          prompt: `Which letter is ${text}?`,
          options: strOpts(row[p], wrong),
          why: `Work from the inside out: ${trail.join(' → ')}. The answer is ${row[p]}.`
        });
      }
    }

    /* NEW Tier 3 Abstract: Non-Commutative Conditional Signal Circuit (replaces exploitable XOR switch) */
    function circuitSVG(state) {
      const c = state.map((on, i) => {
        const x = 28 + i * 54;
        return `<circle cx='${x}' cy='22' r='13' fill='${on ? '#1c2240' : '#fff'}' stroke='#1c2240' stroke-width='3'/><text x='${x}' y='54' text-anchor='middle' font-size='11' font-weight='600' fill='#1c2240'>L${i + 1} ${on ? 'ON' : 'OFF'}</text>`;
      }).join('');
      return `<svg width='164' height='62' viewBox='0 0 164 62' aria-hidden='true' focusable='false'>${c}</svg>`;
    }
    const CIRCUIT_GATES = [
      { id: 'flip1', say: 'flips Light 1', fn: (s) => [!s[0], s[1], s[2]] },
      { id: 'c1to2', say: 'flips Light 2 only if Light 1 is ON', fn: (s) => [s[0], s[0] ? !s[1] : s[1], s[2]] },
      { id: 'c2to3', say: 'flips Light 3 only if Light 2 is OFF', fn: (s) => [s[0], s[1], !s[1] ? !s[2] : s[2]] },
      { id: 'swap13', say: 'swaps Light 1 and Light 3', fn: (s) => [s[2], s[1], s[0]] },
      { id: 'set3', say: 'sets Light 3 to match Light 1', fn: (s) => [s[0], s[1], s[0]] },
      { id: 'c3to1', say: 'flips Light 1 only if Light 3 is ON', fn: (s) => [s[2] ? !s[0] : s[0], s[1], s[2]] }
    ];
    function genCircuit() {
      const labels = ['Gate A', 'Gate B', 'Gate C', 'Gate D'];
      for (let guard = 0; guard < 600; guard++) {
        const init = [0, 1, 2].map(() => !!rnd(2));
        const chosen = shuffle(CIRCUIT_GATES).slice(0, 4);
        const deadIdx = rnd(4);
        const run = (skip) => {
          let st = init.slice();
          for (let i = 0; i < 4; i++) { if (i !== skip) st = chosen[i].fn(st); }
          return st;
        };
        const fin = run(deadIdx);
        const matches = [0, 1, 2, 3].filter((idx) => run(idx).join() === fin.join());
        if (matches.length !== 1) continue;
        /* Also ensure running all 4 gives a different result from fin */
        if (run(-1).join() === fin.join()) continue;
        const fmtState = (st) => st.map((v, i) => `L${i + 1}:${v ? 'ON' : 'OFF'}`).join(', ');
        let trace = [fmtState(init)];
        let st = init.slice();
        for (let i = 0; i < 4; i++) {
          if (i !== deadIdx) st = chosen[i].fn(st);
          trace.push(`${labels[i]}${i === deadIdx ? ' (broken)' : ''} → ${fmtState(st)}`);
        }
        return mk({
          battery: 'abstract', tier: 3, diff: 3, construct: 'gf', sub: 'Conditional circuit',
          stimulusHTML: `<div class='dp-passage'><small>Ordered signal pipeline (A → B → C → D)</small><p>Three lights pass through four gates in strict order:</p><ul class='dp-mini-list'>${chosen.map((g, i) => `<li><b>${labels[i]}</b> ${g.say}.</li>`).join('')}</ul><div class='dp-circuit-row'><div><small>Start</small>${circuitSVG(init)}</div><div><small>End</small>${circuitSVG(fin)}</div></div></div>`,
          prompt: 'Exactly one gate failed and did nothing. Which gate failed?',
          options: labels.map((l, i) => opt(l, i === deadIdx)),
          why: `Because the gates are conditional, order matters. Only skipping ${labels[deadIdx]} produces the final state: ${trace.join(' | ')}.`
        });
      }
      return genCipher();
    }

    /* NEW Tier 3 Abstract: 3x3 Visual Pattern Matrix (balanced distractors, zero modal-vote exploit) */
    const M_SHAPES = ['circle', 'square', 'triangle'];
    const M_FILLS = ['solid', 'hollow', 'striped'];
    function matCellSVG(shape, fill, count, size) {
      const sz = size || 68;
      const stroke = '#1c2240';
      const fillAttr = fill === 'solid' ? '#1c2240' : fill === 'striped' ? '#f49ab8' : '#ffffff';
      const xs = count === 1 ? [50] : count === 2 ? [33, 67] : [24, 50, 76];
      const r = count === 3 ? 10 : 12;
      const elems = xs.map((cx) => {
        if (shape === 'circle') return `<circle cx='${cx}' cy='50' r='${r}' fill='${fillAttr}' stroke='${stroke}' stroke-width='2.8'/>`;
        if (shape === 'square') return `<rect x='${cx - r}' y='${50 - r}' width='${r * 2}' height='${r * 2}' rx='2' fill='${fillAttr}' stroke='${stroke}' stroke-width='2.8'/>`;
        return `<polygon points='${cx},${50 - r - 1} ${cx + r + 1},${50 + r} ${cx - r - 1},${50 + r}' fill='${fillAttr}' stroke='${stroke}' stroke-width='2.8' stroke-linejoin='round'/>`;
      }).join('');
      return `<svg width='${sz}' height='${sz}' viewBox='0 0 100 100' fill='none' aria-hidden='true' focusable='false'><rect x='3' y='3' width='94' height='94' rx='12' fill='#fff' stroke='#7c8299' stroke-width='1.5'/>${elems}</svg>`;
    }
    function genMatrix() {
      /* Latin-square rules across rows & columns:
         Each row contains every shape once, every fill once, and counts 1, 2, 3 once! */
      const shPerm = shuffle([0, 1, 2]);
      const flPerm = shuffle([0, 1, 2]);
      const ctPerm = shuffle([1, 2, 3]);
      const shiftS = pick([1, 2]);
      const shiftF = pick([1, 2]);
      const shiftC = pick([1, 2]);
      const cell = (r, c) => ({
        s: M_SHAPES[shPerm[(c + r * shiftS) % 3]],
        f: M_FILLS[flPerm[(c + r * shiftF) % 3]],
        n: ctPerm[(c + r * shiftC) % 3]
      });
      const grid = [];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) grid.push(cell(r, c));
      const ans = grid[8];
      /* Balanced distractors: NO single attribute appears 3 times out of 4!
         Opt 0 (ans): (s0, f0, n0)
         Opt 1:       (s0, f1, n1)
         Opt 2:       (s1, f0, n2)
         Opt 3:       (s2, f2, n0)
         Frequencies across 4 options: s0:2, s1:1, s2:1; f0:2, f1:1, f2:1; n0:2, n1:1, n2:1.
         WAIT: if modal is 2 vs 1, picking the 2-count attribute STILL gives (s0, f0, n0)!
         To make modal voting STRICTLY 25% blind chance, pair attributes 2-and-2!
         Opt 0 (ans): (s0, f0, n0)
         Opt 1:       (s0, f1, n1)
         Opt 2:       (s1, f0, n1)
         Opt 3:       (s1, f1, n0)
         CHECK: s0 appears TWICE, s1 appears TWICE; f0 appears TWICE, f1 appears TWICE; n0 appears TWICE, n1 appears TWICE!
         Every single attribute is a pure 50/50 tie across all 4 options -> blind modal solve = EXACTLY 25%! */
      const altS = pick(M_SHAPES.filter((x) => x !== ans.s));
      const altF = pick(M_FILLS.filter((x) => x !== ans.f));
      const altN = pick([1, 2, 3].filter((x) => x !== ans.n));
      const candidates = [
        { s: ans.s, f: ans.f, n: ans.n, ok: 1 },
        { s: ans.s, f: altF, n: altN, ok: 0 },
        { s: altS, f: ans.f, n: altN, ok: 0 },
        { s: altS, f: altF, n: ans.n, ok: 0 }
      ];
      const fWord = (f) => (f === 'striped' ? 'pink' : f);
      const lab = (x) => `${x.n} ${fWord(x.f)} ${x.s}${x.n === 1 ? '' : 's'}`;
      const cellsHTML = grid.slice(0, 8).map((x) => `<div>${matCellSVG(x.s, x.f, x.n, 68)}</div>`).join('') + `<div class='dp-mat-q'>?</div>`;
      return mk({
        battery: 'abstract', tier: 3, diff: 3, construct: 'gf', sub: '3×3 pattern matrix', visual: true,
        stimulusHTML: `<div class='dp-matrix' role='img' aria-label='3 by 3 visual matrix with bottom-right cell missing'>${cellsHTML}</div>`,
        prompt: 'Each row and column follows a rule across shape, colour, and count. Which tile completes the bottom-right cell?',
        options: candidates.map((x) => opt(lab(x), x.ok, { svg: matCellSVG(x.s, x.f, x.n, 82) })),
        why: `Every row contains one circle, one square and one triangle; one solid, one hollow and one pink tile; and counts 1, 2 and 3. The missing tile in Row 3 is therefore ${lab(ans)}.`
      });
    }

    return {
      verbal: [genBracket, genAnalogy, genTFC, genBeliefBias, genCRTV, genDataTrapV],
      numerical: [genRatio, genPercentOf, genAvgSpeed, genWork, genAvg3, genAvgUpdate, genPigeon, genHandshake, genAwards, genOverlap, genCRTN, genAges, genPyramid, genClock, genBayes, genSimpson],
      abstract: [genCipher, genGridPos, genCircuit, genMatrix]
    };
  }

  window.DPBankExtra = { build: build };
})();
