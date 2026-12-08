// Vercel adapter (project Root Directory = web): same API code as the Cloudflare Worker.
// Keys come from Vercel → Project → Settings → Environment Variables.
import worker from '../server/api.js';

const env = () => ({
  ...process.env,
  PROVIDERS: process.env.PROVIDERS || 'gemini,geminilite,groq,openrouter', // no Workers AI binding on Vercel
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-3.5-flash',
  OPENROUTER_MODEL: process.env.OPENROUTER_MODEL || 'openrouter/free',
});

const ctx = { waitUntil: (p) => Promise.resolve(p).catch(() => {}) };

export const handle = (request) => worker.fetch(request, env(), ctx);
