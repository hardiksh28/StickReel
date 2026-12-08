# StickReel

**Type a topic and get a voiced, captioned stickman explainer video as an MP4.** Free to run, free to use.

## What it does

- **Five formats:** Explainer, Story time, A vs B, Myth vs fact, Top 5. The AI writes a hook, a middle and an ending in the chosen format.
- **Edit everything:** every line, pose (16), face (7), prop (26), camera move and sound, with live scene previews. You can also ask the AI to rewrite a single scene.
- **Characters:** one or two stick figures per scene, each with its own ink colour and an accessory (cap, glasses, bow, tie, crown, headphones, hair).
- **3 looks:** Chalkboard, Paper Doodle, Neon Night. The accent colour comes from the topic.
- **Voices:**
  - 6 English voices that run on the user's device (Kokoro-82M), free and private.
  - 4 online voices (Gemini TTS) that speak Hindi and 100+ languages, using the same Gemini key.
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
| `GEMINI_MODEL`, `GEMINI_TTS_MODEL` | Optional | Override model IDs if Google renames them |

3. Check `https://<your-app>/api/health`. It should say `"providers":["gemini"]` and `"tts":true`.

Vercel's Hobby plan is for non-commercial use. If you start charging, move to Vercel Pro or use Cloudflare.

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
npm run test:api                         # API: parsing, sanitising, fallback, rate limit, TTS (8 tests)
npm run build && npx vite preview &      # then:
npm test                                 # browser smoke test: landing → script → MP4 export, Hindi voice path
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
