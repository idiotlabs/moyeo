import qrcode from 'qrcode-generator';
import { LIMITS, GATHER_TTL, length, fits, clean, pack, unpack, daysSince, makePass, readPass, count, isOpen, canSkipOne } from './codec.js';
import { STR } from './i18n.js';
import { envelopeSVG } from './envelope.js';

const app = document.getElementById('app');
const HOME = 'https://idiotlabs.github.io/moyeo/';
const base = location.hostname === 'idiotlabs.github.io' ? HOME : location.origin + location.pathname;
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('moyeo:' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('moyeo:' + k, JSON.stringify(v)); } catch { /* 시크릿 창 */ } },
};
let lang = store.get('lang') || (/^ko/i.test(navigator.language || '') ? 'ko' : 'en');
let t = STR[lang], env = null, session = null, timer = 0, redraw = () => {};
const blank = () => ({ names: ['', '', ''], note: '', spare: false });
const keepDraft = () => { try { sessionStorage.setItem('moyeo:draft', JSON.stringify(draft)); } catch { /* 저장 막힘 */ } };
let draft = blank();
try { draft = { ...draft, ...JSON.parse(sessionStorage.getItem('moyeo:draft')) }; } catch { /* 저장 막힘 */ }

// 몇 번 쓰였는지 횟수만 센다. 보내는 것은 아래 네 낱말 중 하나뿐이고 쪽지·이름·링크는 보내지 않는다.
// visit = 만들기 화면 · link = 받은 봉투 · made = 봉함 · opened = 끝까지 모여 엶. 시험 브라우저와 #nocount 를 연 브라우저는 뺀다.
function beacon(event) {
  if (base !== HOME || navigator.webdriver || store.get('nocount')) return;
  try { fetch('https://idiotlabs.kr/api/moyeo/' + event, { method: 'POST', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true }).catch(() => {}); } catch { /* 못 세도 그만 */ }
}
const tallied = new Set();
const once = (event, key) => { // 같은 탭에서 새로고침한 것은 다시 세지 않는다
  const k = 'moyeo:t:' + key;
  try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch { if (tallied.has(k)) return; tallied.add(k); }
  beacon(event);
};

const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter(x => x != null && x !== false));
  return el;
};
const button = (text, onclick, cls = '') => h('button', { type: 'button', className: cls, onclick }, text);
const picture = (order, opts) => h('div', { className: 'stage', html: envelopeSVG(env.names, order, { label: t.age(daysSince(env)), ...opts }) });

function show(view, ...kids) {
  clearInterval(timer);
  document.documentElement.lang = lang;
  document.title = t.title;
  app.dataset.view = view;
  app.replaceChildren(...kids.flat().filter(Boolean), footer(view));
  window.scrollTo(0, 0);
  app.querySelector('[data-first], h1')?.focus({ preventScroll: true });
}
const heading = text => h('h1', { tabIndex: -1 }, text);

function footer(view) {
  return h('footer', {},
    view !== 'make' && h('a', { href: '#', onclick: e => { e.preventDefault(); goMake(); } }, t.make),
    button(t.other, () => { lang = lang === 'ko' ? 'en' : 'ko'; t = STR[lang]; store.set('lang', lang); redraw(); }, 'plain'),
    h('a', { href: 'https://github.com/idiotlabs/moyeo', rel: 'noopener' }, t.src));
}

let toastTimer;
function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text; el.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 2600);
}

