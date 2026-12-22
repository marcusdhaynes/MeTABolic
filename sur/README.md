# MeTABolic SUR uniform container (additive sur/**, web untouched)
Live-read 2026-12-21: marcusdhaynes/MeTABolic main 3cc0f94, no sur/ on main.
Android applicationId `com.somniel.metabolic` (existing identity), desktop
and iOS bundle id `com.somniel.metabolic`. Derived from CI-green Pheme/
Calliopen shells + file chooser/media permissions. Bundle = prepare.sh web
build minus sw.js, schema-2, pin somniel-sur-2026-1, secret-scanned,
unsigned in CI. Manifest PROPOSED
https://marcusdhaynes.github.io/MeTABolic/sur/stable.json (not live).
Icon is a PLACEHOLDER solid PNG - replace with app icon before release.
Desktop health/rollback TODO inherited. versionCode=commit count (verify
> installed, esp. Tauri-generated).

## Health bridge (the former ship gate, now ported)
Native Health Connect (Android) + HealthKit (iOS) behind the exact
Capacitor.Plugins.Health surface the untouched web bundle already calls;
see HEALTH-BRIDGE.md. Nine read-only scopes, graceful no-permission.
Desktop: no health store, app's native-app message applies.
REMAINING GATE: Marcus device test (permission sheet + real wearable
data + unit parity vs @capgo/capacitor-health) and existing-keystore
signing before replacing the Capacitor Android build. /api proxy sources
still break in container until proxy base configured; USDA/OFF direct ok.

## CI
SUR matrix run 50942701648 (d63eb9c): bundle, android, desktop linux/windows and ios-unsigned succeeded; desktop macos was not acquired by a hosted runner (GitHub capacity/internal error, no code failure). This note retriggers the matrix to obtain the macos artifact.
Run 50948035976 (552f790): bundle, android, desktop linux/windows succeeded; both macos jobs (desktop macos, ios-unsigned) were not acquired by a hosted runner. Retriggering again; no code change.
