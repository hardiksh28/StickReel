// Product events for PostHog. A no-op when PostHog isn't configured (no VITE_POSTHOG_KEY) or is blocked.
export function track(event, props = {}) {
  try { window.posthog?.capture?.(event, props); } catch { /* analytics must never break the app */ }
}
