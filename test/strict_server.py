"""本機測試伺服器，加上跟 Google Meet 類似的嚴格安全標頭（Trusted Types、CSP），用來重現 Meet 才有的問題。"""
import functools, http.server, os, sys, threading
CSP = "require-trusted-types-for 'script'; trusted-types meet-policy; script-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'"
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Content-Security-Policy', CSP)
        super().end_headers()
    def log_message(self, *a): pass
def start(port, directory):
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(H, directory=directory))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv
