#!/usr/bin/env python3
"""Keep the shared parts of every page identical.

Five things are written into each page from one source:

  1. the header            (navigation, with the current section marked)
  2. the footer            (menu, with the current page marked)
  3. the icon sprite       (only the icons that page uses, copied from brand-icons.svg)
  4. the entity mapping    (JSON-LD records for Phil, the site, MOSAIC and the books, from scripts/entities.json)
  5. the page cross-fade   (a two-line style in the <head>)

Run from the repository root:

    python3 scripts/sync_site.py            rewrite the pages
    python3 scripts/sync_site.py --check    change nothing; exit 1 if a page is out of date

To change the navigation, edit NAV or FOOTER_MENU below and run the script.
To change a fact about a book or about Phil, edit scripts/entities.json and run the script.
To add an icon, add a <symbol> to brand-icons.svg, use it in a page as
<svg class="icon" width="40" height="40" aria-hidden="true" focusable="false"><use href="#i-name"/></svg>,
and run the script. The width and height only matter if the stylesheet fails to load.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
YEAR = 2027

# Pages with their own header and footer. The script leaves their chrome alone.
SELF_CONTAINED = {"meta-matrix.html"}

NAV = [
    ("/work", "My work"),
    ("/about", "About"),
    ("/speaking", "Speaking"),
    ("/writing", "Research"),
    ("/books", "Books"),
    ("/tools", "Tools"),
]
FOOTER_MENU = [
    ("/work", "My work"),
    ("/about", "About"),
    ("/speaking", "Speaking &amp; media"),
    ("/writing", "Research"),
    ("/books", "Books"),
    ("/tools", "Free tools"),
    ("/contact", "Get in touch ↗"),
]
FOOTER_LINKS = [
    ('<a href="https://www.linkedin.com/in/philpegram" rel="me">LinkedIn ↗</a>'),
    ('<a href="/playbook">Data Playbook</a>'),
    ('<a href="/speaking#organisers">Bio &amp; headshot</a>'),
    ('<a href="/contact">Contact</a>'),
]
# Which header link is marked for each page. A page that is its own header link gets
# aria-current="page"; a page inside a section gets aria-current="true" on the section link.
SECTION = {
    "work": "/work",
    "about": "/about",
    "speaking": "/speaking",
    "writing": "/writing",
    "evidence-capacity": "/writing",
    "military-transition": "/writing",
    "books": "/books",
    "ground-truth": "/books",
    "tools": "/tools",
    "playbook": "/tools",
    "kpi-tree": "/tools",
    "decision-profile": "/tools",
    "contact": "/contact",
}

# The cross-fade between pages. It sits in each page's <head>, not in styles.css, because Chrome
# decides whether to run it on reaching <body>, and a linked stylesheet may not have arrived by then.
# When that happens the fade is skipped and the browser console reports an error.
TRANSITIONS = (
    '<style data-shared="transitions">@media (prefers-reduced-motion:no-preference){'
    '@view-transition{navigation:auto}'
    '::view-transition-old(root),::view-transition-new(root){animation-duration:.22s}}</style>'
)

MARK = (
    '<svg viewBox="0 0 40 40" width="40" height="40" fill="none" aria-hidden="true" focusable="false">'
    '<rect x="8.6" y="5" width="6" height="30" fill="currentColor"/>'
    '<circle cx="20" cy="16.4" r="8.4" fill="none" stroke="currentColor" stroke-width="6"/>'
    '<circle cx="20" cy="16.4" r="2.5" fill="#f49ab8"/></svg>'
)


def current(slug, href):
    """The aria-current attribute for a link, or an empty string."""
    own = "/" if slug == "index" else "/" + slug
    if href == own:
        return ' aria-current="page"'
    if SECTION.get(slug) == href:
        return ' aria-current="true"'
    return ""


def header(slug):
    links = "\n".join(
        f'        <a href="{href}"{current(slug, href)}>{label}</a>' for href, label in NAV
    )
    return f"""<header class="site-header">
    <div class="wrap header-inner">
      <a href="/" class="brand" aria-label="Phil Pegram home"{current(slug, "/")}>
        {MARK}
      </a>
      <button class="menu-toggle" aria-expanded="false" aria-controls="main-nav">Menu <span aria-hidden="true">+</span></button>
      <nav id="main-nav" aria-label="Main navigation">
{links}
        <a class="nav-contact" href="/contact"{current(slug, "/contact")}>Get in touch ↗</a>
      </nav>
    </div>
  </header>"""


def footer(slug):
    rows = "\n".join(
        f'          <a href="{href}"{current(slug, href)}><span>{i:02d}</span>{label}</a>'
        for i, (href, label) in enumerate(FOOTER_MENU, 1)
    )
    links = "\n".join("          " + a for a in FOOTER_LINKS)
    if slug == "404":
        portrait = ""  # the error page keeps its footer short
    else:
        bubble = "" if slug == "index" else '\n          <span class="speech-bubble">Any questions?</span>'
        portrait = f"""
        <div class="footer-portrait">{bubble}
          <img src="phil-sticker.webp" alt="" width="697" height="945" loading="lazy">
        </div>"""
    return f"""<footer class="footer sticker-footer">
    <div class="wrap">
      <div class="footer-stage">{portrait}
        <nav class="footer-menu" aria-label="Footer navigation">
{rows}
        </nav>
      </div>
      <div class="footer-bottom">
        <p>© {YEAR} Phil Pegram. Views my own, not my employer's.</p>
        <div>
{links}
        </div>
      </div>
    </div>
  </footer>"""


def load_symbols():
    text = (ROOT / "brand-icons.svg").read_text(encoding="utf-8")
    return {m.group(1): m.group(0) for m in re.finditer(r'<symbol id="(i-[a-z0-9-]+)".*?</symbol>', text, re.S)}


def sprite(html, symbols, name, problems):
    used = sorted(set(re.findall(r'<use href="#(i-[a-z0-9-]+)"', html)))
    for u in used:
        if u not in symbols:
            problems.append(f"{name}: icon #{u} is not in brand-icons.svg")
    body = "".join(symbols[u] for u in used if u in symbols)
    return f'<svg class="sprite" aria-hidden="true" focusable="false" width="0" height="0">{body}</svg>' if body else ""


def refresh(value, records):
    """Bring a page's short copy of a record up to date, wherever it sits in the JSON-LD.

    The page keeps the properties it chose to show. Each of those takes its value from entities.json.
    """
    if isinstance(value, list):
        for item in value:
            refresh(item, records)
    elif isinstance(value, dict):
        record = records.get(value.get("@id"))
        if record is value:
            return
        if record is not None and len(value) > 1:
            for key in value:
                if key in record:
                    value[key] = record[key]
        else:
            for item in value.values():
                refresh(item, records)


def sync_entities(html, name, ent, problems):
    """Write the records from entities.json into the page's JSON-LD.

    A record listed for this page under "pages" is written in full: it replaces the page's copy,
    or is added if the page has none. A record listed under "everywhere" is written in full wherever
    a page already has it. A short copy of any other record (Phil's name and job title beside a tool,
    say) keeps its length and takes its values from entities.json, so no page can drift from the
    others. Anything else in the page's JSON-LD is left as it is.
    """
    records = {node["@id"]: node for node in ent["@graph"]}
    wanted = ent.get("pages", {}).get(name, [])
    everywhere = ent.get("everywhere", [])
    state = {"first": True}

    def fix(match):
        first, state["first"] = state["first"], False
        try:
            data = json.loads(match.group(2))
        except ValueError as exc:
            problems.append(f"{name}: invalid JSON-LD ({exc})")
            return match.group(0)
        graph = data.get("@graph") if isinstance(data, dict) else None
        if not isinstance(graph, list):
            return match.group(0)
        before = json.dumps(graph, sort_keys=True)
        present = set()
        for i, node in enumerate(graph):
            key = node.get("@id") if isinstance(node, dict) else None
            if key in wanted or (key in everywhere and len(node) > 1):
                graph[i] = records[key]
            present.add(key)
        if first:
            graph.extend(records[key] for key in wanted if key not in present)
        refresh(graph, records)
        if json.dumps(graph, sort_keys=True) == before:
            return match.group(0)
        # "<\/" is the same text to a JSON reader and can never close the script element early.
        body = json.dumps(data, indent=2, ensure_ascii=False).replace("</", "<\\/")
        return f"{match.group(1)}\n{body}\n  {match.group(3)}"

    for key in list(wanted) + list(everywhere):
        if key not in records:
            problems.append(f"entities.json: {key} is listed but has no record")
            return html
    return re.sub(r'(<script type="application/ld\+json">)(.*?)(</script>)', fix, html, flags=re.S)


def sync(name, html, symbols, ent, problems):
    slug = name[:-5]
    out = html
    if name not in SELF_CONTAINED:
        for pattern, block, label in (
            (r'<header class="site-header">.*?</header>', header(slug), "header"),
            (r'<footer class="footer sticker-footer">.*?</footer>', footer(slug), "footer"),
        ):
            out, n = re.subn(pattern, lambda m: block, out, count=1, flags=re.S)
            if n != 1:
                problems.append(f"{name}: no {label} found to update")
        # Icon sprite: sits straight after the skip link.
        out = re.sub(r'\s*<svg class="sprite".*?</svg>', "", out, flags=re.S)
        icons = sprite(out, symbols, name, problems)
        if icons:
            out, n = re.subn(r'(<a href="#main" class="skip">[^<]*</a>)', lambda m: m.group(1) + "\n  " + icons, out, count=1)
            if n != 1:
                problems.append(f"{name}: no skip link found, so the icon sprite has nowhere to go")
    out = sync_entities(out, name, ent, problems)
    # Page cross-fade: straight after the viewport tag, on every page.
    out = re.sub(r'\s*<style data-shared="transitions">.*?</style>', "", out, flags=re.S)
    out, n = re.subn(r'(<meta name="viewport"[^>]*>)', lambda m: m.group(1) + "\n  " + TRANSITIONS, out, count=1)
    if n != 1:
        problems.append(f"{name}: no viewport tag found, so the page cross-fade has nowhere to go")
    return out


def main():
    check = "--check" in sys.argv[1:]
    symbols = load_symbols()
    ent = json.loads((ROOT / "scripts" / "entities.json").read_text(encoding="utf-8"))
    problems, stale = [], []
    for path in sorted(ROOT.glob("*.html")):
        html = path.read_text(encoding="utf-8")
        out = sync(path.name, html, symbols, ent, problems)
        if out != html:
            stale.append(path.name)
            if not check:
                path.write_text(out, encoding="utf-8")
    for p in problems:
        print("ERROR", p)
    if check:
        for name in stale:
            print(f"ERROR {name}: shared header, footer, icons or entity data are out of date. Run python3 scripts/sync_site.py")
        print(f"sync check: {len(stale)} page(s) out of date, {len(problems)} problem(s)")
        return 1 if stale or problems else 0
    print(f"sync: {len(stale)} page(s) updated, {len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
