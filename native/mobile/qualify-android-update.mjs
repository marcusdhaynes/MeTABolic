import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const pkg = 'com.somniel.metabolic.updaterfixture';
const cmd = (...args) => execFileSync('adb', args, { encoding: 'utf8' }).trim();
const shell = (...args) => cmd('shell', ...args);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const installed = () => Number(shell('dumpsys', 'package', pkg).match(/versionCode=(\d+)/)?.[1]);
const fail = message => { throw Error(message); };
async function diary() {
  const pid = shell('pidof', pkg).split(' ')[0];
  cmd('forward', 'tcp:9439', 'localabstract:webview_devtools_remote_' + pid);
  let browser;
  for (let i = 0; i < 30; i++) {
    try { browser = await chromium.connectOverCDP('http://127.0.0.1:9439', { timeout: 2000 }); break; }
    catch { await pause(1000); }
  }
  if (!browser) fail('No fixture-only WebView DevTools');
  const page = browser.contexts().flatMap(c => c.pages()).find(p => p.url().startsWith('https://localhost'));
  if (!page) fail('Local MeTABolic WebView not found');
  await page.getByRole('button', { name: '+ 250 mL', exact: true }).waitFor();
  return { browser, page };
}
const launch = () => shell('am', 'start', '-W', '-n', pkg + '/com.somniel.metabolic.MainActivity');
const firstInstall = () => shell('dumpsys', 'package', pkg).match(/firstInstallTime=[^\r\n]+/)?.[0];
const active = () => shell('dumpsys', 'activity', 'activities').includes(pkg + '/com.somniel.metabolic.MainActivity');

cmd('install', 'fixture/base.apk');
if (installed() !== 100001) fail('Wrong source APK');
const first = firstInstall();
if (!first) fail('Original install timestamp not found');
cmd('logcat', '-c');
launch();
let { browser, page } = await diary();
await page.getByRole('button', { name: '+ 250 mL', exact: true }).click();
await page.getByText('250 mL', { exact: true }).waitFor();
await browser.close();
// One-time source permission is test setup, not an installer interaction.
shell('appops', 'set', '--uid', pkg, 'REQUEST_INSTALL_PACKAGES', 'allow');
// For this guard probe only, force the updater check, not installation.
shell('cmd', 'jobscheduler', 'run', '-f', pkg, '7334');
await pause(12000);
const warmLogs = cmd('logcat', '-d', '-s', 'MeTABolicUpdater:I', '*:S');
if (!warmLogs.includes('Update deferred until browser sessions close') || installed() !== 100001) {
  fail('Expected a completed verify/stage pass and no replacement while diary is open: ' + warmLogs);
}

// Android overview's normal gesture dismisses the task. No force-stop; the
// OS will naturally start the post-close JobScheduler job.
shell('input', 'keyevent', 'KEYCODE_APP_SWITCH');
await pause(1200);
const screen = shell('wm', 'size').match(/(\d+)x(\d+)(?![\s\S]*\d+x\d+)/);
if (!screen) fail('Unable to read screen dimensions');
const x = Math.round(Number(screen[1]) / 2);
const y = Number(screen[2]);
shell('input', 'swipe', String(x), String(Math.round(y * .49)), String(x), String(Math.round(y * .05)), '300');
await pause(1200);
shell('input', 'keyevent', 'KEYCODE_HOME');
if (active()) fail('Overview did not close the diary Activity; no update proof');
for (let i = 0; i < 150 && installed() === 100001; i++) await pause(3000);
if (installed() !== 100002 || firstInstall() !== first) fail('Expected a signed in-place fixture upgrade');
const logs = cmd('logcat', '-d', '-s', 'MeTABolicUpdater:I', '*:S');
if (!logs.includes('Android installer result for 100002: 0')) fail('Android did not report a successful commit: ' + logs);
if (active()) fail('Diary was unexpectedly foregrounded');
launch();
({ browser, page } = await diary());
await page.getByText('250 mL', { exact: true }).waitFor();
await browser.close();
console.log('PASS: signed fixture upgraded with zero installer interaction after diary closed; water diary and original install retained');
