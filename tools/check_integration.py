#!/usr/bin/env python3
"""stdlib diagnostics for dependencies, deployment secrets, sockets and compose syntax."""
from __future__ import annotations
import base64, os, shutil, socket, subprocess, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
OK=WARN=FAIL=0

def report(level,label,detail):
 global OK,WARN,FAIL
 if level=='ok': OK+=1; icon='🟢'
 elif level=='warn': WARN+=1; icon='🟡'
 else: FAIL+=1; icon='🔴'
 print(f'{icon} {label}: {detail}')

def parse_env(path):
 out={}
 try:
  for raw in path.read_text(encoding='utf8').splitlines():
   line=raw.strip()
   if line and not line.startswith('#') and '=' in line:
    k,v=line.split('=',1);out[k.strip()]=v.strip().strip('"').strip("'")
 except OSError: pass
 return out

def check_ws(port,path):
 key=base64.b64encode(os.urandom(16)).decode()
 req=(f'GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n').encode()
 try:
  with socket.create_connection(('127.0.0.1',port),timeout=2) as s:
   s.settimeout(2);s.sendall(req);line=s.recv(512).decode('latin1','replace').splitlines()[0]
  # Auth middleware may reject before upgrade. HTTP 403/401 proves live endpoint + gate.
  if ' 101 ' in line:return 'ok',line
  if ' 401 ' in line or ' 403 ' in line:return 'ok',f'{line} (auth gate active)'
  return 'warn',line
 except OSError as e:return 'warn',f'{type(e).__name__}: service unavailable'

def main():
 print('Integration checks · secrets are never printed')
 reqs=(('server/requirements.txt',('flask','flask-cors','pyjwt','argon2-cffi','fido2','websockets','paramiko')),('rollerguard-backend/requirements.txt',('fastapi','uvicorn','pyjwt','httpx','pydantic','paho-mqtt')))
 for file,packages in reqs:
  text=(ROOT/file).read_text(encoding='utf8').lower()
  for pkg in packages: report('ok' if pkg in text else 'error',f'{file}:{pkg}','declared' if pkg in text else 'missing')
 env=parse_env(ROOT/'deploy/.env')
 key=env.get('SECRET_KEY','');report('ok' if len(key)>=32 else 'error','SECRET_KEY','configured (value hidden)' if len(key)>=32 else 'missing or too short')
 pw=env.get('BOOTSTRAP_ADMIN_PASSWORD',''); report('ok' if len(pw)>=10 else 'warn','Admin bootstrap password','configured (value hidden)' if len(pw)>=10 else 'not configured / too short')
 for name,port,path in [('PTY',8765,'/ws/terminal'),('Discovery',8766,'/ws/discovery'),('Status',8767,'/ws/status')]:
  level,detail=check_ws(port,path);report(level,f'{name} WebSocket handshake',detail)
 if shutil.which('docker'):
  for f in ('docker-compose.yml','deploy/monitoring/docker-compose.monitoring.yml','rollerguard-backend/docker-compose.yml','rollerguard-backend/mqtt/docker-compose.yml'):
   if not (ROOT/f).is_file(): continue
   result=subprocess.run(['docker','compose','-f',str(ROOT/f),'config','-q'],cwd=ROOT,capture_output=True,text=True,check=False)
   report('ok' if result.returncode==0 else 'error',f'Compose {f}','valid' if result.returncode==0 else result.stderr.strip()[:300])
 else: report('warn','Docker Compose','Docker not installed; config validation skipped')
 print(f'\n{OK} OK · {WARN} warning(s) · {FAIL} error(s)')
 return int(FAIL>0)
if __name__=='__main__': raise SystemExit(main())
