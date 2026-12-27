# Run from any folder with Rive CLI and FFmpeg on PATH.
param([switch]$Original, [switch]$Ultimates)
$names = if ($Original) { 'Ink','Pop','Porcelain' } else { 'Gale','Volt','Frost' }
$comparison = if ($Original) { 'comparison' } else { 'elements' }
$poster = if ($Original) { 'cover' } else { 'burst' }
$sheet = if ($Original) { 'styles' } else { 'powers' }
$frame = if ($Original) { 42 } else { 45 }
if ($Ultimates) {
    $names = 'Anime','Cartoon'
    $comparison = 'ultimates'
    $poster = 'ultimate'
    $sheet = 'characters'
    $frame = 46
}
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    New-Item -ItemType Directory -Path 'rive/build','previews' -Force | Out-Null
    rive rive --verify
    if ($LASTEXITCODE -ne 0) { throw 'Rive verification failed' }
    $inspection = rive inspect rive --json | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $inspection.problems.Count) { throw 'Check rive inspect rive --json' }
    foreach ($name in $names) {
        $frames = "rive/build/$name"
        New-Item -ItemType Directory -Path $frames -Force | Out-Null
        $commands = for ($n=0; $n -lt 180; $n++) {
            if ($n -gt 0) { 'advance 2' }
            'screenshot {0}/{1:D3}.png' -f $frames,$n
        }
        $commands | Set-Content -Encoding ascii -LiteralPath "$frames/capture.txt"
        Write-Output "Rendering $name"
        rive rive "--artboard=$name" "--commands=$frames/capture.txt" *> "$frames/render.log"
        if ($LASTEXITCODE -ne 0 -or (Select-String -LiteralPath "$frames/render.log" -Pattern '^err | console ' -Quiet)) {
            throw "Check $frames/render.log"
        }
        ffmpeg -v error -y -framerate 30 -i "$frames/%03d.png" -frames:v 180 -an -c:v libx264 -preset fast -crf 16 -pix_fmt yuv420p -movflags +faststart "previews/$name.mp4"
        if ($LASTEXITCODE -ne 0) { throw "Encoding failed for $name" }
    }
    if ($Ultimates) {
        ffmpeg -v error -y -i previews/Anime.mp4 -i previews/Cartoon.mp4 -filter_complex "[0:v][1:v]hstack=inputs=2" -c:v libx264 -preset fast -crf 16 -pix_fmt yuv420p -movflags +faststart previews/ultimates.mp4
    } else {
        ffmpeg -v error -y -i "previews/$($names[0]).mp4" -i "previews/$($names[1]).mp4" -i "previews/$($names[2]).mp4" -filter_complex "[0:v][1:v][2:v]hstack=inputs=3,scale=1920:360" -c:v libx264 -preset fast -crf 16 -pix_fmt yuv420p -movflags +faststart "previews/$comparison.mp4"
    }
    if ($LASTEXITCODE -ne 0) { throw 'Comparison encoding failed' }
    ffmpeg -y -loglevel error -i "rive/build/$($names[0])/0$frame.png" -q:v 2 "previews/$poster.jpg"
    if ($LASTEXITCODE -ne 0) { throw 'Poster encoding failed' }
    ffmpeg -y -loglevel error -i "previews/$comparison.mp4" -vf "select='eq(n,$frame)+eq(n,142)',scale=1440:-2,tile=1x2" -frames:v 1 -q:v 2 "previews/$sheet.jpg"
    if ($LASTEXITCODE -ne 0) { throw 'Style sheet encoding failed' }
} finally {
    Pop-Location
}
