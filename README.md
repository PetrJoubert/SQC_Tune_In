# Tune In

A music quiz for 1 to 4 players on one phone. A short clip plays, you answer, and the song is revealed. It is a static web app: no server, no login, no tracking.

## Run it on your PC

You need Node 22.12 or newer. In PowerShell, from this folder:

```powershell
npm install --prefix frontend
npm run dev --prefix frontend -- --host
```

Open http://localhost:5210/SQC_Tune_In/

## Try it on an iPhone

1. Put the phone on the same Wi-Fi as the PC.
2. Start the app as above. It prints a `Network` address.
3. Open that address in Safari. If it does not load, allow Node.js through the Windows firewall.

## Change the songs

You need Python 3.11 or newer. Edit `tools/songs.csv`, then run:

```powershell
python -m venv .venv
.venv\Scripts\python.exe tools\build_deck.py
.venv\Scripts\python.exe tools\check_years.py
```

`appleId` is optional: Apple's track ID, for when you want one exact recording. The classical pieces use it, with the composer as the artist.

`build_deck.py` finds each song's preview and writes `frontend/public/deck.json`. Songs it cannot match safely go to `tools/unmatched.csv`. `check_years.py` compares the years with Wikidata and lists differences in `tools/year_check.csv`; it changes nothing.

Add `?deck=sample` to the address to run offline with made-up songs and silent clips.

If a song does not play during a game, tap **Not working?**. The home screen then shows **Song check**, with a list you can copy.

## Check the code

```powershell
npm run lint --prefix frontend
npm run test --prefix frontend
npm run build --prefix frontend
.venv\Scripts\python.exe -m unittest discover -s tools
```

## Publish

Pushing to `main` tests, builds and publishes to GitHub Pages. This needs Settings → Pages → Source set to **GitHub Actions**, and a repository named `SQC_Tune_In`; if the name differs, change `base` in `frontend/vite.config.ts`.

Song previews come from Apple and stay on Apple's servers.
