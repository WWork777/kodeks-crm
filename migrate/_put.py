# -*- coding: utf-8 -*-
# Загрузка локального файла на VPS через base64-поток (без SFTP).
# Использование: python migrate/_put.py <local> <remote>
import sys, base64, paramiko
HOST="147.45.215.108"; USER="root"; PWD="r8gxef5H2uWM@w"
local, remote = sys.argv[1], sys.argv[2]
data = open(local, "rb").read()
b64 = base64.b64encode(data).decode("ascii")
c=paramiko.SSHClient(); c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, username=USER, password=PWD, timeout=30, banner_timeout=40, auth_timeout=40)
# пишем base64 во временный файл построчно (chunk), затем декодируем
chunk = 60000
c.exec_command("true")  # warmup
import shlex
tmp = remote + ".b64"
# очистим временный
_,o,e=c.exec_command(": > %s" % shlex.quote(tmp)); o.channel.recv_exit_status()
for i in range(0, len(b64), chunk):
    part = b64[i:i+chunk]
    cmd = "printf %s " + shlex.quote(part) + " >> " + shlex.quote(tmp)
    _,o,e=c.exec_command(cmd); rc=o.channel.recv_exit_status()
    if rc != 0:
        sys.stderr.write(e.read().decode("utf-8","replace")); sys.exit(1)
_,o,e=c.exec_command("base64 -d %s > %s && rm -f %s && wc -c %s" % (shlex.quote(tmp), shlex.quote(remote), shlex.quote(tmp), shlex.quote(remote)))
rc=o.channel.recv_exit_status()
sys.stdout.write(o.read().decode("utf-8","replace"))
err=e.read().decode("utf-8","replace")
if err.strip(): sys.stderr.write(err)
c.close()
print("uploaded:", local, "->", remote, "rc", rc)
sys.exit(rc)
