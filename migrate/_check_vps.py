# -*- coding: utf-8 -*-
# Read-only проверка ресурсов VPS перед поднятием self-hosted Supabase. Ничего не меняет.
import sys, paramiko
def p(s): sys.stdout.buffer.write((str(s)+"\n").encode("utf-8","replace"))
HOST="147.45.215.108"; USER="root"; PWD="r8gxef5H2uWM@w"
c=paramiko.SSHClient(); c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, username=USER, password=PWD, timeout=30, banner_timeout=40, auth_timeout=40)
def run(cmd):
    p("\n$ "+cmd); _,o,e=c.exec_command(cmd, timeout=120); o.channel.recv_exit_status()
    p(o.read().decode("utf-8","replace")); err=e.read().decode("utf-8","replace")
    if err.strip(): p("STDERR: "+err[-800:])
run("uname -a; echo; cat /etc/os-release | head -2")
run("nproc; echo '--- mem ---'; free -h; echo '--- swap ---'; swapon --show")
run("df -h /")
run("docker --version 2>/dev/null || echo 'NO docker'; docker compose version 2>/dev/null || echo 'NO compose'")
run("docker ps --format '{{.Names}} {{.Image}} {{.Status}}' 2>/dev/null || echo 'docker ps failed'")
run("pm2 list 2>/dev/null | sed -n '1,40p' || echo 'NO pm2'")
run("echo '--- top mem procs ---'; ps -eo pid,rss,comm --sort=-rss | head -12")
run("echo '--- ports listen ---'; ss -tlnp 2>/dev/null | awk '{print $4}' | sort -u | head -40")
c.close(); p("\nDONE")
