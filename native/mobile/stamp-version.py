import os, pathlib, re
p = pathlib.Path("android/app/build.gradle")
t = p.read_text()
t = re.sub(r"versionCode [0-9]+", "versionCode " + os.environ["CODE"], t)
t = re.sub(r'versionName "[^"]+"', 'versionName "' + os.environ["VERSION"] + '"', t)
p.write_text(t)
print("stamped", os.environ["VERSION"], os.environ["CODE"])
