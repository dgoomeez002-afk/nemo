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
