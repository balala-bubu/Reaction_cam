"""把照片當假攝影機，看每個反應的分數與是否觸發。
用法：python3 test/e2e_images.py 名稱=影片.y4m ...
"""
import functools, http.server, json, os, sys, tempfile, threading, time
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8123), functools.partial(Q, directory=os.path.join(ROOT, 'test')))
threading.Thread(target=srv.serve_forever, daemon=True).start()
ext = os.path.join(ROOT, 'dist-test')
out = {}
with sync_playwright() as p:
    for arg in sys.argv[1:]:
        name, video = arg.split('=', 1)
        ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', headless=True,
            args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}', '--headless=new', '--use-fake-ui-for-media-stream',
                  '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={video}', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader'])
        page = ctx.new_page()
        page.goto('http://localhost:8123/index.html')
        t0 = time.time()
        # 等臉部與手部模型都載入完（手部在背景載入，慢機器要等比較久）
        while time.time() - t0 < 90 and not page.evaluate("() => !!(window.__reactionCam && __reactionCam.engine.lastFrame && __reactionCam.detector.stage === '完成')"):
            time.sleep(0.5)
        # 身體模型第一次被要求才載入：再等它好（最多 40 秒）
        t1 = time.time()
        while time.time() - t1 < 40 and page.evaluate("() => __reactionCam.engine.needsPose() && __reactionCam.detector.poseModel !== 'ok'"):
            time.sleep(0.5)
        time.sleep(1)
        best = {}
        for _ in range(25):
            for st in page.evaluate('() => __reactionCam.engine.states.map(s => [s.r.id, s.score, s.fired, s.info && s.info.text])'):
                b = best.setdefault(st[0], [0, 0, ''])
                if st[1] >= b[0]: b[0], b[2] = round(st[1], 2), st[3]
                b[1] = st[2]
            time.sleep(0.2)
        lf = page.evaluate('() => { const f = __reactionCam.engine.lastFrame; return { face: !!f.face, hands: (f.hands||[]).length, hp: (f.hands||[]).map(h => Array.from(h.pts).map(v => Math.round(v*1000)/1000)), pose: f.pose ? Array.from(f.pose.pts).map(v => Math.round(v*100)/100) : (__reactionCam.detector.poseModel || null) }; }')
        out[name] = {'seen': lf, 'reactions': best}
        ctx.close()
srv.shutdown()
for name, r in out.items():
    print(f"\n== {name}  臉 {r['seen']['face']}  手 {r['seen']['hands']}")
    if os.environ.get('RC_PTS'):
        for hp in r['seen'].get('hp', []): print('   手 pts', hp)
    ps = r['seen'].get('pose')
    if isinstance(ps, list):  # 身體關鍵點：肩 11/12、肘 13/14、腕 15/16（x, y, 可見度）
        print('   身體 ' + '  '.join(f"{i}:({ps[i*4]:.2f},{ps[i*4+1]:.2f},v{ps[i*4+3]:.2f})" for i in (7, 8, 11, 12, 13, 14, 15, 16)))
    elif ps: print(f'   身體模型：{ps}')
    for rid, (sc, fired, txt) in r['reactions'].items():
        print(f"   {'🔥' if fired else '  '} {rid:14s} 最高 {sc:5.2f}  觸發 {fired}  {txt or ''}")
