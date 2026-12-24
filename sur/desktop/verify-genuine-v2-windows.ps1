$ErrorActionPreference='Stop'
$exe=(Get-Item 'sur/desktop/dist/MeTABolic-windows-x64-unsigned-portable.exe').FullName
$exeHash=(Get-FileHash $exe -Algorithm SHA256).Hash.ToLowerInvariant()
$exeSize=(Get-Item $exe).Length
$e=Get-Content -Raw 'sur/dist/genuine-delta-evidence.json'|ConvertFrom-Json
if($e.priorId -ne 'metabolic-dd340c0aa33838af-1000371' -or $e.delta -lt 1 -or $e.delta -gt 2097152){throw 'Unqualified evidence'}
$state=Join-Path $env:APPDATA 'com.somniel.metabolic\sur-v2-desktop\state.json'
$root=Split-Path -Parent $state
if(Test-Path $root){throw 'Expected genuinely untouched native state/cache; no seeding permitted'}
$env:WEBVIEW2_USER_DATA_FOLDER=Join-Path $env:RUNNER_TEMP 'metabolic-genuine-delta-profile'
if(Test-Path $env:WEBVIEW2_USER_DATA_FOLDER){throw 'Expected fresh WebView2 profile'}
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--disable-background-networking --disable-component-update --disable-sync --remote-debugging-port=19222 --remote-debugging-address=127.0.0.1'
$probe=Join-Path $env:RUNNER_TEMP 'pinned-current-manifest.json'
curl.exe --fail --silent --show-error --max-time 30 --max-filesize 262144 'https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json' --output $probe
if($LASTEXITCODE -ne 0 -or (Get-FileHash $probe -Algorithm SHA256).Hash.ToLowerInvariant() -ne $e.targetSha){throw 'Exact live target changed or unavailable; do not start'}
$process=$null; $rules=@(); $wshell=New-Object -ComObject WScript.Shell
$oldProfiles=@(Get-NetFirewallProfile|Select-Object Name,Enabled)
function Assert-File($file,$sha,$size) {
 if(!(Test-Path -LiteralPath $file -PathType Leaf) -or (Get-Item -LiteralPath $file).Length -ne $size -or (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -ne $sha){throw "Missing or invalid exact native object $sha"}
}
function Open-App($mode,$source) {
 $script:process=Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe) -PassThru
 [void]$wshell.AppActivate($process.Id)
 $deadline=(Get-Date).AddSeconds(100)
 do {
  Start-Sleep -Seconds 2
  if($process.HasExited){throw "Native exited before ready ($($process.ExitCode))"}
  node sur/desktop/verify-genuine-v2-windows-page.mjs $mode $source
  if($LASTEXITCODE -eq 0){return}
 } until ((Get-Date)-gt $deadline)
 throw 'Actual native WebView2 page readiness/profile/source check failed'
}
function Close-App {
 if(!$process.CloseMainWindow() -or !$process.WaitForExit(15000) -or $process.ExitCode -ne 0){throw 'Native window graceful closure failed'}
 $script:process=$null; Start-Sleep -Seconds 3
 Assert-File $exe $exeHash $exeSize
}
try {
 # First launch has genuine prior signed factory only, no object cache,
 # no preinstalled slot, no preseeded state, and no network overrides.
 Open-App seed $e.priorSource
 $factory=@(Get-ChildItem -LiteralPath $root -Directory -Filter 'factory-*')
 if($factory.Count -ne 1){throw 'Expected exactly one embedded factory'}
 $factoryRoot=$factory[0].FullName
 if((Get-FileHash (Join-Path $factoryRoot 'bundled-release.json') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $e.priorRawSha){throw 'Embedded prior signed manifest changed'}
 foreach($f in $e.priorFiles){Assert-File (Join-Path $factoryRoot $f.path) $f.sha256 $f.sizeBytes}
 $priorHashes=@($e.priorFiles|ForEach-Object sha256)
 foreach($f in $e.missing){if($priorHashes -contains $f.sha256){throw 'Missing delta incorrectly present in factory'}}
 $s=Get-Content -Raw $state|ConvertFrom-Json
 $install=$s.install_id
 if(!$install -or $s.current -or $s.floor -ne $e.priorBuild){throw 'Expected actual baseline factory, no committed successor'}
 [void]$wshell.AppActivate($process.Id)
 $deadline=(Get-Date).AddSeconds(240)
 do {
  Start-Sleep -Seconds 3
  $s=Get-Content -Raw $state|ConvertFrom-Json
  $diagnostic=Join-Path $root 'check-outcome.json'
  if(Test-Path $diagnostic){
   $d=Get-Content -Raw $diagnostic|ConvertFrom-Json
   Write-Host "Actual native outcome $($d.result), native selected budget $($d.budget) bytes, pinned missing body bytes $($e.delta)"
   if($d.result -in @('background-cancelled','throttled')){[void]$wshell.AppActivate($process.Id)}
   elseif($d.result -ne 'staged'){throw "Native updater safely stopped: $($d.result), cap=$($d.budget); no policy override"}
  }
  if($s.pending -and $d -and $d.result -eq 'staged'){break}
 } until ((Get-Date)-gt $deadline)
 if($s.pending.id -ne $e.targetId -or $s.pending.booted -or $s.install_id -ne $install -or $d.result -ne 'staged' -or $d.budget -lt $e.delta){throw 'Exact current real content not staged under native policy'}
 foreach($f in $e.missing){Assert-File (Join-Path $root ('objects\'+$f.sha256)) $f.sha256 $f.sizeBytes}
 $slot=Join-Path $root ('slots\'+$e.targetId)
 if((Get-FileHash (Join-Path $slot '.sur-manifest.json') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $e.targetSha){throw 'Exact staged signed manifest mismatch'}
 foreach($f in $e.files){Assert-File (Join-Path $slot $f.path) $f.sha256 $f.sizeBytes}
 Close-App
 # Offline test only after real signed staging. Never affect native cost
 # selection or permit a prohibited download prior to this firewall block.
 Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled True
 $runtime=@(Get-ChildItem -LiteralPath "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application" -Filter 'msedgewebview2.exe' -File -Recurse -ErrorAction SilentlyContinue)
 if($runtime.Count -lt 1){throw 'Missing WebView2 runtime'}
 foreach($program in (@($exe)+@($runtime|ForEach-Object FullName))){
  $name='metabolic-genuine-delta-'+[guid]::NewGuid().ToString()
  New-NetFirewallRule -Name $name -DisplayName $name -Direction Outbound -Action Block -Program $program -Profile Any -Enabled True|Out-Null
  $rules+=$name
 }
 Open-App retain $e.targetSource
 $deadline=(Get-Date).AddSeconds(35)
 do{Start-Sleep -Seconds 1;$s=Get-Content -Raw $state|ConvertFrom-Json}until(($s.current -and !$s.pending) -or (Get-Date)-gt $deadline)
 if($s.current -ne $e.targetId -or $s.pending -or $s.floor -ne $e.targetBuild -or $s.install_id -ne $install){throw 'Actual offline health commit did not retain install identity'}
 Close-App
 Open-App retain $e.targetSource
 $s=Get-Content -Raw $state|ConvertFrom-Json
 if($s.current -ne $e.targetId -or $s.pending -or $s.install_id -ne $install){throw 'Offline same-executable signed state not retained'}
 Close-App
 Write-Host "PASS genuine cold missing-object delta $($e.delta) B from verified factory, pinned target $($e.targetId), full stage verified offline health commit and retained localStorage + IndexedDB; same native EXE SHA $exeHash ($exeSize B) and installation identity retained. No cache injection, reinstall or cost override."
}finally{
 if($process -and !$process.HasExited){Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue}
 foreach($name in $rules){Remove-NetFirewallRule -Name $name -ErrorAction SilentlyContinue}
 foreach($old in $oldProfiles){Set-NetFirewallProfile -Profile $old.Name -Enabled $old.Enabled -ErrorAction SilentlyContinue}
}
