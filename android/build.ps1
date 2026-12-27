# PowerShell 7. Build an APK for local testing using an installed Android SDK.
param([switch]$Phone,[switch]$SkipWeb,[string]$Sdk=$env:ANDROID_HOME,[string]$Jdk=$env:JAVA_HOME)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
if(!$SkipWeb){
 if(!(Test-Path 'node_modules/.bin/gulp.cmd') -or !(Test-Path 'node_modules/peerjs/dist/peerjs.min.js') -or !(Test-Path 'node_modules/jsqr/dist/jsQR.js') -or !(Test-Path 'node_modules/mediabunny/dist/bundles/mediabunny.min.mjs')){npm.cmd install --ignore-scripts --no-fund --no-audit;if($LASTEXITCODE){throw 'npm install'}}
 npm.cmd run build:iskra
}else{node desktop/prepare.cjs}
if($LASTEXITCODE){throw 'Web build failed'}
if(!$Sdk -or !$Jdk){throw 'Specify -Sdk and -Jdk or set ANDROID_HOME and JAVA_HOME'}
$env:JAVA_HOME=$Jdk
$env:PATH="$Jdk\bin;$env:PATH"
$tools=Get-ChildItem -Path "$Sdk\build-tools\*" -Directory | Where-Object {$_.Name -match '^\d+\.\d+\.\d+$'} | Sort-Object {[version]$_.Name} -Descending | Select-Object -First 1 -ExpandProperty FullName
$lib="$Sdk\platforms\android-35\android.jar"
function Invoke-AndroidTool($tool,[string[]]$params){
 & $tool @params
 if($LASTEXITCODE){throw "$tool failed, exit $LASTEXITCODE"}
}
$out=(New-Item -Type Directory -Force -Path "$env:TEMP\iskra-tv-$([Guid]::NewGuid().ToString('N'))").FullName
$jar="$out\nanohttpd.jar"
$cache='build/nanohttpd-2.3.1.jar'
if(!(Test-Path $cache)){Invoke-WebRequest -Uri 'https://repo.maven.apache.org/maven2/org/nanohttpd/nanohttpd/2.3.1/nanohttpd-2.3.1.jar' -OutFile $cache}
if((Get-FileHash $cache).Hash -ne 'DE864C47818157141A24C9ACB36DF0C47D7BF15B7FF48C90610F3EB4E5DF0E58'){throw 'Unexpected NanoHTTPD checksum'}
Copy-Item -LiteralPath $cache -Destination $jar
$assets=(New-Item -Type Directory -Path "$out\assets\app").FullName
New-Item -Type Directory -Path "$out\class" | Out-Null
foreach($item in Get-Content 'build/iskra-assets.txt'){
 if($item -match '(^[\\/]|:|\.\.|\.(exe|dll|msi|zip|7z|apk|jar|cmd|ps1|bat)$)'){throw 'Unexpected asset'}
 [void][IO.Directory]::CreateDirectory((Split-Path "$assets\$item"))
 Copy-Item -LiteralPath "build/iskra/$item" -Destination "$assets\$item"
}
$mode=if($Phone){'phone'}else{'tv'}
"window.iskraPlatform='$mode';window.iskraUpdateTarget='$mode';" | Set-Content "$assets\session.js" -Encoding utf8
Copy-Item -LiteralPath 'android/NanoHTTPD-LICENSE.txt' -Destination $assets
Copy-Item -LiteralPath 'LICENSE' -Destination "$assets\LICENSE.txt"
Copy-Item -Recurse -LiteralPath 'android/app/res' -Destination "$out\res"
$manifest=Get-Content -Raw 'android/app/AndroidManifest.xml'
if($Phone){
 $manifest=$manifest.Replace('app.iskra.tv','app.iskra.phone').Replace('required="true"','required="false"').Replace('LEANBACK_LAUNCHER','LAUNCHER').Replace('"landscape"','"fullUser"')
}
$manifest | Set-Content "$out\AndroidManifest.xml" -Encoding utf8
Invoke-AndroidTool "$tools\aapt2.exe" @('compile','--dir',"$out\res",'-o',"$out\res.zip")
$versionCode='50202'
Invoke-AndroidTool "$tools\aapt2.exe" @('link','-I',$lib,'--manifest',"$out\AndroidManifest.xml",'--version-code',$versionCode,'--version-name','5.2.1','-o',"$out\app.apk","$out\res.zip")
Copy-Item -Recurse -LiteralPath 'android/app/src' -Destination "$out\src"
Push-Location $out
try {
$src=@(Get-ChildItem 'src/*.java'|Select-Object -ExpandProperty FullName)
Invoke-AndroidTool 'javac.exe' (@('-parameters','-encoding','UTF-8','-source','8','-target','8','-Xlint:-options','-classpath',"$lib;$jar",'-d',"$out\class")+$src)
Invoke-AndroidTool 'jar.exe' @('cf',"$out\code.jar",'-C',"$out\class",'.')
Invoke-AndroidTool "$tools\d8.bat" @('--release','--lib',$lib,'--min-api','26','--output',$out,"$out\code.jar",$jar)
# Use jar for the asset subtree. Windows aapt2 can write backslashes into nested asset names.
Invoke-AndroidTool 'jar.exe' @('uf',"$out\app.apk",'-C',$out,'classes.dex','-C',$out,'assets')
$packed=[IO.Compression.ZipFile]::OpenRead("$out\app.apk")
try {
 foreach($file in Get-ChildItem $assets -Recurse -File){
  $name=[IO.Path]::GetRelativePath($out,$file.FullName).Replace([char]92,[char]47)
  $entry=$packed.GetEntry($name)
  if(!$entry -or $entry.Length -ne $file.Length){throw "Invalid APK path or size: $name"}
 }
} finally { $packed.Dispose() }
Invoke-AndroidTool "$tools\zipalign.exe" @('-f','4',"$out\app.apk","$out\aligned.apk")
$ks="$env:USERPROFILE\.android\debug.keystore"
if(!(Test-Path -LiteralPath $ks)){throw 'Create the standard debug keystore in Android Studio first'}
$apk=Join-Path $out $(if($Phone){'ISKRA-Phone.apk'}else{'ISKRA-TV.apk'})
Invoke-AndroidTool "$tools\apksigner.bat" @('sign','--ks',$ks,'--ks-pass','pass:android','--key-pass','pass:android','--ks-key-alias','androiddebugkey','--out',$apk,"$out\aligned.apk")
Invoke-AndroidTool "$tools\apksigner.bat" @('verify','--verbose',$apk)
} finally { Pop-Location }
Copy-Item -LiteralPath $apk -Destination build -Force
Get-Item $apk | Select-Object Name,Length
