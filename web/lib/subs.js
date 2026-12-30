export function toVtt(text) {
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  return /^WEBVTT/.test(text) ? text : 'WEBVTT\n\n' + text.replace(/(\d{1,2}:\d\d:\d\d),(\d{3})/g, '$1.$2');
}
const ES = ['es', 'spa', 'esp', 'es-es', 'es-419', 'spanish', 'español', 'castellano'];
const isEs = l => ES.includes(String(l).toLowerCase());
// Español primero, como mucho tres por idioma y doce en total.
export function pick(list) {
  const n = {}, seen = new Set();
  return [...list].sort((a, b) => isEs(b.lang) - isEs(a.lang))
    .filter(s => s.url && !seen.has(s.url) && seen.add(s.url) && (n[s.lang] = (n[s.lang] || 0) + 1) <= 3).slice(0, 12)
    .map(s => ({ url: s.url, lang: isEs(s.lang) ? 'es' : String(s.lang || 'und') }));
}
// Los subtítulos externos los dibuja Nemo: así se pueden adelantar o retrasar.
const secs = t => t.split(':').reduce((a, x) => a * 60 + parseFloat(x.replace(',', '.')), 0);
export function cues(text) {
  return toVtt(text).split(/\n{2,}/).map(b => {
    const l = b.split('\n'), i = l.findIndex(x => x.includes('-->')), m = i < 0 ? null : /([\d:.,]+)\s*-->\s*([\d:.,]+)/.exec(l[i]); if (!m) return null;
    const s = l.slice(i + 1).join('\n').replace(/<[^>]*>|\{\\[^}]*\}/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
    return s ? { a: secs(m[1]), b: secs(m[2]), s } : null;
  }).filter(Boolean).sort((x, y) => x.a - y.a);
}
