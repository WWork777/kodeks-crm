# -*- coding: utf-8 -*-
import sys, io, paramiko
def p(s): sys.stdout.buffer.write((str(s)+"\n").encode("utf-8","replace"))
HOST="147.45.215.108"; USER="root"; PWD="r8gxef5H2uWM@w"
BASE_L=r"C:\Users\parsi\Desktop\projects\kodeks-crm-main"; BASE_R="/root/kodeks-crm"
FILES=[r"src\routes\__root.tsx", r"src\components\UpdateNotifier.tsx"]
c=paramiko.SSHClient(); c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, username=USER, password=PWD, timeout=30, banner_timeout=40, auth_timeout=40)
sftp=c.open_sftp()
for f in FILES:
    sftp.put(BASE_L+"\\"+f, BASE_R+"/"+f.replace("\\","/")); p("uploaded: "+f)

# --- патчим server-start.mjs (идемпотентно) ---
rp=BASE_R+"/server-start.mjs"
with sftp.open(rp,"r") as fh: src=fh.read().decode("utf-8")
if "__version" not in src:
    src=src.replace(
        "const CLIENT_DIR = join(__dirname, 'dist', 'client');",
        "const CLIENT_DIR = join(__dirname, 'dist', 'client');\nconst BOOT_ID = Date.now().toString();"
    )
    src=src.replace(
        "  if (tryStatic(url.pathname, res)) return;",
        ("  if (url.pathname === '/__version') {\n"
         "    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });\n"
         "    res.end(JSON.stringify({ v: BOOT_ID }));\n"
         "    return;\n"
         "  }\n\n"
         "  if (tryStatic(url.pathname, res)) return;")
    )
    with sftp.open(rp,"w") as fh: fh.write(src)
    p("server-start.mjs PATCHED")
else:
    p("server-start.mjs already has /__version")
sftp.close()

def run(cmd):
    p("\n$ "+cmd); _,o,e=c.exec_command(cmd, timeout=900); rc=o.channel.recv_exit_status()
    p(o.read().decode("utf-8","replace")[-2500:]); err=e.read().decode("utf-8","replace")
    if err.strip(): p("STDERR:\n"+err[-1200:])
    return rc
rc=run("cd /root/kodeks-crm && npm run build")
if rc!=0: p("BUILD FAILED"); c.close(); sys.exit(1)
run("cd /root/kodeks-crm && pm2 restart kodeks-crm --update-env")
run("sleep 2; curl -s -m 5 http://localhost:3007/__version; echo")
c.close(); p("\nDONE")
