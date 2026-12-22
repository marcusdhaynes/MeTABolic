#!/usr/bin/env python3
"""Fail if built interface embeds a secret. GEMINI_API_KEY must be absent from
CI env (checked in build-bundle.sh); here: private keys, service-role/JWTs,
Telegram bot tokens, and any Google AIza key EXCEPT Firebase web apiKey values
found verbatim in repo source (public identifiers, not secrets).

Walks prune .git/node_modules/dist/sur instead of rglob-ing the whole tree
(the unpruned walk is needlessly slow on windows-latest), and the interface
scan skips binary assets and files >5MB, matching build-bundle.mjs."""
import os,pathlib,re,sys
iface,repo=pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2])
PRUNE={"node_modules","dist",".git","sur"}
TEXT={".ts",".tsx",".js",".mjs",".jsx",".json",".html",".css",".txt",".md",".webmanifest",".svg"}
def walk(root,prune):
 for dirpath,dirnames,filenames in os.walk(root):
  dirnames[:]=[d for d in dirnames if d not in prune]
  for name in filenames:
   yield pathlib.Path(dirpath)/name
allowed=set()
for p in walk(repo,PRUNE):
 if p.suffix in (".ts",".tsx",".js",".jsx",".json",".html"):
  allowed|=set(re.findall(r'apiKey["\']?\s*[:=]\s*["\'](AIza[0-9A-Za-z_\-]{20,})',p.read_text(errors="ignore")))
bad=[]
for p in walk(iface,set()):
 if p.suffix.lower() not in TEXT and p.name not in ("sw.js",): continue
 try:
  if p.stat().st_size>5_000_000: continue
 except OSError: continue
 t=p.read_text(errors="ignore")
 for k in re.findall(r"AIza[0-9A-Za-z_\-]{20,}",t):
  if k not in allowed: bad.append(f"{p}: non-Firebase Google API key (Gemini?)")
 if "BEGIN PRIVATE KEY" in t or "BEGIN RSA PRIVATE" in t: bad.append(f"{p}: private key")
 if re.search(r"service_role|SUPABASE_SERVICE",t) and re.search(r"eyJ[0-9A-Za-z_\-]{20,}\.",t): bad.append(f"{p}: service-role JWT")
 if re.search(r"\b\d{8,10}:AA[0-9A-Za-z_\-]{30,}\b",t): bad.append(f"{p}: Telegram bot token")
 if re.search(r'GEMINI_API_KEY\s*[:=]\s*["\'][^"\']{8,}',t): bad.append(f"{p}: GEMINI_API_KEY literal")
if bad: print("SECRET SCAN FAILED\n"+"\n".join(sorted(set(bad)))); sys.exit(1)
print(f"SECRET SCAN OK ({len(allowed)} Firebase public apiKey(s) allowlisted from source)")
