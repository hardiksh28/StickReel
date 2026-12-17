// Wikimedia Commons search, run from the visitor's browser (Commons allows it with origin=*).
// Every Commons file carries its license; we keep only free ones and record the credit each one asks for.
const FREE_LICENSE = /^(public domain|pd\b|pdm|cc0|cc[- ]by(-sa)?[- ]?\d|cc[- ]by(-sa)?$|attribution)/i;
const NO_CREDIT = /^(public domain|pd\b|pdm|cc0)/i;
const stripHtml = (x) => String(x || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

export function commonsUrl(query, logo) {
  const q = `${query}${logo ? ' logo' : ''}${logo ? '' : ' filetype:bitmap'}`;
  return `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=15&gsrsearch=${encodeURIComponent(q)}&prop=imageinfo&iiprop=url|extmetadata|size|mime&iiurlwidth=900`;
}

export function parseCommons(data, logo, max = 8) {
  const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  const out = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0]; const m = ii?.extmetadata || {};
    const license = stripHtml(m.LicenseShortName?.value);
    if (!ii?.thumburl || !FREE_LICENSE.test(license)) continue;
    if (!/^image\/(png|jpeg|svg\+xml|webp)$/.test(ii.mime || '')) continue;
    if ((ii.width || 0) < 200 && ii.mime !== 'image/svg+xml') continue;
    const artist = stripHtml(m.Artist?.value).slice(0, 80);
    out.push({
      kind: logo ? 'logo' : 'photo',
      title: stripHtml(m.ObjectName?.value || p.title.replace(/^File:/, '')).slice(0, 80),
      url: ii.thumburl, thumb: ii.thumburl.replace(/\/\d+px-/, '/320px-'), license,
      credit: NO_CREDIT.test(license) ? `${license}, via Wikimedia Commons` : `${artist || 'Unknown author'}, ${license}, via Wikimedia Commons`,
      source: ii.descriptionurl || 'https://commons.wikimedia.org',
    });
    if (out.length >= max) break;
  }
  return out;
}

export async function searchCommons(query, logo) {
  const res = await fetch(commonsUrl(query, logo));
  if (!res.ok) throw new Error(`Wikimedia Commons answered HTTP ${res.status}`);
  return parseCommons(await res.json(), logo);
}
