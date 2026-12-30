// Tiempos de introducción y resumen aportados por la comunidad de IntroDB (introdb.app).
import { json } from './http.js';
export async function segments(vid) {
  const m = /^(tt\d+):(\d+):(\d+)$/.exec(vid || ''); if (!m) return [];
  const { status, data } = await json(`https://api.introdb.app/segments?imdb_id=${m[1]}&season=${m[2]}&episode=${m[3]}`, { timeout: 6000 });
  return status === 200 ? parse(data) : [];
}
export const parse = d => [['recap', 'Saltar resumen'], ['intro', 'Saltar introducción']].map(([k, label]) => ({ label, start: d?.[k]?.start_sec, end: d?.[k]?.end_sec }))
  .filter(s => s.start >= 0 && s.end > s.start && s.end - s.start < 600);
