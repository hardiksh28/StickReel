# Launch checklist

## Before launch (1–2 days)
- [ ] Pick the final name and check the domain and social handles (StickReel alternatives: **Stickly**, **Doodlecast**, **StickTales**, **Linemate**)
- [ ] `wrangler secret put GEMINI_API_KEY` (+ Groq/OpenRouter backups), then `npm run deploy`
- [ ] Custom domain in Cloudflare → Workers → your worker → Domains
- [ ] Set `ALLOWED_ORIGINS` only if the frontend lives on a different origin
- [ ] Turn on Cloudflare Turnstile (`TURNSTILE_SECRET` + add the widget to the Idea step) if you see abuse
- [ ] Have privacy.html / terms.html reviewed (they're templates; mention that topics go to AI providers)
- [ ] Add Cloudflare Web Analytics snippet + Sentry
- [x] `og.png` social preview, icons and web app manifest are in `web/public`
- [ ] If you add a custom domain, replace `stick-reel-khaki.vercel.app` in `web/index.html`, `web/public/robots.txt` and `web/public/sitemap.xml`
- [ ] Replace the placeholder contact email `hello@stickreel.app` (landing footer, privacy, terms) with an inbox you own
- [ ] Test on: Chrome desktop, Android Chrome (mid-range phone), iPhone Safari, Firefox
- [ ] Make 10 demo videos yourself and post them as the gallery and as social proof

## Launch week
- Post the **videos themselves** on Reels, Shorts and TikTok with "made with StickReel" in the caption. The product is its own marketing.
- Product Hunt, Peerlist, Indie Hackers, Hacker News "Show HN" (lead with "renders in your browser, free")
- Reddit: r/SideProject, r/InternetIsBeautiful, r/NewTubers, r/IndianStartups (follow each sub's self-promo rules)
- Free-tool SEO pages: "stickman video maker free", "AI explainer video free", "हिंदी स्टिकमैन वीडियो"
- Launch directories (there are dozens and most are free)

## After launch: what users will ask for (in order)
1. ~~Hindi voice~~ ✅ online Gemini voices
2. Upload/record own voice per scene
3. ~~Character colours and accessories~~ ✅
4. More styles: whiteboard hand-drawing reveal, comic panels
5. ~~Formats: story time, A vs B, top 5, myth vs fact~~ ✅
6. Background music picker + volume
7. Accounts + cloud sync (Supabase)
8. A gallery of community videos on the landing page

## Optional monetisation (keep the free tier generous)
- Free: everything, with a watermark and 90s max
- Pro (₹199–299/mo): no watermark, 3-minute videos, premium styles, Hindi + more voices, priority AI
