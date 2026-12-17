import { defineConfig, loadEnv } from 'vite';
import { resolve } from 'node:path';
import { REF_TO_UTM, posthogSnippet } from './scripts/head-snippets.mjs';

// Serves /api/* inside the Vite dev server using the same code as production
// (server/api.js), so `npm run dev` alone gives you AI scripts locally.
// Keys are read from web/.env.local (git-ignored, never sent to the browser).
function localApi(env) {
  return {
    name: 'stickreel-local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        try {
          const { default: api } = await server.ssrLoadModule('/server/api.js');
          const chunks = [];
          for await (const c of req) chunks.push(c);
          const body = chunks.length ? Buffer.concat(chunks) : undefined;
          const request = new Request(`http://${req.headers.host}${req.url}`, {
            method: req.method,
            headers: Object.entries(req.headers).filter(([, v]) => typeof v === 'string'),
            body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
          });
          const apiEnv = {
            PROVIDERS: 'gemini,geminilite,groq,openrouter',
            GEMINI_MODEL: 'gemini-3.5-flash',
            OPENROUTER_MODEL: 'openrouter/free',
            ...env,
          };
          const response = await api.fetch(request, apiEnv, { waitUntil: (p) => Promise.resolve(p).catch(() => {}) });
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (err) {
          console.error('[local api]', err);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: String(err.message || err) }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, ''); // all vars from .env.local, not only VITE_*
  const keys = Object.fromEntries(
    ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'GEMINI_MODEL', 'GROQ_MODEL', 'OPENROUTER_MODEL', 'PROVIDERS']
      .filter((k) => env[k]).map((k) => [k, env[k]]),
  );
  return {
    plugins: [localApi(keys), {
      name: 'stickreel-head',
      // ref → utm_source first, then PostHog (only when VITE_POSTHOG_KEY is set, e.g. in Vercel's env vars).
      transformIndexHtml: (html) => html.replace('<head>', `<head>\n${REF_TO_UTM}`)
        .replace('</head>', `${posthogSnippet(env.VITE_POSTHOG_KEY || process.env.VITE_POSTHOG_KEY, env.VITE_POSTHOG_REGION || process.env.VITE_POSTHOG_REGION)}\n</head>`),
    }],
    build: {
      target: 'es2022',
      rollupOptions: {
        input: { main: resolve(import.meta.dirname, 'index.html'), app: resolve(import.meta.dirname, 'app.html'), pricing: resolve(import.meta.dirname, 'pricing.html'), watch: resolve(import.meta.dirname, 'watch.html') },
      },
    },
    worker: { format: 'es' },
  };
});
