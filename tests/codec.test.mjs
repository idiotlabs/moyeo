import test from 'node:test'; import assert from 'node:assert/strict';
import * as c from '../src/codec.js';
const base = { names: ['민지', '준호', 'Zoë', 'ㅋㅋ🐣'], note: '나 3월에 결혼해!\n축의금은 됐고 밥 사 🍚 日本 ㅎㅎ' };
test('왕복', () => { for (let salt = 0; salt < 256; salt++) { const e = c.unpack(c.pack({ ...base, salt, spare: !!(salt & 1) })); assert.deepEqual(e.names, base.names); assert.equal(e.note, base.note); assert.equal(e.spare, !!(salt & 1)); } });
test('잘리거나 바뀐 링크는 거절', () => { const s = c.pack(base); let miss = 0; for (let i = 0; i < s.length; i++) if (c.unpack(s.slice(0, i))) miss++; assert.equal(miss, 0); assert.equal(c.unpack(''), null); assert.equal(c.unpack('%%%'), null); });
test('원문이 링크에 그대로 보이지 않음', () => { const s = c.pack({ names: ['Amy', 'Bob'], note: 'I am moving to Lisbon' }); assert.ok(!Buffer.from(s, 'base64url').toString('latin1').includes('Lisbon')); });
test('QR 통행증: 새것만 통과', () => { const s = c.unpack(c.pack(base)), now = Date.now(); const p = c.makePass(s, 3, now, false, now);
  assert.equal(c.readPass(p, now + 5000).mask, 3); assert.equal(c.readPass(p, now + 91000).error, 'stale'); assert.equal(c.readPass(p, now - 60000).mask, 3);
  assert.equal(c.readPass(c.makePass(s, 3, now - 4 * 3600e3, false, now), now).error, 'stale');
  assert.equal(c.readPass(p.replace('.3.', '.F.'), now).error, 'broken'); assert.equal(c.readPass(c.makePass(s, 0, now, false, now), now).error, 'broken'); });
test('전원이 모여야 열림, 한 명 여유', () => { const e = c.unpack(c.pack(base)), f = c.unpack(c.pack({ ...base, spare: true })), two = c.unpack(c.pack({ names: ['a', 'b'], note: 'x', spare: true }));
  assert.ok(!c.isOpen(e, 7)); assert.ok(c.isOpen(e, 15)); assert.ok(!c.canSkipOne(e, 7)); assert.ok(c.canSkipOne(f, 7)); assert.ok(!c.canSkipOne(f, 3)); assert.ok(!c.canSkipOne(two, 1)); });
test('보여 주기 QR 은 열 수 있는 봉투만', () => { const now = Date.now(), e = c.unpack(c.pack(base)), f = c.unpack(c.pack({ ...base, spare: true }));
  assert.equal(c.readPass(c.makePass(e, 15, now, true)).opened, true); assert.equal(c.readPass(c.makePass(f, 7, now, true)).mask, 7); assert.equal(c.readPass(c.makePass(e, 7, now, true)).error, 'broken'); assert.equal(c.readPass(c.makePass(f, 3, now, true)).error, 'broken'); });
test('글자 수는 보이는 대로, 용량 한도', () => { assert.equal(c.length('👨‍👩‍👧‍👦가'), 2); assert.ok(c.fits('Christopher', 12, 30)); assert.ok(!c.fits('👨‍👩‍👧‍👦'.repeat(3), 12, 30)); });
test('날짜', () => { const now = Date.UTC(2026, 11, 26, 5); const e = c.unpack(c.pack({ ...base, now })); assert.equal(c.daysSince(e, now), 0); assert.equal(c.daysSince(e, now + 37 * 864e5), 37); });
test('가장 긴 봉투도 QR 에 들어갈 길이', () => { const e = c.unpack(c.pack({ names: Array(8).fill('가나다라마바사아자차카타'), note: '힣'.repeat(100) })); const url = 'https://idiotlabs.github.io/moyeo/#p=' + c.makePass(e, 255, Date.now()); console.log('max url', url.length); assert.ok(url.length < 800); });

test('링크가 메신저가 떼어 낼 글자로 끝나지 않음', () => { for (let n = 1; n <= 12; n++) for (let salt = 0; salt < 256; salt++) { const note = '가나다라마바사아자차카타'.slice(0, n), code = c.pack({ ...base, note, salt }); assert.match(code, /[A-Za-z0-9]$/); assert.equal(c.unpack(code).note, note); } });
