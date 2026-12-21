# MeTABolic SUR health bridge

The uniform web bundle is untouched. It already talks to
`window.Capacitor.Plugins.Health` (public/app.mjs `wearablePlugin()`,
public/wearables.mjs `scopes`/`readDaily`, live-read at main 3cc0f94).
The container injects `sur/shared/health-shim.js` before app code runs
(Android: into the served index.html only; iOS: WKUserScript at document
start) presenting exactly that surface, backed by native Health Connect
(Android, HealthBridge.kt) / HealthKit (iOS, HealthBridge.swift).
Desktop Tauri has no health store: no shim is injected and the app's own
"Use the Android or iOS native app for health access" path applies.

## JS interface (all Promise-returning, read-only)
- `isAvailable()` -> `{available: boolean}`
- `requestAuthorization({read: [scope...], write: []})` -> `{granted: [scope...], denied: [scope...]}`
  Denial resolves (never rejects); iOS cannot disclose read denial, so it
  reports requested scopes granted and denied reads return empty.
- `checkAuthorization({read})` -> same shape (Android exact; iOS as above).
- `queryAggregated({startDate, endDate, dataType, bucket:'day', aggregation})`
  -> `{samples: [{value, startDate, endDate}]}` (empty when no data/permission)
- `readSamples({startDate, endDate, dataType, limit})` -> `{samples: [...]}`
- `queryWorkouts({startDate, endDate, limit})`
  -> `{workouts: [{startDate, endDate, workoutType}]}`

## Scopes (exactly the nine wearables.mjs requests)
| scope | call | Android Health Connect | iOS HealthKit | unit |
|---|---|---|---|---|
| steps | aggregated sum | StepsRecord COUNT_TOTAL | stepCount cumulativeSum | count |
| calories | aggregated sum | ActiveCaloriesBurnedRecord total | activeEnergyBurned cumulativeSum | kcal |
| restingHeartRate | aggregated avg | RestingHeartRateRecord BPM_AVG | restingHeartRate discreteAverage | bpm |
| weight | aggregated avg | WeightRecord WEIGHT_AVG | bodyMass discreteAverage | kg |
| sleep | raw | SleepSessionRecord + stages (`sleepStages:[{sleepState,startDate,endDate}]`, value=asleep hours) | sleepAnalysis samples (`sleepState` per sample, value=hours) | hours |
| heartRateVariability | raw | HeartRateVariabilityRmssdRecord | heartRateVariabilitySDNN | ms |
| bodyFat | raw | BodyFatRecord percentage | bodyFatPercentage x100 | percent |
| oxygenSaturation | raw | OxygenSaturationRecord percentage | oxygenSaturation x100 | percent |
| workouts | queryWorkouts | ExerciseSessionRecord | HKWorkout | sessions |

Sleep stage names match wearables.mjs: deep, light (iOS core), rem,
awake, inBed, sleeping.

## Permissions
Android manifest declares the nine `android.permission.health.READ_*`
permissions (same list native/mobile/permissions.py declares for the
Capacitor build), the Health Connect `<queries>` package, and both
permissions-rationale entry points (Android 14+ activity-alias, <=13
intent-filter). iOS declares the HealthKit entitlement and the same
NSHealthShare/Update usage strings as the Capacitor build. No write
access anywhere. Identity preserved: applicationId / bundle id
`com.somniel.metabolic`; CI artifacts are unsigned — signing with the
existing keystore (secrets already in android-release.yml) is the
separate release step, unchanged.

## Graceful behaviour
No Health Connect / no HealthKit / permission denied / unknown scope:
`isAvailable` false or empty samples/workouts. The app's sync loop
(connect button, Sync now, visibility, 60s interval) keeps working and
manual wellness entry is unaffected. Nothing is fabricated.

## Not yet device-verified
CI compile + artifact contents are verified in CI; real permission sheet,
real wearable data, and unit parity vs @capgo/capacitor-health (notably
bodyFat/oxygenSaturation percent-vs-fraction) need Marcus's device test
before this replaces the Capacitor Android build.
