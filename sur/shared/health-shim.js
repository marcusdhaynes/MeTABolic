// SUR health shim: presents the exact surface MeTABolic's web code already
// uses (public/app.mjs + public/wearables.mjs, live-read 2026-12-21):
//   window.Capacitor.isNativePlatform() === true
//   window.Capacitor.Plugins.Health.{isAvailable,requestAuthorization,
//     queryAggregated,readSamples,queryWorkouts}  (all Promise-returning)
// so the uniform web bundle runs UNTOUCHED inside the thin container.
// Transport: Android window.SurHealthNative.call(id,method,jsonArgs) or
// iOS webkit.messageHandlers.surHealth.postMessage({id,method,args});
// native replies via window.__surHealthResolve(id, jsonString) where the
// JSON is {ok:true,value:...} or {ok:false,error:"..."}.
// No native transport (desktop/web) => isAvailable resolves
// {available:false} and reads resolve empty: graceful, never throws into
// the app's sync loop. See sur/HEALTH-BRIDGE.md for the full contract.
(function () {
  if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Health) return;
  var pending = new Map(), seq = 0;
  window.__surHealthResolve = function (id, json) {
    var p = pending.get(id); if (!p) return; pending.delete(id);
    if (p.timer) clearTimeout(p.timer);
    try {
      var r = typeof json === 'string' ? JSON.parse(json) : json;
      if (r && r.ok) p.resolve(r.value); else p.reject(new Error((r && r.error) || 'health bridge error'));
    } catch (e) { p.reject(e); }
  };
  function transport() {
    if (window.SurHealthNative && window.SurHealthNative.call) return 'android';
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.surHealth) return 'ios';
    return null;
  }
  function call(method, args) {
    var t = transport();
    if (!t) {
      if (method === 'isAvailable') return Promise.resolve({ available: false });
      if (method === 'requestAuthorization') return Promise.resolve({ granted: [], denied: (args && args.read) || [] });
      if (method === 'queryWorkouts') return Promise.resolve({ workouts: [] });
      return Promise.resolve({ samples: [] });
    }
    var id = 'h' + (++seq);
    return new Promise(function (resolve, reject) {
      var entry = { resolve: resolve, reject: reject, timer: null };
      entry.timer = setTimeout(function () {
        if (pending.delete(id)) reject(new Error('health bridge timeout: ' + method));
      }, 60000);
      pending.set(id, entry);
      try {
        if (t === 'android') window.SurHealthNative.call(id, method, JSON.stringify(args || {}));
        else window.webkit.messageHandlers.surHealth.postMessage({ id: id, method: method, args: args || {} });
      } catch (e) { pending.delete(id); clearTimeout(entry.timer); reject(e); }
    });
  }
  var Health = {
    isAvailable: function () { return call('isAvailable', {}); },
    requestAuthorization: function (opts) { return call('requestAuthorization', opts || {}); },
    checkAuthorization: function (opts) { return call('checkAuthorization', opts || {}); },
    queryAggregated: function (opts) { return call('queryAggregated', opts || {}); },
    readSamples: function (opts) { return call('readSamples', opts || {}); },
    queryWorkouts: function (opts) { return call('queryWorkouts', opts || {}); }
  };
  window.Capacitor = window.Capacitor || {};
  window.Capacitor.isNativePlatform = function () { return !!transport(); };
  window.Capacitor.getPlatform = function () { return transport() || 'web'; };
  window.Capacitor.Plugins = window.Capacitor.Plugins || {};
  window.Capacitor.Plugins.Health = Health;
  window.__surHealth = Health; // documented alias for future web code
})();
