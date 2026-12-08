# Teardown: videotion.app → what StickReel copies, changes and improves

Based on its public marketing page (December 2026). No code or assets were copied. Only the
product's publicly described *workflow* was studied.

## What Videotion is
An AI "motion video" maker for vertical social video:
topic → style (Paper / 3D / Documentary) → length (30/45/60/90s) → AI script (approve or revise)
→ voice (English/Hindi, preview) → storyboard (one frame per scene, redo a scene with a note)
→ render (async, notified) → one MP4 with voice, word-timed captions and SFX.
Output: 1080×1920, 30fps, about −14 LUFS, 9:16 only. Motion graphics, no AI footage.
Paid only: $19 / $29 / $49 per month for credits (1 credit = 1 second). No free plan.
Visible tech: Next.js, Cloudflare R2 for media, Dodo Payments. Engines not disclosed.

## Mapping

| Videotion | StickReel |
|---|---|
| Topic → style → length | ✅ same, plus format (9:16 / 16:9 / 1:1) and language |
| AI script you approve/revise | ✅ fully editable per scene, plus pose/face/prop/camera/SFX controls |
| Redo one scene with a note | ✅ `/api/scene` |
| Voice preview EN/HI | ✅ EN voices in-browser; HI script/captions (voice via add-on provider) |
| Storyboard before render | ✅ live preview player + per-scene thumbnails, scrubbing |
| Server render queue | **Changed:** on-device render, no queue, faster than real time |
| Word-timed captions | ✅ (estimated timings; swap in forced alignment later if needed) |
| SFX mixed in | ✅ procedural SFX + procedural music with ducking |
| −14 LUFS mastering | ✅ approximate RMS normalisation + soft clip |
| Paper / 3D / Documentary styles | **Changed:** stickman-specific Chalkboard / Paper Doodle / Neon |
| 9:16 only | **Better:** 9:16, 16:9, 1:1 |
| Credits, $19+/mo, no free plan | **Better:** free; costs ≈ 1 API call per video |
| Account required | **Better:** none, local-first |

## Where Videotion is still ahead (roadmap)
- Richer per-topic visuals (app screens, charts, photos). StickReel's answer: more props + scene templates
- Polished Hindi voice → add Gemini TTS / Piper provider
- Async render for long videos on weak phones → optional server render
