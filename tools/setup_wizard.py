#!/usr/bin/env python3
"""Local status and setup helper. Uses Python standard library only.

Never prints secret values and never overwrites an existing deployment secret.
"""
from __future__ import annotations
import argparse, json, os, secrets, shutil, socket, sqlite3, subprocess, sys, time, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / 'deploy/.env'
ENV_EXAMPLE = ROOT / 'deploy/.env.example'
ALERT_FILE = ROOT / 'deploy/monitoring/alertmanager/slack_webhook_url'
REQUIRED = ('package.json','server/app.py','server/common.py','server/init_admin.py','server/webauthn_service.py','tools/check_integration.py','rollerguard-backend/main.py','deploy/monitoring/prometheus/prometheus.yml')
PROBES = [('Auth API',5000,'http://127.0.0.1:5000/api/health'),('Terminal WS',8765,None),('Discovery WS',8766,None),('Status WS',8767,None),('RollerGuard API',8000,'http://127.0.0.1:8000/health'),('MQTT',1883,None),('Prometheus',9090,'http://127.0.0.1:9090/-/healthy'),('Grafana',3000,'http://127.0.0.1:3000/api/health'),('Loki',3100,'http://127.0.0.1:3100/ready'),('Alertmanager',9093,'http://127.0.0.1:9093/-/healthy'),('Frontend',4173,'http://127.0.0.1:4173/')]

def env_read(path=ENV):
    out={}
    try:
        for line in path.read_text(encoding='utf8').splitlines():
            line=line.strip()
            if line and not line.startswith('#') and '=' in line:
                k,v=line.split('=',1); out[k.strip()]=v.strip().strip('"').strip("'")
    except OSError: pass
    return out

def add(checks, area, name, level, detail, hint=''):
    checks.append({'area':area,'name':name,'level':level,'detail':detail,'hint':hint})

def run_checks(fix=False):
    checks=[]
    for rel in REQUIRED: add(checks,'Files',rel,'ok' if (ROOT/rel).is_file() else 'error','present' if (ROOT/rel).is_file() else 'missing')
    add(checks,'Tools','Python','ok' if sys.version_info >= (3,10) else 'error',sys.version.split()[0],'Python 3.10 or later required')
    for exe in ('node','npm','docker','java'):
        add(checks,'Tools',exe,'ok' if shutil.which(exe) else 'warn','available' if shutil.which(exe) else 'not installed (optional for selected workflows)')
    if not ENV.exists() and fix:
        values=env_read(ENV_EXAMPLE); values['SECRET_KEY']=secrets.token_hex(32); values.setdefault('WEBAUTHN_MODE','fido2'); values.setdefault('ALLOW_DEV_MODE','0')
        ENV.parent.mkdir(parents=True,exist_ok=True); ENV.write_text('# generated locally; do not commit secrets\n'+'\n'.join(f'{k}={v}' for k,v in values.items())+'\n',encoding='utf8')
        try: ENV.chmod(0o600)
        except OSError: pass
    vals=env_read()
    secret=vals.get('SECRET_KEY','')
    add(checks,'Security','SECRET_KEY','ok' if len(secret)>=32 else 'error','set (value hidden)' if len(secret)>=32 else 'missing/too short','Run setup wizard; do not paste secrets into support reports')
    mode=vals.get('WEBAUTHN_MODE','fido2'); dev=vals.get('ALLOW_DEV_MODE','0')=='1'
    add(checks,'Security','FIDO2 mode','ok' if mode=='fido2' and not dev else 'warn' if mode=='disabled-dev' and dev else 'error',mode+(' / dev explicitly enabled' if dev else ''),'Production should use fido2 and ALLOW_DEV_MODE=0')
    if fix and not ALERT_FILE.exists():
        ALERT_FILE.parent.mkdir(parents=True,exist_ok=True); ALERT_FILE.write_text('',encoding='utf8')
        try: ALERT_FILE.chmod(0o600)
        except OSError: pass
    add(checks,'Monitoring','Alertmanager secret file','ok' if ALERT_FILE.exists() else 'warn','present (content hidden)' if ALERT_FILE.exists() else 'missing; monitoring compose may fail')
    for name,port,url in PROBES:
        try:
            with socket.create_connection(('127.0.0.1',port),timeout=.5): opened=True
        except OSError: opened=False
        if not opened: add(checks,'Services',name,'warn',f'not listening on {port}'); continue
        level='ok'; detail=f'port {port} open'
        if url:
            try:
                with urllib.request.urlopen(url,timeout=2) as r: detail+=f'; HTTP {r.status}'
            except urllib.error.HTTPError as e: level='warn' if e.code<500 else 'error'; detail+=f'; HTTP {e.code}'
            except Exception as e: level='error'; detail+=f'; probe failed ({type(e).__name__})'
        add(checks,'Services',name,level,detail)
    db=ROOT/'data.db'
    if db.exists():
        try:
            with sqlite3.connect(f'file:{db}?mode=ro',uri=True,timeout=2) as c:
                names={x[0] for x in c.execute("select name from sqlite_master where type='table'")}
            add(checks,'Database','Platform SQLite','ok' if {'users','devices','audit'}<=names else 'warn',f'{len(names)} tables; secret contents omitted')
        except sqlite3.Error as e: add(checks,'Database','Platform SQLite','error',str(e))
    else: add(checks,'Database','Platform SQLite','warn','not initialized yet')
    return checks

