#!/usr/bin/env python3
"""Rebuild assets/data/impact.json: every paper that cites Raj's work, who wrote it, and where.

Sources (both free and open; no keys needed):
  OpenAlex          citing papers with author affiliations and countries (CC0 data)
  Semantic Scholar  extra citing papers OpenAlex hasn't indexed, plus its
                    "highly influential citation" flag
  impact-highlights.json  citing papers verified by hand that neither index has yet

Each citing paper is classified by author overlap, checked in this order so it is
counted once:
  self          Raj is an author
  coauthor      an author of the cited paper is an author
  collaborator  someone Raj has published with (on any paper) is an author
  institutional an author is at the University of Alabama or Mississippi State
  independent   none of the above
  unverified    the index has no author list for it
Names are matched on last name + first initial, which errs toward *fewer*
independent citations (a stranger who shares a co-author's name is not counted).

If a source fails, the previous impact.json is kept so a bad run never wipes data.
Standard library only.
"""

import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "assets" / "data"
PAPERS, HIGHLIGHTS, OUT = DATA / "impact-papers.json", DATA / "impact-highlights.json", DATA / "impact.json"
UA = "rajpatel-ua.github.io research-impact updater (https://rajpatel-ua.github.io)"

COUNTRIES = {
    "AE": "United Arab Emirates", "AR": "Argentina", "AT": "Austria", "AU": "Australia", "BD": "Bangladesh",
    "BE": "Belgium", "BG": "Bulgaria", "BR": "Brazil", "CA": "Canada", "CH": "Switzerland", "CL": "Chile",
    "CM": "Cameroon", "CN": "China", "CO": "Colombia", "CY": "Cyprus", "CZ": "Czechia", "DE": "Germany",
    "DK": "Denmark", "DZ": "Algeria", "EE": "Estonia", "EG": "Egypt", "ES": "Spain", "ET": "Ethiopia",
    "FI": "Finland", "FR": "France", "GB": "United Kingdom", "GH": "Ghana", "GR": "Greece", "HK": "Hong Kong",
    "HR": "Croatia", "HU": "Hungary", "ID": "Indonesia", "IE": "Ireland", "IL": "Israel", "IN": "India",
    "IQ": "Iraq", "IR": "Iran", "IT": "Italy", "JO": "Jordan", "JP": "Japan", "KE": "Kenya", "KR": "South Korea",
    "KW": "Kuwait", "KZ": "Kazakhstan", "LB": "Lebanon", "LK": "Sri Lanka", "LT": "Lithuania", "LU": "Luxembourg",
    "LV": "Latvia", "MA": "Morocco", "MO": "Macao", "MX": "Mexico", "MY": "Malaysia", "NG": "Nigeria",
    "NL": "Netherlands", "NO": "Norway", "NP": "Nepal", "NZ": "New Zealand", "OM": "Oman", "PE": "Peru",
    "PH": "Philippines", "PK": "Pakistan", "PL": "Poland", "PT": "Portugal", "QA": "Qatar", "RO": "Romania",
    "RS": "Serbia", "RU": "Russia", "SA": "Saudi Arabia", "SE": "Sweden", "SG": "Singapore", "SI": "Slovenia",
    "SK": "Slovakia", "TH": "Thailand", "TN": "Tunisia", "TR": "Türkiye", "TW": "Taiwan", "UA": "Ukraine",
    "US": "United States", "UY": "Uruguay", "VN": "Vietnam", "ZA": "South Africa",
}


class SourceError(Exception):
    pass


def get_json(url, tries=4):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as resp:
                return json.load(resp)
        except Exception as exc:  # noqa: BLE001 - retry anything, then give up loudly
            last = exc
            time.sleep(5 * (attempt + 1))
    raise SourceError(f"{url.split('?')[0]}: {last}")


def name_key(name):
    n = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode().lower()
    parts = [p for p in re.split(r"[\s.\-]+", n) if p]
    return (parts[-1], parts[0][0]) if parts else None


def title_key(t):
    return re.sub(r"[^a-z0-9]", "", (t or "").lower())[:80]


def from_openalex(papers):
    ids = {wid: p["key"] for p in papers for wid in p["openalex"]}
    if not ids:
        return []
    sel = "id,doi,display_name,publication_year,primary_location,authorships,referenced_works"
    found, cursor = {}, "*"
    while cursor:
        q = urllib.parse.urlencode({"filter": "cites:" + "|".join(ids), "per_page": 100, "cursor": cursor, "select": sel})
        d = get_json(f"https://api.openalex.org/works?{q}")
        for w in d["results"]:
            found[w["id"]] = w
        cursor = d["meta"].get("next_cursor") if d["results"] else None
    out = []
    for w in found.values():
        src = (w.get("primary_location") or {}).get("source") or {}
        auth = w.get("authorships") or []
        out.append({
            "title": w["display_name"], "year": w.get("publication_year"),
            "venue": src.get("display_name") or "", "doi": (w.get("doi") or "").replace("https://doi.org/", "").lower(),
            "url": w.get("doi") or w["id"],
            "authors": [a["author"]["display_name"] for a in auth],
            # OpenAlex author IDs plus ORCID iDs, used only to spot self-citations.
            "author_ids": [x.rsplit("/", 1)[-1] for a in auth for x in (a["author"].get("id"), a["author"].get("orcid")) if x],
            "institutions": sorted({i["display_name"] for a in auth for i in a["institutions"]}),
            "countries": sorted({c for a in auth for c in a.get("countries", [])}),
            "cites": sorted({ids[r.rsplit("/", 1)[-1]] for r in w.get("referenced_works", []) if r.rsplit("/", 1)[-1] in ids}),
            "sources": ["OpenAlex"], "influential": False,
        })
    return out


