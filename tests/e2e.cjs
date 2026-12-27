// 폰 4대 역할의 독립 브라우저로 봉투를 만들고, 화면의 QR 을 실제로 해독해 이어 찍는다.
// ONLY=<묶음 이름> 하나만 · JOBS=<동시에 돌릴 묶음 수>
// NODE_PATH=<playwright-core·jsqr·pngjs 가 있는 node_modules> node tests/e2e.cjs <주소> <캡처 폴더> [webkit]
const { chromium, webkit } = require('playwright-core'), jsQR = require('jsqr'), { PNG } = require('pngjs');
const assert = require('node:assert/strict'), [, , URL_, OUT, ENGINE] = process.argv;
(async () => {
  const b = ENGINE === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' });
  const problems = [], outside = new Set(), shots = [];
  const phone = async (o = {}) => {
    const c = await b.newContext({ viewport: { width: 375, height: 740 }, deviceScaleFactor: 2, locale: 'ko-KR', timezoneId: 'Asia/Seoul', ...o }), p = await c.newPage(); p.setDefaultTimeout(12000);
    p.on('pageerror', e => problems.push(String(e))); p.on('console', m => m.type() === 'error' && problems.push(m.text()));
    p.on('request', r => { const u = new URL(r.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.host !== new URL(URL_).host) outside.add(u.host); if (/[?&].*(결혼|%EA)/.test(r.url())) problems.push('내용 유출 ' + r.url()); });
    return p;
  };
  const view = (p, v) => p.waitForSelector(`#app[data-view~="${v}"]`, { timeout: 12000 });
  const shot = async (p, n) => { await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); const w = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (w > 0) problems.push(`${n} 가로 넘침 ${w}`); shots.push(n); };
  const scan = async p => { const img = PNG.sync.read(await p.locator('.qr canvas').last().screenshot()); const r = jsQR(new Uint8ClampedArray(img.data), img.width, img.height); assert.ok(r, 'QR 해독 실패'); return r.data; };
  const NAMES = ['민지', '준호', '서연', '도윤'], NOTE = '나 3월에 결혼해!\n오늘 밥은 내가 산다 🎉';

  const make = async (p, names, note, spare = true) => {
    await p.goto(URL_); await view(p, 'make'); await p.fill('#note', note);
    for (let i = 0; i < names.length; i++) { if (await p.locator('.names input').count() <= i) await p.click('.names .add'); await p.locator('.names input').nth(i).fill(names[i]); }
    if (spare && names.length > 2) await p.check('.check input'); await p.click('form .main'); await view(p, 'sealed'); return p.url();
  };
  const parts = {
  '한 바퀴': async () => {
  const A = await phone(); await A.goto(URL_); await A.waitForTimeout(2900); await shot(A, '1-make');
  await A.click('form .main'); assert.match(await A.textContent('.error'), /봉투에 넣을 말/);
  const link = await make(A, NAMES, NOTE); await shot(A, '2-sealed');
  assert.ok(!decodeURIComponent(link).includes('결혼'));

  const early = await phone(); await early.goto(link); await view(early, 'sealed');
  assert.ok(!(await early.content()).includes('결혼'), '열기 전에 내용이 화면에 있음');

  await A.click('text=지금 다 모였어요'); await view(A, 'pick'); await A.click('.picks >> text=민지'); await view(A, 'pass'); await shot(A, '3-pass');
  let holder = A;
  for (const n of NAMES.slice(1)) {
    const p = await phone(); await p.goto(await scan(holder)); await view(p, 'pick'); if (n === '서연') await shot(p, '4-pick');
    assert.equal(await p.locator('.picks .here').count(), NAMES.indexOf(n)); await p.click(`.picks >> text=${n}`); holder = p;
  }
  await view(holder, 'ready'); await shot(holder, '5-ready'); await holder.click('text=봉투 열기'); await view(holder, 'opened');
  await holder.waitForTimeout(1500); await shot(holder, '6-opened'); assert.equal(await holder.textContent('.note'), NOTE);
  await holder.click('text=다른 폰에서도 보기'); await A.goto(await scan(holder)); await view(A, 'ready'); await holder.click('dialog[open] >> text=닫기');
  await holder.click('text=기념 사진 만들기'); await holder.waitForSelector('dialog img'); const b64 = await holder.evaluate(async () => { const r = await new Promise(ok => { const i = document.querySelector('dialog img'), c = document.createElement('canvas'), go = () => { c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0); ok(c.toDataURL()); }; i.complete ? go() : i.onload = go; }); return r.split(',')[1]; });
    require('fs').writeFileSync(`${OUT}/7-keepsake.png`, Buffer.from(b64, 'base64')); await holder.click('dialog[open] >> text=닫기');
    // 연 뒤 새로고침해도 다시 읽을 수 있다
    await holder.reload(); await view(holder, 'sealed'); assert.match(await holder.textContent('h1'), /연 봉투/); await holder.click('text=쪽지 다시 보기'); assert.equal(await holder.textContent('.note'), NOTE);

  },
  '합치기': async () => {
  // 한 폰은 한 사람만: 이미 준호인 폰이 다시 찍으면 이름을 또 고르지 못한다
  const C = await phone(), D = await phone(), l2 = await make(C, NAMES, NOTE); await C.click('text=지금 다 모였어요'); await C.click('.picks >> text=민지'); await view(C, 'pass');
  await D.goto(await scan(C)); await D.click('.picks >> text=준호'); await view(D, 'pass'); await C.goto(await scan(D)); await C.waitForFunction(() => /2명/.test(document.querySelector('h1').textContent), null, { timeout: 12000 });
  // 갈라진 두 줄도 다시 찍으면 합쳐진다 + 한 명 없이 열기
  const E = await phone(); await E.goto(l2); await E.click('text=지금 다 모였어요'); await E.click('.picks >> text=서연'); await view(E, 'pass'); await C.goto(await scan(E)); await C.waitForFunction(() => /1명/.test(document.querySelector('h1').textContent), null, { timeout: 12000 });
  await C.click('text=도윤 없이 열기'); assert.match(await C.textContent('h1'), /도윤 빼고/); await C.click('text=봉투 열기'); assert.match(await C.textContent('.lead'), /도윤 없이/);
    await C.click('text=다른 폰에서도 보기'); await C.waitForTimeout(300); const H = await phone(); await H.goto(await scan(C)); await view(H, 'ready'); await H.click('text=봉투 열기'); assert.equal(await H.textContent('.note'), NOTE);
  },
  '전원 필수': async () => {
  // 전원 필수로 봉한 봉투에는 «없이 열기»가 없다
  const F = await phone(); await make(F, ['가', '나', '다'], 'x', false); await F.click('text=지금 다 모였어요'); await F.click('.picks >> text=가'); const G = await phone(); await G.goto(await scan(F)); await G.click('.picks >> text=나'); await view(G, 'pass'); assert.equal(await G.locator('text=없이 열기').count(), 0);

  },
  '지난 QR·잘린 링크·37일': async () => {
  const Z = await phone(), link = await make(Z, NAMES, NOTE); await Z.click('text=지금 다 모였어요'); await Z.click('.picks >> text=민지'); await view(Z, 'pass'); const stale = await scan(Z);
  // 100초 지난 캡처 거절, 잘린 링크, 37일 뒤
  const late = await phone(); await late.clock.setFixedTime(Date.now() + 100e3); await late.goto(stale); await view(late, 'trouble'); await shot(late, '8-stale');
  const cut = await phone(); await cut.goto(link.slice(0, -12)); await view(cut, 'trouble'); assert.match(await cut.textContent('h1'), /찢어/);
  const old = await phone(); await old.clock.setFixedTime(Date.now() + 37 * 864e5); await old.goto(link); await view(old, 'sealed'); assert.match(await old.textContent('h1'), /37일째/); await shot(old, '9-day37');
  },
  '최대 길이': async () => {
  // 가장 긴 봉투 + 좁은 화면, 영어, 넓은 화면, 가로 화면
  const max = await phone({ viewport: { width: 320, height: 568 } }); await make(max, [...'가나다라마바사아'].map(x => x + '나다라마바사아자차카타'), '힣'.repeat(100)); await shot(max, '10-max-sealed');
  await max.click('text=지금 다 모였어요'); await max.click('.picks button >> nth=0'); await view(max, 'pass'); await shot(max, '11-max-pass'); console.log('최대 QR 주소 길이', (await scan(max)).length);
  },
  '영어·넓은 화면': async () => {
  const en = await phone({ locale: 'en-US' }); await en.goto(URL_); await en.waitForTimeout(2900); await shot(en, '12-en');
  const wide = await phone({ viewport: { width: 1280, height: 800 } }); await wide.goto(URL_); await wide.waitForTimeout(2900); await shot(wide, '13-wide');
  },
  '현장에서 꼬이는 경우': async () => {
    // 마지막 폰이 새로고침돼도 자기 폰에서 연다
    const P = await phone(), Q = await phone(), l = await make(P, ['민지', '준호'], NOTE); await P.click('text=지금 다 모였어요'); await P.click('.picks >> text=준호'); await view(P, 'pass');
    // 이름을 잘못 골랐으면 되돌린다
    await P.click('text=이름 다시 고르기'); await view(P, 'pick'); assert.equal(await P.locator('.picks .here').count(), 0); await P.click('.picks >> text=민지'); await view(P, 'pass');
    await Q.goto(await scan(P)); await Q.click('.picks >> text=준호'); await view(Q, 'ready'); await Q.reload(); await view(Q, 'sealed'); await Q.click('text=지금 다 모였어요'); await view(Q, 'ready');
    // 집에서 미리 눌러 본 폰으로 2시간 59분 뒤 시작해도 시간이 새로 잡힌다
    const T = Date.now(), R = await phone(), U = await phone(); await R.goto(l); await R.click('text=지금 다 모였어요'); await R.click('.picks >> text=민지'); await view(R, 'pass');
    await R.clock.setFixedTime(T + 179 * 60e3); await R.reload(); await R.click('text=지금 다 모였어요'); await view(R, 'pass'); await U.clock.setFixedTime(T + 181 * 60e3 - 100e3); await U.goto(await scan(R)); await view(U, 'pick');
    const kept = await U.evaluate(() => Object.entries(localStorage).filter(([k]) => /^moyeo:(?!lang|made)/.test(k)).map(([, v]) => JSON.parse(v).start)[0]); assert.ok(kept > T + 178 * 60e3, '시작 시각이 옛것');
  },
  '되찍기': async () => {
    // 카카오톡에서 이름을 고른 민지가 준호 QR 을 되찍으면 기록 없는 기본 브라우저가 열린다. 내 이름을 다시 골라 이어 갈 수 있다
    const K = await phone(), J = await phone(); await make(K, ['민지', '준호', '서연'], NOTE); await K.click('text=지금 다 모였어요'); await K.click('.picks >> text=민지'); await view(K, 'pass');
    await J.goto(await scan(K)); await J.click('.picks >> text=준호'); await view(J, 'pass');
    const M = await phone(); await M.goto(await scan(J)); await view(M, 'pick'); assert.match(await M.textContent('.lead'), /이미 찍었다면/); await shot(M, '14-rescan');
    // 남의 이름을 잘못 눌러도 사람 수가 늘거나 줄지 않는다
    await M.click('.picks >> text=준호'); await view(M, 'pass'); assert.match(await M.textContent('h1'), /1명/); await M.click('text=이름 다시 고르기'); await view(M, 'pick'); assert.equal(await M.locator('.picks .here').count(), 2);
    await M.click('.picks >> text=민지'); await view(M, 'pass'); assert.match(await M.textContent('h1'), /1명/); assert.match(await M.textContent('.iam'), /민지/);
    await M.reload(); await M.click('text=지금 다 모였어요'); await view(M, 'pass'); assert.match(await M.textContent('h1'), /1명/);
    const Y = await phone(); await Y.goto(await scan(M)); await Y.click('.picks >> text=서연'); await view(Y, 'ready'); await Y.click('text=봉투 열기'); assert.equal(await Y.textContent('.note'), NOTE);
    // 아직 안 찍은 이름은 여전히 되돌리면 빠진다
    await K.click('text=이름 다시 고르기'); await view(K, 'pick'); assert.equal(await K.locator('.picks .here').count(), 0);
  },
  '횟수 세기': async () => {
    // 라이브 주소인 것처럼 열고 횟수 요청을 가로챈다(진짜 서버로는 가지 않는다)
    const HOME = 'https://idiotlabs.github.io/moyeo/', sent = [];
    const live = async () => {
      const c = await b.newContext({ viewport: { width: 375, height: 740 }, deviceScaleFactor: 2, locale: 'ko-KR' }), p = await c.newPage(); p.setDefaultTimeout(12000);
      await c.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
      if (URL_ !== HOME) await c.route(HOME + '**', async r => r.fulfill({ response: await r.fetch({ url: URL_ + r.request().url().slice(HOME.length).split('#')[0] }) }));
      await c.route('https://idiotlabs.kr/**', r => { const q = r.request(); sent.push(`${q.method()} ${q.url()}`); if (q.postData() || q.headers().referer || q.headers().cookie) problems.push('횟수 요청에 딴 것이 실림'); return r.fulfill({ status: 204 }); });
      p.on('pageerror', e => problems.push(String(e))); p.on('console', m => m.type() === 'error' && problems.push(m.text())); return p;
    };
    const got = async (...want) => { for (let i = 0; i < 40 && sent.length < want.length; i++) await new Promise(r => setTimeout(r, 50)); await new Promise(r => setTimeout(r, 200)); assert.deepEqual(sent.splice(0), want.map(e => 'POST https://idiotlabs.kr/api/moyeo/' + e)); };
    const A = await live(); await A.goto(HOME); await view(A, 'make'); await got('visit'); await A.reload(); await view(A, 'make'); await got();
    await A.fill('#note', NOTE); await A.locator('.names input').nth(0).fill('민지'); await A.locator('.names input').nth(1).fill('준호'); await A.click('form .main'); await view(A, 'sealed'); await got('made'); await A.reload(); await view(A, 'sealed'); await got();
    const B = await live(); await B.goto(A.url()); await view(B, 'sealed'); await got('link'); await B.reload(); await view(B, 'sealed'); await got();
    await A.click('text=지금 다 모였어요'); await A.click('.picks >> text=민지'); await view(A, 'pass'); await B.goto(await scan(A)); await B.click('.picks >> text=준호'); await view(B, 'ready'); await got(); await B.click('text=봉투 열기'); await view(B, 'opened'); await got('opened');
    await B.click('text=다른 폰에서도 보기'); await B.waitForTimeout(300); const C = await live(); await C.goto(await scan(B)); await C.click('text=봉투 열기'); await view(C, 'opened'); await got();
    const D = await live(); await D.goto(HOME + '#nocount'); await view(D, 'make'); assert.match(await D.textContent('#toast'), /빼요/); assert.ok(!D.url().includes('nocount')); await D.reload(); await D.goto(A.url()); await view(D, 'sealed'); await got();
  },
  '만들기 칸': async () => {
    const M = await phone(); await M.goto(URL_); assert.equal(await M.isChecked('.check input'), false); const err = async re => { await M.click('form .main'); assert.match(await M.textContent('.error'), re); }, name = (i, v) => M.locator('.names input').nth(i).fill(v);
    await M.fill('#note', '힣'.repeat(101)); await err(/100자까지/); await M.fill('#note', NOTE); await name(1, '준호'); await err(/내 이름/); await name(0, 'Christopher'); await name(2, 'Bartholomew-Jones'); await err(/12자까지/); await name(2, '준호'); await err(/겹쳐요/); await name(2, '👨‍👩‍👧‍👦');
    await M.reload(); assert.equal(await M.inputValue('#note'), NOTE); await M.click('text=English'); assert.equal(await M.locator('.names input').nth(0).inputValue(), 'Christopher'); await M.click('text=한국어');
    await M.locator('.names .x').first().click(); assert.equal(await M.isVisible('.check'), false); await M.click('form .main'); await view(M, 'sealed'); assert.match(await M.textContent('.lead'), /Christopher, 👨‍👩‍👧‍👦 모두 모이면/);
    // 복사가 막히면 성공했다고 하지 않는다
    await M.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(1); document.execCommand = () => false; }); await M.click('text=링크 복사'); await M.waitForSelector('.byhand'); assert.match(await M.inputValue('.byhand'), /#e=/);
  },
  };
  const queue = Object.entries(parts).filter(([n]) => !process.env.ONLY || n === process.env.ONLY), one = async ([n, run]) => { const t = Date.now(); try { await run(); console.log('통과', n, ((Date.now() - t) / 1000).toFixed(1) + '초'); } catch (e) { problems.push(`${n}: ${e.message.split('\n').slice(0, process.env.ONLY ? 20 : 1).join(' ')} ${e.stack.match(/e2e\.cjs:\d+/g)?.pop()}`); } };
  await Promise.all(Array.from({ length: +process.env.JOBS || queue.length }, async () => { while (queue.length) await one(queue.shift()); }));
  await b.close(); console.log('캡처', shots.length, '외부 접속', [...outside], '문제', problems); if (problems.length || outside.size) process.exit(1); console.log('통과');
})().catch(e => { console.error(e); process.exit(1); });
