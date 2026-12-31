# Current verified native source lineage — MeTABolic only

The primary Android, Windows and Linux downloads are pinned to exact package
bytes and their qualified source commits in `NATIVE-SOURCE-LINEAGE.json`. The
release tags are the canonical immutable native source anchors. The embedded
signed factory is historical by design: ordinary newer signed interface
content stages and activates at app close/reopen without a native rebuild.
There is no ordinary content network/charging/size eligibility policy limit.

Windows and Linux are **unsigned native packages** (their app content is
cryptographically signed); Android retains its permanent same certificate.
Mac/iOS native signed automatic-update distribution is not qualified by these
three entries. Historical releases and branches remain available as archival
references, never as the current source selection. The generic legacy
`sur-containers` branch/workflow is historical and must not be used to publish
or replace a current native shell.

The default main historical Capacitor Android full-release workflow is also
read-only and manual-only; it no longer imports a signing key, creates a release
or runs on ordinary public content changes. Its previous behavior remains in
historical commits for archival examination. The historical Electron/Capacitor
native-development workflow is explicit manual opt-in only, read-only, and
labels artifacts as legacy development, never a current distribution. It no
longer triggers native rebuilds on ordinary signed interface changes.

The default main manual SUR release workflow is now read-only, not a publisher:
it verifies exact current release tags, qualification and publication runs,
current GitHub latest pointer (the exact verified Android release), historical embedded factory signature and every current public native artifact
size/SHA. A real native-shell change is separate: review and qualify a new
per-platform immutable source, actual previous public package migration, safe
automatic signed content, data retention and independent exact artifact audit,
then an explicitly approved new nonlatest release; only after actual public
verification may the current lineage and Somniel Projects pointer change.
Do not overwrite prior tags/assets or replace other platform entries.

The routine protected `.github/workflows/release.yml` app web/content pipeline
and signer keys remain unchanged by the native audit. Source and artifact
checks do not imply macOS/iOS qualification or OS-native self-updating. Real
GitHub storage/publication platform limits are independent of the native
updater's ability to safely stage a signed content artifact.