async function copy(text) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; }
  catch {
    const a = h('textarea', { value: text, className: 'offscreen' });
    document.body.append(a); a.select(); try { ok = document.execCommand('copy'); } catch { /* 막힘 */ } a.remove();
  }
  if (ok) return toast(t.copied);
  popup(h('p', {}, t.copyByHand), h('textarea', { className: 'byhand', readOnly: true, value: text, rows: 6, 'aria-label': t.copy }));
}
function popup(...kids) {
  const d = h('dialog', { onclose: () => d.remove() });
  d.append(...kids, button(t.close, () => d.close()));
  document.body.append(d); d.showModal();
  return d;
}
async function share(text) {
  const full = `${text}\n${linkOf(env)}`;
  if (navigator.share) { try { await navigator.share({ text: full }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  copy(full);
}
const linkOf = e => `${base}#e=${e.code}`;

// ---- 만들기 ----
function goMake() { history.pushState(null, '', location.pathname); env = null; session = null; draft = blank(); keepDraft(); make(); }

function make() {
  redraw = make;
  const error = h('p', { className: 'error', role: 'alert' });
  const left = h('span', { className: 'left' });
  const note = h('textarea', { id: 'note', rows: 3, placeholder: t.notePh, value: draft.note, oninput: () => { draft.note = note.value; keepDraft(); tally(); } });
  const max = LIMITS.note[lang], noteFits = () => fits(clean(draft.note), max, LIMITS.noteBytes);
  const tally = () => { left.textContent = `${length(draft.note)}/${max}`; left.classList.toggle('over', !noteFits()); };
  tally();
  const list = h('ul', { className: 'names' });
  const spare = h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: draft.spare, onchange: e => { draft.spare = e.target.checked; keepDraft(); } }), t.spare);
  const drawNames = focus => {
    spare.hidden = draft.names.length < 3; keepDraft();
    list.replaceChildren(...draft.names.map((n, i) => h('li', {},
      h('input', { value: n, placeholder: i ? t.friend : t.me, 'aria-label': i ? `${t.friend} ${i}` : t.me, autocomplete: 'off', enterKeyHint: 'next',
        oninput: e => { draft.names[i] = e.target.value; keepDraft(); },
        onkeydown: e => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); const next = list.querySelectorAll('input')[i + 1]; if (next) next.focus(); else if (draft.names.length < LIMITS.max) { draft.names.push(''); drawNames(i + 1); } } }),
      draft.names.length > LIMITS.min && i > 0 && h('button', { type: 'button', className: 'x', 'aria-label': t.remove(n), onclick: () => { draft.names.splice(i, 1); drawNames(); } }, '×'))),
      draft.names.length < LIMITS.max ? h('li', {}, button(t.add, () => { draft.names.push(''); drawNames(draft.names.length - 1); }, 'add')) : '');
    if (focus != null) list.querySelectorAll('input')[focus].focus();
  };
  drawNames();
  const seal = () => {
    const names = draft.names.map(clean).filter(Boolean), text = clean(draft.note);
    const long = draft.names.findIndex(n => !fits(clean(n), LIMITS.name, LIMITS.nameBytes));
    const [problem, at] = !text ? [t.needNote] : !noteFits() ? [t.longNote(max)] : !clean(draft.names[0]) ? [t.needMe, 0] : names.length < LIMITS.min ? [t.needNames, 1]
      : long >= 0 ? [t.longName(LIMITS.name), long] : new Set(names).size < names.length ? [t.dupNames, 0] : [''];
    error.textContent = problem;
    if (problem) return (at == null ? note : list.querySelectorAll('input')[at]).focus();
    env = unpack(pack({ names, note: text, spare: draft.spare && names.length > 2 }));
    history.pushState(null, '', '#e=' + env.code);
    store.set('made:' + env.id, 1); beacon('made'); draft = blank(); keepDraft();
    sealed(true);
  };
  show('make',
    h('div', { className: 'stage demo', html: envelopeSVG(lang === 'ko' ? ['민지', '준호', '서연', '도윤'] : ['Maya', 'Leo', 'Ines', 'Sam'], [0, 1, 3, 2], { label: '' }) }),
    heading(t.head), h('p', { className: 'lead' }, t.lead),
    h('form', { onsubmit: e => { e.preventDefault(); seal(); } },
      h('div', { className: 'slip' }, h('label', { htmlFor: 'note' }, t.noteLabel), note, left),
      h('fieldset', {}, h('legend', {}, t.namesLabel, h('small', {}, t.namesHint)), list, spare),
      error, h('button', { type: 'submit', className: 'main' }, t.seal)),
    h('section', { className: 'how' }, h('h2', {}, t.how), h('ol', {}, t.howList.map(x => h('li', {}, x))), h('p', {}, t.honest)));
}

// ---- 봉한 봉투 ----
function sealed(fresh) {
  redraw = () => sealed(fresh);
  load();
  if (session?.done) return show('sealed', picture(orderOf(session), {}), heading(t.ageOpened(daysSince(env, session.done))), h('p', { className: 'lead' }, env.names.join(', ')),
    h('div', { className: 'actions' }, button(t.reread, () => opened(false), 'main'), button(t.again, goMake)));
  const days = daysSince(env), mine = fresh || store.get('made:' + env.id);
  const invite = t.throwText(env.names);
  const nudge = days ? t.nudges[days % t.nudges.length](days, env.names) : t.nudge0;
  show('sealed', picture([], {}), heading(t.age(days)),
    h('p', { className: 'lead' }, t.waiting(env.names) + (env.spare ? ' ' + t.waitingSpare : '')),
    h('div', { className: 'actions' },
      mine && !days ? [button(t.throwIt, () => share(invite), 'main'), button(t.copy, () => copy(`${invite}\n${linkOf(env)}`)), button(t.here, begin)]
        : [button(t.here, begin, 'main'), button(t.nudge, () => share(nudge))]),
    h('section', { className: 'how' }, h('h2', {}, t.how), h('ol', {}, t.howList.map(x => h('li', {}, x)))));
}

