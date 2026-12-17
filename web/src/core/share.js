// Share a project as a link: the whole storyboard is compressed into the URL hash,
// so watch links need no server, no database and no upload. Audio isn't included.
const toB64u = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

export async function encodeProject(p) {
  const lean = {
    v: 1, title: p.title, topic: p.topic, theme: p.theme, aspect: p.aspect, language: p.language,
    voice: p.voice?.startsWith('gm_') || p.voice === 'upload' ? 'none' : p.voice,
    music: p.music, captions: p.captions, captionPosition: p.captionPosition, captionSize: p.captionSize, progress: p.progress, endCard: p.endCard, cast: p.cast,
    scenes: p.scenes.map(({ id, vo, image, ...rest }) => rest),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(lean));
  return toB64u(await pipe(bytes, new CompressionStream('deflate-raw')));
}

export async function decodeProject(code) {
  const bytes = await pipe(fromB64u(code), new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function shareUrl(p) {
  return `${location.origin}/watch.html#p=${await encodeProject(p)}`;
}
