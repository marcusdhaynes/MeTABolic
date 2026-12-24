import os,sys,time,pyatspi
def nodes(a):
 try:
  yield a
  for c in a:yield from nodes(c)
 except Exception:pass
def all_nodes():return list(nodes(pyatspi.Registry.getDesktop(0)))
def find(name,roles=None):
 for a in all_nodes():
  try:
   if a.name==name and (roles is None or a.getRoleName() in roles):return a
  except Exception:pass
 return None
def selected(a):
 state=a.getState()
 return state.contains(pyatspi.STATE_CHECKED) or state.contains(pyatspi.STATE_PRESSED) or state.contains(pyatspi.STATE_SELECTED)
def read():
 m=find("Metric",{"toggle button","push button","button"});i=find("Imperial",{"toggle button","push button","button"})
 if m is None or i is None:return None
 return m,i,selected(m),selected(i)
def diagnostics():
 print("Actual accessible UI names and roles:")
 for a in all_nodes()[:180]:
  try:
   if a.name:print(a.getRoleName(),repr(a.name),a.getState().contains(pyatspi.STATE_SHOWING))
  except Exception:pass
def click(name):
 a=find(name,{"push button","toggle button","button","link","menu item","page tab"})
 if a is None:return False
 try:
  action=a.queryAction()
  for n in range(action.nActions):
   if action.getName(n).lower() in {"click","press","activate","toggle"} and action.doAction(n):
    print("Actual UI navigation:",name);return True
  if action.nActions and action.doAction(0):
   print("Actual UI navigation:",name);return True
 except Exception:pass
 return False
def wait_state(pred,seconds=25):
 deadline=time.monotonic()+seconds
 while time.monotonic()<deadline:
  r=read()
  if r and pred(r):return r
  time.sleep(1)
 return None
def open_units():
 r=wait_state(lambda x:x[2]!=x[3],8)
 if r:return r
 # Current genuine release exposes this control on Meals food search and
 # on the account Settings tab. Use actual accessible navigation, no JS
 # injection or file writes to the browser profile.
 if click("Meals"):
  r=wait_state(lambda x:x[2]!=x[3],12)
  if r:return r
 if click("Open profile and preferences"):
  for _ in range(15):
   if click("Settings"):break
   time.sleep(1)
  r=wait_state(lambda x:x[2]!=x[3],20)
  if r:return r
 diagnostics()
 raise RuntimeError("Real food measurement preference unavailable after actual navigation")
marker=os.path.join(os.environ["XDG_DATA_HOME"],"synthetic-preference-expected")
mode=sys.argv[1]
if mode=="seed":
 m,i,metric,imperial=open_units()
 target=i if metric else m
 want="Imperial" if metric else "Metric"
 action=target.queryAction()
 if not action.doAction(0):raise RuntimeError("Native accessibility toggle action failed")
 if not wait_state(lambda x:(x[3] and not x[2]) if want=="Imperial" else (x[2] and not x[3]),30):
  diagnostics();raise RuntimeError("Actual changed UI preference not selected")
 with open(marker,"w") as f:f.write(want)
 print("PASS actual UI preference changed via native accessibility to",want)
elif mode=="retain":
 with open(marker) as f:want=f.read()
 r=open_units()
 if not ((r[3] and not r[2]) if want=="Imperial" else (r[2] and not r[3])):
  diagnostics();raise RuntimeError("Actual saved preference was not restored")
 print("PASS actual UI restored synthetic saved measurement preference:",want)
else:raise RuntimeError("Unknown test mode")
