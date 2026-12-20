"""Dev server for DeskPocket: static files with caching off, so edited JS modules load on reload.
Usage: python3 scripts/serve.py [port]   (default 5180, localhost only)"""
import http.server, os, sys

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
port = int(sys.argv[1]) if len(sys.argv) > 1 else 5180
print(f'DeskPocket: http://localhost:{port}')
http.server.ThreadingHTTPServer(('127.0.0.1', port), NoCache).serve_forever()
