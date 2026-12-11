// 產生 CATALOG.md：列出目前所有觸發器、效果、反應。Claude 接新需求時先讀這一頁。
import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';

const res = await build({
  stdin: {
    contents: `
      import d from './src/detectors/index.js';
      import e from './src/effects/index.js';
      import r from './src/reactions/index.js';
      import { builtinSounds } from './src/effects/sounds.js';
      export default { d, e, r, s: Object.keys(builtinSounds) };`,
    resolveDir: '.', loader: 'js',
  },
  bundle: true, format: 'esm', write: false, platform: 'node',
});
const mod = await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
const { d, e, r, s } = mod.default;

const params = (p) => (p ? Object.entries(p).map(([k, v]) => `\`${k}\`：${v}`).join('；') : '—');
let md = `# 能力目錄（自動生成，勿手改：node scripts/catalog.mjs）\n\n`;
md += `## 觸發器 detectors/\n\n| name | 需要 | 說明 | 參數 |\n| --- | --- | --- | --- |\n`;
for (const x of d) md += `| ${x.name} | ${x.needs} | ${x.description} | ${params(x.params)} |\n`;
md += `\n## 效果 effects/\n\n| name | 說明 | 參數 |\n| --- | --- | --- |\n`;
for (const x of e) md += `| ${x.name} | ${x.description} | ${params(x.params)} |\n`;
md += `\n內建合成音效（fallbackSound）：${s.join('、')}\n`;
md += `\n## 反應 reactions/\n\n| id | 名稱 | 觸發器 | 效果 | 設定項 |\n| --- | --- | --- | --- | --- |\n`;
for (const x of r) md += `| ${x.id} | ${x.name} | ${(x.trigger.all || [x.trigger]).map((t) => t.detector).join(' ＋ ')}（維持 ${x.trigger.holdMs}ms，冷卻 ${x.trigger.cooldownMs}ms） | ${x.effect.type} | ${(x.settings || []).map((f) => `${f.key}(${f.type})`).join('、')} |\n`;
writeFileSync('CATALOG.md', md);
