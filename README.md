# StickReel

**Type a topic and get a voiced, captioned stickman explainer video as an MP4.** Free to run, free to use.

## What it does

- **Six formats:** Explainer, Story time, A vs B, Myth vs fact, Top 5, Quiz.
- **Interactive scenes:** quiz (answer cards, ticking countdown, reveal) and poll scenes, speech bubbles, and shareable watch links where viewers tap answers and get a score.
- **Bring your own voice:** upload an ElevenLabs file or any recording; it's transcribed on-device (Whisper, word timestamps) and scenes and captions are locked to it.
- **Week Pass ($1, Dodo Payments):** free exports carry a small tag; the pass removes it for 7 days. Stateless signed passes, no database. The AI writes a hook, a middle and an ending in the chosen format.
- **Edit everything:** every line, pose (16), face (7), prop (26), camera move and sound, with live scene previews. You can also ask the AI to rewrite a single scene.
- **Characters:** one or two stick figures per scene, each with its own ink colour and an accessory (cap, glasses, bow, tie, crown, headphones, hair).
- **3 looks:** Chalkboard, Paper Doodle, Neon Night. The accent colour comes from the topic.
- **Voices (18, all named):**
  - On-device English: Maya, Bella, Ethan, Jake, Emma, George. Free, private, offline after the first download.
  - Online (Gemini 3.8 Flash TTS): Ananya, Meera, Priya, Isha, Kavya, Sunita, Arjun, Rohan, Vikram, Kabir, Aditya, Raghav. They speak Hindi, English and 100+ languages. The whole script is recorded in one take for consistent tone, split at the pauses, and checked for skipped lines.
  - Every voice is trimmed, EQ'd and compressed, and the music ducks under speech.
- **Scene images:** add a PNG, JPG or WebP to any scene. Transparent PNGs become die-cut stickers, wide screenshots get a browser window, tall ones a phone frame, and photos a card styled for each theme. The narrator moves aside and points at it. Images stay on your device.
- **Story mode:** the AI writes a story, or you paste your own (English or Hindi). Every line is acted out: the AI director (with a built-in acting pass as a safety net, and as a full offline stager when the AI is busy) picks the face, the action and the place for each line, gives the feeling to whoever the sentence is about, turns quoted speech into dialogue with a second voice, and lets walking, running and sneaking characters actually move across the frame. New actions: angry, cry, dance and sneak.
- **Skit mode:** a short comedy sketch between two characters, told only in dialogue. Each line is spoken by one character in their own voice (a contrasting second voice is picked automatically, or choose one), with close-ups on the speaker, reaction shots, hard cuts and a drawn place (living room, office, classroom, street, park). Faces now show scared, smug, laughing and annoyed, with sweat drops, tears, anger marks and shock lines.
- **Real images for your topic:** the AI marks scenes that should show a brand logo or a photo, and StickReel adds free-to-use ones automatically (logos from Simple Icons, CC0; photos from Wikimedia Commons, free licenses only). Search and swap them on any scene; credits that a license asks for are listed at export.
- **Captions:** word-by-word, bottom or middle, three sizes. A progress bar, procedural music and sound effects are mixed in.
- **Export:**
  - MP4 at 1080p or 720p, in 9:16, 16:9 or 1:1, made on the user's device.
  - Also a thumbnail PNG, subtitles (.srt) and a project file.
- **No account:** projects are saved in the browser. A "My videos" drawer lets you open, duplicate, export or import projects.
- **Launch basics:** accessible (axe-clean), mobile-friendly, installable as an app, SEO and social preview, privacy and terms pages, security headers, rate limiting.

## Run it locally

```bash
cd web
npm install
cp .env.example .env.local     # paste your Gemini key after GEMINI_API_KEY=
npm run dev                    # http://localhost:5173  (studio: /app.html)
```

`npm run dev` serves the site **and** the API (`/api/*`). `.env.local` is git-ignored and never reaches the browser.
Without a key, scripts come from a built-in template and the online voices show as "not set up". Everything else works.

## Deploy on Vercel

1. vercel.com → **Add New → Project** → import this repo → set **Root Directory = `web`**.
2. **Settings → Environment Variables**, then redeploy:

