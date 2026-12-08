// Bundled only into Android's local Capacitor assets, not hosted web pages.
const cap = window.Capacitor;
const plugin = cap?.isNativePlatform() && cap.isPluginAvailable('AndroidUpdates') && cap.Plugins.AndroidUpdates;
const main = document.getElementById('main');
if (plugin && main) {
  const section = document.createElement('section');
  section.className = 'card';
  section.setAttribute('aria-label', 'Android updates');
  const heading = document.createElement('h2');
  heading.textContent = 'Android Updates';
  const status = document.createElement('p');
  status.className = 'muted';
  const grant = document.createElement('button');
  grant.type = 'button';
  grant.textContent = 'Android Settings';
  grant.onclick = async () => {
    try { await plugin.openInstallSettings(); }
    catch { status.textContent = 'Android did not make install settings available.'; }
  };
  section.append(heading, status, grant);
  let ticket = 0;
  async function render() {
    if (location.hash !== '#settings') { section.remove(); return; }
    const current = ++ticket;
    try {
      const policy = await plugin.status();
      if (current !== ticket || location.hash !== '#settings' || !policy.available) return;
      status.textContent = policy.blocked
        ? 'Android requires approval for this update. Leave the diary closed; the app will not override Android restrictions.'
        : policy.authorized
          ? 'Signed APK updates can install after you close MeTABolic and only when Android permits.'
          : 'Allow MeTABolic to install updates once through Android. An open diary will never be intentionally restarted.';
      grant.hidden = policy.authorized;
      if (!section.isConnected) (main.querySelector('.grid') || main).append(section);
    } catch { /* Leave the hosted diary and Android system policy unchanged. */ }
  }
  new MutationObserver(changes => {
    if (changes.some(change => change.target === main)) void render();
  }).observe(main, { childList: true });
  window.addEventListener('hashchange', render);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void render(); });
  void render();
}
