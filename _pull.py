# -*- coding: utf-8 -*-
import sys, os, stat, paramiko
def p(s): sys.stdout.buffer.write((str(s)+"\n").encode("utf-8","replace"))
c=paramiko.SSHClient(); c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect("147.45.215.108", username="root", password="r8gxef5H2uWM@w", timeout=30)
sftp=c.open_sftp()
SKIP={"node_modules",".next",".git"}
def dl(remote, local):
    os.makedirs(local, exist_ok=True)
    for e in sftp.listdir_attr(remote):
        if e.filename in SKIP: continue
        rp=remote+"/"+e.filename; lp=os.path.join(local,e.filename)
        if stat.S_ISDIR(e.st_mode): dl(rp,lp)
        else:
            try: sftp.get(rp,lp)
            except Exception as ex: p("skip "+rp+" "+str(ex))
sites=[("/var/www/yursit42.ru", r"C:\Users\parsi\Desktop\projects\yurist42.ru"),
       ("/var/www/nsk.yurist42.ru", r"C:\Users\parsi\Desktop\projects\nsk.yurist42.ru")]
for R,L in sites:
    dl(R+"/src", L+r"\src")
    for f in ["next.config.mjs","package.json"]:
        try: sftp.get(R+"/"+f, L+"\\"+f)
        except Exception as ex: p("skip "+f+" "+str(ex))
    os.makedirs(L+r"\public", exist_ok=True)
    for f in ["robots.txt","sitemap.xml"]:
        try: sftp.get(R+"/public/"+f, L+r"\public\\"+f)
        except Exception as ex: p("skip pub "+f)
    p("pulled: "+L)
sftp.close(); c.close(); p("DONE")
