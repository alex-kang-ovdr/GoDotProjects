// Pure browser/Node ES module for exporting selected SoulWorker character assets
// as JSON manifest, UTF-8 BOM RFC-4180 CSV, or a PowerShell 5.1 copy script.

export const CSV_COLUMNS = [
  'groupId',
  'domain',
  'character',
  'tier',
  'groupName',
  'path',
  'assetType',
  'availability',
  'diskBytes',
  'shaders',
];

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return `"${str}"`;
}

function escapePsSingleQuote(value) {
  return String(value ?? '').replaceAll("'", "''");
}

export function buildSelectionManifest(selectedGroups = [], matchingFiles = [], options = {}) {
  let onDiskCount = 0;
  let diskAndAssetlibCount = 0;
  let diskOnlyCount = 0;
  let assetlibOnlyCount = 0;
  let totalDiskBytes = 0;

  const files = matchingFiles.map(item => {
    const avail = item.availability || 'assetlib_only';
    const bytes = Number(item.diskBytes ?? item.bytes ?? 0);
    if (avail === 'disk+assetlib') {
      diskAndAssetlibCount++;
      onDiskCount++;
      totalDiskBytes += bytes;
    } else if (avail === 'disk_only') {
      diskOnlyCount++;
      onDiskCount++;
      totalDiskBytes += bytes;
    } else {
      assetlibOnlyCount++;
    }
    return {
      groupId: item.groupId || '',
      domain: item.domain || '',
      character: item.character || 'COMMON',
      tier: item.tier || '',
      groupName: item.groupName || '',
      path: item.path || '',
      assetType: item.assetType || item.type || '',
      availability: avail,
      diskBytes: bytes,
      shaders: Array.isArray(item.shaders)
        ? item.shaders
        : (typeof item.shaders === 'string' && item.shaders ? item.shaders.split('|').filter(Boolean) : []),
    };
  });

  return {
    schemaVersion: 1,
    createdAt: options.createdAt || new Date().toISOString(),
    sourceRoot: options.sourceRoot || 'h:\\내 드라이브\\SoulWorker',
    categories: Array.isArray(options.categories) ? options.categories : [],
    summary: {
      selectedGroupCount: selectedGroups.length,
      fileCount: files.length,
      onDiskCount,
      diskAndAssetlibCount,
      diskOnlyCount,
      assetlibOnlyCount,
      totalDiskBytes,
    },
    selections: selectedGroups.map(g => ({
      id: g.id,
      domain: g.domain,
      character: g.character,
      tier: g.tier,
      name: g.name,
      availability: g.availability,
      totalCount: g.totalCount,
      onDiskCount: g.onDiskCount,
      assetlibOnlyCount: g.assetlibOnlyCount,
      diskBytes: g.diskBytes,
    })),
    files,
  };
}

export function buildSelectionCsv(rows = []) {
  const lines = [CSV_COLUMNS.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    const shaderStr = Array.isArray(row.shaders) ? row.shaders.join('|') : String(row.shaders ?? '');
    const record = {
      groupId: row.groupId ?? '',
      domain: row.domain ?? '',
      character: row.character ?? '',
      tier: row.tier ?? '',
      groupName: row.groupName ?? '',
      path: row.path ?? '',
      assetType: row.assetType ?? row.type ?? '',
      availability: row.availability ?? '',
      diskBytes: row.diskBytes ?? row.bytes ?? 0,
      shaders: shaderStr,
    };
    lines.push(CSV_COLUMNS.map(col => escapeCsvCell(record[col])).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

export function buildPowerShellCopyScript(rows = [], sourceRoot = 'h:\\내 드라이브\\SoulWorker') {
  const uniquePaths = [...new Set(rows.map(r => String(r.path || '').replace(/\\/g, '/').replace(/^\/+/, '')).filter(Boolean))];
  const listBody = uniquePaths.map(p => `  '${escapePsSingleQuote(p)}'`).join(',\r\n');

  return [
    '# SoulWorker Character Asset Collection Script (PowerShell 5.1+)',
    `# Generated files: ${uniquePaths.length}`,
    'param(',
    `  [string]$SourceRoot = '${escapePsSingleQuote(sourceRoot)}',`,
    "  [string]$DestRoot = '.\\SoulWorker-Collected'",
    ')',
    '',
    "$ErrorActionPreference = 'Stop'",
    '',
    '$Files = @(',
    listBody,
    ')',
    '',
    '$Copied = 0',
    '$Missing = 0',
    '$MissingList = New-Object System.Collections.Generic.List[string]',
    '',
    'if (-not (Test-Path -LiteralPath $SourceRoot)) {',
    '  Write-Error "SourceRoot not found: $SourceRoot"',
    '  exit 1',
    '}',
    '',
    'New-Item -ItemType Directory -Path $DestRoot -Force | Out-Null',
    '',
    'foreach ($rel in $Files) {',
    "  $winRel = $rel -replace '/', '\\'",
    '  $src = Join-Path $SourceRoot $winRel',
    '  $dst = Join-Path $DestRoot $winRel',
    '  if (Test-Path -LiteralPath $src -PathType Leaf) {',
    '    $parent = Split-Path -Parent $dst',
    '    if ($parent -and -not (Test-Path -LiteralPath $parent)) {',
    '      New-Item -ItemType Directory -Path $parent -Force | Out-Null',
    '    }',
    '    Copy-Item -LiteralPath $src -Destination $dst -Force',
    '    $Copied++',
    '  } else {',
    '    $Missing++',
    '    $MissingList.Add($rel) | Out-Null',
    '    Write-Warning "[MISSING / assetlib_only] $rel"',
    '  }',
    '}',
    '',
    'Write-Host ""',
    'Write-Host "Collection complete -> $DestRoot" -ForegroundColor Green',
    'Write-Host "  Total requested : $($Files.Count)"',
    'Write-Host "  Copied (on disk): $Copied"',
    'Write-Host "  Missing (index) : $Missing"',
    'if ($Missing -gt 0) {',
    "  $reportPath = Join-Path $DestRoot 'missing-assets.txt'",
    '  $MissingList | Set-Content -LiteralPath $reportPath -Encoding UTF8',
    '  Write-Host "  Missing log     : $reportPath"',
    '}',
    '',
  ].join('\r\n');
}

export function triggerDownload(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
