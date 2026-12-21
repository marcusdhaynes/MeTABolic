# iOS/iPadOS
Swift/WKWebView thin container (Calliopen-proven pattern) + native HealthKit
bridge (HealthBridge.swift, read-only, nine scopes the web app requests;
see ../HEALTH-BRIDGE.md). Bundle id com.somniel.metabolic (existing identity),
HealthKit entitlement + usage strings declared. Unsigned CI
(`xcodebuild CODE_SIGNING_ALLOWED=NO`, XcodeGen project.yml); downloaded SUR
slots are NOT served on iOS (contentOnly, Apple 2.5.2). TestFlight/App Store
need Apple $99/yr + signing. Device HealthKit test still required.
