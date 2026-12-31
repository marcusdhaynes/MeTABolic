$ErrorActionPreference='Stop'
$exe=(Get-Item 'sur/desktop/dist/MeTABolic-windows-x64-unsigned-portable.exe').FullName
$exeHash=(Get-FileHash $exe -Algorithm SHA256).Hash.ToLowerInvariant()
$exeSize=(Get-Item $exe).Length
$e=Get-Content -Raw 'sur/dist/genuine-delta-evidence.json'|ConvertFrom-Json
if($e.priorId -ne 'metabolic-dd340c0aa33838af-1000371' -or $e.delta -le 2097152){throw 'Expected verified large content delta'}
$large=@($e.missing|Where-Object {$_.path -eq 'catalog.json'})
if($large.Count -ne 1 -or $large[0].sizeBytes -le 8388608){throw 'Expected genuine large catalog object'}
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
 Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled True
 $seedRule='metabolic-genuine-seed-'+[guid]::NewGuid().ToString()
 New-NetFirewallRule -Name $seedRule -DisplayName $seedRule -Direction Outbound -Action Block -Program $exe -Profile Any -Enabled True|Out-Null
 $rules+=$seedRule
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
 Close-App
 Remove-NetFirewallRule -Name $seedRule
 $rules=@($rules|Where-Object {$_ -ne $seedRule})
 # Actual app resumes from its unseeded factory. Interrupt its real range
 # download, then reopen the same EXE/profile and confirm resumed offset.
 $part=Join-Path $root ('objects\'+$large[0].sha256+'.partial')
 $script:process=Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe) -PassThru
 $deadline=(Get-Date).AddSeconds(300)
 $saved=0
 $activated=$false
 $lastReport=''
 $diagnostic=Join-Path $root 'check-outcome.json'
 $completedObject=Join-Path $root ('objects\'+$large[0].sha256)
 do {
   if($process.HasExited){throw "Native closed before interrupted transfer ($($process.ExitCode))"}
   if(!$activated){
     $process.Refresh()
     if($process.MainWindowHandle -ne 0){
       $activated=$wshell.AppActivate($process.Id)
       if($activated){Write-Host 'Native app activated once; leave foreground stable during transfer'}
     }
   }
   if(Test-Path $diagnostic){
     $d=Get-Content -Raw $diagnostic|ConvertFrom-Json
     $report="$($d.result) resume=$($d.resumedBytes) missing=$($d.missingBytes)"
     if($lastReport -ne $report){Write-Host "Actual native check: $report";$lastReport=$report}
   }
   if(Test-Path -LiteralPath $completedObject -PathType Leaf){Write-Host 'Native completed exact catalog before interruption';break}
   if(Test-Path -LiteralPath $part -PathType Leaf){$saved=(Get-Item -LiteralPath $part).Length;if($saved -ge 4194304 -and $saved -lt $large[0].sizeBytes){Stop-Process -Id $process.Id -Force;$process.WaitForExit(15000)|Out-Null;break}}
   Start-Sleep -Milliseconds 50
 } until ((Get-Date)-gt $deadline)
 if(!$process.HasExited -or $saved -lt 4194304 -or !(Test-Path -LiteralPath $part)){
  if(Test-Path $diagnostic){Write-Host (Get-Content -Raw $diagnostic)}
  $ss=Get-Content -Raw $state|ConvertFrom-Json
  Write-Host "Native state floor=$($ss.floor) pending=$($ss.pending.id) last check=$($ss.last_check) backoff=$($ss.backoff_until)"
  Write-Host "Process exited=$($process.HasExited) activated=$activated partial=$saved target=$($large[0].sizeBytes)"
  if(Test-Path (Join-Path $root 'objects')){Get-ChildItem (Join-Path $root 'objects')|Select-Object Name,Length|Format-Table -AutoSize|Out-String|Write-Host}
  throw 'Did not interrupt real large object transfer'
 }
 $script:process=$null
 Start-Sleep -Seconds 2
 $saved=(Get-Item -LiteralPath $part).Length
 if($saved -ge $large[0].sizeBytes){throw 'Expected persisted partial not full object'}
 Write-Host "Actual interrupted signed object retained $saved bytes"
 Assert-File $exe $exeHash $exeSize
 Open-App retain $e.priorSource
 $deadline=(Get-Date).AddSeconds(300)
 do {
  Start-Sleep -Seconds 3
  $s=Get-Content -Raw $state|ConvertFrom-Json
  $diagnostic=Join-Path $root 'check-outcome.json'
  if(Test-Path $diagnostic){
   $d=Get-Content -Raw $diagnostic|ConvertFrom-Json
   Write-Host "Actual native outcome $($d.result), accepted catalog offset $($d.acceptedRanges.($large[0].sha256)), native selected budget $($d.budget) bytes, pinned missing body bytes $($e.delta)"
   if($d.result -in @('background-cancelled','throttled','backoff','manifest-transport')){# do not steal focus during native debounce/retry
   }
   elseif($d.result -ne 'staged'){throw "Native updater safely stopped: $($d.result), cap=$($d.budget); no policy override"}
  }
  if($s.pending -and $d -and $d.result -eq 'staged'){break}
 } until ((Get-Date)-gt $deadline)
 $offset=$d.acceptedRanges.($large[0].sha256)
 if($s.pending.id -ne $e.targetId -or $s.pending.booted -or $s.install_id -ne $install -or $d.result -ne 'staged' -or $d.resumeRelease -ne $e.targetId -or $offset -lt $saved){
  Write-Host "Exact stage result=$($d|ConvertTo-Json -Compress); pending=$($s.pending.id) booted=$($s.pending.booted) expected=$($e.targetId) accepted=$offset persisted=$saved"
  throw 'Exact current real content not staged with verified acknowledged range offset'
 }
 Write-Host "Verified native server accepted exact persisted catalog offset $offset bytes (saved $saved) under target signed release"
 if(Test-Path -LiteralPath $part){throw 'Partial file not atomically promoted'}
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
 # Start the verified pending release then close before its first native
 # health acknowledgement. A new exact attempt should render offline.
 $script:process=Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe) -PassThru
 $deadline=(Get-Date).AddSeconds(60)
 $cut=$false
 do {
   if($process.HasExited){throw 'Native exited before first pending boot'}
   $stateNow=Get-Content -Raw $state|ConvertFrom-Json
   if($stateNow.pending.id -eq $e.targetId -and $stateNow.pending.attempts -eq 1){
     Stop-Process -Id $process.Id -Force;$process.WaitForExit(15000)|Out-Null;$cut=$true;break
   }
   Start-Sleep -Milliseconds 25
 } until ((Get-Date)-gt $deadline)
 if(!$cut){throw 'Could not interrupt genuine pending boot before ACK'}
 $script:process=$null
 $stateNow=Get-Content -Raw $state|ConvertFrom-Json
 if($stateNow.pending.id -ne $e.targetId -or $stateNow.pending.attempts -ne 1){throw 'Interrupted pending verified slot lost'}
 Write-Host 'Actual first pending verified launch interrupted; exact slot retained for bounded retry'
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
