import '@fontsource/kalam/700.css';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import './styles/base.css';
import './styles/landing.css';
import { normalizeProject } from './core/schema.js';
import { estimateTimeline, buildTimeline, sceneAt } from './core/timeline.js';
import { renderFrame, layoutFor, ensureFonts, quizCards } from './render/scene.js';
import { mixAudio } from './export/audio.js';
import { topicHue } from './render/themes.js';
import { decodeProject } from './core/share.js';

const $ = (id) => document.getElementById(id);
const canvas = $('player'), ctx = canvas.getContext('2d');
let project, timeline, audio = null, t = 0, playing = false, raf = 0, actx = null, src = null;
const picks = {};

async function load() {
  const code = new URLSearchParams(location.hash.slice(1)).get('p');
  if (!code) throw new Error('This link has no video in it.');
  const data = await decodeProject(code);
  project = normalizeProject({ ...data, watermark: true, voice: 'none' });
  project.__voice = data.voice && data.voice !== 'none' ? data.voice : null;
  timeline = estimateTimeline(project);
  const L = layoutFor(project);
  canvas.width = L.W; canvas.height = L.H;
  canvas.classList.toggle('tall', L.vertical);
  $('title').textContent = project.title;
  document.title = `${project.title} · StickReel`;
  if (!project.__voice) $('voice-toggle').closest('label').hidden = true;
  if (project.scenes.some((s) => s.interactive?.kind === 'quiz')) $('status').textContent = 'Tap an answer before the countdown ends.';
  await ensureFonts();
  draw();
}

const draw = () => renderFrame(ctx, project, timeline, t, { picks });

async function prepareAudio() {
  if (audio) return;
  const wantVoice = $('voice-toggle').checked && project.__voice;
  if (wantVoice) {
    $('status').textContent = 'Loading the voice (first time only)…';
    try { timeline = await buildTimeline({ ...project, voice: project.__voice }, { onProgress: (f, m) => { $('status').textContent = m; } }); }
    catch { timeline = estimateTimeline(project); }
  }
  audio = await mixAudio(project, timeline, topicHue(project.topic || project.title));
  $('status').textContent = '';
}

function stop() { playing = false; cancelAnimationFrame(raf); try { src?.stop(); } catch { /* noop */ } $('play').textContent = '▶ Play'; $('big-play').hidden = false; }

async function play() {
  if (playing) { stop(); return; }
  $('big-play').hidden = true; $('play').disabled = true;
  await prepareAudio();
  $('play').disabled = false;
  if (t >= timeline.duration - 0.05) { t = 0; for (const k of Object.keys(picks)) delete picks[k]; $('score').textContent = ''; }
  actx ||= new AudioContext();
  src = actx.createBufferSource(); src.buffer = audio; src.connect(actx.destination); src.start(0, t);
  playing = true; $('play').textContent = '❚❚ Pause';
  let last = performance.now();
  const loop = (now) => {
    t += (now - last) / 1000; last = now;
    if (t >= timeline.duration) { t = timeline.duration; draw(); stop(); showScore(); return; }
    draw(); raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}

function showScore() {
  const quizzes = timeline.scenes.filter((s) => s.scene.interactive?.kind === 'quiz');
  if (!quizzes.length) return;
  const right = quizzes.filter((s) => picks[s.index] === s.scene.interactive.answer).length;
  $('score').textContent = `You got ${right} of ${quizzes.length} right!`;
}

// Tap an answer card while the question is open.
canvas.addEventListener('click', (e) => {
  const seg = sceneAt(timeline, t);
  const it = seg.scene.interactive;
  if (!it || !playing) { play(); return; }
  if (it.kind === 'quiz' && seg.qReveal != null && t >= seg.qReveal) return;
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) * (canvas.width / r.width), y = (e.clientY - r.top) * (canvas.height / r.height);
  const hit = quizCards(project, it.options.length).findIndex((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
  if (hit >= 0) { picks[seg.index] = hit; draw(); }
});
$('play').addEventListener('click', play);
$('big-play').addEventListener('click', play);
$('voice-toggle').addEventListener('change', () => { audio = null; stop(); });
document.addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); play(); } });

load().catch((e) => { $('title').textContent = 'This video link is broken'; $('status').textContent = `${e.message} Ask the person who shared it to copy the link again.`; $('big-play').hidden = true; $('play').disabled = true; });
