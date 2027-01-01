/* Shared behaviour for every page: menu, header, copy buttons, contact outlines and faster page loads.
   The header, footer and current-page markers are written into the HTML by scripts/sync_site.py,
   so nothing here builds navigation. */
(() => {
  document.documentElement.classList.add('js');

  const header = document.querySelector('.site-header');
  const menu = document.querySelector('.menu-toggle');
  const nav = document.querySelector('#main-nav');

  /* Phone menu */
  function setMenu(open) {
    if (!menu || !nav) return;
    menu.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
    header?.classList.toggle('menu-open', open);
  }
  const menuIsOpen = () => menu?.getAttribute('aria-expanded') === 'true';
  menu?.addEventListener('click', () => setMenu(!menuIsOpen()));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menuIsOpen()) { setMenu(false); menu.focus(); }
  });
  /* A tap outside the menu closes it. The dimmed backdrop belongs to the header element itself,
     so a tap there reports the header as its target and never reaches the link underneath. */
  document.addEventListener('click', e => {
    if (menuIsOpen() && header && (e.target === header || !header.contains(e.target))) setMenu(false);
  });
  nav?.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setMenu(false)));
  /* Tabbing past the last link closes the menu rather than leaving it open over the page. */
  header?.addEventListener('focusout', e => {
    if (menuIsOpen() && e.relatedTarget && !header.contains(e.relatedTarget)) setMenu(false);
  });

  /* Header: stays out of the way on the way down, comes back on the way up.
     Only where the stylesheet makes it sticky, which excludes the tools. */
  if (header && getComputedStyle(header).position === 'sticky') {
    let last = window.scrollY;
    let queued = false;
    const update = () => {
      const y = window.scrollY;
      header.classList.toggle('is-stuck', y > 8);
      if (menuIsOpen() || header.contains(document.activeElement) || y <= 160 || y < last - 6) {
        header.classList.remove('is-hidden');
      } else if (y > last + 6) {
        header.classList.add('is-hidden');
      }
      last = y;
      queued = false;
    };
    window.addEventListener('scroll', () => {
      if (!queued) { queued = true; requestAnimationFrame(update); }
    }, { passive: true });
    /* Keyboard focus inside the header must not move the page. Left alone, the browser scrolls to
       "find" a focused link that is already on screen, because the header travels with the page.
       `last` is the position before the browser started that scroll. */
    header.addEventListener('focusin', () => {
      const y = last;
      header.classList.remove('is-hidden');
      requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'instant' }));
    });
    update();
  }

  /* Copy buttons: the speaker bio and the contact outline */
  document.querySelectorAll('[data-copy]').forEach(btn => btn.addEventListener('click', async () => {
    const source = document.getElementById(btn.dataset.copy);
    const status = btn.closest('.bio-panel,.message-box').querySelector('.copy-status');
    try {
      await navigator.clipboard.writeText(source.innerText);
      status.textContent = 'Copied. Paste and edit it where you need it.';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(source);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = 'Automatic copying is unavailable. The text is selected so you can copy it manually.';
    }
  }));

  /* Contact page: one message outline per topic. /contact?topic=speaking and /contact#speaking both preselect. */
  const briefs = {
    speaking: "Hi Phil, I'd like to discuss an event or podcast. The audience is… The proposed topic is… The date and format are…",
    research: "Hi Phil, I'm working on… Your research on… is relevant because… I'd like to compare notes about…",
    leadership: "Hi Phil, I'd like to discuss an insight-leadership opportunity or challenge. The organisation and context are… The decision or remit is… The next step I'm proposing is…"
  };
  function choose(topic) {
    if (!briefs[topic]) return;
    document.querySelectorAll('[data-topic]').forEach(b => {
      const active = b.dataset.topic === topic;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    const target = document.getElementById('brief-text');
    if (target) target.textContent = briefs[topic];
    document.querySelectorAll('.copy-status').forEach(p => { p.textContent = ''; });
  }
  document.querySelectorAll('[data-topic]').forEach(b => b.addEventListener('click', () => choose(b.dataset.topic)));
  choose(new URLSearchParams(location.search).get('topic') || location.hash.slice(1));
  if (document.querySelector('[data-topic]')) {
    window.addEventListener('hashchange', () => choose(location.hash.slice(1)));
  }

  /* Faster page loads: when a visitor hovers or presses a link to another page on this site, the browser
     starts loading it. The reading pages are prepared in full; the tools are only fetched, because they
     run code on load. Browsers without this feature ignore it. */
  if (HTMLScriptElement.supports?.('speculationrules')) {
    const tools = ['/playbook', '/kpi-tree', '/decision-profile', '/meta-matrix'];
    const rules = document.createElement('script');
    rules.type = 'speculationrules';
    rules.textContent = JSON.stringify({
      prerender: [{
        where: { and: [
          { href_matches: '/*' },
          { not: { href_matches: [...tools.map(t => t + '*'), '/*.*'] } },
          { not: { selector_matches: '[download],[target=_blank]' } }
        ] },
        eagerness: 'moderate'
      }],
      prefetch: [{ where: { href_matches: tools }, eagerness: 'moderate' }]
    });
    document.head.append(rules);
  }
})();
