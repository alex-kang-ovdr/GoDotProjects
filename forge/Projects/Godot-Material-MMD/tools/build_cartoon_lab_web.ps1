param(
  [string]$Engine = 'D:\Github\GoDotProjects\Godot_v4.7.2-stable_win64_console.exe',
  [switch]$PublicOnly,
  [switch]$Experiment,
  [string]$Profile = $env:CARTOON_PROFILE
)
$ErrorActionPreference = 'Stop'

$projRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$webSrc = (Resolve-Path (Join-Path $projRoot '..\..\..\hub\web\user\Experiments\ezcloth-cartoon')).Path
$outRoot = 'D:\Github\output\ezcloth-cartoon-lab'
$stage = Join-Path $outRoot 'stage'
$webOut = Join-Path $outRoot 'web'
$assetsSrc = Join-Path $outRoot 'assets'
$logs = Join-Path $outRoot 'qa'

foreach ($d in @($stage, $webOut, "$webOut\engine", "$webOut\assets", "$webOut\docs", $logs)) {
  New-Item -ItemType Directory -Force -Path $d | Out-Null
}

# Clean stage cartoon_lab + addons to guarantee zero stale files
foreach ($sub in @('cartoon_lab', 'addons')) {
  $p = Join-Path $stage $sub
  if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force }
}

Copy-Item -LiteralPath (Join-Path $projRoot 'cartoon_lab') -Destination (Join-Path $stage 'cartoon_lab') -Recurse -Force
Copy-Item -LiteralPath (Join-Path $projRoot 'addons\playforge_material_mmd') -Destination (Join-Path $stage 'addons\playforge_material_mmd') -Recurse -Force

$lodResSrc = Join-Path $assetsSrc 'cartoon_lab_lod.res'
if (-not (Test-Path -LiteralPath $lodResSrc)) { throw "Missing LOD resource: $lodResSrc" }
Copy-Item -LiteralPath $lodResSrc -Destination (Join-Path $stage 'cartoon_lab\cartoon_lab_lod.res') -Force

if (-not $PublicOnly) {
  $researchLodSrc = Join-Path $assetsSrc 'cartoon_lab_lod_research.res'
  if (-not (Test-Path -LiteralPath $researchLodSrc)) { throw "Missing research LOD resource: $researchLodSrc" }
  Copy-Item -LiteralPath $researchLodSrc -Destination (Join-Path $stage 'cartoon_lab\cartoon_lab_lod_research.res') -Force
}

# Sync shared EzCloth native/WASM binaries if missing in stage
$binDir = Join-Path $stage 'addons\playforge_material_mmd\bin'
if (-not (Test-Path -LiteralPath (Join-Path $binDir 'ezcloth.wasm'))) {
  python (Join-Path $projRoot 'tools\sync_ezcloth_extension.py') --project-root $stage
  if ($LASTEXITCODE -ne 0) { throw 'Failed to sync shared EzCloth binaries' }
}

