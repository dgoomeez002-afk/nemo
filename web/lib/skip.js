// Dónde están el resumen, la introducción y los créditos de un episodio.
// Orden: los capítulos del propio archivo; TheIntroDB (theintrodb.org), que elige la versión por su duración; IntroDB (introdb.app).
import { json } from './http.js';
const RECAP = 'Saltar resumen', INTRO = 'Saltar introducción', fine = s => s.start >= 0 && s.end > s.start + 3 && s.end - s.start < 600;
export const parse = d => [['recap', RECAP], ['intro', INTRO]].map(([k, label]) => ({ label, start: d?.[k]?.start_sec, end: d?.[k]?.end_sec })).filter(fine);
// Los tiempos de una versión de otra duración no valen: saltarían a un punto equivocado.
export function parseTidb(d, dur) {
  if (!d || (d.group_duration_ms && Math.abs(d.group_duration_ms / 1000 - dur) > 90)) return { list: [], outro: null };
  const list = [['recap', RECAP], ['intro', INTRO]].flatMap(([k, label]) => (d[k] || []).filter(x => x.end_ms).map(x => ({ label, start: (x.start_ms || 0) / 1000, end: x.end_ms / 1000 }))).filter(s => fine(s) && s.end < dur);
  return { list, outro: d.credits?.[0]?.start_ms / 1000 || null };
}
const NAMES = [[RECAP, /^(recap|previously( on)?|resumen|anteriormente)\s*\d*$/i], [INTRO, /^(intro(duction|ducci[oó]n)?|opening( credits| theme| titles)?|op|cabecera|apertura|(main )?titles?( sequence)?|cr[eé]ditos iniciales)\s*\d*$/i]], END = /^(ending( credits| theme)?|end credits|closing credits|credits|cr[eé]ditos( finales)?|outro|ed)\s*\d*$/i;
export function fromChapters(marks, dur) {
  const list = [], name = m => m.name.trim();
  marks.forEach((m, i) => { const hit = NAMES.find(([, re]) => re.test(name(m))), next = marks[i + 1]; if (hit && next) list.push({ label: hit[0], start: m.t, end: next.t }); });
  return { list: list.filter(fine), outro: marks.find(m => END.test(name(m)) && m.t > dur * .6)?.t || null };
}
// Cada tipo de salto sale de la primera fuente que lo tenga.
export function mix(sources) {
  const list = []; for (const label of [RECAP, INTRO]) list.push(...(sources.map(s => s.list.filter(x => x.label === label)).find(l => l.length) || []));
  return { list: list.sort((a, b) => a.start - b.start), outro: sources.find(s => s.outro)?.outro || null };
}
export async function online(vid, dur) {
  const m = /^(tt\d+):(\d+):(\d+)$/.exec(vid || ''), none = { list: [], outro: null }; if (!m) return [];
  const q = `imdb_id=${m[1]}&season=${m[2]}&episode=${m[3]}`, get = (url, fn) => json(url, { timeout: 12000 }).then(({ status, data }) => status === 200 ? fn(data) : none).catch(() => none);
  return Promise.all([get(`https://api.theintrodb.org/v4/media?${q}&duration_ms=${Math.round(dur * 1000)}&details=true`, d => parseTidb(d, dur)),
    get('https://api.introdb.app/segments?' + q, d => ({ list: parse(d).filter(s => s.end < dur), outro: d?.outro?.start_sec < dur ? d.outro.start_sec : null }))]);
}
