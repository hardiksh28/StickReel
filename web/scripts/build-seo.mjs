// Generates the static SEO site: keyword landing pages, topic template pages, guides,
// hub pages and sitemap.xml, into web/public (served as-is by Vercel/Cloudflare).
// Run: node scripts/build-seo.mjs   (runs automatically before `vite build`).
import { mkdirSync, writeFileSync, copyFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { REF_TO_UTM, posthogSnippet } from './head-snippets.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KEYWORD_PAGES, TEMPLATES, GUIDES, CATEGORIES } from './seo-data.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUB = join(ROOT, 'public');
const SITE = (process.env.SITE_URL || 'https://stick-reel-khaki.vercel.app').replace(/\/$/, '');
const TODAY = new Date().toISOString().slice(0, 10);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const exact = (t) => `/app.html#script=${Buffer.from(JSON.stringify({ title: t.title, topic: t.topic, format: t.format, lang: t.lang || 'en', lines: t.lines, quizzes: t.quizzes })).toString('base64url')}`;
const studio = (topic, format = 'explainer', lang) => `/app.html?${new URLSearchParams({ topic, format, go: '1', ...(lang ? { lang } : {}) })}`;

// self-hosted fonts for the static pages
function copyFonts() {
  const out = join(PUB, 'fonts'); mkdirSync(out, { recursive: true });
  const pick = (pkg, test) => {
    const dir = join(ROOT, 'node_modules', '@fontsource', pkg, 'files');
    if (!existsSync(dir)) return;
    for (const f of readdirSync(dir)) if (test(f)) copyFileSync(join(dir, f), join(out, f));
  };
  pick('kalam', (f) => /kalam-(latin|devanagari)-700-normal\.woff2$/.test(f));
  pick('atkinson-hyperlegible', (f) => /atkinson-hyperlegible-latin-(400|700)-normal\.woff2$/.test(f));
}

function page({ path, title, description, body, lang = 'en', jsonld = [], alternates = [], image = '/og.png' }) {
  const url = `${SITE}${path}`;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
${alternates.map((a) => `<link rel="alternate" hreflang="${a.lang}" href="${SITE}${a.path}">`).join('\n')}
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/kalam-latin-700-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/seo.css">
<meta name="theme-color" content="#1d3fbf">
${jsonld.map((j) => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join('\n')}
<script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>
${REF_TO_UTM}
<script defer src="/_vercel/insights/script.js"></script>
${posthogSnippet(process.env.VITE_POSTHOG_KEY, process.env.VITE_POSTHOG_REGION)}
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header class="nav"><a class="brand" href="/"><img src="/favicon.svg" alt="" width="30" height="30"><span class="hand">StickReel</span></a>
<nav aria-label="Main"><a href="/templates/">Templates</a><a href="/guides/">Guides</a><a href="/pricing.html">Pricing</a><a class="btn primary" href="/app.html">Open the studio</a></nav></header>
<main id="content">
${body}
</main>
<footer class="foot">
<nav aria-label="Tools"><strong>Make</strong>${KEYWORD_PAGES.filter((k) => k.lang !== 'hi').slice(0, 8).map((k) => `<a href="/${k.slug}/">${esc(k.short)}</a>`).join('')}</nav>
<nav aria-label="Learn"><strong>Learn</strong><a href="/templates/">Video templates</a><a href="/guides/">Guides</a><a href="/hindi-explainer-video-maker/">हिंदी</a><a href="/pricing.html">Pricing</a></nav>
<nav aria-label="StickReel"><strong>StickReel</strong><a href="/app.html">Studio</a><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a></nav>
<aside class="creator" aria-label="About the creator">
      <span class="creator-avatar" aria-hidden="true">HS</span>
      <span class="creator-text"><span class="creator-name">Built by Hardik Sharma</span><span class="creator-bio">Indie developer from India. I build StickReel on my own, so your feedback comes straight to me.</span>
      <span class="creator-links"><a href="https://x.com/hardik604" rel="me noopener" target="_blank">X @hardik604</a><a href="https://www.instagram.com/thestickmanreel/" rel="noopener" target="_blank">Instagram @thestickmanreel</a></span></span>
    </aside>
</footer>
</body>
</html>
`;
}

const crumbs = (items) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${path}` })),
});
const faqLd = (faq) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const faqHtml = (faq, heading = 'Questions') => `<section class="faq"><h2 class="hand">${heading}</h2>${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</section>`;

function scriptBlock(lines) {
  return `<ol class="script">${lines.map((l, i) => `<li><span class="tag">${i === 0 ? 'Hook' : i === lines.length - 1 ? 'Ending' : `Scene ${i + 1}`}</span>${esc(l)}</li>`).join('')}</ol>`;
}

