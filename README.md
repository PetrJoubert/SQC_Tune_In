# Tune In

A music quiz. A short clip plays, you answer, and the song is revealed. Play it at https://petrjoubert.github.io/SQC_Tune_In/

- **One phone:** 1 to 4 players pass it around. Tap **START**.
- **Several phones:** 2 to 10 players, each on their own phone, on any network. Tap **PLAY TOGETHER** and send the invite, or tap **JOIN GAME** and type the code.

It is a static web app with no accounts and no tracking. Shared games use an online database (see below), and the Insights page keeps a few totals there, such as the number of games played. The only thing kept about a player there is the name they type for a shared game, with its number of games. Anyone can read it.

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

`genre` can hold several, the main one first: `Rock|Pop`. `playlists` puts a song on one or more playlists the same way; the names are in `tools/build_deck.py` and `frontend/src/game/types.ts`.

`appleId` is optional: Apple's track ID, for when you want one exact recording. The classical pieces use it, with the composer as the artist. Songs marked explicit need it too, because Apple's search leaves them out.

`build_deck.py` finds each song's preview and writes `frontend/public/deck.json`. Songs it cannot match safely go to `tools/unmatched.csv`. `check_years.py` compares the years with Wikidata and lists differences in `tools/year_check.csv`; it changes nothing.

Add `?deck=sample` to the address to run offline with made-up songs and silent clips.

If a clip does not load, the game offers **Try again** and **New song**. New song flags the song as not working, so it stays out of later games on that phone. **Song check** on the home screen lists the flagged songs, to copy or clear.

## Shared games

Shared games use Firebase Realtime Database on its free plan. The Firebase code loads only after a player taps **PLAY TOGETHER** or **JOIN GAME**, or opens an invite; the one-phone game never contacts it.

- **What is stored:** a random ID for each phone, the name typed (optional), the character, the game settings and the answers. The phone that created the game deletes them when the game ends, or when it starts another. As with any website, Google sees each phone's IP address.
- **Your own copy:** create a Firebase project with anonymous sign-in and a Realtime Database, put its web config in `frontend/src/online/firebaseConfig.ts`, and publish `firebase/database.rules.json` as the database rules. The web config is public by design; the rules do the protecting. Then run `npm run check:rules --prefix frontend`.
- **Test without Firebase:** open http://localhost:5210/SQC_Tune_In/?deck=sample&together=pretend in several tabs of one browser.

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
