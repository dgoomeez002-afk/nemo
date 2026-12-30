// Crea un tema completo a partir de un solo color, cuidando que los textos se lean.
export function hsl(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), a = Math.max(r, g, b), z = Math.min(r, g, b), d = a - z, l = (a + z) / 2;
  const h = !d ? 0 : a === r ? ((g - b) / d + 6) % 6 : a === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60) % 360, Math.round(d ? d / (1 - Math.abs(2 * l - 1)) * 100 : 0), Math.round(l * 100)];
}
export function rgb(h, s, l) {
  s /= 100; l /= 100; const f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4)];
}
export const hex = (h, s, l) => '#' + rgb(h, s, l).map(x => x.toString(16).padStart(2, '0')).join('');
const lum = c => { const [r, g, b] = c.map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
export function palette(color) {
  const [h, s, l0] = hsl(color), soft = Math.min(s, 60) * .75, panel = rgb(h, soft * .85, 17); let l = l0;
  while (l < 96 && contrast(rgb(h, s, l), panel) < 4.6) l++;
  const accent = rgb(h, s, l), dark = rgb(h, Math.min(s, 80), 8);
  return { '--deep': rgb(h, soft, 8).join(','), '--raise': hex(h, soft * .85, 17), '--line': hex(h, soft * .8, 34), '--soft': hex(h, Math.min(s, 34), 79), '--glow': hex(h, soft, 22),
    '--brass': '#' + accent.map(x => x.toString(16).padStart(2, '0')).join(''), '--on': '#' + dark.map(x => x.toString(16).padStart(2, '0')).join('') };
}
