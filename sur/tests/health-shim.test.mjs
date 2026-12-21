import {test} from 'node:test'; import assert from 'node:assert';
import fs from 'node:fs';
const shim = fs.readFileSync(new URL('../shared/health-shim.js', import.meta.url), 'utf8');
function load(native) {
  const window = {};
  if (native) window.SurHealthNative = native;
  new Function('window', shim)(window);
  return window;
}
test('no native transport: graceful unavailable, empty reads', async () => {
  const w = load(null);
  assert.equal(w.Capacitor.isNativePlatform(), false);
  assert.deepEqual(await w.Capacitor.Plugins.Health.isAvailable(), {available: false});
  assert.deepEqual(await w.Capacitor.Plugins.Health.readSamples({dataType: 'sleep'}), {samples: []});
  assert.deepEqual(await w.Capacitor.Plugins.Health.queryWorkouts({}), {workouts: []});
});
test('android transport: exact app calls round-trip', async () => {
  const calls = [];
  const w = load({call(id, method, argsJson) {
    calls.push([method, JSON.parse(argsJson)]);
    const value = method === 'isAvailable' ? {available: true}
      : method === 'queryAggregated' ? {samples: [{value: 8432, startDate: 's', endDate: 'e'}]}
      : {granted: ['steps'], denied: []};
    w.__surHealthResolve(id, JSON.stringify({ok: true, value}));
  }});
  assert.equal(w.Capacitor.isNativePlatform(), true);
  assert.equal(w.Capacitor.getPlatform(), 'android');
  assert.deepEqual(await w.Capacitor.Plugins.Health.isAvailable(), {available: true});
  await w.Capacitor.Plugins.Health.requestAuthorization({read: ['steps'], write: []});
  const agg = await w.Capacitor.Plugins.Health.queryAggregated(
    {startDate: 's', endDate: 'e', dataType: 'steps', bucket: 'day', aggregation: 'sum'});
  assert.equal(agg.samples[0].value, 8432);
  assert.deepEqual(calls.map(c => c[0]), ['isAvailable', 'requestAuthorization', 'queryAggregated']);
});
test('native error rejects, unknown resolve id ignored', async () => {
  const w = load({call(id) { w.__surHealthResolve(id, JSON.stringify({ok: false, error: 'denied'})); }});
  await assert.rejects(w.Capacitor.Plugins.Health.readSamples({}), /denied/);
  w.__surHealthResolve('nope', '{"ok":true,"value":1}'); // must not throw
});