def show(checks):
    icons={'ok':'🟢','warn':'🟡','error':'🔴'}
    for c in checks: print(f"{icons[c['level']]} {c['area']} · {c['name']}: {c['detail']}" + (f" — {c['hint']}" if c.get('hint') else ''))
    counts={k:sum(c['level']==k for c in checks) for k in ('ok','warn','error')}
    print(f"\nSummary: {counts['ok']} OK · {counts['warn']} warning(s) · {counts['error']} error(s)")

def doctor(fix=False):
    checks=run_checks(fix); show(checks); return int(any(c['level']=='error' for c in checks))

def wizard():
    print('DinGelSchwinG setup · existing secrets are never displayed or overwritten.')
    if not ENV.exists():
        if input('Create deploy/.env with a random SECRET_KEY? [Y/n] ').strip().lower() not in ('n','no'):
            run_checks(True); print('Created a local env template. Configure domain, admin credentials and FIDO2 RP settings before starting production.')
    print('Create/update an administrator with: python server/init_admin.py --email you@example.org --role L5')
    print('Review deploy/.env.example, then use docker compose --env-file deploy/.env up -d --build')
    return doctor(False)

def e2e():
    commands=[([sys.executable,'tests/suite.py'],ROOT),([sys.executable,'tests/stress.py'],ROOT),([sys.executable,'tests/chain.py'],ROOT),([sys.executable,'-m','unittest','discover','-s','desktop/tests','-v'],ROOT)]
    failed=False
    for cmd,cwd in commands:
        print('\n▶',' '.join(cmd),flush=True)
        failed |= subprocess.run(cmd,cwd=cwd,check=False).returncode != 0
    npm=shutil.which('npm')
    if npm:
        for script in ('lint','type-check','test','build'):
            print('\n▶ npm run '+script,flush=True)
            failed |= subprocess.run([npm,'run',script],cwd=ROOT,check=False).returncode != 0
    return int(failed)

def main():
    p=argparse.ArgumentParser(description=__doc__); p.add_argument('--wizard',action='store_true'); p.add_argument('--status',action='store_true'); p.add_argument('--doctor',action='store_true'); p.add_argument('--fix',action='store_true'); p.add_argument('--check-e2e',action='store_true'); p.add_argument('--report',action='store_true'); a=p.parse_args()
    if a.wizard: return wizard()
    if a.check_e2e: return e2e()
    if a.status or a.doctor or a.report or a.fix:
        results=run_checks(a.fix); show(results)
        if a.report:
            dest=ROOT/'.logs'; dest.mkdir(exist_ok=True); name=time.strftime('setup-report-%Y%m%d-%H%M%S')
            (dest/f'{name}.json').write_text(json.dumps(results,indent=2,ensure_ascii=False),encoding='utf8')
            (dest/f'{name}.md').write_text('# Setup report\n\n'+'\n'.join(f"- {c['level'].upper()} {c['area']}/{c['name']}: {c['detail']}" for c in results)+'\n',encoding='utf8')
            print(f'Report saved under .logs/{name}.* (secret values excluded)')
        return int(any(c['level']=='error' for c in results))
    return wizard()
if __name__=='__main__': raise SystemExit(main())
