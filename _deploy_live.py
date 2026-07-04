# -*- coding: utf-8 -*-
import sys, paramiko
def p(s): sys.stdout.buffer.write((str(s)+"\n").encode("utf-8","replace"))
HOST="147.45.215.108"; USER="root"; PWD="r8gxef5H2uWM@w"
BASE_L=r"C:\Users\parsi\Desktop\projects\kodeks-crm-main"; BASE_R="/root/kodeks-crm"
FILES=[
    r"src\components\messenger\MessengerLayout.tsx",
]
c=paramiko.SSHClient(); c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, username=USER, password=PWD, timeout=30, banner_timeout=40, auth_timeout=40)
sftp=c.open_sftp()
for f in FILES:
    sftp.put(BASE_L+"\\"+f, BASE_R+"/"+f.replace("\\","/")); p("uploaded: "+f)
sftp.close()
def run(cmd):
    p("\n$ "+cmd); _,o,e=c.exec_command(cmd, timeout=900); rc=o.channel.recv_exit_status()
    p(o.read().decode("utf-8","replace")[-3000:]); err=e.read().decode("utf-8","replace")
    if err.strip(): p("STDERR:\n"+err[-1500:])
    return rc
run("getent hosts kodeks-crm.ru")
rc=run("cd /root/kodeks-crm && npm run build")
if rc!=0: p("BUILD FAILED rc="+str(rc)); c.close(); sys.exit(1)
run("cd /root/kodeks-crm && pm2 restart kodeks-crm --update-env")
run("grep -c 'необязательно' /root/kodeks-crm/dist/client/assets/*.js 2>/dev/null | grep -v ':0' | head; echo checked-no-old-modal")
c.close(); p("\nDONE")
