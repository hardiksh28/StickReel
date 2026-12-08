# StickReel

**Type a topic and get a voiced, captioned stickman explainer video as an MP4.** Free to run, free to use.

- ✍️ AI script (hook → story → payoff), editable scene by scene, with "redo this scene" notes
- 🕺 Procedural stickman animation: 16 poses, 7 expressions, 26 props, camera moves, 1–2 characters per scene
- 🎨 3 styles: Chalkboard, Paper Doodle, Neon Night. The accent colour is derived from each topic
- 🗣️ Natural AI voice (Kokoro-82M) running **in the browser**, so there's no per-minute TTS bill
- 💬 Word-timed captions, procedural music and SFX with ducking, loudness-normalised mix
- 🎬 MP4 export at 1080p and 30 fps in 9:16, 16:9 or 1:1, **rendered on the user's device** with WebCodecs
- 💾 Local-first projects (IndexedDB). No sign-up needed
- 🌐 English + Hindi scripts and captions

## Run it locally

```bash
cd web
npm install
cp .env.example .env.local     # then paste your Gemini key after GEMINI_API_KEY=
npm run dev                    # http://localhost:5173  (studio: /app.html)
```

`npm run dev` serves the site **and** the AI script API (`/api/*`), using the same code as production.
`.env.local` is git-ignored and only read by the local API, so the key never reaches the browser.
Without a key, the app still works using the built-in script template.

## Deploy on Vercel

1. vercel.com → **Add New → Project** → import this GitHub repo and set **Root Directory = `web`**. `web/vercel.json` handles the rest.
2. **Settings → Environment Variables**: add `GEMINI_API_KEY` (free from aistudio.google.com). Optional backups: `GROQ_API_KEY`, `OPENROUTER_API_KEY`.
3. Redeploy. The site is at `/`, the studio at `/app.html`, and the API at `/api/script`, `/api/scene` and `/api/health`.

Every push to `main` redeploys automatically. Note: Vercel's free Hobby plan is for **non-commercial** use. If you start charging, move to Vercel Pro or to the Cloudflare option below (free for commercial use).

## Deploy on Cloudflare (free, one command)

```bash
cd worker
npx wrangler login
npx wrangler secret put GEMINI_API_KEY         # free key from aistudio.google.com
npx wrangler secret put GROQ_API_KEY           # optional backup, console.groq.com
npm run deploy                                 # builds web/ and deploys site + API to Cloudflare
```

You get `https://stickreel.<you>.workers.dev`. Add a custom domain in the Cloudflare dashboard.
See **docs/FREE_STACK.md** for every free option and **docs/LAUNCH.md** for the launch checklist.

## Repo layout

```
web/                      Vite app (static, no framework)
  index.html              landing page (live renderer demo)
  app.html                studio
  src/core/               schema, AI client, offline generator, TTS, timeline
  src/render/             stickman skeleton + poses, props, themes, frame renderer
  src/export/             audio mixer (synth music/SFX), WebCodecs MP4 exporter
  src/store/              IndexedDB projects
  server/api.js           the API (script + scene endpoints, LLM fallback chain)
  api/                    Vercel functions → server/api.js
worker/                   Cloudflare Worker entry → web/server/api.js, plus static assets
docs/                     architecture, free stack, launch plan, competitor teardown
```

## Tests

```bash
cd worker && npm test     # API: JSON parsing, enum sanitising, provider fallback
```