$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText((Join-Path $stage 'project.godot'), @"
config_version=5

[application]

config/name="EzCloth Cartoon Lab"
run/main_scene="res://cartoon_lab/cartoon_lab.tscn"
config/features=PackedStringArray("4.7", "GL Compatibility")

[display]

window/size/viewport_width=450
window/size/viewport_height=720
window/handheld/orientation=6

[input_devices]

pointing/emulate_mouse_from_touch=false

[physics]

common/max_physics_steps_per_frame=2

[rendering]

renderer/rendering_method="gl_compatibility"
driver/depth_prepass/enable=false
environment/defaults/default_clear_color=Color(0.06, 0.09, 0.13, 1)
"@, $utf8NoBom)

[System.IO.File]::WriteAllText((Join-Path $stage 'export_presets.cfg'), @"
[preset.0]

name="Web"
platform="Web"
runnable=true
export_filter="all_resources"
include_filter="*.gdshader,*.gdshaderinc,*.json,*.res"
exclude_filter=""
export_path=""
script_export_mode=2

[preset.0.options]

variant/extensions_support=true
variant/thread_support=false
vram_texture_compression/for_desktop=true
vram_texture_compression/for_mobile=false
html/export_icon=false
html/canvas_resize_policy=2
html/focus_canvas_on_start=false
progressive_web_app/enabled=false
"@, $utf8NoBom)

Write-Host 'Importing staged Cartoon Lab project ...'
$imp = Start-Process -FilePath $Engine -WorkingDirectory $stage -ArgumentList '--headless --path . --editor --import --quit' -WindowStyle Hidden -Wait -PassThru -RedirectStandardOutput "$logs\import.log" -RedirectStandardError "$logs\import.err"
if ($imp.ExitCode -ne 0) {
  Get-Content "$logs\import.err" -Head 30
  throw "Godot import failed (rc=$($imp.ExitCode))"
}

Write-Host 'Exporting Cartoon Lab Web bundle ...'
$exp = Start-Process -FilePath $Engine -WorkingDirectory $stage -ArgumentList "--headless --path . --export-release Web `"$webOut\engine\index.html`"" -WindowStyle Hidden -Wait -PassThru -RedirectStandardOutput "$logs\export.log" -RedirectStandardError "$logs\export.err"
if ($exp.ExitCode -ne 0) {
  Get-Content "$logs\export.err" -Head 30
  throw "Godot export failed (rc=$($exp.ExitCode))"
}
$errHits = Select-String -Path "$logs\export.err" -Pattern 'ERROR:|SCRIPT ERROR:' -ErrorAction SilentlyContinue
if ($errHits) {
  $errHits | Select-Object -First 15 | ForEach-Object { Write-Error $_.Line }
  throw "Godot export reported script/resource errors"
}

# Copy UI shell, bridge, docs
$shellHtml = Get-Content -LiteralPath (Join-Path $webSrc 'index.html') -Raw -Encoding UTF8
if ($PublicOnly -and -not $shellHtml.Contains('data-public')) {
  $shellHtml = $shellHtml.Replace('<html lang="ko">', '<html lang="ko" data-public>')
}
[System.IO.File]::WriteAllText((Join-Path $webOut 'index.html'), $shellHtml, $utf8NoBom)
Copy-Item -LiteralPath (Join-Path $webSrc 'bridge.js') -Destination (Join-Path $webOut 'engine\bridge.js') -Force
Copy-Item -Path (Join-Path $webSrc 'docs\*') -Destination (Join-Path $webOut 'docs') -Recurse -Force
foreach ($metaFile in @('experiment.json', 'thumbnail.png')) {
  $srcMeta = Join-Path $webSrc $metaFile
  if (Test-Path -LiteralPath $srcMeta) {
    Copy-Item -LiteralPath $srcMeta -Destination (Join-Path $webOut $metaFile) -Force
  }
}

$engHtmlPath = Join-Path $webOut 'engine\index.html'
$engHtml = Get-Content -LiteralPath $engHtmlPath -Raw -Encoding UTF8
if (-not $engHtml.Contains('src="bridge.js"')) {
  $engHtml = $engHtml.Replace('</head>', '<script src="bridge.js"></script></head>')
  [System.IO.File]::WriteAllText($engHtmlPath, $engHtml, $utf8NoBom)
}

# Copy strictly allowlisted assets (CC0-only when -PublicOnly, else CC0 + 5 local R&D characters)
$assetFiles = @(
  'shino.glb', 'shino_ezcloth.json', 'shino_manifest.json',
  'vita.glb', 'vita_ezcloth.json', 'vita_manifest.json',
  'vivi.glb', 'vivi_ezcloth.json', 'vivi_manifest.json',
  'licenses.json'
)
$researchSlugs = @('firefly', 'furina', 'kiana_hof', 'ellen_campus', 'nocturne')
if ($PublicOnly) {
  foreach ($rs in $researchSlugs) {
    foreach ($suf in @('.glb', '_ezcloth.json', '_manifest.json', '_thumb.jpg')) {
      $stale = Join-Path $webOut "assets\$rs$suf"
      if (Test-Path -LiteralPath $stale) { Remove-Item -LiteralPath $stale -Force }
    }
  }
} else {
  foreach ($rs in $researchSlugs) {
    $assetFiles += @("$rs.glb", "${rs}_ezcloth.json", "${rs}_manifest.json", "${rs}_thumb.jpg")
  }
}
foreach ($af in $assetFiles) {
  $srcA = Join-Path $assetsSrc $af
  if (-not (Test-Path -LiteralPath $srcA)) { throw "Missing Cartoon Lab asset: $srcA" }
  Copy-Item -LiteralPath $srcA -Destination (Join-Path $webOut "assets\$af") -Force
}

$hashMap = [ordered]@{}
$engineCacheFiles = @(
  'engine/index.js',
  'engine/index.wasm',
  'engine/index.side.wasm',
  'engine/index.pck',
  'engine/ezcloth.wasm',
  'engine/index.png',
  'engine/index.audio.worklet.js',
  'engine/index.audio.position.worklet.js'
)
foreach ($rel in $engineCacheFiles) {
  $fp = Join-Path $webOut ($rel -replace '/', '\')
  if (Test-Path -LiteralPath $fp) {
    $hashMap[$rel] = (Get-FileHash -LiteralPath $fp -Algorithm SHA256).Hash.Substring(0, 12).ToLowerInvariant()
  }
}
Get-ChildItem -LiteralPath (Join-Path $webOut 'assets') -File |
  Where-Object { $_.Extension -eq '.glb' -or $_.Name.EndsWith('_thumb.jpg') } |
  Sort-Object Name |
  ForEach-Object {
    $rel = "assets/$($_.Name)"
    $hashMap[$rel] = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.Substring(0, 12).ToLowerInvariant()
  }
$swSrc = Get-Content -LiteralPath (Join-Path $webSrc 'sw.js') -Raw -Encoding UTF8
$hashJson = ($hashMap | ConvertTo-Json -Compress)
$swOut = $swSrc.Replace('const ASSET_HASHES = {};', "const ASSET_HASHES = $hashJson;")
[System.IO.File]::WriteAllText((Join-Path $webOut 'sw.js'), $swOut, $utf8NoBom)

$required = @(
  'index.html', 'sw.js',
  'docs\cartoon.html', 'docs\cutting.html', 'docs\bending.html', 'docs\license.html',
  'engine\index.html', 'engine\index.js', 'engine\index.pck', 'engine\index.wasm', 'engine\index.side.wasm', 'engine\ezcloth.wasm', 'engine\bridge.js',
  'assets\shino.glb', 'assets\vita.glb', 'assets\vivi.glb', 'assets\licenses.json'
)
if (-not $PublicOnly) {
  foreach ($rs in $researchSlugs) { $required += @("assets\$rs.glb", "assets\${rs}_thumb.jpg") }
}
foreach ($rel in $required) {
  $fp = Join-Path $webOut $rel
  if (-not (Test-Path -LiteralPath $fp) -or (Get-Item -LiteralPath $fp).Length -le 0) {
    throw "Missing Cartoon Lab web artifact: $fp"
  }
}

Write-Host "=== Cartoon Lab Web Bundle Ready ($(if ($PublicOnly) { 'CC0-only' } else { 'CC0 + Local R&D' })) ==="
Get-ChildItem (Join-Path $webOut 'engine') | Select-Object Name, Length
Get-ChildItem (Join-Path $webOut 'assets') | Select-Object Name, Length

if ($Experiment) {
  if (-not $Profile) { $Profile = Join-Path $outRoot 'cartoon-profile.json' }
  node (Join-Path $projRoot 'tools\freeze_cartoon.mjs') $webOut $Profile
  if ($LASTEXITCODE -ne 0) { throw 'Could not freeze saved cartoon graph settings' }
}
