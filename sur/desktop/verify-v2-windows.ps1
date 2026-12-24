$ErrorActionPreference='Stop'
$exe=(Get-Item 'sur/desktop/dist/MeTABolic-windows-x64-unsigned-portable.exe').FullName
$state=Join-Path $env:APPDATA 'com.somniel.metabolic\sur-v2-desktop\state.json'
$root=Split-Path -Parent $state
if (Test-Path $root) {throw 'Expected fresh hosted-runner profile'}
node sur/desktop/seed-v2-proof-cache.mjs $root
if($LASTEXITCODE -ne 0){throw 'Verified cache fixture failed'}
$missing=Get-Content -Raw (Join-Path $root 'ci-remaining-object.txt')
$missingPath=Join-Path $root ('objects\'+$missing)
if(Test-Path $missingPath){throw 'Expected one missing real download'}
$env:WEBVIEW2_USER_DATA_FOLDER=Join-Path $env:RUNNER_TEMP 'metabolic-v2-proof-profile'
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--disable-background-networking --disable-component-update --disable-sync --remote-debugging-port=19222 --remote-debugging-address=127.0.0.1'
$process=$null
$wshell=New-Object -ComObject WScript.Shell
$rules=@()
$oldProfiles=@(Get-NetFirewallProfile|Select-Object Name,Enabled)
function Open-App($mode) {
  $script:process=Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe) -PassThru
  $deadline=(Get-Date).AddSeconds(80)
  do {
    Start-Sleep -Seconds 2
    if ($process.HasExited) {throw "Exited before ready ($($process.ExitCode))"}
    node sur/desktop/verify-v2-windows-page.mjs $mode
    if ($LASTEXITCODE -eq 0) {return}
  } until ((Get-Date) -gt $deadline)
  throw 'Actual native WebView page readiness/profile check failed'
}
function Close-App {
  if (!$process.CloseMainWindow() -or !$process.WaitForExit(15000) -or $process.ExitCode -ne 0) {throw 'Native window graceful closure failed'}
  $script:process=$null
  Start-Sleep -Seconds 3
}
try {
  Open-App seed
  [void]$wshell.AppActivate($process.Id)
  $deadline=(Get-Date).AddSeconds(180)
  do {
    Start-Sleep -Seconds 3
    $s=Get-Content -Raw $state|ConvertFrom-Json
    if ($s.pending) {break}
    $diagnostic=Join-Path $root "check-outcome.json"
    if(Test-Path $diagnostic){$d=Get-Content -Raw $diagnostic|ConvertFrom-Json;Write-Host "Native diagnostic: $($d.result), budget $($d.budget) bytes";if($d.result -in @("background-cancelled","throttled")){[void]$wshell.AppActivate($process.Id)}elseif($d.result -ne "staged"){throw "Native updater stopped: $($d.result), budget=$($d.budget)"}}
  } until ((Get-Date)-gt $deadline)
  if ($s.pending.id -ne 'metabolic-f331f0b6ffcb6f08-1000352' -or $s.pending.booted) {throw "Exact current live content not staged; gate or feed changed. State: $(Get-Content -Raw $state)"}
  if(!(Test-Path $missingPath) -or (Get-FileHash $missingPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $missing){throw 'Real missing object not downloaded and verified'}
  $manifest=Join-Path $root 'slots\metabolic-f331f0b6ffcb6f08-1000352\.sur-manifest.json'
  if ((Get-FileHash $manifest -Algorithm SHA256).Hash.ToLowerInvariant() -ne '22ea233e21bfa4e9a3925d20cf4a87b60d60dcbd81ffec58386dcb652563b37c') {throw 'Exact signed manifest mismatch'}
  Close-App
  Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled True
  $runtime=@(Get-ChildItem -LiteralPath "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application" -Filter 'msedgewebview2.exe' -File -Recurse -ErrorAction SilentlyContinue)
  if($runtime.Count -lt 1){throw 'Missing WebView2'}
  foreach($program in (@($exe)+@($runtime|ForEach-Object FullName))){
    $name='metabolic-v2-proof-'+[guid]::NewGuid().ToString()
    New-NetFirewallRule -Name $name -DisplayName $name -Direction Outbound -Action Block -Program $program -Profile Any -Enabled True|Out-Null
    $rules+=$name
  }
  Open-App retain
  [void]$wshell.AppActivate($process.Id)
  $deadline=(Get-Date).AddSeconds(30)
  do {Start-Sleep -Seconds 1;$s=Get-Content -Raw $state|ConvertFrom-Json} until (($s.current -and !$s.pending) -or (Get-Date)-gt $deadline)
  if($s.current -ne 'metabolic-f331f0b6ffcb6f08-1000352' -or $s.pending){throw 'Runtime health did not commit signed staged release'}
  Close-App
  Open-App retain
  $s=Get-Content -Raw $state|ConvertFrom-Json
  if($s.current -ne 'metabolic-f331f0b6ffcb6f08-1000352'){throw 'Offline signed state was not retained'}
  Close-App
  Write-Host 'PASS: real native online staging with verified cache and one real missing object; exact signed receipt; offline health commit and repeat reopen; synthetic same-origin WebView localStorage retained. Not full cold delta.'
} finally {
  if($process -and !$process.HasExited){Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue}
  foreach($name in $rules){Remove-NetFirewallRule -Name $name -ErrorAction SilentlyContinue}
  foreach($old in $oldProfiles){Set-NetFirewallProfile -Profile $old.Name -Enabled $old.Enabled -ErrorAction SilentlyContinue}
}
