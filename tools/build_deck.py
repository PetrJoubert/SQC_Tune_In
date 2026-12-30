"""Build frontend/public/deck.json from songs.csv using the iTunes Search API.

Run from the repo root:  .venv\\Scripts\\python.exe tools\\build_deck.py
Searches are cached in tools/.cache, so only new or changed songs call Apple.
"""

import csv
import hashlib
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SONGS = ROOT / "tools" / "songs.csv"
CACHE = ROOT / "tools" / ".cache" / "itunes"
UNMATCHED = ROOT / "tools" / "unmatched.csv"
DECK = ROOT / "frontend" / "public" / "deck.json"

WAIT_SECONDS = 3.5  # Apple's stated limit is about 20 calls a minute
DEFAULT_BPM = 110
GENRES = {
    "Pop", "Rock", "Indie", "Metal", "Hip-hop", "R&B", "Soul & Funk", "Disco", "Dance", "House",
    "Country", "Jazz", "Blues", "Reggae", "Latin", "K-pop", "Afrobeats", "Amapiano", "Kwaito",
    "Afrikaans", "Gospel", "Classical / Opera",
}
# Must match PLAYLISTS in frontend/src/game/types.ts.
PLAYLISTS = {"Forever Hits", "Golden Oldies", "Opera and War", "Afrikaans"}
FIELDS = ["artist", "title", "year", "genre", "appleId", "playlists"]

# Additions that do not change the recording. Any other addition (live, remix, karaoke...) stays in
# the title, so it no longer equals the title in songs.csv and is rejected.
HARMLESS = re.compile(
    r"^(feat|ft|featuring|with)\b"
    r"|^(digital(ly)? )?(\d{4} )?(digital(ly)? )?remaster(ed)?( \d{4})?( version)?$"
    r"|^(\d{4} )?(single|album|original|radio|7\"|lp|main|explicit)( (version|edit|mix))?$"
    r"|^from\b",
    re.IGNORECASE,
)
BAD_ALBUM = re.compile(r"\b(karaoke|tribute|live|re-?recorded|covers)\b", re.IGNORECASE)


def compact(text: str) -> str:
    """Lower case letters and digits only: 'Beyoncé' -> 'beyonce', 'Run-D.M.C.' -> 'rundmc'."""
    text = unicodedata.normalize("NFKD", text.casefold().replace("&", " and "))
    return "".join(c for c in text if c.isalnum())


def strip_harmless(title: str) -> str:
    title = re.sub(
        r"\s*[(\[]([^()\[\]]*)[)\]]",
        lambda m: "" if HARMLESS.search(m.group(1).strip()) else m.group(0),
        title,
    )
    head, dash, tail = title.rpartition(" - ")
    return head if dash and HARMLESS.search(tail.strip()) else title


def same_title(wanted: str, found: str) -> bool:
    return compact(wanted) in (compact(found), compact(strip_harmless(found)))


def same_artist(wanted: str, found: str) -> bool:
    def key(name: str) -> str:
        return compact(re.sub(r"^the\s+", "", name.strip(), flags=re.IGNORECASE))

    parts = re.split(r"\s*(?:,|&|\bfeat\.?|\bfeaturing\b|\bwith\b)\s*", found, flags=re.IGNORECASE)
    return key(wanted) in {key(found), *(key(p) for p in parts if p)}


def choose(song: dict, results: list[dict]) -> dict | None:
    """The best acceptable recording, or None. Never guesses."""
    matches = [
        r for r in results
        if r.get("previewUrl") and r.get("trackId")
        and same_artist(song["artist"], r.get("artistName", ""))
        and same_title(song["title"], r.get("trackName", ""))
    ]

    def rank(r: dict) -> tuple:
        released = (r.get("releaseDate") or "")[:4]
        gap = abs(int(released) - int(song["year"])) if released.isdigit() else 999
        return (
            bool(BAD_ALBUM.search(r.get("collectionName") or "")),
            compact(r["artistName"]) != compact(song["artist"]),
            gap,  # unlabelled re-recordings are usually dated much later
        )

    return min(matches, key=rank, default=None)


def song_query(song: dict) -> str:
    return urllib.parse.urlencode({
        "term": f"{song['artist']} {song['title']}", "media": "music", "entity": "song",
        "country": "ZA", "limit": 25,
    })


def artist_query(artist: str) -> str:
    """An artist's most popular songs: one call can settle several songs."""
    return urllib.parse.urlencode({
        "term": artist, "media": "music", "entity": "song", "attribute": "artistTerm",
        "country": "ZA", "limit": 200,
    })


def cache_file(query: str) -> Path:
    return CACHE / (hashlib.sha256(query.encode()).hexdigest()[:24] + ".json")


last_call = 0.0