| Variable | Needed? | What it does |
|---|---|---|
| `GEMINI_API_KEY` | Recommended | AI scripts + online (Hindi) voices. Free key at aistudio.google.com |
| `GROQ_API_KEY`, `OPENROUTER_API_KEY` | Optional | Backup script writers if Gemini is busy |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Optional | Shared rate limiting across Vercel instances (free Upstash tier) |
| `GEMINI_MODEL`, `GEMINI_TTS_MODEL`, `GEMINI_TTS_FALLBACK_MODEL` | Optional | Override model IDs if Google renames them (TTS defaults: `gemini-3.8-flash-tts`, then `gemini-3.8-flash-lite-tts`) |
| `DODO_API_KEY` | For payments | Dodo Payments API key (Developer → API Keys) |
| `DODO_PRODUCT_ID` | For payments | The one-time $1 "Week Pass" product's ID |
| `PASS_SECRET` | For payments | Any long random string; signs the pass tokens. Changing it invalidates existing passes |
| `DODO_MODE` | For payments | `test` (default) or `live` |
| `PASS_PRICE_LABEL` | Optional | Price shown on the pricing page, default `$1` |

3. Check `https://<your-app>/api/health`. It should say `"providers":["gemini"]` and `"tts":true`.

Vercel's Hobby plan is for non-commercial use. If you start charging, move to Vercel Pro or use Cloudflare.

## Switch on payments (Dodo)

1. In Dodo, create a **one-time** product called "Week Pass" priced at $1, and copy its product ID.
2. In Vercel, add `DODO_API_KEY`, `DODO_PRODUCT_ID`, `PASS_SECRET` (e.g. run `openssl rand -hex 32`) and `DODO_MODE=test`. Redeploy.
3. Buy a pass on `/pricing.html` with a Dodo test card. You should land back on the pricing page with "Your Week Pass is active".
4. Switch to live keys and set `DODO_MODE=live`.

No webhook is needed: after checkout, Dodo sends the buyer back to `/pricing.html?return=1&payment_id=…`, and the server confirms that payment with Dodo before signing a pass. The pass ends 7 days after the payment time, so claiming the same payment twice can't extend it. Buyers can restore a pass on another browser by pasting their payment ID.

## SEO pages

`web/scripts/seo-data.mjs` holds the content for the keyword pages, templates and guides. Social images for templates are rendered with `node scripts/render-og.mjs` (needs `npx vite --port 5199` running) and committed in `web/public/og/`. `npm run build` (and `npm run dev`) regenerates them into `web/public`, along with `sitemap.xml` and `robots.txt`. To add a template, add an entry to `TEMPLATES` and rebuild.

## Deploy on Cloudflare (free, commercial use allowed)

```bash
cd worker && npm install
npx wrangler login
npx wrangler secret put GEMINI_API_KEY
npm run deploy                 # builds web/ and deploys site + API
```

## Tests

```bash
cd web
npm run test:api                         # API: parsing, fallback, rate limit, TTS, payments, storyboard (13 tests)
npm run build && npx vite preview &      # then:
npm test                                 # browser smoke test: export, Hindi voice, quiz + watch link, voiceover, pricing, SEO pages
```

GitHub Actions runs both on every push (`.github/workflows/ci.yml`).

## Repo layout

```
web/                      the whole app (Vercel Root Directory)
  index.html              landing page (live renderer demos)
  app.html                studio
  src/core/               schema, AI client, offline templates, voices, timeline, captions/SRT
  src/render/             stickman skeleton, poses, accessories, props, themes, frame renderer
  src/export/             audio mixer (synth music/SFX), WebCodecs MP4 exporter
  src/ui/                 DOM helpers, thumbnails
  src/store/              IndexedDB projects
  src/styles/             design tokens, studio, landing
  server/api.js           the API: /api/script, /api/scene, /api/tts, /api/health
  api/                    Vercel functions → server/api.js
  tests/smoke.mjs         end-to-end browser test
worker/                   Cloudflare Worker entry → web/server/api.js, plus API unit tests
docs/                     architecture, free stack, launch plan, competitor teardown
```
