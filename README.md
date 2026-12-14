# Raj Patel · Personal Site

Source for [rajpatel-ua.github.io](https://rajpatel-ua.github.io/), the academic portfolio of Raj Patel, a Computer Science PhD student at The University of Alabama researching AI security and AI-driven cyber defense.

## Structure

```
index.html                     # Home: about + bio, portfolio index, research, projects, publications,
                               #       experience, teaching preview, service, contact
cv.html                        # Curriculum vitae (web version; prints to the PDF below)
research.html                  # Research statement (AI for healthcare enterprise cybersecurity)
accessibility.html             # Accessibility statement (WCAG 2.2 AA target, features, how to report a barrier)
impact.html                    # Research impact: citation growth, who cites the work, where, and how they use it
teaching.html                  # Teaching portfolio: autobiography, toolkit, philosophy, CS 456 course
                               #       portfolio, sample lesson, demonstration video, student reviews
assets/css/style.css           # Site styles, light and dark themes
assets/css/doc.css             # CV / teaching page layout and print (PDF) styles
assets/js/main.js              # Theme, motion toggle, nav, scroll-scene fallback, filters, dialogs, live Scholar numbers
assets/data/scholar.json       # Citation stats, refreshed daily by the GitHub Action
assets/data/citation-history.json  # One point each time the Scholar total changes (impact.html line chart)
assets/data/impact-papers.json # Hand-kept list of my papers with their OpenAlex / Semantic Scholar IDs
assets/data/impact-highlights.json # Hand-checked extensions (with quotes) and citing papers the indexes miss
assets/data/impact.json        # Generated list of citing papers, classified and located
assets/css/impact.css, assets/js/impact.js  # Impact page styles and charts (plain SVG, no libraries)
assets/img/raj-cutout-*.avif/.webp  # Hero photo with the background removed (640/1000/1400 px)
assets/docs/*.pdf              # Downloadable CV, research statement and teaching portfolio
scripts/update_scholar.py      # Pulls the Google Scholar profile into scholar.json and citation-history.json
scripts/update_impact.py       # Pulls citing papers from OpenAlex and Semantic Scholar into impact.json
.github/workflows/scholar.yml  # Runs update_scholar daily and update_impact on Mondays; commits changes
.nojekyll                      # Serve files as-is (no Jekyll build)
```

It's a plain static site with no build step. Push to `main` and GitHub Pages publishes it.

## Google Scholar sync

The `Update Google Scholar stats` workflow runs every day (or on demand from the **Actions** tab → **Run workflow**). It reads the public Scholar profile, retrying up to three times, and commits `assets/data/scholar.json` when the numbers change. If they haven't changed, it still re-stamps the `updated` date once a week, so the "updated" date on the home page shows when the numbers were last confirmed. The home page reads that file to update the citation count, h-index, publication count and per-paper "Cited by" badges.

Google Scholar sometimes blocks cloud servers (HTTP 403). A blocked run shows a yellow warning and keeps the last good numbers. If the numbers go more than 10 days without being confirmed, the run fails (red), and GitHub emails you. To stop the blocks, add a free [SerpApi](https://serpapi.com) key as a repository secret named `SERPAPI_KEY` (Settings → Secrets and variables → Actions) and the script will use it as a fallback. Until then the site keeps showing the last good numbers.

Run it locally with `python3 scripts/update_scholar.py`.

## Research impact page

`impact.html` reads four data files. Two are generated and two are kept by hand.

- **`impact.json` (generated):** every paper that cites one of mine, merged from OpenAlex and Semantic Scholar by DOI or title. Each citing paper is classed as **self** (I'm an author), **coauthor** (an author of the cited paper wrote it), **collaborator** (someone I've published with), **institutional** (an author at Alabama or Mississippi State) or **independent**. Names match on last name and first initial, so a doubtful match counts against independence, not for it. Countries and institutions come from OpenAlex affiliations. The workflow refreshes it every Monday and re-stamps the date even when nothing changed. If either source is down, it keeps the last good file and date. Run it locally with `python3 scripts/update_impact.py` (about 90 seconds, no key needed).
- **`citation-history.json` (generated):** `update_scholar.py` adds a point whenever the Scholar total changes.
- **`impact-papers.json` (by hand):** my papers. When a paper is published, add or update its entry with its OpenAlex work ID (`W…`, search at openalex.org) and Semantic Scholar ID (`DOI:…` or `ARXIV:…`). Don't use the OpenAlex author profile to find them: it mixes in papers by a different Raj Patel and misses some of mine.
- **`impact-highlights.json` (by hand):** `extensions` are papers that build on my work, with quotes copied word for word from the paper. `extra_citing` are citing papers the indexes miss, confirmed in the paper's reference list. Each needs a DOI.

The award table and the overview tile for awards are plain HTML in `impact.html`.

## Updating

- **New paper:** add it to `index.html` (copy an `<li class="pub">` block; set `data-type` to `journal`, `conference` or `preprint`, plus `first` if first-authored) and to `cv.html`, then update the filter counts and the "First-author" stat.
- **News:** add an `<li>` at the top of the `news__list` in `index.html`.
- **Teaching video:** `assets/video/teaching-demo.mp4`, with captions in `teaching-demo.en.vtt` and a poster image. The transcript under the player in `teaching.html` uses the same text as the captions. If you replace the video, convert it to MP4 (H.264/AAC) with the index at the start of the file so it streams, and keep it under GitHub's 100 MB file limit.
- **Student reviews:** in `teaching.html`, add `<figure class="review">` blocks (template in the comment above `#reviews`), delete the placeholder, and remove `no-print`.
- **Reviewer activity:** in `index.html`, replace the `svc__empty` paragraph in the `#reviewer` card with a `svc__venues` list (template in the comment above it), and add a matching entry to the Service section of `cv.html`.
- **Regenerate the PDFs** after editing `cv.html`, `research.html` or `teaching.html`. Serve the folder with `python3 -m http.server 8000`, then run:
  ```
  CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  "$CHROME" --headless=new --no-pdf-header-footer --virtual-time-budget=6000 --print-to-pdf=assets/docs/Raj_Patel_CV.pdf http://localhost:8000/cv.html
  "$CHROME" --headless=new --no-pdf-header-footer --virtual-time-budget=6000 --print-to-pdf=assets/docs/Raj_Patel_Teaching_Portfolio.pdf http://localhost:8000/teaching.html
  "$CHROME" --headless=new --no-pdf-header-footer --virtual-time-budget=6000 --print-to-pdf=assets/docs/Raj_Patel_Research_Statement.pdf http://localhost:8000/research.html
  ```
  Or open either page in Chrome and use Print → Save as PDF.
- **Preview locally:** `python3 -m http.server 8000`, then open http://localhost:8000.

## Keeping it accessible

The site targets [WCAG 2.2](https://www.w3.org/TR/WCAG22/) Level AA (public universities must meet WCAG 2.1 AA under the ADA Title II rule). When you add content:

- **Images:** give every `<img>` an `alt` that says what it shows, or `alt=""` if it is purely decorative.
- **Video:** upload with accurate captions (not only auto-generated) and link a transcript.
- **Colors:** use the existing CSS variables. New text colors need at least 4.5:1 contrast against their background in both themes.
- **Headings:** don't skip levels (an `h2` section contains `h3`s, not `h4`s).
- **Icons:** inline SVG icons get `aria-hidden="true" focusable="false"`; icon-only buttons need an `aria-label`.
- **PDFs:** generate them from the HTML pages as described above so they stay tagged.
- **Check it:** run the free [axe DevTools](https://www.deque.com/axe/devtools/) or [WAVE](https://wave.webaim.org/extension/) browser extension on each page in both themes, and tab through the page with the keyboard.
- **Statement:** update the "last reviewed" date in `accessibility.html` after a review.

## Motion and performance

The hero is a pinned scroll scene: your photo, the large name and the intro move at different speeds as the page scrolls. It uses CSS scroll-driven animations (`animation-timeline`), which run on the GPU in Chrome, Edge and Safari; Firefox gets an equivalent JavaScript fallback. Everything animates only `transform` and `opacity`, so the browser never has to re-layout the page while scrolling. If you change the CSS or JS, bump the `?v=` number on the `<link>` and `<script>` tags in each HTML page so browsers fetch the new files instead of a cached copy.
