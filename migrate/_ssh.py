# -*- coding: utf-8 -*-
# Раннер одной команды на VPS. Использование: python migrate/_ssh.py "команда"
import sys, paramiko
def p(s): sys.stdout.buffer.write((str(s)).encode("utf-8","replace")); sys.stdout.flush()
HOST="147.45.215.108"; USER="root"; PWD="r8gxef5H2uWM@w"
cmd = sys.argv[1] if len(sys.argv) > 1 else "echo no-cmd"
to = int(sys.argv[2]) if len(sys.argv) > 2 else 900
c=paramiko.SSHClient(); c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, username=USER, password=PWD, timeout=30, banner_timeout=40, auth_timeout=40)
_,o,e=c.exec_command(cmd, timeout=to, get_pty=True)
rc=o.channel.recv_exit_status()
p(o.read().decode("utf-8","replace"))
err=e.read().decode("utf-8","replace")
if err.strip(): p("\nSTDERR:\n"+err)
c.close()
p("\n[exit %d]\n" % rc)
sys.exit(rc)
