"""自動測試：用假攝影機（一段影片）在本機測試頁載入擴充，確認偵測、觸發、畫面與音軌。
用法：python3 test/run_test.py <假攝影機.y4m> [輸出資料夾]
"""
import functools, http.server, json, os, sys, tempfile, threading, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VIDEO = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/rc'
os.makedirs(OUT, exist_ok=True)

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=os.path.join(ROOT, 'test'))
class Quiet(handler.func):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8123), functools.partial(Quiet, directory=os.path.join(ROOT, 'test')))
threading.Thread(target=srv.serve_forever, daemon=True).start()

ext = os.path.join(ROOT, 'dist-test')
report = {}
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(
        tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', headless=True,
        args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}', '--headless=new',
              '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
              f'--use-file-for-fake-video-capture={VIDEO}', '--autoplay-policy=no-user-gesture-required',
              '--enable-unsafe-swiftshader'],
        viewport={'width': 900, 'height': 600})
    for _ in range(100):
        if ctx.service_workers: break
        time.sleep(0.1)
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker', timeout=10000)
    report['extension_id'] = sw.url.split('/')[2]
    if os.environ.get('RC_SETTINGS'):
        sw.evaluate("async s => { let r; for (let i = 0; i < 50; i++) { r = await chrome.storage.local.get('rcSettings'); if (r.rcSettings) break; await new Promise(z => setTimeout(z, 100)); } { const v = r.rcSettings; Object.assign(v, s.global||{}); for (const [k,o] of Object.entries(s.reactions||{})) Object.assign(v.reactions[k], o); return chrome.storage.local.set({rcSettings: v}); } }", json.loads(open(os.environ['RC_SETTINGS']).read()))
    page = ctx.new_page()
    logs = []
    page.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
    page.goto('http://localhost:8123/index.html')
    page.wait_for_function('window.testState && (testState.ready || testState.error)', timeout=15000)
    page.mouse.click(10, 10)  # 模擬使用者點一下（讓 AudioContext 啟動）
    t0 = time.time()
    while time.time() - t0 < 40:
        st = page.evaluate('__reactionCam.detector.status')
        if st in ('ready', 'error'): break
        time.sleep(0.5)
    report['detector_load_s'] = round(time.time() - t0, 1)
    # 等偵測真的開始回傳結果（第一次推論比較慢）
    if not os.environ.get('RC_NOFACE'):
        page.wait_for_function('__reactionCam.engine.lastFrame !== null', timeout=30000)
    time.sleep(3)
    report['state'] = page.evaluate('''() => { const a = __reactionCam, st = a.engine.states[0];
      return { test: { ...testState, audioLevels: undefined }, detector: a.detector.status, error: a.detector.error, fps: a.detector.fps,
               face: !!(a.engine.lastFrame && a.engine.lastFrame.face), score: st.score, info: st.info, fired: st.fired,
               pipelines: a.engine.pipelines, audio: a.mixer.state, wrapped: a.mixer.wrapped }; }''')
    # 記錄臉部關鍵點給後續製作「挑眉」測試影片用
    report['landmarks'] = page.evaluate('''() => { const f = __reactionCam.engine.lastFrame && __reactionCam.engine.lastFrame.face; if (!f) return null;
      const ids = [70,63,105,66,107,300,293,334,296,336,159,386,33,263,10,152]; const o = {}; for (const i of ids) o[i] = [f.pts[i*3], f.pts[i*3+1]]; return o; }''')
    if os.environ.get('RC_WATCH'):  # 觀察一段時間內的分數與自動觸發
        series = []
        for _ in range(int(os.environ['RC_WATCH'])):
            series.append(page.evaluate('(() => { const s = __reactionCam.engine.states[0], i = s.info || {}; return [+s.score.toFixed(2), s.fired, +(i.geo||0).toFixed(2), +(i.blend||0).toFixed(2)]; })()'))
            time.sleep(0.2)
        report['watch'] = series
    page.screenshot(path=f'{OUT}/before.png')
    b0 = page.evaluate('grab()')
    lv0 = page.evaluate('testState.audioLevels.slice(-20)')
    page.evaluate("__reactionCam.engine.fire('rock-eyebrow')")
    shots = []
    for i, ms in enumerate([60, 180, 400, 900]):
        time.sleep((ms - (0 if i == 0 else [60, 180, 400, 900][i - 1])) / 1000)
        page.screenshot(path=f'{OUT}/fire_{ms}ms.png')
        shots.append(page.evaluate('grab()'))
    time.sleep(0.6)
    lv1 = page.evaluate('testState.audioLevels.slice(-40)')
    time.sleep(2.5)
    report['brightness'] = {'before': round(b0, 1), 'during': [round(x, 1) for x in shots], 'after': round(page.evaluate('grab()'), 1)}
    report['audio_lowpass_peak'] = {'before_max': max(lv0 or [0]), 'during_max': max(lv1 or [0])}
    report['drawn_frames'] = page.evaluate('__reactionCam.engine.pipelines.map(p => p.drawn)')
    report['console'] = [l for l in logs if 'reaction-cam' in l or 'error' in l.lower()][:20]
    ctx.close()
srv.shutdown()
print(json.dumps(report, ensure_ascii=False, indent=1))
