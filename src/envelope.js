// 끈 봉투: 단추 하나가 한 사람, 끈은 모인 순서대로 단추를 감는다.
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TINT = ['#ffffff', '#ffb8c9', '#9fd8ff', '#c8f08f', '#ffffff', '#ffb8c9', '#9fd8ff', '#c8f08f'];

function spots(n) {
  const rows = n <= 3 ? [n] : n === 4 ? [2, 2] : n <= 6 ? [Math.ceil(n / 2), Math.floor(n / 2)] : [3, n - 5, 2].sort((a, b) => b - a);
  const y0 = rows.length === 1 ? 182 : rows.length === 2 ? 156 : 146, dy = rows.length === 3 ? 43 : 62;
  const out = [];
  rows.forEach((k, r) => { for (let i = 0; i < k; i++) out.push([180 + (i - (k - 1) / 2) * (k === 2 ? 128 : 104), y0 + r * dy]); });
  return out;
}

// part: 닫힌 봉투 전체(기본) · 'back' 열린 봉투의 뒤판과 뚜껑 · 'front' 열린 봉투의 앞판. 쪽지는 두 장 사이에 끼운다.
export function envelopeSVG(names, order = [], { part = '', label = '' } = {}) {
  const at = spots(names.length), r = names.length > 6 ? 19 : 23;
  const wide = c => (c.codePointAt(0) < 0x2e80 ? .58 : 1), width = w => [...w].reduce((s, c) => s + wide(c), 0), room = r * 2 - 7;
  // 긴 이름은 단추에서 앞부분만. 전체 이름은 화면 글에 늘 있다.
  const fit = n => { if (room / width(n) >= 9) return n; let s = ''; for (const c of n) { if (width(s + c + '…') * 9 > room) break; s += c; } return s + '…'; };
  const font = n => Math.min(16, room / Math.max(width(n), 1));
  let string = 'M180 62';
  order.forEach((k, i) => { const [x, y] = at[k], q = r + 3; string += ` L${x} ${y - q} a${q} ${q} 0 1 ${i % 2} ${i % 2 ? '-.1' : '.1'} 0`; });
  if (order.length < names.length) { const last = order.length ? at[order[order.length - 1]] : [180, 62]; string += ` q${last[0] > 180 ? 26 : -26} 18 ${last[0] > 180 ? 12 : -12} 40`; }
  const body = 'M14 44h332v212a8 8 0 0 1-8 8H22a8 8 0 0 1-8-8z';
  const svg = inner => `<svg class="env ${part}" viewBox="0 0 360 270" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}>${inner}</svg>`;
  if (part === 'back') return svg(`<path class="env-flap" d="M14 44 48-22a14 14 0 0 1 12-8h240a14 14 0 0 1 12 8l34 66z"/><path class="env-back" d="${body}"/>`);
  return svg(`<path class="env-front" d="${body}"/><path class="env-fold" d="M14 256 120 170M346 256 240 170"/>
  ${part ? '' : `<path class="env-flap" d="M14 44 40 14h280l26 30-34 66a14 14 0 0 1-12 8H60a14 14 0 0 1-12-8z"/><path class="env-string" pathLength="1" d="${string}"/><circle class="pin-main" cx="180" cy="62" r="17"/><circle class="rivet" cx="180" cy="62" r="4"/>`}
  <g class="env-pins">
  ${names.map((n, i) => `<g class="pin${order.includes(i) ? ' on' : ''}"><circle cx="${at[i][0]}" cy="${at[i][1]}" r="${r}" fill="${TINT[i]}"/><text x="${at[i][0]}" y="${at[i][1]}" font-size="${font(fit(n)).toFixed(1)}" dy=".35em">${esc(fit(n))}</text></g>`).join('')}</g>`);
}
