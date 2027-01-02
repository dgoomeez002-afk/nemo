// Qué archivos de tu cuenta de AllDebrid son de un título. Solo mira los nombres de lo que ya tienes: no busca en ningún otro sitio.
const flat = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// Lo que puede ir detrás del título en el nombre de un archivo. Cualquier otra palabra sería otro título: «Dark» no es «Dark Matter».
const AFTER = /^(s\d{1,2}(e\d+)*|t\d{1,2}(e\d+)*|\d{1,2}x\d{1,3}|(19|20)\d\d|season|temporada|temp|cap|capitulo|us|uk|es|4k|uhd|hdr\w*|dv|sd|hd|fhd|\d{3,4}p|bluray|blu|bdrip|brrip|bdremux|remux|web|webrip|webdl|hdtv|dvdrip|dvd|hdrip|microhd|castellano|espanol|spanish|dual|multi|latino|vose|extended|unrated|remastered|directors|imax|proper|repack|complete|completa|x264|x265|h264|h265|hevc|avc|ac3|dts|aac|mkv|mp4|avi|m4v|mov|ts|m2ts|webm)$/;
export function episode(name) {
  const t = String(name || ''), m = /(?:^|[^a-z0-9])[st](\d{1,2})[ ._-]*e(\d{1,3})(?!\d)/i.exec(t) || /(?:^|[^\dx])(\d{1,2})x(\d{1,3})(?!\d)/i.exec(t) || /temporada[ ._-]*(\d{1,2}).*?cap(?:itulo|ítulo)?[ ._-]*(\d{1,3})(?!\d)/i.exec(t);
  return m ? { s: +m[1], e: +m[2] } : null;
}
// Si el nombre es de ese título: se admite una etiqueta entre corchetes delante, y el año tiene que cuadrar.
export function isTitle(name, titles, year) {
  const t = flat(String(name || '').split('/').pop().replace(/^\s*(\[[^\]]*\]\s*)+/, '')); if (!t) return false;
  return titles.map(flat).filter(Boolean).some(w => {
    if (t !== w && !t.startsWith(w + ' ')) return false; const rest = t.slice(w.length).trim().split(' ').filter(Boolean); if (!rest.length) return true;
    const y = rest.find(x => /^(19|20)\d\d$/.test(x)); if (y && year) return Math.abs(y - year) <= 1 && (AFTER.test(rest[0]) || rest.indexOf(y) < 6);
    return AFTER.test(rest[0]);
  });
}
// groups: lo que da library(). want: { titles, year, series, s, e }.
export function filesOf(groups, { titles, year, series, s, e }) {
  const out = [];
  for (const g of groups) for (const f of g.files) {
    if (/\bsample\b/i.test(f.name)) continue; const ep = episode(f.name);
    if (!series) { if (!ep && (isTitle(f.name, titles, year) || (g.files.length === 1 && isTitle(g.name, titles, year)))) out.push({ ...f }); continue; }
    // El año de una temporada puede no ser el de la serie: aquí no se compara.
    if (ep && (isTitle(f.name, titles) || isTitle(g.name, titles)) && (s == null || (ep.s === s && (e == null || ep.e === e)))) out.push({ ...f, ep });
  }
  const seen = new Set(); return out.filter(f => !seen.has(f.link) && seen.add(f.link)).sort((a, b) => (a.ep ? a.ep.s - b.ep.s || a.ep.e - b.ep.e : 0) || b.size - a.size);
}
