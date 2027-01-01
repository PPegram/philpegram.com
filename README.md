# philpegram.com

Static site served by GitHub Pages from the root of `main` (see `CNAME` and `.nojekyll`). There is no build step: what is in the repository is what is served.

## Structure

- `*.html`: one file per page, served at extensionless URLs (for example `/about`).
- `styles.css`: every shared style, in numbered sections. `playbook.css`, `playbook-editorial.css`, `kpi-tree.css` and `decision-profile.css` belong to the tools.
- `site.js`: phone menu, header behaviour, copy buttons and contact message outlines.
- `playbook.js`, `kpi-tree.js`, `decision-profile.js`: the three tools. `meta-matrix.html` keeps its own header, footer and script in the page, so the sync script leaves those alone.
- `brand-icons.svg`: the icon set. Each icon is a `<symbol>` drawn on a 40 × 40 grid in one colour plus one accent.
- `scripts/entities.json`: the entity mapping. One record each for Phil, the site, MOSAIC CIC, both books and Decision Value Engineering, and a list of which pages include which records.
- `scripts/sync_site.py`: writes the shared header, footer, icons and entity records into every page.
- `scripts/check_site.py`: the checks, also run on every pull request.
- `robots.txt`, `sitemap.xml`, `llms.txt`: crawler and discovery files.

## Changing something that appears on more than one page

The header, the footer, the icons and the structured data are written into each page by one script, so that no page can fall out of step with the others. Edit the source, then run the script:

    python3 scripts/sync_site.py

| To change | Edit |
|---|---|
| The navigation or the footer menu | `NAV`, `FOOTER_MENU` or `FOOTER_LINKS` at the top of `scripts/sync_site.py` |
| A fact about a book, about Phil or about MOSAIC | `scripts/entities.json` |
| Which pages include a record | `pages` in `scripts/entities.json` |
| An icon | `brand-icons.svg` |
| The year in the footer | `YEAR` in `scripts/sync_site.py` |

To use an icon in a page, write `<svg class="icon" width="40" height="40" aria-hidden="true" focusable="false"><use href="#i-name"/></svg>` and run the script. It copies the icons that page uses into the page.

A new page needs an empty `<header class="site-header"></header>` and `<footer class="footer sticker-footer"></footer>`. The script fills both. Add the page to `SECTION` in the script so the right header link is marked, then to `sitemap.xml` and `llms.txt`.

### Adding an edition or a retailer for a book

Ground Truth went on sale as a paperback on Amazon UK on 1 January 2027. For another edition or retailer:

1. In `scripts/entities.json`, add the edition under the book's `workExample` with its `isbn`, `datePublished`, `numberOfPages` and the retailer `url`.
2. Add the buy link to the book bands in `ground-truth.html`, `books.html` and `index.html`, and to the 'Where to buy' row in `ground-truth.html`.
3. Update the book's entry in `llms.txt`.
4. Run `python3 scripts/sync_site.py`.

The checks fail if `ground-truth.html` does not show the ISBN in the Ground Truth record or link to its retailer `url`, so the page and the record cannot disagree.

## Preview locally

    npx serve .

Then open http://localhost:3000. `serve` resolves extensionless URLs the way GitHub Pages does, so `/about` works. `python3 -m http.server 8000` also works, but only with the `.html` on the end.

## Checks

    python3 scripts/check_site.py

Checks titles, canonicals, descriptions, one H1 per page, duplicate IDs, JSON-LD syntax, local links and fragments, icons, image `alt` text and preview images. It confirms that every page is in `sitemap.xml`, that every link in `llms.txt` resolves, that the shared parts match `scripts/sync_site.py`, and that a record with the same `@id` says the same thing on every page. The same script runs on every pull request via `.github/workflows/site-checks.yml`.

## Release checklist

1. Run `python3 scripts/sync_site.py`, then `python3 scripts/check_site.py`.
2. Open a pull request and wait for the checks to pass.
3. Merge to `main`, then confirm the Pages deployment finished (Actions tab).
4. Load the live homepage and one changed page in a private window to rule out caching.
5. Add any new page to `sitemap.xml` and `llms.txt`.
