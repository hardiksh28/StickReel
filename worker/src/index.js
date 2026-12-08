// Cloudflare Worker entry. The API code lives in web/server/api.js so the
// Vercel deploy (Root Directory = web) and this Worker share one implementation.
export { default, parseJSON, sanitizeProject, sanitizeScene, signPass, verifyPass } from '../../web/server/api.js';
