// Djangoplicity (ESA/Hubble, ESA/Webb) exposes string fields as Python byte-string
// reprs, e.g. "b'NASA, ESA...'" or "b\"Hubble's View...\"". The bytes are UTF-8, so
// non-ASCII appears as \xNN escapes (e.g. \xe2\x80\x94 = em-dash). Strip the b'...'
// wrapper, decode the escapes back into raw bytes, then interpret those bytes as UTF-8.
const SIMPLE_ESCAPES = { n: 0x0a, t: 0x09, r: 0x0d, '\\': 0x5c, "'": 0x27, '"': 0x22 };

export function unwrapEsaString(value) {
  if (typeof value !== 'string') return '';
  const match = value.match(/^b(['"])([\s\S]*)\1$/);
  if (!match) return value.trim();
  const inner = match[2];

  const bytes = [];
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch !== '\\') {
      // Non-ASCII source chars (rare) — push their UTF-8 bytes.
      const code = inner.charCodeAt(i);
      if (code < 0x80) bytes.push(code);
      else bytes.push(...Buffer.from(ch, 'utf-8'));
      continue;
    }
    const next = inner[i + 1];
    if (next === 'x') {
      bytes.push(parseInt(inner.slice(i + 2, i + 4), 16));
      i += 3;
    } else if (next in SIMPLE_ESCAPES) {
      bytes.push(SIMPLE_ESCAPES[next]);
      i += 1;
    } else {
      bytes.push(0x5c); // lone backslash
    }
  }
  return Buffer.from(bytes).toString('utf-8').replace(/\s+/g, ' ').trim();
}

export function mapEsaItem(item, source) {
  const formats = item?.formats_url || {};
  const url = formats.banner1920 || formats.large || formats.screen;
  if (!url) return null;
  // Djangoplicity JSON uses flat dotted keys, not nested objects.
  const dims = item?.['Spatial.ReferenceDimension'];
  const width = Array.isArray(dims) ? parseFloat(dims[0]) : NaN;
  const height = Array.isArray(dims) ? parseFloat(dims[1]) : NaN;
  const credit = unwrapEsaString(item?.Credit) || unwrapEsaString(item?.Creator);
  const subjectNames = Array.isArray(item?.['Subject.Name'])
    ? item['Subject.Name'].map(unwrapEsaString).filter(Boolean)
    : [];
  return {
    id: item?.ID || item?.ResourceID || url,
    title: unwrapEsaString(item?.Title) || 'ESA space image',
    url,
    thumbnail: formats.thumb700x || formats.thumb350x || url,
    creator: credit || null,
    creator_url: item?.CreatorURL || null,
    provider: 'esa',
    source,
    foreign_landing_url: item?.ReferenceURL || null,
    attribution: credit ? `${credit} (CC BY 4.0)` : 'ESA (CC BY 4.0)',
    mature: false,
    width: Number.isFinite(width) ? width : undefined,
    height: Number.isFinite(height) ? height : undefined,
    filetype: 'image/jpeg',
    // Retained only for optional soft-filtering by query keyword.
    _keywords: [unwrapEsaString(item?.Title), ...subjectNames]
      .filter(Boolean).join(' ').toLowerCase()
  };
}
