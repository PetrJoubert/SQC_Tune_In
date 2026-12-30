"""Compare the years in songs.csv with Wikidata and write differences to tools/year_check.csv.

Run from the repo root:  .venv\\Scripts\\python.exe tools\\check_years.py
It never changes songs.csv. Replies are cached per artist.
"""

import csv
import hashlib
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from build_deck import ROOT, compact, read_songs, same_title

CACHE = ROOT / "tools" / ".cache" / "wikidata"
REPORT = ROOT / "tools" / "year_check.csv"
BATCH = 25  # artists in one query
PARALLEL = 3  # Wikidata allows five at once

QUERY = """
SELECT ?a ?t (MIN(YEAR(?date)) AS ?year) WHERE {
  VALUES ?a { %s }
  ?artist rdfs:label|skos:altLabel ?a .
  ?song wdt:P175 ?artist ; wdt:P577 ?date ; rdfs:label ?t .
  FILTER(LANG(?t) IN ("en", "mul"))
  MINUS { ?song wdt:P31 wd:Q482994 }
} GROUP BY ?a ?t
"""


def cache_file(artist: str):
    return CACHE / (hashlib.sha256(artist.encode()).hexdigest()[:24] + ".json")


def fetch(artists: list[str]) -> None:
    """Save each artist's songs as [title, year] pairs."""
    names = " ".join(f"{json.dumps(a, ensure_ascii=False)}@{lang}" for a in artists for lang in ("en", "mul"))
    request = urllib.request.Request(
        "https://query.wikidata.org/sparql",
        data=urllib.parse.urlencode({"query": QUERY % names, "format": "json"}).encode(),
        headers={"User-Agent": "song-year-check/0.1", "Accept": "application/sparql-results+json"},
    )
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=70) as reply:
                rows = json.load(reply)["results"]["bindings"]
            break
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            if attempt == 2:
                print(f"  Skipped {len(artists)} artists for now: {error}", flush=True)
                return
            time.sleep(10 * (attempt + 1))
    found: dict[str, list] = {artist: [] for artist in artists}
    for row in rows:
        if "year" not in row:  # the date is recorded as unknown
            continue
        found[row["a"]["value"]].append([row["t"]["value"], int(row["year"]["value"])])
    CACHE.mkdir(parents=True, exist_ok=True)
    for artist, songs in found.items():
        cache_file(artist).write_text(json.dumps(songs), encoding="utf-8")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    songs = [song for song in read_songs() if song["genres"][0] != "Classical / Opera" or int(song["year"]) >= 1950]  # older pieces are dated by when they were written
    missing = [a for a in dict.fromkeys(s["artist"] for s in songs) if not cache_file(a).exists()]
    with ThreadPoolExecutor(PARALLEL) as pool:
        list(pool.map(fetch, [missing[i:i + BATCH] for i in range(0, len(missing), BATCH)]))

    rows, agreed, unknown = [], 0, 0
    for song in songs:
        cached = cache_file(song["artist"])
        listed = json.loads(cached.read_text(encoding="utf-8")) if cached.exists() else []
        years = [year for title, year in listed if same_title(song["title"], title) or compact(title) == compact(song["title"])]
        if not years:
            unknown += 1
        elif min(years) == int(song["year"]):
            agreed += 1
        else:
            rows.append({**song, "wikidata": min(years)})
    with REPORT.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, ["artist", "title", "year", "genre", "wikidata"], lineterminator="\n", extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    print(f"{agreed} of {len(songs)} years agree, {len(rows)} differ (tools/year_check.csv), {unknown} not in Wikidata")
    for row in rows:
        print(f"  {row['genre']}: {row['artist']} - {row['title']}: {row['year']} vs {row['wikidata']}")


if __name__ == "__main__":
    main()
