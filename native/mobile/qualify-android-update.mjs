import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const pkg = 'com.somniel.metabolic.updaterfixture';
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

function uiNode(label) {
  const dump = '/sdcard/metabolic-fixture-ui.xml';
  shell('uiautomator', 'dump', dump);
  const xml = shell('cat', dump);
  for (const node of xml.matchAll(/<node [^>]*>/g)) {
    const raw = node[0];
    if (!raw.includes('text="' + label + '"') && !raw.includes('content-desc="' + label + '"')) continue;
    const bounds = raw.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (bounds) return [Math.round((+bounds[1] + +bounds[3]) / 2), Math.round((+bounds[2] + +bounds[4]) / 2)];
  }
}

async function diary(add) {
  let forwardedPid = '';
  let lastError = 'not yet attempted';
  for (let i = 0; i < 18; i++) {
    try {
      const pid = shell('pidof', pkg).split(/\s+/)[0];
      if (!/^\d+$/.test(pid)) throw Error('MeTABolic process not running');
      if (forwardedPid !== pid) {
        try { cmd('forward', '--remove', 'tcp:9439'); } catch {}
        cmd('forward', 'tcp:9439', 'localabstract:webview_devtools_remote_' + pid);
        forwardedPid = pid;
      }
      // Android WebViews can expose /json/list and page sockets without the
      // browser-level websocket needed by Playwright connectOverCDP.
      const response = await fetch('http://127.0.0.1:9439/json/list', {signal: AbortSignal.timeout(800)});
      const entries = await response.json();
      const target = entries.find(x => {
        try { return x.type === 'page' && new URL(x.url).origin === 'https://localhost' && x.webSocketDebuggerUrl; }
        catch { return false; }
      });
      if (!target) throw Error('No local diary page among ' + entries.length + ' DevTools targets');
      const socket = new URL(target.webSocketDebuggerUrl);
      if (socket.protocol !== 'ws:' || !/^\/devtools\/page\//.test(socket.pathname)) throw Error('Unexpected page websocket');
      socket.host = '127.0.0.1:9439';
      const expression = '(() => {' +
        'if (location.origin!=="https://localhost") return "wrong origin";' +
        'const button=document.querySelector("[data-water=\\"250\\"]"); if(!button) return "loading";' +
        'const entries=()=>JSON.parse(localStorage.getItem("metabolic-v1")||"{}").water||[];' +
        'if (' + String(add) + ' && !entries().some(x=>x.ml===250)) button.click();' +
        'return entries().length===1 && entries()[0].ml===250 && document.querySelector("main").innerText.includes("250 mL") ? "saved" : "missing";})()';
      const status = await evaluate(socket.href, expression);
      if (status === 'saved') { console.log('Verified diary entry through WebView page socket'); return; }
      lastError = 'diary state: ' + status;
    } catch (problem) { lastError = problem.message; }
    await pause(650);
  }
  console.log('Page socket unavailable; trying Android accessibility: ' + lastError);
  if (add) {
    for (let i = 0; i < 12; i++) {
      try {
        if (uiNode('250 mL')) break;
        const button = uiNode('+ 250 mL');
        if (button) { shell('input', 'tap', ...button.map(String)); break; }
      } catch (problem) { lastError = problem.message; }
      await pause(750);
    }
  }
  for (let i = 0; i < 12; i++) {
    try {
      if (uiNode('250 mL')) { console.log('Verified diary entry through Android accessibility'); return; }
    } catch (problem) { lastError = problem.message; }
    await pause(750);
  }
  console.log(shell('dumpsys', 'activity', 'activities').split('\n').filter(line => line.includes(pkg)).slice(0, 20).join('\n'));
  console.log(cmd('logcat', '-d', '-s', 'AndroidRuntime:E', 'MeTABolicUpdater:I', 'Capacitor:I', '*:S').slice(-16000));
  fail('Could not verify the actual water diary entry: ' + lastError);
}
const launch = () => {
  const output = shell('am', 'start', '-W', '-n', pkg + '/com.somniel.metabolic.MainActivity');
  console.log(output);
  if (!output.includes('Status: ok') || /\bError:/.test(output)) fail('The installed diary Activity did not launch');
};
const firstInstall = () => shell('dumpsys', 'package', pkg).match(/firstInstallTime=[^\r\n]+/)?.[0];
const activities = () => shell('dumpsys', 'activity', 'activities');
const activity = pkg + '/com.somniel.metabolic.MainActivity';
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
console.log('PASS: signed fixture upgraded with zero installer interaction after diary closed; water diary and original install retained');
