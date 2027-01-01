#!/usr/bin/env python3
"""Static checks for the site. Run from the repository root: python3 scripts/check_site.py

Checks every page for a title, canonical, description and single <h1>; valid JSON-LD; working local
links, fragments, icons and preview images; and a sitemap and llms.txt that match the files. It also
confirms that the shared header, footer and entity records are in step with scripts/sync_site.py, and
that a record with the same @id says the same thing on every page.
"""
import json, re, struct, subprocess, sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse, unquote

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://philpegram.com"
errors, warnings = [], []


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids, self.links, self.h1 = [], [], 0
        self.title = self.desc = self.canonical = None
        self.social, self.uses, self.imgs, self.robots = [], [], [], ""
        self.jsonld, self._in_title, self._in_ld, self._buf = [], False, False, ""

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if "id" in a:
            self.ids.append(a["id"])
        if tag == "h1":
            self.h1 += 1
        if tag == "title":
            self._in_title, self.title = True, ""
        if tag == "meta" and a.get("name") == "description":
            self.desc = a.get("content")
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical = a.get("href")
        if tag == "meta" and a.get("name") == "robots":
            self.robots = a.get("content") or ""
        if tag == "meta" and (a.get("property") == "og:image" or a.get("name") == "twitter:image"):
            self.social.append(a.get("content") or "")
        if tag == "use":
            self.uses.append(a.get("href") or a.get("xlink:href") or "")
        if tag == "img":
            self.imgs.append(a)
        if tag == "script" and a.get("type") == "application/ld+json":
            self._in_ld, self._buf = True, ""
        for key in ("href", "src"):
            if key in a and tag in ("a", "link", "script", "img", "iframe"):
                self.links.append(a[key])

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        if tag == "script" and self._in_ld:
            self._in_ld = False
            self.jsonld.append(self._buf)

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        if self._in_ld:
            self._buf += data


def resolve(url):
    p = urlparse(url)
    path = unquote(p.path)
    if path in ("", "/"):
        return ROOT / "index.html", p.fragment
    target = ROOT / path.lstrip("/")
    if target.is_file():
        return target, p.fragment
    if (ROOT / (path.lstrip("/") + ".html")).is_file():
        return ROOT / (path.lstrip("/") + ".html"), p.fragment
    return None, p.fragment