function writePage(path, html) {
  const file = join(PUB, path, 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

// ---------------------------------------------------------------- keyword pages
function keywordPage(k) {
  const isHi = k.lang === 'hi';
  const examples = TEMPLATES.filter((t) => k.examples?.includes(t.slug)).slice(0, 6);
  const body = `
<section class="hero">
  <p class="kicker">${esc(k.kicker)}</p>
  <h1 class="hand">${esc(k.h1)}</h1>
  <p class="lead">${esc(k.lead)}</p>
  <form class="write-line" action="/app.html" method="get">
    <label class="sr-only" for="t">${isHi ? 'वीडियो का विषय' : 'Your video topic'}</label>
    <input id="t" name="topic" placeholder="${esc(k.placeholder)}" maxlength="200" required>
    <input type="hidden" name="format" value="${k.format || 'explainer'}"><input type="hidden" name="go" value="1">
    ${isHi ? '<input type="hidden" name="lang" value="hi">' : ''}
    <button class="btn primary big" type="submit">${isHi ? 'वीडियो बनाएं' : 'Make my video'}</button>
  </form>
  <p class="note">${isHi ? 'फ्री। साइन-अप नहीं। वीडियो आपके डिवाइस पर बनता है।' : 'Free. No sign-up. The video is made in your browser.'}</p>
</section>
<section class="prose">${k.sections.map(([h, p]) => `<h2>${esc(h)}</h2>${p.split('\n\n').map((para) => `<p>${esc(para)}</p>`).join('')}`).join('')}</section>
${k.steps ? `<section class="steps"><h2 class="hand">${isHi ? 'कैसे बनाएं' : 'How to do it'}</h2><ol>${k.steps.map(([h, p]) => `<li><h3>${esc(h)}</h3><p>${esc(p)}</p></li>`).join('')}</ol></section>` : ''}
${examples.length ? `<section class="cards"><h2 class="hand">${isHi ? 'उदाहरण' : 'Start from an example'}</h2><ul>${examples.map((t) => `<li><a href="/templates/${t.slug}/"><strong>${esc(t.title)}</strong><span>${esc(t.hook)}</span></a></li>`).join('')}</ul></section>` : ''}
${faqHtml(k.faq, isHi ? 'सवाल' : 'Questions')}
<section class="final"><h2 class="hand">${isHi ? 'आपका पहला वीडियो एक मिनट में।' : 'Your first video takes about a minute.'}</h2><a class="btn primary big" href="/app.html${isHi ? '?lang=hi' : ''}">${isHi ? 'स्टूडियो खोलें' : 'Open the studio'}</a></section>`;
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'StickReel', url: `${SITE}/${k.slug}/`, applicationCategory: 'MultimediaApplication', operatingSystem: 'Web browser', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, description: k.description },
    faqLd(k.faq),
    ...(k.steps ? [{ '@context': 'https://schema.org', '@type': 'HowTo', name: k.h1, step: k.steps.map(([name, text], i) => ({ '@type': 'HowToStep', position: i + 1, name, text })) }] : []),
    crumbs([['StickReel', '/'], [k.short, `/${k.slug}/`]]),
  ];
  return page({ path: `/${k.slug}/`, title: k.title, description: k.description, body, lang: k.lang || 'en', jsonld, alternates: k.alternates || [] });
}

