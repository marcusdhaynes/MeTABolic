# Hosted disposable Windows runner only. Actual old and candidate EXEs are
# byte-pinned before launch, same path and untouched default profile.
$ErrorActionPreference='Stop'
if($env:GITHUB_ACTIONS -ne "true"){throw "Disposable hosted runner only"}
$old=(Get-Item 'held/previous/MeTABolic.exe').FullName
$new=(Get-Item 'held/new/MeTABolic-windows-x64-unsigned-portable.exe').FullName
$manifest=Get-Content -Raw 'held/new/bundled-release.json'|ConvertFrom-Json
$targetSource=$env:CONFIRMED_CONTENT_SOURCE
$targetSha=$env:CONFIRMED_MANIFEST_SHA
$oldSource='1d7a31f7dc9d2e6dbcffde1f73e4da419c5249b4'
$oldId='metabolic-8958004233172233-1000402'
$oldSha='fc8b36389ddbcbd262d66141486fdcfce2e3669ef00654f6c4ab25c3d09ca00c'
if((Get-FileHash $old -Algorithm SHA256).Hash.ToLowerInvariant() -ne $oldSha -or (Get-Item $old).Length -ne 45063168){throw 'Wrong exact public predecessor'}
if((Get-FileHash 'held/new/bundled-release.json' -Algorithm SHA256).Hash.ToLowerInvariant() -ne $targetSha){throw 'Wrong signed target manifest'}
$newSha=(Get-FileHash $new -Algorithm SHA256).Hash.ToLowerInvariant()
$root=Join-Path $env:APPDATA 'com.somniel.metabolic\sur-v2-desktop'
$state=Join-Path $root 'state.json'
if(Test-Path $root){throw 'Expected isolated clean native profile'}
if($env:WEBVIEW2_USER_DATA_FOLDER){throw 'Unexpected profile override'}
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--disable-background-networking --disable-component-update --disable-sync --remote-debugging-port=19222 --remote-debugging-address=127.0.0.1'
$install=Join-Path $env:RUNNER_TEMP 'metabolic-desktop-oauth-installed'
New-Item -ItemType Directory $install|Out-Null
$exe=Join-Path $install 'MeTABolic.exe'
Copy-Item $old $exe
$process=$null;$rules=@();$wshell=New-Object -ComObject WScript.Shell
$profiles=@(Get-NetFirewallProfile|Select-Object Name,Enabled)
$handlerBackup=$null;$handlerMutated=$false;$handlerKey=$null
function Open-App($mode,$source) {
 $script:process=Start-Process -FilePath $exe -WorkingDirectory $install -PassThru
 [void]$wshell.AppActivate($process.Id)
 for($i=0;$i -lt 45;$i++){
  Start-Sleep -Seconds 2
  if($process.HasExited){throw "Actual native app exited ($($process.ExitCode))"}
  node sur/desktop/verify-genuine-v2-windows-page.mjs $mode $source
  if($LASTEXITCODE -eq 0){return}
 }
 throw 'Actual WebView2 source/profile not ready'
}
function Close-App {
 if(!$process.CloseMainWindow() -or !$process.WaitForExit(15000) -or $process.ExitCode -ne 0){throw 'Actual native graceful close failed'}
 $script:process=$null;Start-Sleep -Seconds 3
}
try{
 Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled True
 $runtime=@(Get-ChildItem -LiteralPath "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application" -Filter 'msedgewebview2.exe' -File -Recurse)
 foreach($program in (@($exe)+@($runtime|ForEach-Object FullName))){$name='metabolic-oauth-held-'+[guid]::NewGuid().ToString();New-NetFirewallRule -Name $name -DisplayName $name -Direction Outbound -Action Block -Program $program -Profile Any|Out-Null;$rules+=$name}
 Open-App seed $oldSource
 $initial=Get-Content -Raw $state|ConvertFrom-Json;$installation=$initial.install_id
 if(!$installation -or $initial.floor -ne 1000402){throw 'Wrong public current predecessor boot'}
 Close-App
 Open-App retain $oldSource;Close-App
 Copy-Item $new $exe -Force
 if((Get-FileHash $exe -Algorithm SHA256).Hash.ToLowerInvariant() -ne $newSha){throw 'Bad candidate replacement'}
 Open-App retain $targetSource
 $s=Get-Content -Raw $state|ConvertFrom-Json
 if($s.current -ne $manifest.releaseId -or $s.floor -ne $manifest.buildNumber -or $s.pending -or $s.install_id -ne $installation){throw 'Same-path signed native migration failed'}
 Close-App
 Open-App retain $targetSource;Close-App
 foreach($name in $rules){Remove-NetFirewallRule -Name $name};$rules=@()
 # Disposable runner default HTTPS ProgId, one exact temporary open command.
 # Real ShellExecuteW invokes the registered handler, which starts actual
 # isolated Chromium and returns to the broker; no OS/user config on product.
 $prog=(Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice' -ErrorAction SilentlyContinue).ProgId
 if(!$prog){$prog='https'}
 if(!$prog -or $prog -notmatch '^[A-Za-z0-9_.-]+$'){throw 'Cannot identify disposable runner HTTPS handler safely'}
 $handlerKey="HKCU\Software\Classes\$prog\shell\open\command"
 if(Test-Path ("Registry::HKEY_CURRENT_USER\Software\Classes\$prog\shell\open\command")){
  $handlerBackup=Join-Path $env:RUNNER_TEMP 'metabolic-oauth-synthetic-handler.reg';reg.exe export $handlerKey $handlerBackup /y|Out-Null;if($LASTEXITCODE -ne 0){throw 'Could not preserve temporary handler'}
 }
 $env:SYNTHETIC_BROWSER_LAUNCH_CAPTURE=Join-Path $env:RUNNER_TEMP 'metabolic-oauth-launches.txt'
 $node=(Get-Command node.exe).Source;$fixture=(Get-Item 'sur/desktop/qualification/system-browser-fixture.mjs').FullName
 $command='"'+$node+'" "'+$fixture+'" "'+$env:SYNTHETIC_BROWSER_LAUNCH_CAPTURE+'" "%1"'
 reg.exe add $handlerKey /ve /t REG_SZ /d $command /f|Out-Null
 if($LASTEXITCODE -ne 0){throw 'Failed disposable registered HTTPS handler'}
 $handlerMutated=$true
 # No replacement of actual product code or native broker. DelegateExecute
 # must not supersede our fixture on this isolated test runner.
 New-ItemProperty -Path ("Registry::HKEY_CURRENT_USER\Software\Classes\$prog\shell\open\command") -Name DelegateExecute -Value '' -PropertyType String -Force|Out-Null
 Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class DisposableAssociationNotify {
  [DllImport("shell32.dll")] public static extern void SHChangeNotify(uint eventId, uint flags, IntPtr item1, IntPtr item2);
}
'@
 [DisposableAssociationNotify]::SHChangeNotify(0x08000000,0,[IntPtr]::Zero,[IntPtr]::Zero)
 Open-App retain $targetSource
 node sur/desktop/qualification/verify-desktop-oauth-runtime.mjs
 if($LASTEXITCODE -ne 0){throw 'Actual native OAuth runtime proof failed'}
 Close-App
 Open-App retain $targetSource
 node sur/desktop/qualification/verify-desktop-profile.mjs guest $targetSource
 if($LASTEXITCODE -ne 0){throw "Unchecked memory-only session survived closing"}
 Close-App
 if((Get-FileHash $exe -Algorithm SHA256).Hash.ToLowerInvariant() -ne $newSha){throw 'Exact candidate mutated'}
 Write-Host "PASS exact actual Windows same-path public predecessor upgrade, offline signed content, retained default profile, online official native OAuth security; SHA $newSha"
}finally{
 if($process -and !$process.HasExited){Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue}
 foreach($name in $rules){Remove-NetFirewallRule -Name $name -ErrorAction SilentlyContinue}
 if($handlerMutated -and $handlerKey){reg.exe delete $handlerKey /f|Out-Null;if($handlerBackup){reg.exe import $handlerBackup|Out-Null};if("DisposableAssociationNotify" -as [type]){[DisposableAssociationNotify]::SHChangeNotify(0x08000000,0,[IntPtr]::Zero,[IntPtr]::Zero)}}
 foreach($profile in $profiles){Set-NetFirewallProfile -Profile $profile.Name -Enabled $profile.Enabled -ErrorAction SilentlyContinue}
}