def search(query: str, service: str = "search") -> list[dict]:
    global last_call
    cached = cache_file(query)
    if cached.exists():
        return json.loads(cached.read_text(encoding="utf-8"))
    time.sleep(max(0.0, last_call + WAIT_SECONDS - time.monotonic()))
    last_call = time.monotonic()
    for attempt in range(4):
        try:
            with urllib.request.urlopen(f"https://itunes.apple.com/{service}?{query}", timeout=20) as reply:
                results = json.load(reply)["results"]
            cached.parent.mkdir(parents=True, exist_ok=True)
            cached.write_text(json.dumps(results), encoding="utf-8")
            return results
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            if attempt == 3:
                raise
            print(f"  Apple said {error}; waiting before retry", flush=True)
            time.sleep(30 * (attempt + 1))
            last_call = time.monotonic()
    raise AssertionError("unreachable")


def find(song: dict, by_artist: bool) -> dict | None:
    """Try the song's own search if cached, then the artist's songs, then the song's own search."""
    query = song_query(song)
    if by_artist and not cache_file(query).exists():
        track = choose(song, search(artist_query(song["artist"])))
        if track:
            return track
    return choose(song, search(query))


def lookup(track_ids: list[str]) -> dict[str, dict]:
    """Exact recordings chosen by hand in the optional appleId column. Classical needs this: Apple names the orchestra."""
    found = {}
    for start in range(0, len(track_ids), 100):
        query = urllib.parse.urlencode({"id": ",".join(track_ids[start:start + 100]), "entity": "song", "country": "ZA"})
        found.update({str(r["trackId"]): r for r in search(query, "lookup") if r.get("trackId") and r.get("previewUrl")})
    return found


def several(cell: str | None) -> list[str]:
    """'Rock|Pop' -> ['Rock', 'Pop']. The first genre is the main one."""
    return [part.strip() for part in (cell or "").split("|") if part.strip()]


def read_songs(path: Path = SONGS) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as file:
        songs = list(csv.DictReader(file))
    seen, problems = set(), []
    for line, song in enumerate(songs, start=2):
        key = (compact(song["artist"]), compact(song["title"]))
        song["genres"], song["lists"] = several(song["genre"]), several(song.get("playlists"))
        if not song["genres"] or not set(song["genres"]) <= GENRES:
            problems.append(f"line {line}: unknown genre {song['genre']!r}")
        if not set(song["lists"]) <= PLAYLISTS:
            problems.append(f"line {line}: unknown playlist {song['playlists']!r}")
        if not re.fullmatch(r"(1[5-9]|20)\d\d", song["year"] or ""):
            problems.append(f"line {line}: bad year {song['year']!r}")
        if key in seen:
            problems.append(f"line {line}: duplicate {song['artist']} - {song['title']}")
        seen.add(key)
    if problems:
        sys.exit("songs.csv needs fixing:\n  " + "\n  ".join(problems))
    return songs


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    songs = read_songs()
    deck, unmatched = [], []
    chosen = lookup([song["appleId"] for song in songs if song.get("appleId")])
    per_artist = Counter(compact(song["artist"]) for song in songs)
    for number, song in enumerate(songs, start=1):
        if song.get("appleId"):
            track = chosen.get(song["appleId"])
        else:
            track = find(song, by_artist=per_artist[compact(song["artist"])] > 1)
        print(f"{number}/{len(songs)} {'ok  ' if track else 'MISS'} {song['artist']} - {song['title']}", flush=True)
        if not track:
            unmatched.append(song)
            continue
        deck.append({
            "id": track["trackId"],
            # Names come from songs.csv: Apple's can carry extras that give the answer away.
            "title": song["title"], "artist": song["artist"], "year": int(song["year"]),
            "genre": song["genres"][0],
            **({"also": song["genres"][1:]} if song["genres"][1:] else {}),
            **({"lists": song["lists"]} if song["lists"] else {}),
            "bpm": DEFAULT_BPM,
            "previewUrl": track["previewUrl"], "storeUrl": track.get("trackViewUrl", ""),
        })

    DECK.parent.mkdir(parents=True, exist_ok=True)
    lines = ",\n".join(json.dumps(entry, ensure_ascii=False) for entry in deck)
    DECK.write_text(f"[\n{lines}\n]\n", encoding="utf-8", newline="\n")
    with UNMATCHED.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, FIELDS, lineterminator="\n", extrasaction="ignore")
        writer.writeheader()
        writer.writerows(unmatched)
    print(f"\n{len(deck)} songs in deck.json, {len(unmatched)} in unmatched.csv")
    for name, count in sorted(Counter(g for s in deck for g in (s["genre"], *s.get("also", []))).items()):
        print(f"  {name}: {count}")
    for name, count in sorted(Counter(p for s in deck for p in s.get("lists", [])).items()):
        print(f"  Playlist {name}: {count}")


if __name__ == "__main__":
    main()