def from_semantic_scholar(papers):
    out = []
    for p in papers:
        for pid in p["s2"]:
            q = urllib.parse.urlencode({"fields": "title,year,venue,externalIds,authors,isInfluential", "limit": 500})
            d = get_json(f"https://api.semanticscholar.org/graph/v1/paper/{pid}/citations?{q}")
            for c in d.get("data", []):
                cp = c["citingPaper"]
                if not cp.get("title"):
                    continue
                ext = cp.get("externalIds") or {}
                doi = (ext.get("DOI") or "").lower()
                url = f"https://doi.org/{doi}" if doi else (
                    f"https://arxiv.org/abs/{ext['ArXiv']}" if ext.get("ArXiv") else
                    f"https://www.semanticscholar.org/paper/{cp['paperId']}")
                out.append({
                    "title": cp["title"], "year": cp.get("year"), "venue": cp.get("venue") or "", "doi": doi, "url": url,
                    "authors": [a["name"] for a in cp.get("authors", [])], "author_ids": [],
                    "institutions": [], "countries": [], "cites": [p["key"]],
                    "sources": ["Semantic Scholar"], "influential": bool(c.get("isInfluential")),
                })
            time.sleep(1.5)  # stay well inside the shared, unauthenticated rate limit
    return out


def merge(rows):
    merged, by_doi, by_title = [], {}, {}
    for r in rows:
        hit = by_doi.get(r["doi"]) if r["doi"] else None
        hit = hit or by_title.get(title_key(r["title"]))
        if hit is None:
            r = dict(r)
            merged.append(r)
            if r["doi"]:
                by_doi[r["doi"]] = r
            by_title[title_key(r["title"])] = r
            continue
        hit["cites"] = sorted(set(hit["cites"]) | set(r["cites"]))
        hit["sources"] = sorted(set(hit["sources"]) | set(r["sources"]))
        hit["influential"] = hit["influential"] or r["influential"]
        for k in ("authors", "institutions", "countries", "venue", "year"):
            if not hit.get(k) and r.get(k):
                hit[k] = r[k]
        if r["doi"] and not hit["doi"]:
            hit["doi"] = r["doi"]
            by_doi[r["doi"]] = hit
    return merged


def classify(rows, reg):
    me = reg["self"]
    my_key = name_key(me["name"])
    coauthors = {p["key"]: {name_key(a) for a in p["authors"]} - {my_key} for p in reg["papers"]}
    everyone = set().union(*coauthors.values())
    home = set(me["institutions"])
    for r in rows:
        names = {name_key(a) for a in r["authors"]}
        if not r["authors"]:
            r["class"] = "unverified"
        elif {me["openalex"], me.get("orcid")} & set(r["author_ids"]) or (my_key in names and (home & set(r["institutions"]) or not r["institutions"])):
            r["class"] = "self"
        elif any(names & coauthors.get(k, set()) for k in r["cites"]):
            r["class"] = "coauthor"
        elif names & everyone:
            r["class"] = "collaborator"
        elif home & set(r["institutions"]):
            r["class"] = "institutional"
        else:
            r["class"] = "independent"
    return rows


def main():
    reg = json.loads(PAPERS.read_text())
    hl = json.loads(HIGHLIGHTS.read_text()) if HIGHLIGHTS.exists() else {}
    try:
        rows = from_openalex(reg["papers"]) + from_semantic_scholar(reg["papers"])
    except SourceError as exc:
        print(f"::warning::Could not refresh citation sources; keeping the previous impact.json. {exc}")
        return 0
    for x in hl.get("extra_citing", []):
        rows.append({**{k: x.get(k) for k in ("title", "year", "venue", "url", "authors", "institutions", "countries", "cites")},
                     "doi": x["url"].replace("https://doi.org/", "").lower(), "author_ids": [],
                     "sources": ["Verified by hand"], "influential": False})
    rows = classify(merge(rows), reg)
    rows.sort(key=lambda r: (-(r["year"] or 0), r["title"].lower()))
    for r in rows:
        del r["author_ids"]
    used = sorted({c for r in rows for c in r["countries"]})
    payload = {
        "updated": date.today().isoformat(),
        "sources": "OpenAlex (CC0) and Semantic Scholar, plus citations verified by hand",
        "countries": {c: COUNTRIES.get(c, c) for c in used},
        "citing": rows,
    }
    if OUT.exists():
        old = json.loads(OUT.read_text())
        same = {k: v for k, v in old.items() if k != "updated"} == {k: v for k, v in payload.items() if k != "updated"}
        age = (date.today() - date.fromisoformat(old.get("updated", "1970-01-01"))).days
        if same and age < 6:
            print("Citation data unchanged.")
            return 0
        if same:
            print("Citation data unchanged; re-stamping the date.")
    OUT.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n")
    counts = {}
    for r in rows:
        counts[r["class"]] = counts.get(r["class"], 0) + 1
    print(f"Updated {OUT.name}: {len(rows)} citing papers, {len(used)} countries, {counts}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
