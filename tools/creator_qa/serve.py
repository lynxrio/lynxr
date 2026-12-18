"""Serve actual PR files with an in-memory local Supabase configuration.

No production config files are edited. No mock success responses, providers or
preview modes. Browser networking is restricted to this server and local Auth.
"""
import argparse
import json
import mimetypes
import re
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[2]
LOCAL = 'http://127.0.0.1:54421'
PRODUCTION = 'https://esakjfogplfszievvabi.supabase.co'
PUBLIC_SUFFIXES = {'.html','.css','.js','.svg','.png','.ico','.webp','.woff2','.ttf','.webmanifest'}
PRIVATE = {'tools','docs','supabase','pipeline','mobile','research','.git','.claude'}

def local_status(backend):
    r=subprocess.run(['npm','exec','--yes','--package','supabase@3.4.0','--','supabase','status','--output','json','--workdir',str(backend)],capture_output=True,text=True,check=True)
    status=json.loads(r.stdout)
    if status.get('API_URL') != LOCAL:
        raise ValueError('Only the approved isolated localhost stack is allowed')
    return status

def rendered_bytes(path, public_key):
    data=path.read_bytes()
    if path.suffix in {'.js','.html','.css','.webmanifest'}:
        text=data.decode().replace(PRODUCTION,LOCAL)
        if path.name == 'campaign-ui.js':
            text=text.replace('const CAMPAIGN_LOCAL_TEST = false;', 'const CAMPAIGN_LOCAL_TEST = true;')
        if path.name in {'home.js','creator.js','app.js'}:
            text,n=re.subn(r'const SB_KEY = "[^"]+";',lambda _: 'const SB_KEY = '+json.dumps(public_key)+';',text)
            if n != 1:raise ValueError('Public configuration contract changed')
        data=text.encode()
    return data

def server(backend, port=8824):
    public_key=local_status(backend)['PUBLISHABLE_KEY']
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*_args):pass
        def do_GET(self):
            if self.headers.get('Host') != f'127.0.0.1:{self.server.server_port}':
                self.send_error(403);return
            rel=unquote(urlsplit(self.path).path).lstrip('/')
            if not rel or rel.endswith('/'):rel+='index.html'
            path=(ROOT/rel).resolve()
            if not path.is_relative_to(ROOT) or any(p in PRIVATE or p.startswith('.') for p in Path(rel).parts) or path.suffix not in PUBLIC_SUFFIXES or not path.is_file():
                self.send_error(404);return
            data=rendered_bytes(path,public_key)
            self.send_response(200)
            self.send_header('Content-Type',mimetypes.guess_type(path.name)[0] or 'application/octet-stream')
            self.send_header('Content-Length',str(len(data)))
            self.send_header('Cache-Control','no-store')
            self.send_header('Content-Security-Policy',f"default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self' {LOCAL}; img-src 'self' data: blob: {LOCAL}; media-src 'self' blob: {LOCAL}; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'")
            self.send_header('Referrer-Policy','no-referrer')
            self.end_headers();self.wfile.write(data)
    return ThreadingHTTPServer(('127.0.0.1',port),Handler)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--mobile-backend',type=Path,required=True);p.add_argument('--port',type=int,default=8824);a=p.parse_args()
    s=server(a.mobile_backend,a.port)
    print(f'Isolated actual web application: http://127.0.0.1:{s.server_port}; production requests prohibited',flush=True)
    s.serve_forever()
