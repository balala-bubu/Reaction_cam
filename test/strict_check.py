"""用跟 Google Meet 類似的嚴格安全規則（Trusted Types、CSP）載入測試頁，確認擴充在 Meet 這種網站也能運作。
用法：python3 test/strict_check.py dist-test [假攝影機.y4m]
"""
import os, sys, time, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from strict_server import start
from playwright.sync_api import sync_playwright
ext = sys.argv[1]
srv = start(8125, os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', headless=True,
        args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}', '--headless=new', '--use-fake-ui-for-media-stream',
              '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + (sys.argv[2] if len(sys.argv) > 2 else '/tmp/rc/rock.y4m') + '', '--enable-unsafe-swiftshader'])
    pg = ctx.new_page(); logs = []
    pg.on('console', lambda m: logs.append(f'{m.type}: {m.text[:160]}'))
    pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {str(e)[:200]}'))
    pg.goto('http://localhost:8125/index.html')
    time.sleep(25)
    st = pg.evaluate("""() => { const a = window.__reactionCam; return { hooked: !!a, version: a && a.version, det: a && a.detector.status, stage: a && a.detector.stage,
      frames: a ? a.engine.pipelines.map(p => p.frames) : null, face: !!(a && a.engine.lastFrame && a.engine.lastFrame.face),
      panel: !!document.getElementById('reaction-cam-debug'), toggles: (() => { const h = document.getElementById('reaction-cam-debug'); return h && h.shadowRoot ? h.shadowRoot.querySelectorAll('input.on').length : -1; })(), mic: a && a.mixer ? { wrapped: a.mixer.wrapped, listen: a.mixer.listenClicks, raw: a.mixer.rawState } : null, test: window.testState && (window.testState.error || window.testState.ready) }; }""")
    print(st)
    print('\n'.join(l for l in logs if 'reaction-cam' in l or 'PAGEERROR' in l or 'Trusted' in l or 'Refused' in l)[:2000])
    ctx.close()
srv.shutdown()
