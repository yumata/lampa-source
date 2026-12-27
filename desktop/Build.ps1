param([switch]$Test,[switch]$TestPlayer,[switch]$SkipWeb,[switch]$TestConnection,[switch]$TestDevices,[switch]$TestStartup)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
$root=(Resolve-Path ..).Path
if(!$SkipWeb) {
    Push-Location $root
    try {
        if(!(Test-Path 'node_modules/.bin/gulp.cmd') -or !(Test-Path 'node_modules/peerjs/dist/peerjs.min.js') -or !(Test-Path 'node_modules/jsqr/dist/jsQR.js') -or !(Test-Path 'node_modules/mediabunny/dist/bundles/mediabunny.min.mjs')) {
            npm.cmd install --ignore-scripts --no-fund --no-audit
            if($LASTEXITCODE){throw "Could not install web dependencies"}
        }
        npm.cmd run build:iskra
        if($LASTEXITCODE){throw "ISKRA web build failed"}
    } finally { Pop-Location }
}
$version='1.0.3179.45'
$wv=Join-Path $env:USERPROFILE ".nuget\packages\microsoft.web.webview2\$version"
if (!(Test-Path "$wv/lib/net462/Microsoft.Web.WebView2.Core.dll")) {
    $wv="$PSScriptRoot/packages/webview2"
    New-Item -ItemType Directory -Path packages -Force | Out-Null
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile packages/webview2.zip
    Expand-Archive packages/webview2.zip -DestinationPath $wv -Force
}
$compiler=Get-ChildItem "$env:ProgramFiles\dotnet\sdk\*\Roslyn\bincore\csc.dll" | Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName
$fx="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
New-Item -ItemType Directory -Force bin | Out-Null
$go=(Get-Command go.exe).Source
Push-Location Room
try {
    & $go build -mod=vendor -trimpath -ldflags '-s -w' -o ../bin/LampaRoom.exe .
    if($LASTEXITCODE){throw 'Room build failed'}
} finally {Pop-Location}
# Package only the web files selected by prepare.cjs, never arbitrary local builds.
$zip=Join-Path $PSScriptRoot 'bin/web.zip'
$stream=[IO.File]::Open($zip,[IO.FileMode]::Create)
try {
    $web=[IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach($name in Get-Content -LiteralPath "$root/build/iskra-assets.txt" -Encoding UTF8) {
            if($name -match '(^[\\/]|:|\.\.|\.(exe|dll|msi|zip|7z|jar|apk|rar|cmd|bat|ps1)$)'){throw "Unexpected asset $name"}
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($web,"$root/build/iskra/$name",$name)
        }
    } finally { $web.Dispose() }
} finally { $stream.Dispose() }
New-Item -ItemType Directory -Force bin/Playback | Out-Null
$out=if($TestStartup){'bin/StartupTest.exe'}elseif($TestDevices){'bin/DeviceTest.exe'}elseif($TestConnection){'bin/ConnectionTest.exe'}elseif($TestPlayer){'bin/Playback/IskraPlayerTest.exe'}elseif($Test){'bin/LampaTest.exe'}else{'bin/ISKRA.exe'}
$flags=@('/nologo','/target:winexe','/platform:x64','/optimize+','/langversion:latest','/nostdlib+','/win32icon:Resources/web/icons/iskra.ico',"/out:$out","/resource:$zip,web.zip",'/resource:../LICENSE,Lampa.LICENSE.txt',"/resource:$wv/runtimes/win-x64/native/WebView2Loader.dll,WebView2Loader.dll")
foreach ($lib in 'mscorlib','System','System.Core','System.Drawing','System.Windows.Forms','System.IO.Compression','System.Net.Http'){$flags+="/reference:$fx/$lib.dll"}
foreach ($lib in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'){
    $flags+="/reference:$wv/lib/net462/$lib"
    $flags+="/resource:$wv/lib/net462/$lib,$lib"
}
foreach ($file in 'WebView2.LICENSE.txt','WebView2.NOTICE.txt','SOURCES.txt'){$flags+="/resource:Resources/$file,$file"}
$flags+='/resource:bin/LampaRoom.exe,LampaRoom.exe','/resource:Room/Go.LICENSE.txt,Go.LICENSE.txt'
if($TestStartup){$flags+='/define:QA,CHECKSTART';$flags+='StartupTest.cs'}elseif($TestDevices){$flags+='/define:QA,DEVICE_TEST';$flags+='DeviceTest.cs'}elseif($TestPlayer){$flags+='/define:QA';$flags+='PlayerTest.cs'}elseif($Test){$flags+='/define:QA';$flags+='Test.cs'}
$flags+="/reference:$fx/System.Web.Extensions.dll"
$flags+='/resource:Resources/start.html,start.html','/resource:Resources/web/palette.js,palette.js','/resource:Resources/web/icons/iskra.svg,iskra.svg'
if($TestConnection){$flags+='/target:exe','/main:ConnectionTest','ConnectionTest.cs'}
dotnet $compiler @flags App.cs Window.cs RoomWindow.cs Library.cs ServerWindow.cs LocalServer.cs Devices.cs
if ($LASTEXITCODE) {throw 'Compilation failed'}
$assembly=[Reflection.Assembly]::Load([IO.File]::ReadAllBytes((Resolve-Path $out).Path))
$resources=$assembly.GetManifestResourceNames()
if(($resources -match 'TorrServer|defaults\.json') -or ($resources -match '\.exe$' | Where-Object {$_ -ne 'LampaRoom.exe'})){
    throw 'Unexpected application embedded in ISKRA'
}
Get-Item $out | Select-Object Name,Length
if($TestConnection) {
    & (Resolve-Path $out).Path
    if($LASTEXITCODE){throw 'Connection tests failed'}
}
} finally { Pop-Location }
