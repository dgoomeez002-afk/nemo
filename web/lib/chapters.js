// Lee los capítulos de un MKV pidiendo solo dos trozos pequeños del archivo.
const ID = { SEG: 0x18538067, SEEKHEAD: 0x114D9B74, SEEKID: 0x53AB, SEEKPOS: 0x53AC, CHAPTERS: 0x1043A770, EDITION: 0x45B9, ATOM: 0xB6, START: 0x91, HIDDEN: 0x98, DISPLAY: 0x80, STRING: 0x85 };
export function vint(b, p, keep) {
  const f = b[p]; if (!f) return null;
  const n = Math.clz32(f) - 23; if (p + n > b.length) return null;
  const mask = 0xff >> n; let v = keep ? f : f & mask, ones = (f & mask) === mask;
  for (let i = 1; i < n; i++) { v = v * 256 + b[p + i]; if (b[p + i] !== 255) ones = false; }
  return { v, n, unknown: ones && !keep };
}
export function* kids(b, p, end) {
  while (p < end) {
    const id = vint(b, p, true); if (!id) return;
    const len = vint(b, p + id.n); if (!len) return;
    const at = p + id.n + len.n, stop = len.unknown ? end : at + len.v;
    yield { id: id.v, at, end: Math.min(stop, b.length), whole: stop <= b.length, start: p }; p = stop;
  }
}
export const uint = (b, e) => { let v = 0; for (let i = e.at; i < e.end; i++) v = v * 256 + b[i]; return v; };
function parse(b, el) {
  const edition = [...kids(b, el.at, el.end)].find(e => e.id === ID.EDITION), out = [];
  for (const a of edition ? kids(b, edition.at, edition.end) : []) {
    if (a.id !== ID.ATOM) continue;
    let t = null, name = '', hidden = false;
    for (const c of kids(b, a.at, a.end)) {
      if (c.id === ID.START) t = uint(b, c) / 1e9;
      else if (c.id === ID.HIDDEN) hidden = !!uint(b, c);
      else if (c.id === ID.DISPLAY && !name) for (const d of kids(b, c.at, c.end)) if (d.id === ID.STRING) name = new TextDecoder().decode(b.subarray(d.at, d.end)).replace(/\0+$/, '');
    }
    if (t != null && !hidden) out.push({ t, name });
  }
  out.sort((x, y) => x.t - y.t);
  const plain = n => !n || /^(chapter|cap[ií]tulo)\s*0*\d+$/i.test(n) || /^\d\d:\d\d/.test(n);
  return out.length > 1 ? out.map((c, i) => ({ t: c.t, name: plain(c.name) ? 'Capítulo ' + (i + 1) : c.name })) : [];
}
export async function chapters(read) {
  const b = await read(0, 262144); if (vint(b, 0, true)?.v !== 0x1A45DFA3) return [];
  const seg = [...kids(b, 0, b.length)].find(e => e.id === ID.SEG); if (!seg) return [];
  let pos = null;
  for (const e of kids(b, seg.at, b.length)) {
    if (e.id === ID.CHAPTERS) { if (e.whole) return parse(b, e); pos = e.start - seg.at; break; }
    if (e.id === ID.SEEKHEAD) for (const s of kids(b, e.at, e.end)) {
      let id, p;
      for (const x of kids(b, s.at, s.end)) { if (x.id === ID.SEEKID) id = uint(b, x); if (x.id === ID.SEEKPOS) p = uint(b, x); }
      if (id === ID.CHAPTERS) pos = p;
    }
  }
  if (pos == null) return [];
  const c = await read(seg.at + pos, 262144), el = [...kids(c, 0, c.length)].find(e => e.id === ID.CHAPTERS);
  return el ? parse(c, el) : [];
}