def png_size(path):
    """Width and height from a PNG header, or None if the file is not a PNG."""
    with open(path, "rb") as fh:
        head = fh.read(24)
    if head[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    return struct.unpack(">II", head[16:24])


def nodes(data):
    """Every JSON-LD object with an @id and at least one other property."""
    if isinstance(data, list):
        for item in data:
            yield from nodes(item)
    elif isinstance(data, dict):
        if "@id" in data and len(data) > 1:
            yield data
        for value in data.values():
            yield from nodes(value)


pages = {f.name: f for f in sorted(ROOT.glob("*.html"))}
parsed, records = {}, {}
for name, f in pages.items():
    pg = Page()
    pg.feed(f.read_text(encoding="utf-8"))
    parsed[name] = pg

for name, pg in parsed.items():
    if not (pg.title or "").strip():
        errors.append(f"{name}: missing <title>")
    if name != "404.html":
        if not pg.canonical:
            errors.append(f"{name}: missing canonical")
        elif not pg.canonical.startswith(SITE):
            errors.append(f"{name}: canonical not on {SITE}: {pg.canonical}")
        if not pg.desc:
            warnings.append(f"{name}: missing meta description")
        if pg.h1 != 1:
            warnings.append(f"{name}: expected 1 <h1>, found {pg.h1}")
    dupes = {i for i in pg.ids if pg.ids.count(i) > 1}
    if dupes:
        errors.append(f"{name}: duplicate ids {sorted(dupes)}")
    for block in pg.jsonld:
        try:
            for node in nodes(json.loads(block)):
                records.setdefault(node["@id"], []).append((name, node))
        except ValueError as e:
            errors.append(f"{name}: invalid JSON-LD ({e})")
    if name != "404.html" and not pg.social:
        warnings.append(f"{name}: no og:image")
    for image in pg.social:
        target, _ = resolve(image) if image.startswith(SITE) else (None, "")
        if target is None:
            errors.append(f"{name}: preview image {image or '(empty)'} has no matching file")
        elif png_size(target) not in (None, (1200, 630)):
            warnings.append(f"{name}: preview image {target.name} is {png_size(target)}, expected 1200x630")
    for ref in pg.uses:
        if not ref.startswith("#") or ref[1:] not in pg.ids:
            errors.append(f"{name}: icon {ref or '(empty)'} is not in the page. Run python3 scripts/sync_site.py")
    for img in pg.imgs:
        if "alt" not in img:
            errors.append(f"{name}: image {img.get('src')} has no alt attribute")
        if not (img.get("width") and img.get("height")):
            warnings.append(f"{name}: image {img.get('src')} has no width and height, so the page jumps as it loads")
    for link in pg.links:
        p = urlparse(link)
        if p.scheme in ("http", "https"):
            if p.netloc not in ("philpegram.com", "www.philpegram.com"):
                continue
        elif p.scheme or link.startswith(("mailto:", "tel:", "data:", "javascript:")):
            continue
        if link.startswith("#"):
            target, frag = f, link[1:]
            tpage = pg
        else:
            target, frag = resolve(link if link.startswith(("http", "/")) else "/" + link)
            if target is None:
                errors.append(f"{name}: broken local link {link}")
                continue
            tpage = parsed.get(target.name)
        if frag and tpage and frag not in tpage.ids:
            warnings.append(f"{name}: fragment #{frag} not found in {link}")

sm = ROOT / "sitemap.xml"
if sm.exists():
    listed = set()
    for loc in re.findall(r"<loc>([^<]+)</loc>", sm.read_text(encoding="utf-8")):
        target, _ = resolve(loc)
        if target is None:
            errors.append(f"sitemap.xml: {loc} has no matching file")
        else:
            listed.add(target.name)
    for name, pg in parsed.items():
        if name != "404.html" and "noindex" not in pg.robots and name not in listed:
            warnings.append(f"sitemap.xml: {name} is not listed")

llms = ROOT / "llms.txt"
if llms.exists():
    for url in re.findall(r"\((https://philpegram\.com[^)\s]*)\)", llms.read_text(encoding="utf-8")):
        target, frag = resolve(url)
        if target is None:
            errors.append(f"llms.txt: {url} has no matching file")
        elif frag and target.name in parsed and frag not in parsed[target.name].ids:
            errors.append(f"llms.txt: #{frag} not found in {url}")

# The entity mapping: a record with the same @id must not say two different things.
for rid, found in sorted(records.items()):
    for key in sorted({k for _, node in found for k in node}):
        values = {json.dumps(node[key], sort_keys=True): page for page, node in found if key in node}
        if len(values) > 1:
            errors.append(f"{rid}: '{key}' differs between pages {sorted(values.values())}")

# The book page and the book record must agree about the edition on sale.
gt_page = ROOT / "ground-truth.html"
if gt_page.exists():
    gt_html = gt_page.read_text(encoding="utf-8")
    # The ISBN has to be in the text a reader sees, not only in the structured data.
    gt_digits = re.sub(r"[-\s]", "", re.sub(r"<script\b.*?</script>", "", gt_html, flags=re.S))
    for rid, found in sorted(records.items()):
        if "#ground-truth" not in rid:
            continue
        if "Not on sale yet" in gt_html:
            for key in ("isbn", "offers", "datePublished", "numberOfPages"):
                if any(key in node for _, node in found):
                    errors.append(f"{rid}: has '{key}' while ground-truth.html says 'Not on sale yet'")
            continue
        for isbn in sorted({node["isbn"] for _, node in found if node.get("isbn")}):
            if isbn not in gt_digits:
                errors.append(f"{rid}: ISBN {isbn} is not shown on ground-truth.html")
        for url in sorted({node["url"] for _, node in found if isinstance(node.get("url"), str)}):
            if not url.startswith(SITE) and f'href="{url}"' not in gt_html:
                errors.append(f"{rid}: retailer link {url} is not on ground-truth.html")

sync = ROOT / "scripts" / "sync_site.py"
if sync.exists():
    run = subprocess.run([sys.executable, str(sync), "--check"], capture_output=True, text=True)
    if run.returncode:
        errors.extend(line[6:] for line in run.stdout.splitlines() if line.startswith("ERROR "))
        if not any(line.startswith("ERROR ") for line in run.stdout.splitlines()):
            errors.append("scripts/sync_site.py --check failed: " + (run.stderr.strip() or run.stdout.strip()))

for w in warnings:
    print("WARN ", w)
for e in errors:
    print("ERROR", e)
print(f"{len(pages)} pages checked: {len(errors)} errors, {len(warnings)} warnings")
sys.exit(1 if errors else 0)
