# Every free way to run StickReel

Checked December 2026. Free tiers change often, so re-check the provider pages before launch.

## 1. Hosting + API (pick one)

| Option | Free allowance | Notes |
|---|---|---|
| **Cloudflare Workers + Static Assets** ✅ default | 100,000 Worker requests/day, static asset requests free and unlimited, 25 MiB max per file | One deploy serves site + API. Use this. |
| Cloudflare Pages + Pages Functions | same pool as Workers (100k/day) | Fine too; move `worker/src/index.js` into `functions/api/[[path]].js` |
| Vercel Hobby | generous, but **non-commercial use only** | Don't use it if you'll ever monetise |
| Netlify free | 100 GB bandwidth, 125k function calls/month | OK alternative |
| GitHub Pages | static only | Site only; API still needs a Worker |

The ONNX runtime `.wasm` (~21.6 MB) fits under Cloudflare's 25 MiB per-file limit.

## 2. AI script writer (chain several, so a quota running out never breaks the app)

| Provider | Free tier (approx.) | Model default | Get key |
|---|---|---|---|
| **Google Gemini API** | free tier, no card; limits per project, shown in AI Studio | `gemini-3.5-flash` (2.5 Flash was retired Oct 2026; `*-flash-lite` has higher quotas) | aistudio.google.com |
| **Groq** | ~1,000 req/day on llama-3.3-70b (14,400 on llama-3.1-8b). One report says cuts are planned mid-Dec 2026, so check console.groq.com | `llama-3.3-70b-versatile` | console.groq.com |
| **OpenRouter** | `:free` models: 20 req/min, 50 req/day (1,000/day after a one-time $10 top-up) | `openrouter/free` (auto-picks a free model) | openrouter.ai/keys |
| **Cloudflare Workers AI** | 10,000 neurons/day, no key (binding) | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | built in |
| Cerebras, Mistral, GitHub Models, Together trial credits | various | add to `PROVIDERS` | — |
| **Offline template** | unlimited | built into the frontend | — |

Quota multipliers already built in:
- **24h response cache** for identical topic/length/language (example chips hit the cache).
- **Per-IP rate limit** (8/min) so one abuser can't burn the daily quota.
- Optional **Cloudflare Turnstile** (free, invisible CAPTCHA) via `TURNSTILE_SECRET`.

Gemini free-tier prompts may be used by Google to improve its products. Say so in your privacy policy.

## 3. Voice (TTS)

| Option | Cost | Languages | Notes |
|---|---|---|---|
| **Kokoro-82M via kokoro-js** ✅ default | $0, runs in the browser | English (US/UK voices) | Apache-2.0. About 90 MB, downloaded once and cached. WebGPU is fast; WASM is slower but works |
| Piper (self-host) | $0 on a free VM | many, incl. Hindi voices | MIT. Run on Oracle Cloud Always Free (4 ARM cores / 24 GB) behind `/api/tts` |
| **Gemini TTS** ✅ built in (`/api/tts`) | free-tier quota on your Gemini key | 100+ languages incl. Hindi | Default model `gemini-3.8-flash-lite-tts`. One request per scene |
| Google Cloud TTS | free monthly character allowance | Hindi WaveNet/Neural | Needs a billing account on file |
| Browser `speechSynthesis` | $0 | OS voices incl. Hindi | Can't be recorded into the export, so preview only |
| User's own voice | $0 | any | Future: mic record / upload per scene |

## 4. Rendering

| Option | Cost | Notes |
|---|---|---|
| **WebCodecs + mp4-muxer in the browser** ✅ default | $0 | 33s 1080×1920 video rendered in ~21s in headless Chrome during testing |
| MediaRecorder fallback | $0 | real time, WebM |
| ffmpeg.wasm | $0 | heavier (~30 MB); only if you need exotic formats |
| Server render (future) | $0 on Oracle Always Free | same `renderFrame` in headless Chrome, upload to R2 |

## 5. Data, auth, storage (when you need them)

| Need | Free option |
|---|---|
| Projects | **IndexedDB** (default) |
| Accounts + cloud sync | Supabase free (50k MAU, 500 MB Postgres), Firebase Spark, Cloudflare D1 (5 GB) |
| File storage | Cloudflare R2 (10 GB, **zero egress fees**), Supabase Storage (1 GB) |
| Auth | Supabase Auth, Firebase Auth, Clerk free tier |

## 6. Everything else for launch

| Need | Free option |
|---|---|
| Domain | `*.workers.dev` free. A `.app`/`.in` domain costs about ₹800–1,500/yr (the only thing you may pay for) |
| DNS / SSL / CDN / DDoS | Cloudflare free |
| Analytics | Cloudflare Web Analytics (cookie-less), Umami self-host, PostHog free (1M events/mo) |
| Error tracking | Sentry free (5k errors/mo) |
| Uptime | UptimeRobot / Better Stack free |
| Email (support, waitlist) | Zoho Mail free, Cloudflare Email Routing, Resend free (3k emails/mo) |
| Feedback / roadmap | GitHub Issues, Tally forms, Canny free |
| Payments (later) | Razorpay (India, no setup fee), Dodo Payments / Lemon Squeezy (merchant of record) — fees per transaction only |
| Fonts | @fontsource (self-hosted, OFL) — Kalam covers Latin + Devanagari |
| Music / SFX | procedural (built in), so no licences to worry about |

## Monthly bill at launch

| Item | Cost |
|---|---|
| Hosting, API, CDN, SSL | ₹0 |
| AI scripts (free tiers + cache + fallback) | ₹0 |
| Voice, rendering, storage | ₹0 (user's device) |
| Domain (optional) | about ₹100/month amortised |
| **Total** | **₹0 – ₹100** |
