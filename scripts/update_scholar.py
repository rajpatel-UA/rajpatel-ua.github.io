#!/usr/bin/env python3
"""Refresh assets/data/scholar.json from a Google Scholar profile.

Google Scholar has no official API, so this reads the public profile page.
If that request is blocked (Scholar sometimes rate-limits cloud IPs) and a
SERPAPI_KEY environment variable is set, it falls back to SerpApi's
google_scholar_author endpoint. If both fail, the existing JSON is left
untouched so the site keeps showing the last good numbers.

"updated" is the date the numbers were last confirmed. It is refreshed when the
numbers change, or at least once a week even if they don't. If every attempt
fails and the data is more than STALE_DAYS old, the script exits with an error
so the GitHub Action turns red and GitHub emails the repository owner.

Standard library only, so the GitHub Action needs no pip install.
"""

import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

SCHOLAR_ID = "2qoIGecAAAAJ"
STALE_DAYS = 10        # fail loudly once the data is this old and can't be refreshed
REFRESH_DAYS = 7       # re-stamp "updated" at least this often when the numbers are unchanged
RETRY_WAITS = (60, 180)  # seconds to wait before the 2nd and 3rd Scholar attempts
OUT = Path(__file__).resolve().parent.parent / "assets" / "data" / "scholar.json"
HISTORY = OUT.with_name("citation-history.json")  # total citations over time, for the Research Impact page
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/130.0 Safari/537.36")


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read().decode("utf-8", "replace")


def clean(text):
    return html.unescape(re.sub(r"<[^>]+>", "", text)).strip()


def from_scholar():
    page = get(f"https://scholar.google.com/citations?user={SCHOLAR_ID}&hl=en&cstart=0&pagesize=100")
    # Stats table: citations (all, since), h-index (all, since), i10-index (all, since).
    stats = [int(v) for v in re.findall(r'<td class="gsc_rsb_std">(\d+)</td>', page)]
    if len(stats) < 6:
        raise ValueError("stats table not found (blocked or layout changed)")

    papers = []
    for row in re.findall(r'<tr class="gsc_a_tr">(.*?)</tr>', page, re.S):
        title = re.search(r'class="gsc_a_at"[^>]*>(.*?)</a>', row, re.S)
        cites = re.search(r'class="gsc_a_ac[^"]*"[^>]*>(\d*)</a>', row)
        year = re.search(r'class="gsc_a_h gsc_a_hc[^"]*"[^>]*>(\d*)</span>', row)
        if title:
            papers.append({
                "title": clean(title.group(1)),
                "year": int(year.group(1)) if year and year.group(1) else None,
                "citations": int(cites.group(1)) if cites and cites.group(1) else 0,
            })
    # Citations-per-year histogram. Bars are listed right to left by z-index (1 = latest year).
    years = re.findall(r'class="gsc_g_t"[^>]*>(\d{4})<', page)
    bars = re.findall(r'class="gsc_g_a"[^>]*z-index:(\d+)[^>]*>\s*<span class="gsc_g_al">(\d+)</span>', page)
    by_year = {years[len(years) - int(z)]: int(n) for z, n in bars if 0 < int(z) <= len(years)}
    return {"citations": stats[0], "h_index": stats[2], "i10_index": stats[4], "papers": papers,
            "by_year": dict(sorted(by_year.items()))}


def from_serpapi(key):
    q = urllib.parse.urlencode({"engine": "google_scholar_author", "author_id": SCHOLAR_ID,
                                "hl": "en", "num": 100, "api_key": key})
    data = json.loads(get(f"https://serpapi.com/search.json?{q}"))
    table = {k: v["all"] for row in data["cited_by"]["table"] for k, v in row.items()}
    papers = [{
        "title": a["title"],
        "year": int(a["year"]) if a.get("year") else None,
        "citations": (a.get("cited_by") or {}).get("value") or 0,
    } for a in data.get("articles", [])]
    return {"citations": table["citations"], "h_index": table["h_index"],
            "i10_index": table["i10_index"], "papers": papers,
            "by_year": {str(g["year"]): g["citations"] for g in data["cited_by"].get("graph", [])}}


def record_history(payload):
    """Add a point to citation-history.json whenever the citation total changes."""
    hist = json.loads(HISTORY.read_text()) if HISTORY.exists() else {"points": []}
    pts = hist["points"]
    if pts and pts[-1]["citations"] == payload["citations"]:
        return
    pts.append({"date": payload["updated"], "citations": payload["citations"],
                "h_index": payload["h_index"], "i10_index": payload["i10_index"]})
    HISTORY.write_text(json.dumps(hist, indent=1) + "\n")


def main():
    result, errors = None, []
    for attempt, wait in enumerate((0,) + RETRY_WAITS, 1):
        if wait:
            print(f"Scholar attempt {attempt - 1} failed; retrying in {wait}s.")
            time.sleep(wait)
        try:
            result = from_scholar()
            break
        except Exception as exc:  # noqa: BLE001 - any failure means "retry, then try the fallback"
            errors.append(f"scholar attempt {attempt}: {exc}")
    if result is None:
        key = os.environ.get("SERPAPI_KEY")
        if key:
            try:
                result = from_serpapi(key)
            except Exception as exc2:  # noqa: BLE001
                errors.append(f"serpapi: {exc2}")

    if not result or not result["papers"]:
        last = None
        if OUT.exists():
            last = date.fromisoformat(json.loads(OUT.read_text())["updated"])
        age = (date.today() - last).days if last else None
        msg = (f"Could not refresh Google Scholar data; keeping previous file "
               f"(last confirmed {last}, {age} days ago). " + "; ".join(errors))
        if age is None or age > STALE_DAYS:
            print(f"::error::{msg} The site's numbers are now stale. Adding a SERPAPI_KEY secret avoids this.")
            return 1
        print(f"::warning::{msg}")
        return 0

    payload = {
        "profile": f"https://scholar.google.com/citations?user={SCHOLAR_ID}",
        "updated": date.today().isoformat(),
        "citations": result["citations"],
        "h_index": result["h_index"],
        "i10_index": result["i10_index"],
        "publications": len(result["papers"]),
        "by_year": result.get("by_year", {}),
        "papers": sorted(result["papers"], key=lambda p: (-(p["year"] or 0), p["title"])),
    }
    record_history(payload)

    # Rewrite the file when the numbers change, or once a week to record that they were re-checked,
    # so the daily job doesn't commit a date bump every day.
    if OUT.exists():
        old = json.loads(OUT.read_text())
        same = {k: v for k, v in old.items() if k != "updated"} == {k: v for k, v in payload.items() if k != "updated"}
        if same and date.fromisoformat(old["updated"]) > date.today() - timedelta(days=REFRESH_DAYS):
            print(f"Google Scholar data unchanged (last confirmed {old['updated']}).")
            return 0

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")
    print(f"Updated {OUT.name}: {payload['citations']} citations, h-index {payload['h_index']}, "
          f"{payload['publications']} publications.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
