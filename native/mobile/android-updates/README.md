# MeTABolic Android install channel

This candidate does not publish or sign a MeTABolic production app. The
default Capacitor build does not advertise an APK updater or add install
permissions. There is no published MeTABolic Android release or established
production signing certificate to trust; an existing debug install cannot be
assumed to match any future distro signer.

A production channel requires the owner to provide or establish their
distribution signer, maintain the exact `com.somniel.metabolic` package and
monotonically increasing versionCode, validate the signer and package in CI,
publish each version-specific signed APK, then expose a verified manifest at
`android-latest/metabolic-update.json`. Never use the unauthenticated
development channel as a production source.

When configured, the updater checks the HTTPS host, package, versionCode,
maximum size, APK SHA-256, acceptable target SDK and pinned signer (of both
installed and candidate APK). Android permission and verifier checks remain
in place. The installer commits only after the diary Activity has closed; a
durable bounded reservation blocks opening the diary while the previous app
may still be replaced. Pressing Home intentionally leaves diary work safe
and may defer install. Android can still require a user action; the updater
does not try to bypass that prompt. It does not erase the diary.

The branch-only emulator workflow exercises an isolated
`com.somniel.metabolic.updaterfixture` application and a per-run, discarded
fixture key. Its loopback transport and WebView test debugging are enabled
only for that fixture. Its tests must prove a committed source-to-target
in-place upgrade without installer taps, with a real diary entry preserved.
Even successful fixture tests are not evidence about a production release,
signer, OS verification regime, or an existing phone installation.

Supported Android versions ultimately decide whether a request can be silent:
[PackageInstaller.SessionParams](https://developer.android.com/reference/android/content/pm/PackageInstaller.SessionParams#setRequireUserAction(int)).
An existing debug APK cannot be silently converted to a production signer.
Qualification builds a disposable pair once and tests those exact same APK
bytes on API 34 and API 36 without uploading them as workflow artifacts.
The fixture rejects a corrupt checksum before any installer session,
then proves that the original installation and diary survive an
eligible update with no installer UI after the diary closes.
