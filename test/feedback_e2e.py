"""誤判回饋在真的擴充裡走一遍（Meet 那種嚴格安全規則的頁面＋試鏡頁）：python3 test/feedback_e2e.py <假攝影機.y4m> <截圖夾>
分數和偵測節奏是塞進去的（合成影片沒有真人動作，雲端機器偵測太慢會被當成動作中斷），其他都是真的：引擎、面板按鈕、bridge、chrome.storage、重新整理後還在。"""
import os, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from strict_server import start
from playwright.sync_api import sync_playwright
video, out = sys.argv[1], sys.argv[2]
ext = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'dist-test')
srv = start(8126, os.path.dirname(os.path.abspath(__file__)))
ID = 'shaka-cat'
E = 'Object.values(window.__reactionCamApps)[0]'
FAKE = f"() => {{ window.sc = 0; const e = {E}.engine; const d = {E}.detector; d.maybeSend = d.onResult = () => {{}}; setInterval(() => e.onDetection({{ hands: [], aspect: 1 }}, performance.now()), 50); for (const s of e.states) s.det.update = () => ({{ score: s.r.id === '{ID}' ? window.sc : 0, info: {{}} }}); }}"
THR = f"() => {E}.engine.cfg('{ID}').threshold"
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', headless=True, viewport={'width': 1280, 'height': 900},
        args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}', '--headless=new', '--no-proxy-server', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
              f'--use-file-for-fake-video-capture={video}', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader'])
    errs = []
    def watch(pg): pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('console', lambda m: errs.append(m.text[:200]) if 'Trusted' in m.text or '[reaction-cam]' in m.text else None)
    def ready(pg): pg.wait_for_function(f"() => {E}?.engine.history.frames.length > 5", timeout=90000)
    def act(pg, v, s=1.2): pg.evaluate(f'() => {{ window.sc = {v} }}'); time.sleep(s); pg.evaluate('() => { window.sc = 0 }'); time.sleep(1)
    pg = ctx.new_page(); watch(pg); pg.goto('http://localhost:8126/index.html'); ready(pg); pg.evaluate(FAKE)
    time.sleep(.5); act(pg, .7); pg.screenshot(path=f'{out}/1.png')
    top = pg.locator('#reaction-cam-debug .fb').first
    print('觸發', top.locator('.fbt').inner_text())
    top.get_by_role('button', name='誤觸').click(); time.sleep(.5); print('誤觸', pg.evaluate(THR), top.locator('.msg').inner_text()); assert pg.evaluate(THR) > .7
    pg.screenshot(path=f'{out}/2.png')
    pg.reload(); ready(pg); time.sleep(.5)
    print('重新整理後', pg.evaluate(THR), pg.evaluate(f"() => {E}.feedback.summary('{ID}')")); assert pg.evaluate(THR) > .7
    pg.evaluate(FAKE); time.sleep(9); act(pg, .5)
    top = pg.locator('#reaction-cam-debug .fb').first
    top.get_by_role('button', name='做了沒觸發').click(); time.sleep(.2); pg.screenshot(path=f'{out}/3.png')
    top.locator('.fbpick button').first.click(); time.sleep(.4); print('漏判', pg.evaluate(THR), top.locator('.msg').inner_text())
    top.get_by_role('button', name='撤銷').click(); time.sleep(.4); print('撤銷', pg.evaluate(THR), top.locator('.msg').inner_text())
    assert pg.evaluate(f"() => {E}.feedback.items['{ID}'].samples.length") == 1
    sw = (ctx.service_workers or [ctx.wait_for_event('serviceworker')])[0]; eid = sw.url.split('/')[2]
    pv = ctx.new_page(); watch(pv); pv.goto(f'chrome-extension://{eid}/preview.html'); time.sleep(2); pv.locator('#go').click(); ready(pv); pv.evaluate(FAKE)
    pv.locator('.card', has_text='手勢').first.click(); time.sleep(1.5); act(pv, .95)
    pv.locator('#detail .fb').get_by_role('button', name='正確').click(); time.sleep(.8); pv.locator('#detail .fb').scroll_into_view_if_needed(); pv.screenshot(path=f'{out}/4.png')
    print('試鏡頁', pv.evaluate(THR), pv.locator('#detail .fb .msg').inner_text(), '｜滑桿', pv.locator('#detail input[type=range]').first.input_value())
    pv.locator('#detail .fb').get_by_role('button', name='清除學習').click(); time.sleep(.8); print('清除', pv.evaluate(THR), 'Meet 分頁', pg.evaluate(THR), pg.evaluate(f"() => Object.keys({E}.feedback.items)"))
    assert pv.evaluate(THR) == .6 and pg.evaluate(THR) == .6
    print('錯誤', errs); ctx.close()
srv.shutdown()
