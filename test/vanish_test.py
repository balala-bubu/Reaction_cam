"""響指消失特效的畫面測試：合成影片當假攝影機，人像遮罩用顏色辨認，截圖每個階段。
用法：python3 test/vanish_test.py <假攝影機.y4m> <輸出資料夾>
"""
import functools, http.server, json, os, sys, tempfile, threading, time
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VIDEO, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=os.path.join(ROOT, 'test'))
class Q(H.func):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8124), functools.partial(Q, directory=os.path.join(ROOT, 'test')))
threading.Thread(target=srv.serve_forever, daemon=True).start()
ext = os.path.join(ROOT, 'dist-test')
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', headless=True,
        args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}', '--headless=new', '--use-fake-ui-for-media-stream',
              '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={VIDEO}', '--autoplay-policy=no-user-gesture-required',
              '--enable-unsafe-swiftshader'], viewport={'width': 640, 'height': 360})
    page = ctx.new_page()
    logs = []
    page.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
    page.on('pageerror', lambda e: logs.append(f'pageerror: {e}'))
    page.goto('http://localhost:8124/vanish.html')
    page.wait_for_function('window.testState && (testState.ready || testState.error) && window.__reactionCam', timeout=20000)
    page.mouse.click(5, 5)
    page.evaluate('window.useColorMask(3)')
    page.wait_for_function('window.__reactionCam.detector.status === "ready"', timeout=60000)
    # 計時：每一幀特效花多久
    page.evaluate("""() => { const e = window.__reactionCam.engine, r = e.render.bind(e); window.rt = []; e.render = (...a) => { const t = performance.now(); r(...a); window.rt.push(performance.now() - t); }; }""")
    time.sleep(5)  # 學背景
    st = lambda: page.evaluate("() => { const e = __reactionCam.engine; return { phase: e.vanishPhase(), known: e.scene.known, seg: __reactionCam.detector.segModel, realSeg: window.realSeg, errors: e.errors } }")
    print('學背景後', json.dumps(st(), ensure_ascii=False))
    page.screenshot(path=f'{OUT}/0-原本.png')
    page.evaluate("__reactionCam.engine.fire('snap-vanish')")
    t0 = time.time()
    for t in [0.6, 1.2, 1.8, 2.5, 3.3, 4.6]:
        time.sleep(max(0, t0 + t - time.time())); page.screenshot(path=f'{OUT}/1-消失-{t}s.png')
        print('  消失', t, page.evaluate("(() => { const a = __reactionCam.engine.active[0]; const S = a && a.state; return S ? { ph: a.phase, age: Math.round(performance.now() - a.start), dur: a.dur, frames: __reactionCam.engine.pipelines.map(p => p.frames + '/' + p.drawn + p.mode).join(), t: Math.round(S.lastT), drawn: S.drawn, person: S.isP && S.isP.reduce((x, y) => x + y, 0), spawned: S.spawned && S.spawned.reduce((x, y) => x + y, 0) } : null })()"))
    time.sleep(1.5); print('隱形', json.dumps(st(), ensure_ascii=False)); page.screenshot(path=f'{OUT}/2-隱形.png')
    time.sleep(1.5); page.screenshot(path=f'{OUT}/2-隱形-人移動後.png')
    page.evaluate("__reactionCam.engine.fire('snap-vanish')")
    t0 = time.time()
    for t in [0.6, 1.4, 2.0, 2.6, 3.4]:
        time.sleep(max(0, t0 + t - time.time())); page.screenshot(path=f'{OUT}/3-回來-{t}s.png')
    time.sleep(1.2); print('回來後', json.dumps(st(), ensure_ascii=False)); page.screenshot(path=f'{OUT}/4-回來後.png')
    rt = page.evaluate('window.rt')
    rt.sort()
    print(f'特效每幀 {len(rt)} 次：中位數 {rt[len(rt)//2]:.1f}ms，90% {rt[int(len(rt)*0.9)]:.1f}ms')
    print('\n'.join(l for l in logs if 'error' in l.lower() or 'warn' in l.lower())[:3000])
    ctx.close()
