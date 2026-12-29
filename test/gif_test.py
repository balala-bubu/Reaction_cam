# GIF 動圖：在真的 Chromium 裡載入擴充，從設定頁上傳 → 試鏡頁引擎播放，看畫面顏色有沒有照時間換。
# 用法：python3 test/gif_test.py dist-test
import io, os, sys, tempfile
from PIL import Image
from playwright.sync_api import sync_playwright
ext = os.path.abspath(sys.argv[1]); tmp = tempfile.mkdtemp()
cols = [(255, 0, 0), (0, 255, 0), (0, 0, 255)]
ims = [Image.new('RGB', (160, 90), c) for c in cols]
gif, webp, png, big = (os.path.join(tmp, n) for n in ('a.gif', 'a.webp', 'a.png', 'big.gif'))
ims[0].save(gif, save_all=True, append_images=ims[1:], duration=300, loop=0)
ims[0].save(webp, save_all=True, append_images=ims[1:], duration=300, loop=0, lossless=True)
ims[0].save(png)
open(big, 'wb').write(open(gif, 'rb').read() + b'\0' * 5_100_000)
PLAY = '''async () => {
  const e = Object.values(__reactionCamApps)[0].engine, id = 'rock-eyebrow';
  const c = new OffscreenCanvas(320, 180), g = c.getContext('2d', { willReadFrequently: true });
  const run = async (ms) => { e.active = []; e.fire(id); const out = [], t0 = performance.now();
    while (performance.now() - t0 < ms) { e.render(g, 320, 180, performance.now());
      const p = g.getImageData(160, 90, 1, 1).data, k = 'RGB'[[p[0], p[1], p[2]].indexOf(Math.max(p[0], p[1], p[2]))];
      if (out.at(-1) !== k) out.push(k); await new Promise((r) => setTimeout(r, 15)); }
    return out.join(''); };
  const a = e.assets[id].image;
  return { type: a?.constructor.name, frames: a?.count, first: await run(1500), again: await run(500), errors: e.errors.filter((x) => x.includes('特效')) };
}'''
ok = True
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(os.path.join(tmp, 'u'), headless=False, args=['--headless=new', '--no-proxy-server', '--no-sandbox',
        f'--disable-extensions-except={ext}', f'--load-extension={ext}', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
    base = 'chrome-extension://' + sw.url.split('/')[2]
    for name, f, want in (('gif', gif, True), ('webp', webp, True), ('png', png, False)):
        o = ctx.new_page(); o.goto(base + '/options.html'); o.wait_for_timeout(1500)
        o.locator('.card', has=o.locator('h3', has_text='強森')).locator('input[type=file][multiple]').first.set_input_files(f); o.wait_for_timeout(1200); o.close()
        pg = ctx.new_page(); pg.goto(base + '/preview.html'); pg.wait_for_timeout(4000)
        r = pg.evaluate(PLAY); pg.close()
        good = not r['errors'] and ((r['frames'] == 3 and r['first'].startswith('RGBR') and r['again'].startswith('RG')) if want else (r['first'] == 'R'))
        ok &= good; print(name, '通過' if good else '失敗', r)
    o = ctx.new_page(); msgs = []; o.on('dialog', lambda d: (msgs.append(d.message), d.accept()))
    o.goto(base + '/options.html'); o.wait_for_timeout(1500)
    o.locator('.card', has=o.locator('h3', has_text='強森')).locator('input[type=file][multiple]').first.set_input_files(big); o.wait_for_timeout(1200)
    good = msgs == ['會動的圖片請小於 5MB']; ok &= good; print('太大', '通過' if good else '失敗', msgs)
    ctx.close()
sys.exit(0 if ok else 1)
