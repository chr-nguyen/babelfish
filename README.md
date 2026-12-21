# Babelfish

A web app for live English ↔ Japanese captions. Large, high-contrast text, continuous microphone capture, and no synthesized voice.

It runs **entirely on this computer**: speech recognition and translation are local models, and no audio or text is sent online.

| Stage | Model | Runtime |
|---|---|---|
| Speech recognition | Nemotron 3.5 ASR streaming 0.6B (q8_0, 0.74 GB) | NeMo-Speech.cpp 0.3.0, CPU |
| Translation | Qwen3.5-4B (standard) or optional Qwen3.5-9B on Apple Silicon; Qwen3.5-2B (Q4_K_M, 1.3 GB) on Linux | llama.cpp `llama-server` b12180 (Metal on macOS, CPU on Linux) |

An optional OpenAI cloud mode also exists in the code, but it has never been run with a real API key (see [Optional: OpenAI cloud mode](#optional-openai-cloud-mode-untested)).

## Open on this Mac

Double-click **Babelfish** on the Desktop. The launcher starts the local speech and Qwen servers and opens [Phone call mode](http://localhost:3031/#phone) in Chrome once ready. Click **Start listening** when you want the microphone on. No API key or separate Qwen app is needed.

Keep the Babelfish window open. **Open captions** reopens the browser page. **Quit Babelfish** stops the app and any model servers it started. Closing the browser tab alone leaves them available for the next call.

The Desktop shortcut points to the app in this project. Keep the folder in place. To rebuild after changing Node installations, run `scripts/mac/build.sh` from the project with Node 22+ and the Xcode command line tools installed. It records the current Node location in the app. The launcher uses the same model files as the manual setup below. If startup fails, check `.benchmark/launcher.log`, `.benchmark/nemo.log` and `.benchmark/llama.log`.

## Run locally

Requires Node.js 22+, a recent Chromium-based browser (Chrome is tested), and either an **Apple Silicon Mac** or **Linux x86_64**.

```sh
npm install
benchmarks/fetch_local.sh   # one time: downloads runtimes and models into .benchmark/
npm run local               # then open http://localhost:3000
```

`fetch_local.sh` downloads pinned, SHA-256-verified files into the git-ignored `.benchmark/` folder. Re-running it skips files that are already present and correct. On a Mac it downloads about 5.3 GB (including the 4B model); on Linux about 2.6 GB.

`npm run local` (`scripts/start-local.sh`) starts three things and stops the first two on Ctrl+C:

1. the speech server on port 8090,
2. the translation server on port 8091,
3. the app on **http://localhost:3000**.

Startup takes about 10–30 seconds. Logs are in `.benchmark/nemo.log` and `.benchmark/llama.log`. If something is already listening on port 8090 or 8091, the script reuses it instead of starting a new one. So stop any running local stack before changing the model or thread settings.

For higher-quality English → Japanese captions on a 16 GB Apple Silicon Mac, the optional Qwen3.5-9B download adds 5.68 GB. After the standard setup, run `benchmarks/fetch_local.sh --quality-model`. On the next fresh `npm run local`, the launcher selects 9B automatically on Macs with 16 GB or more of memory; on smaller Macs it stays on 4B unless `BABELFISH_MODEL` points to 9B. To select the faster 4B model, launch with `BABELFISH_MODEL="$PWD/.benchmark/downloads/Qwen3.5-4B-Q4_K_M.gguf" npm run local`.

Launcher settings, all optional:

| Variable | Default | Purpose |
|---|---|---|
| `BABELFISH_MODEL` | Apple Silicon: 9B if installed and the Mac has 16 GB+, else 4B. Linux: 2B | Path to any GGUF translation model |
| `BABELFISH_THREADS` | Performance-core count on macOS (e.g. 4 on an M4), 4 on Linux | llama-server CPU threads |
| `BABELFISH_GLOSSARY` | none | JSON file of English → Japanese terms for presentation mode (see below) |
| `PORT` | 3000 | App port |

Example: `BABELFISH_GLOSSARY=terms.json npm run local`.

Note: `npm start` and `npm run dev` start the untested OpenAI mode, not local mode.

Without any model running, **Try a sample conversation** still works. It is clearly labeled as simulated.

## Caption modes

In local mode, choose a **Caption mode** before starting the microphone. It is locked while listening.

**Presentation · EN → JA** (default): for one English speaker with a Japanese audience.
- Speech recognition is set to English only, and finished lines without any Latin letters or digits are dropped as noise.
- Each sentence is translated on its own, with no earlier lines as context. The 9B prompt requests natural, polite spoken Japanese and emphasizes the order of actions and conditions. The 9B prompt is used for any Qwen3.5-9B GGUF, whatever its quantization. The standard prompt requests digits for quantities and dates. Both ask the translator to preserve names, negation, conditions and uncertainty. Spaces that models add around numbers and English words in Japanese output ("11 月 28 日") are removed.
- **Early preview:** while a long sentence is still being spoken, the app can show one provisional Japanese translation of its first clause. It waits for a safe boundary, such as a sentence end or ", but the …". It does not stop at abbreviations (Dr., U.S., a.m.), at initials (John F.), or after a clause that the rest of the sentence could change ("if …", "not only … but"). A preview is only sent when the translator is idle, so it never delays a finished sentence.
- When the sentence ends, the full sentence is translated and replaces the preview. History and **Save text** only ever contain final translations.
- **Glossary:** weekday names have built-in translations. Add your own with `BABELFISH_GLOSSARY` pointing to a JSON object, for example `{"partition wall": "間仕切り壁", "BIM": "BIM"}`. Only terms that appear as whole words in the sentence are added to the prompt (case-insensitive). The server refuses to start if the file isn't a JSON object of strings.

**Phone call · JA → EN** is for incoming Japanese calls in local mode.
1. Put your phone on speaker near the computer and select the microphone that can hear the caller. If you already route call audio to a virtual microphone, select that input instead.
2. Choose **Phone call · JA → EN** and click **Start listening**. You can also try a sample call with the microphone off.
3. Read English alongside the Japanese transcript. Click **Stop listening** when the call ends. Use **Clear** to remove the captions from the page.

Babelfish only hears the selected input. It has no direct access to your phone and cannot separate voices on speakerphone. Your own speech may also be transcribed as Japanese. Use Conversation mode if you need English replies translated back into Japanese.

Recognition stays in Japanese and translation stays in English even for digits or mixed-script names. The translator uses up to two prior lines from the same call and is prompted to preserve short replies, corrections, dates, amounts and leading zeros. Confirm important numbers with the caller. When the translator is idle, the first sentence ending in 。！？!? can appear as an English preview before the speech recognizer finalizes the turn. Only final translations go into history and saved text.

**Phone assistant**

Select a topic before starting. The main view shows three quick responses after each completed phrase, then requests tailored replies and notes from the local model when caption translation is idle. New captions interrupt this background work. During fast exchanges you may see only the quick phrases. Use the main view for reply assistance and fullscreen for captions alone.

- Read the English meaning, Japanese and romaji together. Generated replies use the local Kuromoji dictionary. Long vowels can appear doubled (aa, oo) or with macrons (ā, ō) on prepared cards. Readings, especially names and counters, can be wrong.
- Hold **Space** outside text fields and controls, or hold **Hold to speak**, while answering. This mutes only Babelfish's input. Release to resume captions. The volume indicator reports silence and near-clipping levels.
- Type an English message and choose **Translate reply** for Japanese and romaji. Nothing is spoken or sent to the caller.
- Check the notes for details and menu options. Stop listening to get an English summary. The assistant uses running notes and recent transcript excerpts. Verify suggestions and important details. **Save text** exports the caption history only. **Clear** removes notes and replies along with the transcript.

**Conversation · EN ↔ JA**: for a two-way discussion.
- The language of each sentence is detected automatically, and it is translated into the other language.
- Up to two earlier lines in the same language are passed as context.
- Only finished sentences are translated (no preview), because both models share the machine.

## Using it

- **Start listening**: grants microphone access and starts captions.
- **Stop listening**: releases the microphone and waits for the last sentence to finish.
- **⛶ Fullscreen**: the caption view for reading across a room or table (see below).
- **Text size**: scales captions in both the page and fullscreen.
- **Clean captions**: conservatively removes obvious fillers (um, えーと). It keeps meaningful short replies like はい and うん.
- **Save text**: downloads the transcript. **Clear** removes it from memory.

The live caption area marks text that may still change with a dashed underline. The state labels show "Original · live", "Translating…", "Translation · live" (a preview) or "Translation · complete".

### Fullscreen view

The original language is on top and the translation below. The translation area is sized to show a four-line Japanese sentence in full, with the previous line faded above it. It scales with **Text size**, is capped at 58% of the screen height (about half the screen on phones), and the original gets the rest. Each area is a scrolling history: a new sentence glides everything up, the previous line is shown lighter, and older lines dim further and fade out at the top. A translation that arrives late still fills in the right line, even after that line has scrolled up. The control bar and cursor hide after 3 seconds without mouse movement. **Esc** exits. With reduced motion enabled in the OS, lines fade instead of sliding.

## How it works

A small Node HTTP/WebSocket server (`server.js`) serves the page and relays to the speech and translation services. There is no frontend framework and no build step.

```
microphone → AudioWorklet (PCM16, 100 ms frames) → WebSocket /api/listen[/presentation] → server → NeMo-Speech (:8090)
                                                                                  ↓ partial / final text
                                 browser captions ← /api/translate ← server → llama-server (:8091)
```

1. **Audio**: the browser resamples the microphone to 16 kHz by creating the AudioContext at that rate, and a worklet emits mono PCM16 in 100 ms frames. Browser noise suppression and auto-gain are off, because they hurt recognition.
2. **Speech**: all audio, including silence, is streamed continuously to NeMo-Speech, which finds sentence ends itself (after 1.2 s of quiet). It sends text as words are recognized and a final transcript per sentence. It has no item IDs, so the server assigns turn IDs. The `/api/listen/presentation` socket (local mode only) asks for English recognition. In conversation mode, lone fragments such as "っ" or "で", which the model emits around language switches, are dropped.
3. **Translation** (`lib/translation.js`): Qwen is asked for the target language only; the transcript is shown as-is for the original. Presentation and conversation modes use different prompts (see [Caption modes](#caption-modes)).
4. **Captions** (`public/app.js`, `public/core.js`): the source column always shows the real transcript. Each phrase has a revision number, and an older translation response never overwrites a newer one. A finished sentence cancels any in-flight preview for it and retries automatically if the translator is busy. Turn IDs and predecessor IDs keep phrases in order when they finish out of order.

### Translation model settings

| Setting | Value | Set in |
|---|---|---|
| Model | Qwen3.5 Q4_K_M, with optional 9B on Apple Silicon, then 4B, then 2B | `scripts/start-local.sh`, `BABELFISH_MODEL` |
| Context window | **4,096 tokens**, shared by llama-server's default 4 parallel slots | `-c 4096` in `scripts/start-local.sh` |
| Max output per translation | **200 tokens** (a safety cap) | `max_tokens` in `lib/translation.js` |
| Context passed | Presentation: none. Conversation: up to 2 earlier lines in the same language | `localTranslationRequest` in `lib/translation.js` |
| Decoding | Temperature 0 (greedy), thinking disabled, prompt caching on | `lib/translation.js` |
| CPU threads | Performance cores on macOS, 4 on Linux | `scripts/start-local.sh`, `BABELFISH_THREADS` |

On macOS, llama.cpp runs the model on the GPU through Metal, so the thread count matters less there than on Linux.

Actual usage per translation, measured in the Intel benchmark with the 2B conversation prompt:

- **Prompt:** the fixed instructions are cached after the first request. Each request then processes about **59 new tokens** (at most 63).
- **Output:** about **12 tokens** (at most 17).

So a request uses under 100 of the 4,096 tokens. The window and output cap are far larger than needed. In conversation mode, context lines in the target language are left out because the small model tends to copy them instead of translating.

Server environment variables: `PORT` (3000), `BABELFISH_PROVIDER=local` (set by `npm run local`), `LOCAL_ASR_URL` (`ws://127.0.0.1:8090`), `LOCAL_LLM_URL` (`http://127.0.0.1:8091`), `BABELFISH_GLOSSARY` (optional).

The server binds **127.0.0.1** and checks Host and Origin. It is a local prototype, not a multi-user service. Internet deployment would need HTTPS/WSS, authentication and per-user limits.

## Performance

These numbers are for **conversation mode with the 2B model on Linux**, measured on an i5-8250U laptop (4 cores, 8 GB RAM) with the sample recordings from Adel's LiveTranslate package (not included in this repository). Details and methods are in [benchmarks/README.md](benchmarks/README.md).

| Stage | Typical | Slow (p90 / max) |
|---|---|---|
| Speech starts → first text | ~1.3 s | |
| Speech ends → sentence final | ~1.6 s | ~3.4 s |
| Sentence → translation | ~1.6 s | ~3.7 s |
| **Speech ends → translated caption** | **~3 s** | **~7 s** |

On a 16 GB M4, twelve English presentation excerpts took a median of 0.81 s to translate with 4B and 1.47 s with 9B after warm-up. These timings start with a completed English transcript. In a synthetic speech replay, the 9B setup preserved the condition in “a two-week slip unless the sample comes in by Wednesday.” The 4B setup reversed it. The comparison covered one voice and a small set of meeting excerpts.

Things that did not help on the Intel laptop: 8 threads (slower than 4), the integrated GPU via Vulkan (2.5× slower), speculative decoding with a 0.8B draft model (2.7× slower), and Qwen3.5-0.8B (fast but drops negation and numbers).

Known weaknesses:
- Short Japanese replies right after English are sometimes missed by the streaming model, and results vary between runs.
- Recognition errors pass straight into the translation (e.g. "penicillin" heard as "pencil").
- Qwen3.5-2B occasionally flips meaning ("Okay" → いいえ, "Good afternoon" → おはようございます).

## Data

Audio and text stay on this machine. The app writes nothing to disk. Conversation text stays in browser memory until cleared or the page is closed. At most 100 finished rows are rendered, but export includes every finished phrase in memory. Sessions close after one hour.

## Verify

```sh
npm test               # unit tests
npm run check          # syntax check
npm run test:browser   # Playwright, with mocked speech and translation
```

Browser tests use `/usr/bin/google-chrome` by default, which only exists on Linux. On a Mac, point them at Chrome:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run test:browser
```

Or set it to `bundled` after `npx playwright install chromium`. If an app is already running on port 3000, Playwright reuses it; stop it first (or set `CI=1`) so the tests run against the current code.

To exercise the real local pipeline end to end, start `npm run local` and replay a WAV file through Chrome's fake microphone:

```sh
node scripts/demo-local.mjs path/to/sample.wav   # logs captions with timings, saves test-results/local-*.png
```

See [development notes](docs/development.md) for design decisions and the real-audio evaluation checklist.

## Optional: OpenAI cloud mode (untested)

The code still contains the original cloud pipeline. It has **never been run with a real API key**, so its connectivity, quality and latency are unverified.

```sh
cp .env.example .env    # set OPENAI_API_KEY
npm run dev
```

- **Speech:** OpenAI realtime transcription (`gpt-live-transcribe` by default) at 24 kHz. A client-side energy gate sends only speech, keeping 300 ms from just before speech starts, and ends a turn after 600 ms of quiet, a shorter pause after 4 s, or 8 s at most.
- **Translation:** `gpt-4.1-mini` by default, with up to 6 earlier phrases as context. In-progress phrases are translated too, at most every 1–2 s. Structured output returns both languages plus the detected source, with at most 700 output tokens.
- **Data:** audio, caption text and recent context go to OpenAI. Requests set `store: false`; retention is otherwise governed by your API account.
- **Variables:** `OPENAI_API_KEY`, `TRANSCRIPTION_MODEL`, `TRANSLATION_MODEL`.

The key stays on the server, never in the browser or Git. Restart after editing `.env`.
