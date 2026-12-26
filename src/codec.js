// 봉투 하나 = 링크의 # 뒤 글자. 서버가 없으므로 이 형식이 바뀌면 이미 던진 봉투가 못 열린다. VERSION 을 올리고 옛 형식도 계속 읽을 것.
const VERSION = 1;
const EPOCH = Date.UTC(2026, 0, 1);
const DAY = 86400000;
export const LIMITS = { note: { ko: 100, en: 180 }, noteBytes: 220, name: 12, nameBytes: 30, min: 2, max: 8 };
export const PASS_TTL = 90;           // QR 한 장이 유효한 시간(초). 느린 통신에서 여는 시간까지 포함
export const GATHER_TTL = 3 * 3600;   // 한 번 모였을 때 끝까지 찍어야 하는 시간(초)

// 눈에 보이는 글자 단위로 센다(가족 이모지도 한 글자).
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter() : null;
export const length = s => (seg ? [...seg.segment(s)] : [...s]).length;
export const fits = (s, max, bytes) => length(s) <= max && encodeText(s).length <= bytes;

// 보는 사람의 달력 날짜(2026-01-01 = 0). 자정이 지나면 하루가 는다.
function localDay(now) { return Math.max(0, Math.floor((now - new Date(now).getTimezoneOffset() * 60000 - EPOCH) / DAY)); }

export function encodeText(s) {
  const out = [];
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c < 0x80) out.push(c);
    else if (c >= 0xac00 && c <= 0xd7a3) { const n = c - 0xac00; out.push(0x80 | (n >> 8), n & 255); }
    else if (c >= 0x3131 && c <= 0x318e) out.push(0xb0, c - 0x3131);
    else out.push(0xff, c >> 16, (c >> 8) & 255, c & 255);
  }
  return out;
}

export function decodeText(b) {
  let s = '';
  for (let i = 0; i < b.length;) {
    const x = b[i++];
    if (x < 0x80) s += String.fromCharCode(x);
    else if (x < 0xb0) s += String.fromCharCode(0xac00 + ((x & 0x7f) << 8) + b[i++]);
    else if (x === 0xb0) s += String.fromCharCode(0x3131 + b[i++]);
    else { s += String.fromCodePoint((b[i] << 16) | (b[i + 1] << 8) | b[i + 2]); i += 3; }
  }
  return s;
}

const toB64 = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

// QR 전용 표기. 대문자·숫자만 쓰면 QR 이 덜 촘촘해진다. 90초짜리라 옛 형식을 지킬 필요가 없다.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function toB32(bytes) {
  let s = '', bits = 0, v = 0;
  for (const x of bytes) { v = (v << 8) | x; bits += 8; while (bits >= 5) { bits -= 5; s += B32[(v >>> bits) & 31]; } v &= (1 << bits) - 1; }
  return bits ? s + B32[(v << (5 - bits)) & 31] : s;
}
function fromB32(s) {
  const out = []; let bits = 0, v = 0;
  for (const c of s) { v = (v << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { bits -= 8; out.push((v >>> bits) & 255); } v &= (1 << bits) - 1; }
  return out;
}

export function hash(bytes) {
  let h = 0x811c9dc5;
  for (const x of bytes) { h ^= x; h = Math.imul(h, 0x01000193) >>> 0; }
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
  return h >>> 0;
}
const hashText = s => hash(new TextEncoder().encode(s));

// 그냥 읽히지 않게 섞을 뿐 암호가 아니다. 화면에도 그렇게 적는다.
function mix(bytes, salt) {
  let x = (salt * 0x9e3779b1) >>> 0 || 1;
  return bytes.map(b => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return b ^ (x & 255); });
}

export const clean = s => s.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();

// 메신저는 링크 끝의 - 를 문장부호로 보고 떼기도 한다(Android 기본 규칙). 끝 글자가 - _ 면 다른 salt 로 다시 만든다.
export function pack(e) {
  const salt = e.salt ?? crypto.getRandomValues(new Uint8Array(1))[0];
  for (let i = 0; ; i++) { const code = seal({ ...e, salt: (salt + i) & 255 }); if (i === 255 || !/[-_]$/.test(code)) return code; }
}
function seal({ names, note, spare = false, now = Date.now(), salt }) {
  const day = localDay(now);
  const body = [day >> 8, day & 255, (names.length << 1) | (spare ? 1 : 0)];
  for (const n of names) { const e = encodeText(n); body.push(e.length, ...e); }
  body.push(...encodeText(note));
  const h = hash([VERSION, salt, ...body]);
  return toB64([VERSION, salt, ...mix([...body, h >>> 24, (h >>> 16) & 255], salt)]);
}

export function unpack(code) {
  try {
    const raw = [...fromB64(code)];
    if (raw[0] !== VERSION || raw.length < 9) return null;
    const salt = raw[1], plain = mix(raw.slice(2), salt);
    const sum = plain.splice(-2), h = hash([VERSION, salt, ...plain]);
    if (sum[0] !== h >>> 24 || sum[1] !== ((h >>> 16) & 255)) return null;
    const count = plain[2] >> 1, names = [];
    let i = 3;
    for (let k = 0; k < count; k++) { const len = plain[i++]; names.push(decodeText(plain.slice(i, i + len))); i += len; }
    if (count < LIMITS.min || count > LIMITS.max) return null;
    return { code, id: hashText(code).toString(36), names, note: decodeText(plain.slice(i)), spare: !!(plain[2] & 1), day: (plain[0] << 8) | plain[1] };
  } catch { return null; }
}

export const daysSince = (env, now = Date.now()) => Math.max(0, localDay(now) - env.day);

const sign = (code, mask, start, t) => (hashText(`${code}|${mask}|${start}|${t}`) & 0xffffff).toString(36);
const sec = ms => Math.floor(ms / 1000) - EPOCH / 1000;

// opened = 이미 열린 봉투를 다른 폰에도 보여 주는 QR. 사람 수 바로 위 비트를 쓴다.
export function makePass(env, mask, start, opened = false, now = Date.now()) {
  const code = env.code; if (opened) mask |= 1 << env.names.length;
  const s = sec(start), t = sec(now);
  return [toB32(fromB64(code)), mask.toString(36), s.toString(36), t.toString(36), sign(code, mask, s, t)].join('.').toUpperCase();
}

export function readPass(text, now = Date.now()) {
  const [data = '', m, s, t, sig = ''] = text.split('.'), code = toB64(fromB32(data));
  const env = unpack(code);
  if (!env) return { error: 'broken' };
  const full = parseInt(m, 36), top = 1 << env.names.length, mask = full & (top - 1), opened = !!(full & top), start = parseInt(s, 36), at = parseInt(t, 36);
  if (sig.toLowerCase() !== sign(code, full, start, at) || !mask || full >= top * 2 || (opened && !isOpen(env, mask) && !canSkipOne(env, mask))) return { env, error: 'broken' };
  const age = sec(now) - at;
  if (Math.abs(age) > PASS_TTL || at - start > GATHER_TTL) return { env, error: 'stale' };
  return { env, mask, opened, start: (start + EPOCH / 1000) * 1000 };
}

export const count = mask => { let n = 0; for (; mask; mask >>= 1) n += mask & 1; return n; };
export const isOpen = (env, mask) => count(mask) >= env.names.length;
export const canSkipOne = (env, mask) => env.spare && env.names.length > 2 && count(mask) === env.names.length - 1;
