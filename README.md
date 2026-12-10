# Wordsleuth

A word-deduction game: find the hidden 4- or 5-letter word. Each guess shows how many of its
letters are in the hidden word. Solve it to reveal a fact. 1,000 hidden words, pass-and-play
multiplayer, optional hints.

## Get the Android app

Every push to `main` builds a new APK with GitHub Actions.

1. Open the **Releases** section of this repository on your phone.
2. Download **Wordsleuth.apk** from "Wordsleuth (latest build)".
3. Open it and allow installing from this source when Android asks.

New builds install over the old one and keep your progress.

## Project layout

| Path | What it is |
|---|---|
| `src/index.html`, `src/style.css`, `src/app.js` | The game itself |
| `src/packs.js`, `src/more4*.txt`, `src/more5*.txt` | Hidden words and their facts (`WORD|fact`, one per line) |
| `src/dict.js` | Words accepted as guesses (from the MIT-licensed `word-list` package) |
| `build.py` | Combines everything into one page, `www/index.html` |
| `android/` | Capacitor Android project |
| `.github/workflows/android.yml` | Builds the APK on every push |

To add words, append `WORD|fact` lines to a `more4*.txt` or `more5*.txt` file. Words with repeated
letters, wrong length or not in the dictionary are skipped automatically.

To try it in a browser: `python3 build.py`, then open `www/index.html`.

The signing key in `android/app` is shared on purpose so updates install over each other.
Create a private key before publishing to Google Play.
