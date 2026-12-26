param(
  [string]$DeformAddon = $env:PLAYFORGE_MATERIAL_DEFORM_DIR,
  [switch]$ResolveOnly
)
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$link = Join-Path $project 'addons\playforge_material_deform'
if (-not $DeformAddon) {
  $DeformAddon = Join-Path $project '..\..\..\..\Godot-Material-Deform\playforge\rendering\addons\playforge_material_deform'
}
$source = Get-Item -LiteralPath $DeformAddon
if ($source.LinkType) { $source = Get-Item -LiteralPath @($source.Target)[0] }
foreach ($file in @('runtime\deform_binder.gd', 'shaders\damage.gdshaderinc')) {
  if (-not (Test-Path -LiteralPath (Join-Path $source.FullName $file) -PathType Leaf)) {
    throw "Missing $file in -DeformAddon $($source.FullName)"
  }
}
if ($ResolveOnly) { return $source.FullName }

# Never replace another checkout's link or a local directory.
$existing = Get-Item -LiteralPath $link -Force -ErrorAction SilentlyContinue
if ($existing) {
  if ($existing.LinkType -ne 'Junction' -or @($existing.Target)[0] -ne $source.FullName) {
    throw "Refusing to replace existing path: $link"
  }
} else {
  New-Item -ItemType Directory -Path (Split-Path $link) -Force | Out-Null
  New-Item -ItemType Junction -Path $link -Target $source.FullName | Out-Null
}
Write-Host "$link -> $($source.FullName)"
