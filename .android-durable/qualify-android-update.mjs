import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const pkg = 'com.somniel.metabolic.android.updaterfixture';
const cmd = (...args) => execFileSync('adb', args, { encoding: 'utf8' }).trim();
const shell = (...args) => cmd('shell', ...args);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const installed = () => Number(shell('dumpsys', 'package', pkg).match(/versionCode=(\d+)/)?.[1]);
const fail = message => { throw Error(message); };
async function evaluate(url, expression) {
  const socket = new WebSocket(url);
  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(Error('CDP page timed out')), 3500);
    function finish(error, value) {
      clearTimeout(timer);
      if (socket.readyState === WebSocket.OPEN) socket.close();
      if (error) reject(error); else resolve(value);
    }
    socket.addEventListener('error', () => finish(Error('CDP page connection failed')), { once: true });
    socket.addEventListener('open', () => socket.send(JSON.stringify({
      id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true }
    })), { once: true });
    socket.addEventListener('message', event => {
      const reply = JSON.parse(event.data);
      if (reply.id !== 1) return;
      if (reply.error || reply.result?.exceptionDetails) finish(Error('CDP evaluation rejected'));
      else finish(null, reply.result?.result?.value);
    });
  });
}

async function diary(add) {
  const expression = "(() => { if(location.origin!==\"https://localhost\" || document.readyState!==\"complete\" || !document.querySelector(\"#main nav,#main\")) return \"app-not-rendered\"; const key=\"somniel-qualification-only\"; if(add) localStorage.setItem(key,\"synthetic-v1\"); return localStorage.getItem(key)===\"synthetic-v1\" ? \"saved\" : \"missing\"; })()".replace("if(add)", "if("+String(add)+")");
  let error;
  for(let i=0;i<45;i++){
    try{
      const pid=shell('pidof',pkg).split(' ')[0];
      if(!/^\d+$/.test(pid)) throw Error('App process absent');
      cmd('forward','tcp:9439','localabstract:webview_devtools_remote_'+pid);
      const entries=await (await fetch('http://127.0.0.1:9439/json/list',{signal:AbortSignal.timeout(1000)})).json();
      const page=entries.find(x=>x.type==='page' && new URL(x.url).origin==='https://localhost');
      if(!page) throw Error('Bundled app page absent');
      const socket=new URL(page.webSocketDebuggerUrl);
      if(socket.protocol!=='ws:'||!socket.pathname.startsWith('/devtools/page/')) throw Error('Page socket invalid');
      socket.host='127.0.0.1:9439';
      const outcome=await evaluate(socket.href,expression);
      if(outcome==='saved'){ console.log('Verified rendered app and synthetic local storage sentinel'); return; }
      error=outcome;
    }catch(reason){ error=reason.message; }
    await pause(800);
  }
  fail('Bundled render or fixture data failed: '+error);
}
const launch = () => {
  const output = shell('am', 'start', '-W', '-n', pkg + '/com.somniel.metabolic.android.MainActivity');
  console.log(output);
  if (!output.includes('Status: ok') || /\bError:/.test(output)) fail('The installed diary Activity did not launch');
};
const firstInstall = () => shell('dumpsys', 'package', pkg).match(/firstInstallTime=[^\r\n]+/)?.[0];
const activities = () => shell('dumpsys', 'activity', 'activities');
const activity = pkg + '/com.somniel.metabolic.android.MainActivity';
const hasDiary = () => activities().split('\n').some(line => /\bHist\s+#\d+:\s+ActivityRecord\b/.test(line) && line.includes(activity));
const focus = () => activities().split('\n').find(line => /topResumedActivity|mResumedActivity/.test(line)) || '';
async function closeDiary() {
  shell('input', 'keyevent', 'KEYCODE_BACK');
  await pause(4000);
  if (hasDiary()) {
    // Android 12+ Back can background a root Activity instead of destroying
    // it. Match the proved Minternet fixture: emulator-only lifecycle setup
    // leaves the process, app data and JobScheduler in place.
    const previous = shell('settings', 'get', 'global', 'always_finish_activities');
    try {
      shell('settings', 'put', 'global', 'always_finish_activities', '1');
      launch();
      shell('am', 'start', '-W', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.HOME');
      for (let i = 0; i < 25 && hasDiary(); i++) await pause(1000);
    } finally {
      if (!previous || previous === 'null') shell('settings', 'delete', 'global', 'always_finish_activities');
      else shell('settings', 'put', 'global', 'always_finish_activities', previous);
    }
  }
  if (hasDiary()) {
    console.log(activities().split('\n').filter(line => line.includes(pkg)).join('\n'));
    fail('Diary Activity did not close; no silent-update verdict');
  }
  console.log('Diary Activity closed; no more input until Android settles the update.');
}

cmd('install', 'fixture/base.apk');
if (installed() !== 100001) fail('Wrong source APK');
const first = firstInstall();
if (!first) fail('Original install timestamp not found');
cmd('logcat', '-c');
launch();
await diary(true);
// One-time source permission is isolated fixture setup, not installer interaction.
console.log('Source permission: '+shell('appops', 'set', '--uid', pkg, 'REQUEST_INSTALL_PACKAGES', 'allow'));
console.log('Source app-op: '+shell('appops', 'get', '--uid', pkg, 'REQUEST_INSTALL_PACKAGES'));
// Prove a candidate with an incorrect digest never reaches the installer.
const manifestPath = 'fixture/site/android-latest/metabolic-update.json';
const originalManifest = readFileSync(manifestPath, 'utf8');
function setManifest(contents) {
  writeFileSync(manifestPath + '.temporary', contents);
  renameSync(manifestPath + '.temporary', manifestPath);
}
const corrupted = JSON.parse(originalManifest);
corrupted.sha256 = (corrupted.sha256[0] === '0' ? '1' : '0') + corrupted.sha256.slice(1);
try {
  setManifest(JSON.stringify(corrupted));
  cmd('logcat', '-c');
  shell('cmd','jobscheduler','run','-f',pkg,'7334');
  for (let attempt=0;attempt<45;attempt++) {
    const logs = cmd('logcat','-d','-s','MeTABolicUpdater:I','*:S');
    if (installed() !== 100001 || /Submitting background upgrade|installer result/.test(logs))
      fail('An untrusted APK reached the installer');
    if (logs.includes('Update rejected: candidate checksum mismatch')) {
      console.log('Verified digest mismatch rejects the candidate before installation.');
      break;
    }
    if (attempt===44) fail('Candidate checksum rejection was not observed: ' + logs);
    await pause(1000);
  }
} finally {
  setManifest(originalManifest);
}
// Do not assume JobScheduler dispatch, package permission propagation, network
// and signature verification complete in 12 seconds on every emulator image.
// A successful guard log is still mandatory; no replacement may occur.
let warmLogs = '';
for (let attempt=0;attempt<4;attempt++) {
  if (installed() !== 100001) fail('Diary was replaced before it closed');
  const jobState = shell('cmd','jobscheduler','get-job-state',pkg,'7334');
  console.log('Guard probe job state: '+jobState);
  if (!/\bactive\b/.test(jobState)) {
    const response = shell('cmd','jobscheduler','run','-f',pkg,'7334');
    console.log('Guard probe dispatch: '+response);
  }
  for (let second=0;second<30;second++) {
    if (installed() !== 100001) fail('Diary was replaced before it closed');
    const foreground=focus();
    if (/packageinstaller/i.test(foreground)) fail('Installer appeared while diary open: '+foreground);
    warmLogs=cmd('logcat','-d','-s','MeTABolicUpdater:I','*:S');
    if (warmLogs.includes('Update deferred until browser sessions close')) break;
    await pause(1000);
  }
  if (warmLogs.includes('Update deferred until browser sessions close')) break;
}
if (!warmLogs.includes('Update deferred until browser sessions close') || installed() !== 100001 || !hasDiary()) {
  console.log('Job diagnostic: '+shell('cmd','jobscheduler','get-job-state',pkg,'7334'));
  console.log('App-op diagnostic: '+shell('appops','get','--uid',pkg,'REQUEST_INSTALL_PACKAGES'));
  console.log(activities().split('\n').filter(line=>line.includes(pkg)).join('\n'));
  fail('Expected a completed verify/stage pass and no replacement while diary is open: '+warmLogs);
}
console.log('Verified signed APK was staged and deferred with diary open.');

await closeDiary();
for (let i = 0; i < 150 && installed() === 100001; i++) {
  const window = focus();
  if (window.includes(pkg) || /packageinstaller/i.test(window)) fail('Diary or installer appeared in the foreground: ' + window);
  await pause(3000);
}
if (installed() !== 100002 || firstInstall() !== first) fail('Expected a signed in-place fixture upgrade');
// PackageManager can expose the new version before the installer callback
// finishes delivery to the replaced app process. Never relaunch until both
// signals are independently verified and retain the exact status 0 gate.
let logs = '';
let result;
for (let i = 0; i < 40; i++) {
  const foreground = focus();
  if (foreground.includes(pkg) || /packageinstaller/i.test(foreground)) fail('Diary or installer appeared while awaiting Android result: ' + foreground);
  logs = cmd('logcat', '-d', '-s', 'MeTABolicUpdater:I', '*:S');
  result = logs.match(/Android installer result for 100002: (-?\d+)(?:\r?\n|$)/)?.[1];
  if (result !== undefined) break;
  await pause(1000);
}
if (result !== '0') fail('Android did not report a successful commit after installed version advanced: ' + logs);
console.log('Android reported install status 0 for the exact target.');
if (hasDiary() || focus().includes(pkg) || /packageinstaller/i.test(focus())) fail('Diary or installer was unexpectedly foregrounded');
launch();
await diary(false);
console.log('PASS: signed fixture upgraded with zero installer interaction after diary closed; synthetic local WebView data and original install retained');
