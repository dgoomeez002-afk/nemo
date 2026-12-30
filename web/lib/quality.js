// Lee calidad, idioma y tamaño del texto que da cada addon.
export function quality(s) {
  const t = [s.name, s.description, s.title, s.behaviorHints?.filename].filter(Boolean).join(' '), has = r => r.test(t);
  const res = has(/2160p|\b4k\b|\buhd\b/i) ? '4K' : has(/1440p/i) ? '1440p' : has(/1080p|\bfhd\b/i) ? '1080p' : has(/720p/i) ? '720p' : has(/\b(576|480|360)p|\bsd\b/i) ? 'SD' : '';
  const tags = [];
  if (has(/dolby.?vision|\bdovi\b|\bdv\b/i)) tags.push('Dolby Vision');
  if (has(/hdr10\+/i)) tags.push('HDR10+'); else if (has(/\bhdr(10)?\b/i)) tags.push('HDR');
  if (has(/atmos/i)) tags.push('Atmos'); else if (has(/\b7\.1\b/)) tags.push('7.1'); else if (has(/\b5\.1\b/)) tags.push('5.1');
  if (has(/castellano|espa[ñn]ol|spanish|🇪🇸/i)) tags.push('Castellano'); else if (has(/latino|🇲🇽/i)) tags.push('Latino');
  if (has(/\bvose\b|subtitulad/i)) tags.push('VOSE');
  const gb = /(\d+(?:[.,]\d+)?)\s?(GB|GiB|MB|MiB)\b/i.exec(t), b = s.behaviorHints?.videoSize || (gb ? parseFloat(gb[1].replace(',', '.')) * (/^g/i.test(gb[2]) ? 1e9 : 1e6) : 0);
  return { res, rank: ['4K', '1440p', '1080p', '720p', 'SD'].indexOf(res) + 1 || 9, tags, bytes: b };
}
export const label = (w, h) => !w ? '' : w >= 3200 || h >= 2000 ? '4K' : w >= 2400 ? '1440p' : w >= 1800 || h >= 1000 ? '1080p' : w >= 1200 || h >= 700 ? '720p' : 'SD';
