param([ValidateSet('factory','committed')][string]$Scenario)
$ErrorActionPreference='Stop'
$old=(Get-Item 'held/previous/MeTABolic.exe').FullName
$new=(Get-Item 'held/new/MeTABolic-windows-x64-unsigned-portable.exe').FullName
$oldSha='fa656b31bee20a264e2ba97eba89f6e0ce1f88b936cc2003a5311ba57120fa2b'
$newSha=(Get-FileHash $new -Algorithm SHA256).Hash.ToLowerInvariant()
$oldSource='bcd7426f2baccd4191696a5419422c31f300acbe'
$targetSource='1d7a31f7dc9d2e6dbcffde1f73e4da419c5249b4'
$targetId='metabolic-8958004233172233-1000402'
$targetSha='c92a6f9f12b691af362cfa606c9a234837c83364a3ab54138500bb096c8c395f'
$targetManifest=Get-Content -Raw 'held/new/bundled-release.json'|ConvertFrom-Json
if((Get-FileHash 'held/new/bundled-release.json' -Algorithm SHA256).Hash.ToLowerInvariant() -ne $targetSha -or $targetManifest.releaseId -ne $targetId){throw 'Wrong target evidence'}
if((Get-FileHash $old -Algorithm SHA256).Hash.ToLowerInvariant() -ne $oldSha -or (Get-Item $old).Length -ne 44998656){throw 'Wrong public predecessor'}
$root=Join-Path $env:APPDATA 'com.somniel.metabolic\sur-v2-desktop'
$state=Join-Path $root 'state.json'
if(Test-Path $root){throw 'Expected untouched actual native profile'}
# Do not override native default WebView2 user-data path: this explicitly
# qualifies installed default profile continuity across the same path update.
if($env:WEBVIEW2_USER_DATA_FOLDER){throw 'Unexpected custom WebView2 profile'}
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--disable-background-networking --disable-component-update --disable-sync --remote-debugging-port=19222 --remote-debugging-address=127.0.0.1'
$installDir=Join-Path $env:RUNNER_TEMP 'metabolic-one-time-native'
New-Item -ItemType Directory $installDir|Out-Null
$exe=Join-Path $installDir 'MeTABolic.exe'
Copy-Item -LiteralPath $old -Destination $exe
$process=$null; $rules=@(); $wshell=New-Object -ComObject WScript.Shell
$oldProfiles=@(Get-NetFirewallProfile|Select-Object Name,Enabled)
function Assert-Exact($file,$sha,$size) {
 if(!(Test-Path -LiteralPath $file -PathType Leaf) -or (Get-Item -LiteralPath $file).Length -ne $size -or (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -ne $sha){throw "Exact signed object failed $sha"}
}
function Open-App($mode,$source) {
 $script:process=Start-Process -FilePath $exe -WorkingDirectory $installDir -PassThru
 [void]$wshell.AppActivate($process.Id)
 $deadline=(Get-Date).AddSeconds(100)
 do {
  Start-Sleep -Seconds 2
  if($process.HasExited){throw "Native exited before ready ($($process.ExitCode))"}
  node sur/desktop/verify-genuine-v2-windows-page.mjs $mode $source
  if($LASTEXITCODE -eq 0){return}
 } until ((Get-Date)-gt $deadline)
 throw 'Actual WebView2 and default profile/source not ready'
}
function Close-App {
 if(!$process.CloseMainWindow() -or !$process.WaitForExit(15000) -or $process.ExitCode -ne 0){throw 'Native window graceful closure failed'}
 $script:process=$null; Start-Sleep -Seconds 3
}
try {
 Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled True
 $runtime=@(Get-ChildItem -LiteralPath "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application" -Filter 'msedgewebview2.exe' -File -Recurse -ErrorAction SilentlyContinue)
 if($runtime.Count -lt 1){throw 'Missing WebView2 runtime'}
 foreach($program in (@($exe)+@($runtime|ForEach-Object FullName))){
  $name='metabolic-current-factory-'+[guid]::NewGuid().ToString()
  New-NetFirewallRule -Name $name -DisplayName $name -Direction Outbound -Action Block -Program $program -Profile Any -Enabled True|Out-Null
  $rules+=$name
 }
 Open-App seed $oldSource
 $s=Get-Content -Raw $state|ConvertFrom-Json
 $installation=$s.install_id
 if(!$installation -or $s.current -or $s.floor -ne 1000371){throw 'Actual old public EXE did not establish untouched previous factory identity'}
 Close-App
 Open-App retain $oldSource
 Close-App
 Assert-Exact $exe $oldSha 44998656
 if($Scenario -eq 'committed'){
   # Qualified immutable signed history only; never seed current content,
   # browser profile, or updater object cache. Actual old EXE must boot it
   # and preserve its data before the current native replacement.
   $prior=Get-Content -Raw 'held/prior/manifest.json'|ConvertFrom-Json
   $priorSha='988317af74ee59931f4b559c3aabb306847847397583caa050b32e1437bd3ac0'
   if((Get-FileHash 'held/prior/manifest.json' -Algorithm SHA256).Hash.ToLowerInvariant() -ne $priorSha -or $prior.releaseId -ne 'metabolic-2595e1d50cd4b9b9-1000379'){throw 'Wrong historical evidence'}
   $slot=Join-Path $root ('slots\'+$prior.releaseId)
   foreach($f in $prior.files){
      $obj=Join-Path 'held/prior/objects' $f.sha256
      Assert-Exact $obj $f.sha256 $f.sizeBytes
      $dest=Join-Path $slot $f.path
      [IO.Directory]::CreateDirectory((Split-Path -Parent $dest))|Out-Null
      Copy-Item -LiteralPath $obj -Destination $dest
   }
   Copy-Item 'held/prior/manifest.json' (Join-Path $slot '.sur-manifest.json')
   [IO.File]::WriteAllText((Join-Path $slot '.complete'),'verified immutable historical fixture')
   $s=Get-Content -Raw $state|ConvertFrom-Json
   $s.current=$prior.releaseId; $s.floor=$prior.buildNumber; $s.pending=$null; $s.etag=$null
   [IO.File]::WriteAllText($state,($s|ConvertTo-Json -Depth 12 -Compress),[Text.UTF8Encoding]::new($false))
   $historicalSource=[regex]::Match((Get-Content -Raw (Join-Path $slot 'index.html')),'name="metabolic-build" content="([a-f0-9]{40})"').Groups[1].Value
   if(!$historicalSource){throw 'Missing signed historical source'}
   Open-App retain $historicalSource
   Close-App
   $s=Get-Content -Raw $state|ConvertFrom-Json
   if($s.current -ne $prior.releaseId -or $s.floor -ne $prior.buildNumber -or $s.install_id -ne $installation){throw 'Actual historical old native boot failed'}
 }
 Copy-Item -LiteralPath $new -Destination $exe -Force
 Assert-Exact $exe $newSha (Get-Item $new).Length
 Open-App retain $targetSource
 $s=Get-Content -Raw $state|ConvertFrom-Json
 if($s.current -ne $targetId -or $s.floor -ne 1000402 -or $s.pending -or $s.install_id -ne $installation){throw 'Exact current factory migration identity/floor'}
 if($Scenario -eq 'committed' -and $s.previous -ne $prior.releaseId){throw 'Prior healthy committed slot not preserved'}
 $currentFactory=@(Get-ChildItem -LiteralPath $root -Directory -Filter 'factory-*'|Where-Object {(Get-FileHash (Join-Path $_.FullName 'bundled-release.json') -Algorithm SHA256).Hash.ToLowerInvariant() -eq $targetSha})
 if($currentFactory.Count -ne 1){throw 'Wrong authenticated factory inventory'}
 foreach($f in $targetManifest.files){Assert-Exact (Join-Path $currentFactory[0].FullName $f.path) $f.sha256 $f.sizeBytes}
 Close-App
 Open-App retain $targetSource
 $s=Get-Content -Raw $state|ConvertFrom-Json
 if($s.current -ne $targetId -or $s.install_id -ne $installation -or $s.floor -ne 1000402){throw 'Repeated offline native migration retention'}
 Close-App
 Assert-Exact $exe $newSha (Get-Item $new).Length
 Write-Host "PASS actual published Windows predecessor same-path replacement ($Scenario), default localStorage+IndexedDB and install identity retained; current authenticated 1000402 boots immediately and twice offline; previous healthy slot retained; exact new EXE SHA $newSha"
}finally{
 if($process -and !$process.HasExited){Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue}
 foreach($name in $rules){Remove-NetFirewallRule -Name $name -ErrorAction SilentlyContinue}
 foreach($oldProfile in $oldProfiles){Set-NetFirewallProfile -Profile $oldProfile.Name -Enabled $oldProfile.Enabled -ErrorAction SilentlyContinue}
}