// ---------------------------------------------------------------- templates
function templatePage(t) {
  const related = TEMPLATES.filter((x) => x.category === t.category && x.slug !== t.slug).slice(0, 4);
  const cat = CATEGORIES[t.category];
  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/templates/">Templates</a> › <a href="/templates/${t.category}/">${esc(cat)}</a></nav>
<section class="hero">
  <h1 class="hand">${esc(t.title)}: stickman explainer video</h1>
  <p class="lead">${esc(t.why)}</p>
  <div class="cta-row"><a class="btn primary big" href="${exact(t)}">Use this exact script</a><a class="btn big" href="${studio(t.topic, t.format, t.lang)}">Write a fresh one with AI</a></div>
  <p class="note">Both open the free studio, where you can edit every line before exporting.</p>
</section>
<section class="prose">
  <h2>Example script</h2>
  <p>A ${t.format === 'quiz' ? 'quiz' : t.format === 'versus' ? 'comparison' : t.format === 'myth' ? 'myth-busting' : t.format === 'story' ? 'story' : 'short explainer'} in ${t.lines.length} scenes, about ${t.lines.length * 5} seconds long. Use it as is with the button above, or let the AI write a new version.</p>
  ${scriptBlock(t.lines)}
  <h2>Suggested look</h2>
  <p>${esc(t.look)}</p>
  <h2>Tips for this topic</h2>
  <ul>${t.tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
</section>
${related.length ? `<section class="cards"><h2 class="hand">More ${esc(cat.toLowerCase())} videos</h2><ul>${related.map((r) => `<li><a href="/templates/${r.slug}/"><strong>${esc(r.title)}</strong><span>${esc(r.hook)}</span></a></li>`).join('')}</ul></section>` : ''}
<section class="final"><h2 class="hand">Ready? It takes about a minute.</h2><a class="btn primary big" href="${exact(t)}">Make "${esc(t.title)}"</a></section>`;
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'CreativeWork', name: `${t.title} stickman video template`, description: t.why, inLanguage: t.lang || 'en', isAccessibleForFree: true },
    crumbs([['Templates', '/templates/'], [cat, `/templates/${t.category}/`], [t.title, `/templates/${t.slug}/`]]),
  ];
  const ogFile = `/og/templates/${t.slug}.jpg`;
  return page({ image: existsSync(join(PUB, ogFile)) ? ogFile : '/og.png', path: `/templates/${t.slug}/`, title: `${t.title}: free stickman explainer video template | StickReel`, description: `${t.why} Example script, tips and a one-click button to make it free.`.slice(0, 158), body, lang: t.lang || 'en', jsonld });
}

function templatesHub() {
  const body = `
<section class="hero"><h1 class="hand">Stickman video templates</h1>
<p class="lead">${TEMPLATES.length} ready-to-make explainer, quiz, story and comparison videos. Pick one, click once, and StickReel writes, voices and animates it.</p></section>
${Object.entries(CATEGORIES).map(([key, name]) => {
    const items = TEMPLATES.filter((t) => t.category === key);
    return items.length ? `<section class="cards" id="${key}"><h2 class="hand"><a class="h-link" href="/templates/${key}/">${esc(name)}</a></h2><ul>${items.map((t) => `<li><a href="/templates/${t.slug}/"><strong>${esc(t.title)}</strong><span>${esc(t.hook)}</span></a></li>`).join('')}</ul></section>` : '';
  }).join('')}`;
  return page({ path: '/templates/', title: `${TEMPLATES.length} free stickman video templates for Shorts and Reels | StickReel`, description: 'Free stickman explainer video templates: money, science, tech, history, India and life skills. One click to make each video with AI script, voice and captions.', body, jsonld: [crumbs([['StickReel', '/'], ['Templates', '/templates/']]), { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Stickman video templates', hasPart: TEMPLATES.map((t) => ({ '@type': 'CreativeWork', name: t.title, url: `${SITE}/templates/${t.slug}/` })) }] });
}

const CATEGORY_INTRO = {
  money: 'Animated money explainers for Shorts and Reels: saving, investing, credit and budgeting, in English or Hindi.',
  india: 'India explained in under a minute: UPI, GST, Aadhaar, FASTag, the Constitution, Chandrayaan and more.',
  science: 'Short science explainers with stick figures: the sky, the body, earthquakes, plants and space.',
  tech: 'How everyday technology works: the internet, Wi-Fi, GPS, QR codes, AI and passwords.',
  life: 'Study, sleep, habits and confidence: practical life-skill videos people save and share.',
  history: 'History told as short stories: the Titanic, the pyramids, the printing press and the birth of the internet.',
  quiz: 'Ready-made quiz videos with answer cards and a countdown. Viewers comment their score.',
};
function categoryPage(key) {
  const name = CATEGORIES[key];
  const items = TEMPLATES.filter((t) => t.category === key);
  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/templates/">Templates</a></nav>
<section class="hero"><h1 class="hand">${esc(name)} video templates</h1><p class="lead">${esc(CATEGORY_INTRO[key])} ${items.length} templates, each one click to make.</p></section>
<section class="cards"><ul>${items.map((t) => `<li><a href="/templates/${t.slug}/"><strong>${esc(t.title)}</strong><span>${esc(t.hook)}</span></a></li>`).join('')}</ul></section>
<section class="final"><h2 class="hand">Have your own ${esc(name.toLowerCase())} topic?</h2><a class="btn primary big" href="/app.html">Open the studio</a></section>`;
  return page({ path: `/templates/${key}/`, title: `${name} stickman video templates (${items.length} free) | StickReel`, description: `${CATEGORY_INTRO[key]} Free templates with example scripts.`.slice(0, 158), body,
    jsonld: [crumbs([['Templates', '/templates/'], [name, `/templates/${key}/`]]), { '@context': 'https://schema.org', '@type': 'CollectionPage', name: `${name} video templates`, hasPart: items.map((t) => ({ '@type': 'CreativeWork', name: t.title, url: `${SITE}/templates/${t.slug}/` })) }] });
}

// ---------------------------------------------------------------- guides
function guidePage(g) {
  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/guides/">Guides</a></nav>
<article class="prose article">
  <h1 class="hand">${esc(g.h1)}</h1>
  <p class="meta">Updated ${TODAY} · ${Math.max(3, Math.round(g.html.replace(/<[^>]+>/g, ' ').split(/\s+/).length / 220))} minute read</p>
  ${g.html}
  <aside class="callout"><strong>Try it now.</strong> <a href="${g.cta || '/app.html'}">Open StickReel</a>. It's free and runs in your browser.</aside>
</article>`;
  return page({ path: `/guides/${g.slug}/`, title: g.title, description: g.description, body, lang: g.lang || 'en', jsonld: [
    { '@context': 'https://schema.org', '@type': 'Article', headline: g.h1, description: g.description, dateModified: TODAY, datePublished: g.published || TODAY, author: { '@type': 'Organization', name: 'StickReel' }, publisher: { '@type': 'Organization', name: 'StickReel', logo: { '@type': 'ImageObject', url: `${SITE}/icon-512.png` } }, image: `${SITE}/og.png`, mainEntityOfPage: `${SITE}/guides/${g.slug}/` },
    crumbs([['Guides', '/guides/'], [g.h1, `/guides/${g.slug}/`]]),
  ] });
}

function guidesHub() {
  const body = `<section class="hero"><h1 class="hand">Guides</h1><p class="lead">How to make faceless explainer videos that people finish watching, from script to voice to upload.</p></section>
<section class="cards"><ul>${GUIDES.map((g) => `<li><a href="/guides/${g.slug}/"><strong>${esc(g.h1)}</strong><span>${esc(g.description)}</span></a></li>`).join('')}</ul></section>`;
  return page({ path: '/guides/', title: 'Guides: faceless explainer videos, scripts and voiceovers | StickReel', description: 'Practical guides for making faceless YouTube Shorts, Reels and TikToks with stickman animation, AI scripts and your own voiceover.', body, jsonld: [crumbs([['StickReel', '/'], ['Guides', '/guides/']])] });
}

// ---------------------------------------------------------------- sitemap
function sitemap() {
  const urls = [
    ['/', '1.0', 'weekly'], ['/pricing.html', '0.6', 'monthly'],
    ['/templates/', '0.8', 'weekly'], ['/guides/', '0.7', 'weekly'],
    ...Object.keys(CATEGORIES).map((c) => [`/templates/${c}/`, '0.7', 'weekly']),
    ...KEYWORD_PAGES.map((k) => [`/${k.slug}/`, '0.8', 'monthly']),
    ...TEMPLATES.map((t) => [`/templates/${t.slug}/`, '0.6', 'monthly']),
    ...GUIDES.map((g) => [`/guides/${g.slug}/`, '0.7', 'monthly']),
    ['/privacy.html', '0.2', 'yearly'], ['/terms.html', '0.2', 'yearly'],
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([p, pr, f]) => `  <url><loc>${SITE}${p}</loc><lastmod>${TODAY}</lastmod><changefreq>${f}</changefreq><priority>${pr}</priority></url>`).join('\n')}\n</urlset>\n`;
}

// ---------------------------------------------------------------- run
copyFonts();
for (const dir of ['templates', 'guides', ...KEYWORD_PAGES.map((k) => k.slug)]) rmSync(join(PUB, dir), { recursive: true, force: true });
KEYWORD_PAGES.forEach((k) => writePage(`/${k.slug}/`, keywordPage(k)));
TEMPLATES.forEach((t) => writePage(`/templates/${t.slug}/`, templatePage(t)));
GUIDES.forEach((g) => writePage(`/guides/${g.slug}/`, guidePage(g)));
writePage('/templates/', templatesHub());
Object.keys(CATEGORIES).forEach((c) => writePage(`/templates/${c}/`, categoryPage(c)));
writePage('/guides/', guidesHub());
writeFileSync(join(PUB, 'sitemap.xml'), sitemap());
writeFileSync(join(PUB, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /watch.html\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`SEO: ${KEYWORD_PAGES.length} keyword pages, ${TEMPLATES.length} templates, ${GUIDES.length} guides, sitemap with ${(sitemap().match(/<url>/g) || []).length} URLs`);
