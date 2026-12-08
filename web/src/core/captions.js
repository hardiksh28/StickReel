// Caption chunking shared by the renderer (burned-in captions) and the SRT export,
// so the downloadable subtitles always match what is on screen.
export function chunkWords(words, maxWords = 3, maxChars = 20) {
  const chunks = [];
  let cur = [];
  for (const w of words) {
    const len = cur.reduce((a, x) => a + x.word.length + 1, 0) + w.word.length;
    if (cur.length && (cur.length >= maxWords || len > maxChars || /[.,!?।]$/.test(cur[cur.length - 1].word))) { chunks.push(cur); cur = []; }
    cur.push(w);
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

const ts = (s) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

/** Full-sentence subtitles (one cue per scene line, split if long) for YouTube/Instagram upload. */
export function toSRT(timeline) {
  let n = 0;
  const cues = [];
  for (const seg of timeline.scenes) {
    for (const chunk of chunkWords(seg.words, 8, 42)) {
      const start = chunk[0].start, end = chunk[chunk.length - 1].end;
      cues.push(`${++n}\n${ts(start)} --> ${ts(end)}\n${chunk.map((w) => w.word).join(' ')}\n`);
    }
  }
  return cues.join('\n');
}