// ---- 모이기 ----
const fresh = s => s && Date.now() - s.start < GATHER_TTL * 1000;
function load() { const s = store.get(env.id); session = s && (s.done || fresh(s)) ? s : null; }
const openable = () => isOpen(env, session.mask) || (session.skip && canSkipOne(env, session.mask));
function save() { store.set(env.id, session); }
const orderOf = s => s.order.filter(i => s.mask & (1 << i));

function begin() {
  load();
  session ||= { mask: 0, order: [], me: null, start: Date.now() };
  if (openable()) return ready();
  if (count(session.mask) <= 1) { session.start = Date.now(); save(); } // 집에서 미리 눌러 본 시각은 버린다
  session.me == null ? pick() : pass();
}

function join({ mask, start, opened: shown }) {
  load();
  session ||= { mask: 0, order: [], me: null, start };
  session.start = count(session.mask) <= 1 ? start : Math.min(session.start, start);
  if (shown) session.skip = true;
  session.mask |= mask;
  env.names.forEach((_, i) => { if (session.mask & (1 << i) && !session.order.includes(i)) session.order.push(i); });
  save();
  if (openable()) return ready();
  session.me == null ? pick() : pass();
}

function pick() {
  redraw = pick;
  show('pick', picture(orderOf(session)), heading(t.who), h('p', { className: 'lead' }, t.whoHint, session.mask ? ' ' + t.whoBack : ''),
    h('div', { className: 'picks' }, env.names.map((n, i) => {
      const here = session.mask & (1 << i);
      // 카카오톡에서 이름을 고른 사람도 카메라로 찍으면 기본 브라우저가 열려 기록이 없다. 이미 온 이름도 고르게 하되 사람 수는 늘리지 않는다.
      return h('button', { type: 'button', className: here ? 'here' : '', onclick: () => {
        session.me = i; session.back = !!here; if (!here) { session.mask |= 1 << i; session.order.push(i); } save();
        isOpen(env, session.mask) ? ready() : pass();
      } }, n, here ? h('small', {}, t.taken) : null);
    })),
    button(t.stop, () => sealed(false), 'plain'));
}

function qrBox(shown = false) {
  const c = h('canvas', { role: 'img', 'aria-label': 'QR' }), box = h('div', { className: 'qr' }, c);
  const draw = () => {
    const q = qrcode(0, 'L');
    q.addData(`${base}#p=`); q.addData(makePass(env, session.mask, shown ? Date.now() : session.start, shown), 'Alphanumeric'); q.make();
    // 점 하나를 화면 픽셀의 정수배로 그려야 촘촘한 QR 도 카메라가 읽는다. 둘레 4칸은 QR 규격의 여백.
    const n = q.getModuleCount(), dpr = window.devicePixelRatio || 1, room = box.clientWidth || Math.min(innerWidth, 460) - 40;
    const k = Math.max(1, Math.floor(room * dpr / (n + 8))), size = k * (n + 8);
    c.width = c.height = size; c.style.width = c.style.height = `${size / dpr}px`;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.fillStyle = '#000';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * k, (y + 4) * k, k, k);
  };
  requestAnimationFrame(draw);
  return [box, draw];
}

function pass() {
  redraw = pass;
  const missing = missingNames(), [box, draw] = qrBox();
  show('pass', heading(t.qrHead(missing.length)), h('p', { className: 'lead' }, t.qrHint), box,
    h('p', { className: 'iam' }, t.iam(env.names[session.me]), button(t.repick, () => {
      if (!session.back) { session.mask &= ~(1 << session.me); session.order = session.order.filter(i => i !== session.me); }
      session.me = null; save(); pick();
    }, 'plain')),
    h('p', {}, t.left(missing)), h('p', { className: 'quiet' }, `${t.qrDone} ${missing.length < env.names.length - 1 ? t.qrSplit : ''}`),
    h('div', { className: 'actions' },
      canSkipOne(env, session.mask) && button(t.skip(missing[0]), () => { session.skip = true; save(); ready(); }),
      button(t.stop, () => sealed(false), 'plain')));
  timer = setInterval(() => { if (!fresh(session)) return trouble('late'); draw(); }, 10000);
}

const missingNames = () => env.names.filter((_, i) => !(session.mask & (1 << i)));

function ready() {
  redraw = ready;
  const away = missingNames()[0];
  show('ready', picture(orderOf(session)), heading(away ? t.readyShort(away) : t.ready),
    h('div', { className: 'actions' }, button(t.open, () => { if (session.me != null) beacon('opened'); session.done = Date.now(); save(); opened(true); }, 'main'),
      away && session.me != null && button(t.stop, () => { session.skip = false; save(); pass(); }, 'plain')));
}

