# Architecture

## Design principle: the user's device does the expensive work

Video tools usually go broke on three costs: **TTS minutes, GPU rendering and storage/bandwidth**.
StickReel moves all three onto the user's own browser, which is why it can stay free:

| Cost centre | Typical SaaS | StickReel |
|---|---|---|
| Script LLM | paid API | free tiers (Gemini → Groq → OpenRouter → Workers AI) + 24h cache + offline template |
| Voice | ElevenLabs etc., per minute | Kokoro-82M in a Web Worker (WebGPU/WASM), cached after first load. Optional online Gemini TTS for Hindi and 100+ languages |
| Rendering | server farm (Remotion/FFmpeg) | Canvas 2D + WebCodecs on the user's device, faster than real time |
| Storage | S3/R2 per GB | IndexedDB on device. MP4 goes straight to Downloads |
| Server | containers | Vercel functions or one Cloudflare Worker, both running the same `web/server/api.js` |

Server cost per video ≈ **1 API request**.

## System diagram

```
 Browser (all heavy lifting)                                  Cloudflare (free plan)
┌────────────────────────────────────────────────────────┐   ┌───────────────────────────────┐
│  UI wizard (main.js)  Idea → Script → Preview/Export   │   │ Worker                        │
│        │                                               │   │  ├─ static assets (web/dist)  │
│        ▼                                               │   │  ├─ POST /api/script ─┐       │
│  scriptgen.js ── fetch /api/script ────────────────────┼──▶│  ├─ POST /api/scene   │       │
│        │  (fails?) → offline.js template               │   │  ├─ rate limit (per IP)│       │
│        ▼                                               │   │  ├─ Turnstile (opt.)   │       │
│  schema.normalizeProject  ◀── single source of truth   │   │  └─ caches.default 24h │       │
│        │                                               │   │          ▼             │       │
│        ▼                                               │   │  provider chain:       │       │
│  tts.js ─▶ tts.worker.js (Kokoro, WebGPU/WASM)         │   │  Gemini → Groq →       │       │
│        ▼                                               │   │  OpenRouter → Workers AI      │
│  timeline.js  scene start/end + word timings           │   └───────────────────────────────┘
│        ▼                                               │
│  render/scene.js renderFrame(ctx, project, tl, t)      │  ← pure function of time
│     ├─ themes.js (bg, palette, line style)             │
│     ├─ stickman.js (FK skeleton, poses, faces, boil)   │
│     └─ props.js (26 vector props)                      │
│        ▼                                               │
│  export/audio.js  OfflineAudioContext: voice + synth   │
│                   SFX + synth music, ducking, -15 dB   │
│  export/exporter.js WebCodecs H.264 + AAC/Opus         │
│                   → mp4-muxer → Blob → download/share  │
│        (no WebCodecs → MediaRecorder real-time WebM)   │
│  store/db.js  IndexedDB projects                       │
└────────────────────────────────────────────────────────┘
```

## Key decisions

**0. One API implementation, two hosts.** `web/server/api.js` is a standard `fetch(request, env)` handler. Vercel calls it through `web/api/*.js`, Cloudflare through `worker/src/index.js`, and `npm run dev` through a Vite middleware. So there's only one copy of the business logic.

**1. One schema for everything** (`web/src/core/schema.js`). The LLM prompt, the Worker's validator,
the editor dropdowns and the renderer all import the same enums (`POSES`, `PROPS`...). If you add a pose,
it appears in the AI prompt, the editor and the renderer at once. All AI output goes through
`normalizeScene`, so a hallucinated pose can never crash a render.

**2. The renderer is a pure function of time.** `renderFrame(ctx, project, timeline, t)` keeps no state
between frames. Preview (requestAnimationFrame) and export (frame *i* at *i/30*s) call the same function,
so what you preview is exactly what you export, and the export is frame-accurate.

**3. Procedural animation instead of AI video.** Each pose is a function `t → joint angles`, solved with
forward kinematics. Poses cross-fade over 0.35s between scenes, and characters walk to their new positions.
"Line boil" (jitter re-seeded 8×/s) gives the hand-drawn feel. It's deterministic, it renders instantly
and it costs nothing, unlike generative video models.

**4. Graceful degradation everywhere**
- If the AI is down or over quota, the offline template is used and the user can still edit.
- If the voice model fails, the video is silent with captions and music.
- If WebCodecs is missing, MediaRecorder records in real time.
- If AAC encoding isn't available (e.g. Linux Chrome), Opus is muxed into the MP4.

**5. Local-first.** There are no accounts on day one, so you have no auth bugs, no GDPR database
and no storage bill. The `store/db.js` API is small enough to swap for Supabase later.

## Scaling path (when you outgrow free)

| Trigger | Change | Cost |
|---|---|---|
| >100k API calls/day | Workers Paid ($5/mo) | $5 |
| Free LLM quotas exhausted | add a paid Gemini Flash-Lite key as first provider | about $0.0003 per script |
| Users want cloud sync / accounts | Supabase (free: 50k MAU) — `projects` table + RLS, swap `store/db.js` | $0 → $25 |
| Online voice quota runs out | `/api/tts` uses Gemini TTS: switch `GEMINI_TTS_MODEL`, add billing, or self-host Piper behind the same endpoint | $0 at low volume |
| Weak phones can't render | optional server render: same `renderFrame` in headless Chrome or node-canvas on a free Oracle VM, results to R2 (10 GB free) | $0 |
| Monetise | Pro plan (no watermark, more styles, cloud render) through Razorpay / Dodo / Lemon Squeezy | % fees |

## Extending

- **New pose:** add to `POSES` in schema.js and a function in `POSE_FNS` (stickman.js).
- **New prop:** add to `PROPS` and draw it in `PROP_FNS` (props.js), centred in a 120px box.
- **New style:** add an entry to `THEME_DEFS` (themes.js) and `THEMES` (schema.js).
- **New LLM provider:** add an object to `PROVIDERS` in worker/src/index.js and list it in `PROVIDERS` env.
- **New TTS provider:** implement `speak(text, voice) → {samples, sampleRate}` in tts.js (see `speakOnline` for a server-backed example).
- **New format:** add it to `FORMATS` (schema.js), `FORMAT_RULES` (server/api.js) and `FORMAT_BANKS` (offline.js).
