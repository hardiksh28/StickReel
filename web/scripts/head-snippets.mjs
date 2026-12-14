// Small <head> snippets shared by the Vite pages (vite.config.js) and the generated SEO pages (build-seo.mjs).

/** Turns ?ref=x into ?utm_source=x (keeping ref) before analytics loads, so Vercel and PostHog both group visits by source. */
export const REF_TO_UTM = `<script>(function(){try{var u=new URL(location.href),r=u.searchParams.get('ref');if(r&&!u.searchParams.get('utm_source')){u.searchParams.set('utm_source',r);history.replaceState(history.state,'',u.pathname+u.search+u.hash);}}catch(e){}})();</script>`;

/**
 * PostHog loader + init, or '' when no key is set. Requests go through /ph (US) or /ph-eu (EU), proxied by
 * vercel.json, so ad blockers don't drop them. The key is PostHog's public project token (phc_…), safe in HTML.
 */
export function posthogSnippet(key, region = 'us') {
  if (!key || !/^phc_[A-Za-z0-9]+$/.test(key)) return '';
  const eu = String(region).toLowerCase() === 'eu';
  const opts = {
    api_host: eu ? '/ph-eu' : '/ph',
    ui_host: eu ? 'https://eu.posthog.com' : 'https://us.posthog.com',
    person_profiles: 'identified_only',
    capture_pageview: true,
    capture_pageleave: true,
    autocapture: true,
    session_recording: { maskAllInputs: false, maskInputOptions: { password: true, email: true } },
  };
  return `<script>!function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="capture identify alias people.set people.set_once set_config register register_once unregister opt_out_capturing has_opted_out_capturing opt_in_capturing reset isFeatureEnabled onFeatureFlags getFeatureFlag getFeatureFlagPayload reloadFeatureFlags group onSessionId".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);posthog.init(${JSON.stringify(key)},${JSON.stringify(opts)});</script>`;
}
