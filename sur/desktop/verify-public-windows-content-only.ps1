$ErrorActionPreference='Stop'
$exe=(Get-Item 'public-native/MeTABolic-windows-x64-unsigned-portable.exe').FullName
$sha='fc8b36389ddbcbd262d66141486fdcfce2e3669ef00654f6c4ab25c3d09ca00c';$size=45063168
$e=Get-Content -Raw 'sur/PUBLIC-CONTENT-ONLY-PIN.json'|ConvertFrom-Json
$baseSource='1d7a31f7dc9d2e6dbcffde1f73e4da419c5249b4'
$root=Join-Path $env:APPDATA 'com.somniel.metabolic\sur-v2-desktop';$state=Join-Path $root 'state.json'
if(Test-Path $root){throw 'Expected untouched actual profile'}
if($env:WEBVIEW2_USER_DATA_FOLDER){throw 'Unexpected custom WebView2 profile override'}
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--disable-background-networking --disable-component-update --disable-sync --remote-debugging-port=19222 --remote-debugging-address=127.0.0.1'
$process=$null;$rules=@();$wshell=New-Object -ComObject WScript.Shell;$oldProfiles=@(Get-NetFirewallProfile|Select-Object Name,Enabled)
function Assert-Exact($file,$digest,$bytes) {
 if(!(Test-Path -LiteralPath $file -PathType Leaf) -or (Get-Item -LiteralPath $file).Length -ne $bytes -or (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -ne $digest){throw "Exact signed object failed $digest"}
}
function Open-App($mode,$source) {
 $script:process=Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe) -PassThru
 [void]$wshell.AppActivate($process.Id);$deadline=(Get-Date).AddSeconds(100)
 do{Start-Sleep -Seconds 2;if($process.HasExited){throw "Native exited before readiness ($($process.ExitCode))"};node sur/desktop/verify-genuine-v2-windows-page.mjs $mode $source;if($LASTEXITCODE -eq 0){return}}while((Get-Date)-lt $deadline)
 throw 'Actual native page/profile/source not ready'
}
function Close-App {
 if(!$process.CloseMainWindow() -or !$process.WaitForExit(15000) -or $process.ExitCode -ne 0){throw 'Normal native closure failed'}
 $script:process=$null;Start-Sleep -Seconds 3;Assert-Exact $exe $sha $size
}
function Offline {
 Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled True
 $runtime=@(Get-ChildItem -LiteralPath "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application" -Filter 'msedgewebview2.exe' -File -Recurse -ErrorAction SilentlyContinue)
 if($runtime.Count -lt 1){throw 'Missing WebView2 runtime'}
 foreach($program in (@($exe)+@($runtime|ForEach-Object FullName))){$name='metabolic-public-auto-'+[guid]::NewGuid().ToString();New-NetFirewallRule -Name $name -DisplayName $name -Direction Outbound -Action Block -Program $program -Profile Any -Enabled True|Out-Null;$script:rules+=$name}
}
function Online {foreach($name in $rules){Remove-NetFirewallRule -Name $name};$script:rules=@()}
try{
 Assert-Exact $exe $sha $size
 if((Get-AuthenticodeSignature $exe).Status -ne 'NotSigned'){throw 'Unexpected public native identity'}
 Offline;Open-App seed $baseSource
 $s=Get-Content -Raw $state|ConvertFrom-Json;$installation=$s.install_id
 if(!$installation -or $s.current -or $s.floor -ne 1000402 -or $s.pending){throw 'Expected untouched genuine installed factory'}
 $f=@(Get-ChildItem -LiteralPath $root -Directory -Filter 'factory-*');if($f.Count -ne 1 -or (Get-FileHash (Join-Path $f[0].FullName 'bundled-release.json') -Algorithm SHA256).Hash.ToLowerInvariant() -ne 'c92a6f9f12b691af362cfa606c9a234837c83364a3ab54138500bb096c8c395f'){throw 'Wrong verified installed public baseline'}
 if(Test-Path (Join-Path $root ('objects\'+$e.indexSha256))){throw 'Target index preseeded'}
 Close-App;Open-App retain $baseSource;Close-App
 Online
 # Only launch normally; no explicit update check method, state edits or data injection.
 Open-App retain $baseSource
 $deadline=(Get-Date).AddSeconds(300)
 do{
   Start-Sleep -Seconds 2
   $s=Get-Content -Raw $state|ConvertFrom-Json
   if($s.pending.id -eq $e.releaseId -and !$s.pending.booted){break}
 }until((Get-Date)-gt $deadline)
 if($s.pending.id -ne $e.releaseId -or $s.pending.booted -or $s.install_id -ne $installation -or $s.current){throw 'Native foreground failed actual exact staging'}
 $slot=Join-Path $root ('slots\'+$e.releaseId)
 if((Get-FileHash (Join-Path $slot '.sur-manifest.json') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $e.manifestSha256){throw 'Wrong exact staged manifest'}
 $m=Get-Content -Raw (Join-Path $slot '.sur-manifest.json')|ConvertFrom-Json
 foreach($file in $m.files){Assert-Exact (Join-Path $slot $file.path) $file.sha256 $file.sizeBytes}
 $index=@($m.files|Where-Object {$_.path -eq 'index.html'})[0]
 Assert-Exact (Join-Path $root ('objects\'+$e.indexSha256)) $e.indexSha256 $index.sizeBytes
 Write-Host 'PASS actual unchanged public native Windows automatically staged missing exact signed content while old source remained active; no prompts or manual update'
 Close-App;Offline
 Open-App retain $e.sourceSha
 $deadline=(Get-Date).AddSeconds(40);do{Start-Sleep -Seconds 1;$s=Get-Content -Raw $state|ConvertFrom-Json}until(($s.current -eq $e.releaseId -and !$s.pending)-or (Get-Date) -gt $deadline)
 if($s.current -ne $e.releaseId -or $s.pending -or $s.floor -ne $m.buildNumber -or $s.install_id -ne $installation){throw 'Unchanged native public offline health commit failed'}
 node sur/desktop/verify-genuine-v2-windows-page.mjs panel $e.sourceSha; if($LASTEXITCODE -ne 0){throw 'Actual offline current native login layout not verified'}
 Close-App;Open-App retain $e.sourceSha
 $s=Get-Content -Raw $state|ConvertFrom-Json
 if($s.current -ne $e.releaseId -or $s.pending -or $s.install_id -ne $installation){throw 'Offline repeat lost update or data identity'}
 Close-App;Online;Open-App retain $e.sourceSha
 node sur/desktop/verify-genuine-v2-windows-page.mjs panel-online $e.sourceSha; if($LASTEXITCODE -ne 0){throw 'Actual online current native login layout not verified'}
 Close-App
 Write-Host "PASS exact unchanged public Windows EXE $sha auto-staged and health-committed $($e.releaseId), same localStorage/IndexedDB/install identity, two real offline reopens, no native replacement"
}finally{
 if($process -and !$process.HasExited){Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue}
 foreach($name in $rules){Remove-NetFirewallRule -Name $name -ErrorAction SilentlyContinue}
 foreach($old in $oldProfiles){Set-NetFirewallProfile -Profile $old.Name -Enabled $old.Enabled -ErrorAction SilentlyContinue}
}
