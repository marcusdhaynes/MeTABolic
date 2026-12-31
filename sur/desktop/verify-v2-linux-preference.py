import os,sys,time,pyatspi
def find(a,name):
 try:
  if a.name==name and a.getRoleName() in ("toggle button","push button","button","check box"): return a
  for c in a:
   result=find(c,name)
   if result is not None:return result
 except Exception:pass
 return None
def read():
 d=pyatspi.Registry.getDesktop(0)
 m=find(d,"Metric");i=find(d,"Imperial")
 if m is None or i is None:return None
 def selected(a):
  state=a.getState()
  return state.contains(pyatspi.STATE_CHECKED) or state.contains(pyatspi.STATE_PRESSED) or state.contains(pyatspi.STATE_SELECTED)
 return m,i,selected(m),selected(i)
def wait_state(pred):
 for _ in range(25):
  r=read()
  if r and pred(r):return r
  time.sleep(1)
 print("Real UI accessibility diagnostic",flush=True)
 def dump(a,depth=0):
  if depth>12:return
  try:
   print("  "*depth+str(a.getRoleName())+" "+repr(a.name)+" "+str(a.getState().getStates()),flush=True)
   for c in a:dump(c,depth+1)
  except Exception as e:print("accessibility read error",str(e),flush=True)
 dump(pyatspi.Registry.getDesktop(0))
 raise RuntimeError("Real accessible food measurement preference did not expose requested selected state")
marker=os.path.join(os.environ["XDG_DATA_HOME"],"synthetic-preference-expected")
mode=sys.argv[1]
if mode=="seed":
 m,i,metric,imperial=wait_state(lambda x:x[2]!=x[3])
 target=i if metric else m
 want="Imperial" if metric else "Metric"
 action=target.queryAction()
 if not action.doAction(0):raise RuntimeError("Native accessibility toggle action failed")
 wait_state(lambda x:(x[3] and not x[2]) if want=="Imperial" else (x[2] and not x[3]))
 with open(marker,"w") as f:f.write(want)
 print("PASS actual UI preference changed via native accessibility to",want)
elif mode=="retain":
 with open(marker) as f:want=f.read()
 wait_state(lambda x:(x[3] and not x[2]) if want=="Imperial" else (x[2] and not x[3]))
 print("PASS actual UI restored synthetic saved measurement preference:",want)
else:raise RuntimeError("Unknown test mode")