function opened(first) {
  redraw = () => opened(false);
  const days = daysSince(env, session.done), missing = missingNames();
  const dialog = h('dialog', { onclose: () => clearInterval(timer) });
  const others = () => {
    const [box, draw] = qrBox(true);
    dialog.replaceChildren(h('p', {}, t.othersHint), box, button(t.close, () => dialog.close(), 'main'));
    dialog.showModal(); clearInterval(timer); timer = setInterval(draw, 10000);
  };
  show(first ? 'opened first' : 'opened',
    h('div', { className: 'reveal' }, picture([], { part: 'back', label: '' }), h('p', { className: 'note', tabIndex: -1, 'data-first': first ? '' : null }, env.note), picture(orderOf(session), { part: 'front', label: '' })),
    heading(t.openedOn(days)), h('p', { className: 'lead' }, missing.length ? t.without(missing[0]) : env.names.join(', ')),
    h('div', { className: 'actions' }, button(t.keep, keepsake, 'main'), button(t.others, others), button(t.again, goMake)), dialog);
}

async function keepsake() {
  const c = h('canvas', { width: 1080, height: 1350 }), g = c.getContext('2d'), days = daysSince(env, session.done), head = missingNames().length ? t.cardHeadShort : t.cardHead;
  await document.fonts.load('90px Jua', head + env.names.join('') + t.title + t.cardDays(days) + '0123456789년월일');
  g.fillStyle = '#0c6b58'; g.fillRect(0, 0, 1080, 1350);
  const svg = envelopeSVG(env.names, orderOf(session)).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="920" height="690" ')
    .replace('<path class="env-front"', `<style>${CARD_CSS}</style><path class="env-front"`).replace(/<text[\s\S]*?<\/text>/g, '');
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
  g.drawImage(img, 80, 420);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#143d34';
  new DOMParser().parseFromString(envelopeSVG(env.names, []), 'image/svg+xml').querySelectorAll('text').forEach(x => {
    g.font = `${x.getAttribute('font-size') * 920 / 360}px Jua, sans-serif`; g.fillText(x.textContent, 80 + x.getAttribute('x') * 920 / 360, 424 + x.getAttribute('y') * 920 / 360);
  });
  g.fillStyle = '#fff'; g.font = `${lang === 'ko' ? 112 : 84}px Jua, sans-serif`; g.fillText(head, 540, 190);
  g.fillStyle = '#ffc53d'; g.font = '62px Jua, sans-serif'; g.fillText(t.cardDays(days), 540, 310);
  g.fillStyle = '#fff'; g.font = '40px Jua, sans-serif'; g.fillText(new Date(session.done).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en', { dateStyle: 'long' }), 540, 1190);
  g.globalAlpha = .75; g.font = '30px Jua, sans-serif'; g.fillText(`${t.title}  idiotlabs.github.io/moyeo`, 540, 1270);
  const blob = await new Promise(r => c.toBlob(r, 'image/png')), file = new File([blob], 'moyeo.png', { type: 'image/png' });
  const src = URL.createObjectURL(blob);
  const d = popup(h('img', { src, alt: t.keepAlt }), h('p', {}, t.keepHint), button(t.keepSave, async () => {
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    h('a', { href: src, download: 'moyeo.png' }).click();
  }, 'main'));
  d.addEventListener('close', () => URL.revokeObjectURL(src));
}
const CARD_CSS = '.env-front{fill:#ffc53d}.env-flap{fill:#f3b021;stroke:#c98512;stroke-width:1.5}.env-fold{fill:none;stroke:#d99a1c;stroke-width:2}.pin-main{fill:#e8402f}.rivet{fill:#ffd9c9}.pin circle{stroke:#143d34;stroke-width:1.5}.env-string{fill:none;stroke:#e8402f;stroke-width:4;stroke-linecap:round;stroke-linejoin:round}';

function trouble(kind) {
  redraw = () => trouble(kind);
  show('trouble', heading(t[kind]), h('p', { className: 'lead' }, t[kind + 'Hint']),
    env && h('div', { className: 'actions' }, button(t.toEnvelope, () => sealed(false), 'main')));
}

function route() {
  env = null; session = null;
  if (location.hash === '#nocount') { store.set('nocount', 1); history.replaceState(null, '', location.pathname); toast(t.nocount); return make(); }
  const m = location.hash.match(/^#([ep])=(.+)$/);
  if (!m) { if (location.hash.length > 1) return trouble('broken'); once('visit', 'home'); return make(); }
  const text = m[2].split(/[^\w.-]/)[0];
  if (m[1] === 'e') { env = unpack(text); if (!env) return trouble('broken'); if (!store.get('made:' + env.id)) once('link', env.id); return sealed(false); }
  const p = readPass(text); env = p.env || null;
  if (env) history.replaceState(null, '', '#e=' + env.code);
  p.error ? trouble(p.error) : join(p);
}
window.addEventListener('hashchange', route);
window.addEventListener('popstate', () => { if (!location.hash) route(); });
route();
