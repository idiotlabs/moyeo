// 미리보기 그림과 홈 화면 아이콘. NODE_PATH=<playwright-core> node tools/images.cjs (먼저 build)
const { chromium } = require('playwright-core'), path = require('path'), fs = require('fs'), root = path.join(__dirname, '..');
(async () => {
  const { envelopeSVG } = await import('../src/envelope.js'), b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  const file = path.join(root, 'dist/_og.html');
  fs.writeFileSync(file, `<!doctype html><meta charset=utf-8><link rel=stylesheet href=style.css><style>body{width:1200px;height:630px;display:flex;align-items:center;gap:56px;padding:0 64px}h1{font-size:88px;margin:0 0 20px}p{font:32px/1.45 Jua}.env{width:600px;flex:none}</style>${envelopeSVG(['민지', '준호', '서연', '도윤'], [0, 1, 3])}<div><h1>다 모여야<br>열리는<br>봉투</h1><p>단톡방에 던지세요</p></div>`);
  await p.goto('file://' + file); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400); await p.screenshot({ path: path.join(root, 'src/og.png') }); fs.unlinkSync(file);
  await p.setViewportSize({ width: 180, height: 180 }); await p.setContent(`<style>body{margin:0}svg{display:block;width:180px;height:180px}</style>${fs.readFileSync(path.join(root, 'src/icon.svg'), 'utf8').replace('rx="14"', '')}`); await p.screenshot({ path: path.join(root, 'src/icon-180.png') });
  await b.close();
})();
