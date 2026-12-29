"""響指消失特效：逐格畫面測試（不受電腦速度影響）。
用法：python3 test/vanish_offline.py <輸出資料夾> [反應 id，預設 snap-vanish；也可以 teleport-vanish]
會存出各階段的截圖（PNG），並檢查：消失完人不見、隱形中人不見、回來後人回來。
"""
import base64, functools, http.server, json, os, sys, tempfile, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rc-vanish'
os.makedirs(OUT, exist_ok=True)
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=os.path.join(ROOT, 'test'))
class Q(H.func):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8126), functools.partial(Q, directory=os.path.join(ROOT, 'test')))
threading.Thread(target=srv.serve_forever, daemon=True).start()
ext = os.path.join(ROOT, 'dist-test')
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', headless=True,
        args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}', '--headless=new', '--enable-unsafe-swiftshader'])
    page = ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: print('  ', m.text, flush=True) if m.text.startswith('進度') else None)
    page.goto('http://localhost:8126/vanish_offline.html')
    page.wait_for_function('window.__reactionCam', timeout=20000)
    rid = sys.argv[2] if len(sys.argv) > 2 else 'snap-vanish'
    shots = {'id': rid, 'out': [100, 200, 300, 400, 500, 650, 900], 'in': [100, 250, 400, 550, 800]} if rid == 'teleport-vanish' \
        else {'id': rid, 'out': [150, 400, 700, 1000, 1300, 1550, 1750, 1950, 2150, 2350, 2550], 'in': [300, 700, 950, 1200, 1500, 1900, 2200]} if rid == 'aurora-gate' \
        else {'id': rid, 'out': [300, 700, 1100, 1500, 1900, 2400, 3200, 4300], 'in': [400, 900, 1400, 1900, 2400, 3300]}
    res = page.evaluate('(s) => runOffline(s)', shots)
    for k, v in res.pop('imgs').items():
        open(f'{OUT}/{k}.png', 'wb').write(base64.b64decode(v.split(',')[1]))
    print(json.dumps(res, ensure_ascii=False), errs)
    ctx.close()
