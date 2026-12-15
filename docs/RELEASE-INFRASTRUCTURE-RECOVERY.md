# Release infrastructure recovery
The Pages deployment and external public-domain checks are separate. A passing
Pages job never implies that somniel.com is reachable. Both apex and www
must independently deliver the reviewed application and exact release SHA.

## Apex connection failures
The December 15 failure (run 49556186036, job 152585748512) resolved
somniel.com to 64.90.48.91 but timed out on port 443 six times. IPv4 curl
also timed out; IPv6 had no usable resolution. The www check and Pages
publication passed. This establishes a transport problem, not an app or
redirect-content failure. The root hosting cause cannot be inferred from
the CI log alone.

The automatic recovery workflow requests at most two targeted retries of
the current main push when all six verifier attempts report that exact
apex connection timeout. No fallback to www is accepted as proof of apex
availability. Persistent failure remains red. Do not change the DNS address
based on an isolated runner observation. Investigate the DreamHost apex
DNS/vhost, firewall/network reachability, TLS and redirect configuration
with the hosting provider; confirm from independent networks. Preserve
the existing Somniel website, other application paths and mail records.

## macOS runner cancellations
The cancelled macOS qualification had no setup steps or logs, while native
macOS and iOS succeeded. To reduce contention the independent
qualification uses the standard macos-15-intel runner pool; native macOS
continues on macos-latest and now executes the same syntax, unit and shell
tests before packaging. Actual macOS test failures are not retried or
suppressed. A cancelled qualification with no started steps is eligible
for bounded recovery. Runner availability is managed by GitHub and is
not guaranteed by repository configuration.

## Recovery scope
Only current main-branch push runs from the same repository are eligible;
a superseded commit or an already restarted attempt is ignored. Attempts
are capped at three total (initial plus up to two retries). The workflow
does not check out triggering code and cannot write source or deploy Pages.
A recovery request is not a successful test. Branch protection, if
configured separately, must reference the renamed Intel qualification
check rather than the former macos-latest standalone check.
