// 打包：node scripts/build.mjs        → dist/（在 Chrome 載入這個資料夾）
//      node scripts/build.mjs --test → dist-test/（多允許 http://localhost，給自動測試用）
//      node scripts/build.mjs --web  → dist-web/（試玩網站版，GitHub Pages 用；跟擴充同一份程式）
import { build } from 'esbuild';
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const test = process.argv.includes('--test');
const web = process.argv.includes('--web');
const out = web ? 'dist-web' : test ? 'dist-test' : 'dist';
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

cpSync('extension', out, { recursive: true });
// Ship only the articulated preview asset. The source rig stays in the repository.
rmSync(`${out}/models/armor-fit.glb`, { force: true });
// 出貨用壓縮版（貼圖轉 WebP、去重、頂點量化；畫面差異 <1/255），原檔 ArmorVisor.glb 留在 assets 當來源與測試用
cpSync('assets/armor/ArmorVisor-lite.glb', `${out}/models/ArmorVisor.glb`);
cpSync('node_modules/@mediapipe/tasks-vision/wasm', `${out}/wasm`, { recursive: true });
// 只留非 module 版的 wasm（FilesetResolver 預設用這個），省一半體積
for (const f of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) rmSync(`${out}/wasm/${f}`, { force: true });

// 從 manifest 的 key 算出擴充 ID（Chrome 的算法：公鑰 SHA-256 前 32 個十六進位字元，0-f 對應 a-p）
const manifest = JSON.parse(readFileSync('extension/manifest.json', 'utf8'));
const extId = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32)
  .replace(/[0-9a-f]/g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
const define = { __EXT_ID__: JSON.stringify(extId), __VERSION__: JSON.stringify(manifest.version), __WEB__: JSON.stringify(web) };
const common = { define, bundle: true, format: 'iife', target: 'chrome120', logLevel: 'warning', legalComments: 'none', minify: true, keepNames: true }; // 0.17.0 加了 Three.js（放煙火）→ 壓縮，page.js 才不會大三倍
if (web) {
  // 網站版：試鏡頁當首頁、設定頁、偵測器，前面都先載入假的 chrome API（src/web/chrome-shim.js）
  await build({ ...common, entryPoints: { 'chrome-shim': 'src/web/chrome-shim.js', popup: 'src/popup/popup.js', detector: 'src/detector/detector.js', preview: 'src/preview/preview.js' }, outdir: out });
  for (const f of ['manifest.json', 'popup.html']) rmSync(`${out}/${f}`, { force: true });
  for (const [from, to] of [['preview.html', 'index.html'], ['options.html', 'options.html'], ['detector.html', 'detector.html']]) {
    const html = readFileSync(`${out}/${from}`, 'utf8').replace('<script ', '<script src="chrome-shim.js"></script>\n<script ');
    if (from !== to) rmSync(`${out}/${from}`);
    writeFileSync(`${out}/${to}`, html);
  }
  writeFileSync(`${out}/.nojekyll`, '');
  // 0.16.1 素材清單：網站版只抓真的有的檔案（不然每次載入上千個 404，GitHub Pages 會擋）
  writeFileSync(`${out}/素材/清單.json`, JSON.stringify(readdirSync(`${out}/素材`).filter((f) => !f.endsWith('.txt') && f !== '清單.json')));
  console.log(`built → ${out}/`);
  process.exit(0);
}

await build({ ...common, entryPoints: { page: 'src/page/main.js', bridge: 'src/bridge/bridge.js', background: 'src/bridge/background.js', popup: 'src/popup/popup.js', detector: 'src/detector/detector.js', preview: 'src/preview/preview.js' }, outdir: out });

if (test) {
  const m = JSON.parse(readFileSync(`${out}/manifest.json`, 'utf8'));
  for (const cs of m.content_scripts) cs.matches.push('http://localhost/*');
  m.web_accessible_resources[0].matches.push('http://localhost/*');
  writeFileSync(`${out}/manifest.json`, JSON.stringify(m, null, 2));
}

// 順便更新能力目錄
execFileSync('node', ['scripts/catalog.mjs'], { stdio: 'inherit' });
console.log(`built → ${out}/`);
