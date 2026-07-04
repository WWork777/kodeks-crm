# -*- coding: utf-8 -*-
import time, sys, paramiko

HOST = "147.45.215.108"
USER = "root"
PWD  = "r8gxef5H2uWM@w"
BASE_L = r"C:\Users\parsi\Desktop\projects\kodeks-crm-main"
BASE_R = "/root/kodeks-crm"
FILES = [
    r"src\components\EventDetailDialog.tsx",
    r"src\components\EventsCalendar.tsx",
    r"src\components\CreateRecordDialog.tsx",
    r"src\routes\_app\calendar.tsx",
]

def connect(retries=8):
    for i in range(retries):
        try:
            c = paramiko.SSHClient()
            c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
            c.connect(HOST, username=USER, password=PWD, timeout=20, banner_timeout=30, auth_timeout=30)
            return c
        except Exception as ex:
            print(f"[connect retry {i+1}] {ex!r}")
            time.sleep(4)
    raise SystemExit("connect failed")

def run(c, cmd):
    print(f"\n$ {cmd}")
    stdin, stdout, stderr = c.exec_command(cmd, timeout=600)
    rc = stdout.channel.recv_exit_status()
    out = stdout.read().decode("utf-8", "replace")
    err = stderr.read().decode("utf-8", "replace")
    safe = lambda s: s.encode("ascii", "replace").decode("ascii")
    print(safe(out[-4000:]))
    if err.strip():
        print("STDERR:", safe(err[-2000:]))
    return rc

c = connect()
sftp = c.open_sftp()
for f in FILES:
    lp = BASE_L + "\\" + f
    rp = BASE_R + "/" + f.replace("\\", "/")
    sftp.put(lp, rp)
    print("uploaded:", rp)
sftp.close()

rc = run(c, "cd /root/kodeks-crm && npm run build")
if rc != 0:
    print("BUILD FAILED rc=", rc); c.close(); sys.exit(1)
run(c, "cd /root/kodeks-crm && pm2 restart kodeks-crm")
run(c, "pm2 status kodeks-crm")
c.close()
print("\nDONE")
