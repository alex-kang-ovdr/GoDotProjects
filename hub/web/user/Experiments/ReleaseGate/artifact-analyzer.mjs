/** ReleaseGate bounded, local-only artifact inspection. Never executes uploaded code. */
export const ANALYZER_VERSION = '1.0.2';
export const ARTIFACT_LIMITS = Object.freeze({
  inputBytes: 128 * 1024 * 1024, entries: 12000, expandedBytes: 512 * 1024 * 1024,
  entryBytes: 256 * 1024 * 1024, compressionRatio: 300, inspectedBytes: 64 * 1024 * 1024,
  textBytes: 2 * 1024 * 1024, manifestBytes: 4 * 1024 * 1024, elfBytes: 32 * 1024 * 1024,
  textFiles: 500, nativeFiles: 80, xmlNodes: 20000, xmlDepth: 64
});
const ANDROID_NS = 'http://schemas.android.com/apk/res/android';
const UTF8 = new TextDecoder('utf-8', { fatal: true });
const TEXT_EXT = /\.(?:m?js|cjs|jsx|ts|tsx|html?|json|css|gd|lua|godot|cfg|xml|txt)$/i;
const OPAQUE_EXT = /\.(?:pck|wasm|dex|so|arsc|dll|exe|pak|bin|aab)$/i;
const SKIP_PATH = /(?:^|\/)(?:node_modules|\.git|\.godot|vendor|coverage|__MACOSX)(?:\/|$)/;
const SECRET_PATH = /(?:^|\/)(?:\.env(?:\..*)?|[^/]*\.(?:pem|key|keystore|jks|p12|pfx)|credentials(?:\.[^/]*)?|secrets?(?:\.[^/]*)?)(?:\/|$)/i;
const KNOWN_ANDROID_ATTRIBUTES = {
  0x01010001: 'label', 0x01010003: 'name', 0x01010006: 'permission',
  0x0101000e: 'enabled', 0x0101000f: 'debuggable', 0x01010010: 'exported',
  0x01010202: 'targetActivity', 0x0101020c: 'minSdkVersion', 0x0101021b: 'versionCode', 0x0101021c: 'versionName',
  0x01010270: 'targetSdkVersion', 0x01010280: 'allowBackup',
  0x010104ea: 'extractNativeLibs', 0x010104ec: 'usesCleartextTraffic',
  0x01010527: 'networkSecurityConfig', 0x01010576: 'versionCodeMajor'
};
const KNOWN_ANDROID_NAMES = new Set(Object.values(KNOWN_ANDROID_ATTRIBUTES));

export class ArtifactError extends Error {
  constructor(code, message) { super(message); this.name = 'ArtifactError'; this.code = code; }
}
function invalid(code, message) { throw new ArtifactError(code, message); }
function range(bytes, offset, length, label = 'data') {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 || offset + length > bytes.length)
    invalid('TRUNCATED', `잘리거나 잘못된 ${label} 범위입니다.`);
}
function view(bytes) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }
function asBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  throw new TypeError('Artifact input must be Uint8Array or ArrayBuffer.');
}
function safeName(value) { return String(value || 'artifact').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 180) || 'artifact'; }
function decode(bytes, label = 'UTF-8 text') {
  try { return UTF8.decode(bytes); } catch { invalid('ENCODING', `${label}을 UTF-8로 해석할 수 없습니다.`); }
}
async function sha256(bytes) {
  if (globalThis.crypto?.subtle) {
    const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(hash)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  if (globalThis.process?.versions?.node) {
    const { createHash } = await import('node:crypto');
    return createHash('sha256').update(bytes).digest('hex');
  }
  invalid('HASH_UNAVAILABLE', 'SHA-256 기능이 없는 환경입니다. HTTPS 또는 지원되는 Node.js에서 실행하세요.');
}
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  return table;
})();
export function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

async function inflate(bytes, expected) {
  if (globalThis.process?.versions?.node) {
    const { inflateRawSync } = await import('node:zlib');
    try {
      const result = inflateRawSync(bytes, { maxOutputLength: Math.max(1, expected) });
      if (result.length !== expected) invalid('ZIP_SIZE', 'ZIP 압축 해제 크기가 선언과 다릅니다.');
      return new Uint8Array(result.buffer, result.byteOffset, result.byteLength);
    } catch (error) {
      if (error instanceof ArtifactError) throw error;
      invalid('ZIP_DEFLATE', 'ZIP Deflate 스트림이 손상되었거나 크기 제한을 넘었습니다.');
    }
  }
  if (typeof DecompressionStream !== 'function') invalid('DEFLATE_UNAVAILABLE', '이 브라우저는 Deflate 해제를 지원하지 않습니다. CLI를 사용하세요.');
  let reader;
  try {
    reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const chunks = []; let total = 0;
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      total += value.byteLength;
      if (total > expected) { await reader.cancel(); invalid('ZIP_SIZE', 'ZIP 압축 해제 크기가 선언을 넘었습니다.'); }
      chunks.push(value);
    }
    if (total !== expected) invalid('ZIP_SIZE', 'ZIP 압축 해제 크기가 선언과 다릅니다.');
    const result = new Uint8Array(total); let at = 0;
    for (const chunk of chunks) { result.set(chunk, at); at += chunk.byteLength; }
    return result;
  } catch (error) {
    if (reader) { try { await reader.cancel(); } catch {} }
    if (error instanceof ArtifactError) throw error;
    invalid('ZIP_DEFLATE', '브라우저에서 ZIP Deflate를 해제하지 못했습니다. 손상 여부를 확인하거나 CLI를 사용하세요.');
  }
}
function canonicalPath(name) {
  if (!name || name.includes('\\') || /^[A-Za-z]:/.test(name) || name.startsWith('/') || /[\u0000-\u001f\u007f]/.test(name))
    invalid('ZIP_PATH', 'ZIP에 허용되지 않는 파일 경로가 있습니다.');
  const parts = name.split('/');
  if (parts.includes('..')) invalid('ZIP_PATH', 'ZIP 경로에 상위 디렉터리 이동이 포함되어 있습니다.');
  const result = parts.filter(p => p && p !== '.').join('/').normalize('NFC') + (name.endsWith('/') ? '/' : '');
  if (!result || result === '/') invalid('ZIP_PATH', 'ZIP 파일 이름이 비어 있습니다.');
  return result;
}
function validateExtra(bytes, start, length, { allowAlignedZeroTail = false } = {}) {
  const dv = view(bytes); let pos = start;
  range(bytes, start, length, 'ZIP extra');
  while (pos < start + length) {
    if (pos + 4 > start + length) {
      // Android zipalign can append 1–3 zero bytes to a stored entry's local
      // extra field. Accept only this short tail when the data is 4-byte aligned.
      // Central extras and nonzero/misaligned/deflated local tails stay strict.
      if (allowAlignedZeroTail && bytes.subarray(pos, start + length).every(byte => byte === 0))
        return { offset: pos, bytes: start + length - pos };
      invalid('ZIP_EXTRA', 'ZIP extra 필드가 잘렸습니다.');
    }
    const id = dv.getUint16(pos, true), len = dv.getUint16(pos + 2, true); pos += 4;
    if (pos + len > start + length) invalid('ZIP_EXTRA', 'ZIP extra 필드 길이가 잘못되었습니다.');
    if (id === 0x0001) invalid('ZIP64', 'ZIP64는 이 분석기에서 지원하지 않습니다. 파일을 나누거나 표준 ZIP을 사용하세요.');
    pos += len;
  }
  return null;
}

function readZip(bytes) {
  const dv = view(bytes); let eocd = -1;
  for (let p = bytes.length - 22, min = Math.max(0, bytes.length - 65557); p >= min; p--) {
    if (dv.getUint32(p, true) === 0x06054b50 && p + 22 + dv.getUint16(p + 20, true) === bytes.length) { eocd = p; break; }
  }
  if (eocd < 0) invalid('ZIP_EOCD', '완전한 ZIP 중앙 디렉터리를 찾지 못했습니다.');
  if (eocd >= 20 && dv.getUint32(eocd - 20, true) === 0x07064b50) invalid('ZIP64', 'ZIP64는 지원하지 않습니다.');
  const disk = dv.getUint16(eocd + 4, true), cdDisk = dv.getUint16(eocd + 6, true);
  const diskCount = dv.getUint16(eocd + 8, true), count = dv.getUint16(eocd + 10, true);
  const cdSize = dv.getUint32(eocd + 12, true), cdOffset = dv.getUint32(eocd + 16, true);
  if (disk || cdDisk || diskCount !== count) invalid('ZIP_MULTI_DISK', '분할 ZIP은 지원하지 않습니다.');
  if (count === 65535 || cdSize === 0xffffffff || cdOffset === 0xffffffff) invalid('ZIP64', 'ZIP64는 지원하지 않습니다.');
  if (!count) invalid('ZIP_EMPTY', '검사할 파일이 없는 ZIP입니다.');
  if (count > ARTIFACT_LIMITS.entries) invalid('ZIP_ENTRIES', `ZIP 항목 제한 ${ARTIFACT_LIMITS.entries}개를 넘었습니다.`);
  range(bytes, cdOffset, cdSize, 'ZIP central directory');
  if (cdOffset + cdSize !== eocd) invalid('ZIP_DIRECTORY', 'ZIP 중앙 디렉터리 범위가 일치하지 않습니다.');
  const entries = [], localExtraPadding = []; const seen = new Set(); let pos = cdOffset, expanded = 0, compressed = 0;
  for (let i = 0; i < count; i++) {
    range(bytes, pos, 46, 'ZIP central header');
    if (dv.getUint32(pos, true) !== 0x02014b50) invalid('ZIP_DIRECTORY', 'ZIP 중앙 디렉터리 항목이 손상되었습니다.');
    const flags = dv.getUint16(pos + 8, true), method = dv.getUint16(pos + 10, true);
    const crc = dv.getUint32(pos + 16, true), packed = dv.getUint32(pos + 20, true), size = dv.getUint32(pos + 24, true);
    const nameLen = dv.getUint16(pos + 28, true), extraLen = dv.getUint16(pos + 30, true), commentLen = dv.getUint16(pos + 32, true);
    const startDisk = dv.getUint16(pos + 34, true), attrs = dv.getUint32(pos + 38, true), localOffset = dv.getUint32(pos + 42, true);
    if (flags & (1 | 64 | 8192)) invalid('ZIP_ENCRYPTED', '암호화된 ZIP 항목은 분석할 수 없습니다.');
    if (method !== 0 && method !== 8) invalid('ZIP_METHOD', `지원하지 않는 ZIP 압축 방식 ${method}입니다.`);
    if (startDisk) invalid('ZIP_MULTI_DISK', '분할 ZIP 항목은 지원하지 않습니다.');
    if ([packed, size, localOffset].includes(0xffffffff)) invalid('ZIP64', 'ZIP64 항목은 지원하지 않습니다.');
    if (((attrs >>> 16) & 0xf000) === 0xa000) invalid('ZIP_SYMLINK', '심볼릭 링크가 있는 ZIP은 분석하지 않습니다.');
    range(bytes, pos + 46, nameLen + extraLen + commentLen, 'ZIP filename');
    const rawName = bytes.subarray(pos + 46, pos + 46 + nameLen), name = canonicalPath(decode(rawName, 'ZIP 파일 이름'));
    if (seen.has(name)) invalid('ZIP_DUPLICATE', 'ZIP에 중복되거나 정규화 후 충돌하는 파일 이름이 있습니다.');
    seen.add(name); validateExtra(bytes, pos + 46 + nameLen, extraLen);
    if (size > ARTIFACT_LIMITS.entryBytes || expanded + size > ARTIFACT_LIMITS.expandedBytes)
      invalid('ZIP_EXPANSION', 'ZIP의 선언된 압축 해제 크기가 안전 한도를 넘었습니다.');
    if (size > 1024 * 1024 && (!packed || size / packed > ARTIFACT_LIMITS.compressionRatio))
      invalid('ZIP_RATIO', 'ZIP 압축률이 분석 안전 한도를 넘었습니다.');
    if (method === 0 && packed !== size) invalid('ZIP_SIZE', '저장 방식 ZIP 항목의 크기가 일치하지 않습니다.');
    range(bytes, localOffset, 30, 'ZIP local header');
    if (dv.getUint32(localOffset, true) !== 0x04034b50) invalid('ZIP_LOCAL', 'ZIP 로컬 헤더가 손상되었습니다.');
    const localFlags = dv.getUint16(localOffset + 6, true), localMethod = dv.getUint16(localOffset + 8, true);
    const localNameLen = dv.getUint16(localOffset + 26, true), localExtraLen = dv.getUint16(localOffset + 28, true);
    range(bytes, localOffset + 30, localNameLen + localExtraLen, 'ZIP local filename');
    const localName = bytes.subarray(localOffset + 30, localOffset + 30 + localNameLen);
    if (localFlags !== flags || localMethod !== method || rawName.length !== localName.length || !rawName.every((b, n) => b === localName[n]))
      invalid('ZIP_LOCAL_MISMATCH', 'ZIP 중앙 디렉터리와 로컬 파일 정보가 다릅니다.');
    const dataOffset = localOffset + 30 + localNameLen + localExtraLen;
    const padding = validateExtra(bytes, localOffset + 30 + localNameLen, localExtraLen, {
      allowAlignedZeroTail: method === 0 && dataOffset % 4 === 0
    });
    if (padding) localExtraPadding.push({ path: name, offset: padding.offset, bytes: padding.bytes,
      dataOffset, compatibility: 'stored-aligned4-local-zero-tail' });
    if (!(flags & 8) && (dv.getUint32(localOffset + 14, true) !== crc || dv.getUint32(localOffset + 18, true) !== packed || dv.getUint32(localOffset + 22, true) !== size))
      invalid('ZIP_LOCAL_MISMATCH', 'ZIP 로컬 크기 또는 CRC가 중앙 디렉터리와 다릅니다.');
    if (dataOffset + packed > cdOffset) invalid('ZIP_OVERLAP', 'ZIP 항목이 중앙 디렉터리와 겹칩니다.');
    range(bytes, dataOffset, packed, 'ZIP compressed data');
    let localEnd = dataOffset + packed;
    if (flags & 8) {
      range(bytes, localEnd, 12, 'ZIP data descriptor');
      if (dv.getUint32(localEnd, true) === 0x08074b50) localEnd += 4;
      range(bytes, localEnd, 12, 'ZIP data descriptor');
      if (dv.getUint32(localEnd, true) !== crc || dv.getUint32(localEnd + 4, true) !== packed || dv.getUint32(localEnd + 8, true) !== size)
        invalid('ZIP_DESCRIPTOR', 'ZIP 데이터 디스크립터와 중앙 디렉터리가 다릅니다.');
      localEnd += 12;
      if (localEnd > cdOffset) invalid('ZIP_OVERLAP', 'ZIP 데이터 디스크립터가 중앙 디렉터리와 겹칩니다.');
    }
    entries.push({ name, size, compressedSize: packed, method, crc, localOffset, dataOffset, localEnd, directory: name.endsWith('/') });
    expanded += size; compressed += packed; pos += 46 + nameLen + extraLen + commentLen;
  }
  if (pos !== cdOffset + cdSize) invalid('ZIP_DIRECTORY', 'ZIP 항목 수와 중앙 디렉터리 크기가 일치하지 않습니다.');
  const ordered = [...entries].sort((a, b) => a.localOffset - b.localOffset);
  for (let i = 1; i < ordered.length; i++) if (ordered[i].localOffset < ordered[i - 1].localEnd)
    invalid('ZIP_OVERLAP', 'ZIP 항목의 로컬 데이터 범위가 겹칩니다.');
  let inspectedBytes = 0; const inspected = new Set();
  return {
    entries, expandedBytes: expanded, compressedBytes: compressed, centralDirectoryOffset: cdOffset, localExtraPadding,
    async extract(entry, limit) {
      if (entry.size > limit || inspectedBytes + entry.size > ARTIFACT_LIMITS.inspectedBytes) return null;
      const packed = bytes.subarray(entry.dataOffset, entry.dataOffset + entry.compressedSize);
      const data = entry.method === 0 ? packed : await inflate(packed, entry.size);
      if (data.length !== entry.size || crc32(data) !== entry.crc) invalid('ZIP_CRC', '읽은 ZIP 항목의 CRC 또는 크기 검증에 실패했습니다.');
      inspectedBytes += data.length; inspected.add(entry.name); return data;
    },
    get inspectedBytes() { return inspectedBytes; }, get inspectedNames() { return [...inspected]; }
  };
}

function stringPool(bytes, start, headerSize, chunkSize) {
  if (headerSize < 28) invalid('AXML_STRINGS', 'Android 문자열 풀 헤더가 잘렸습니다.');
  const dv = view(bytes), count = dv.getUint32(start + 8, true), styleCount = dv.getUint32(start + 12, true);
  const flags = dv.getUint32(start + 16, true), stringsStart = dv.getUint32(start + 20, true), stylesStart = dv.getUint32(start + 24, true);
  if (count > 50000 || styleCount > 50000 || headerSize + 4 * (count + styleCount) > chunkSize || stringsStart < headerSize + 4 * (count + styleCount) || stringsStart >= chunkSize)
    invalid('AXML_STRINGS', 'Android 문자열 풀 범위가 잘못되었습니다.');
  if (stylesStart && (stylesStart < stringsStart || stylesStart > chunkSize)) invalid('AXML_STRINGS', 'Android 스타일 풀 오프셋이 잘못되었습니다.');
  const end = start + (stylesStart || chunkSize); const strings = [];
  function len8(p) { if (p >= end) invalid('AXML_STRINGS', '문자열 길이가 잘렸습니다.'); const n = bytes[p++]; if (n & 128) { if (p >= end) invalid('AXML_STRINGS', '문자열 길이가 잘렸습니다.'); return [((n & 127) << 8) | bytes[p++], p]; } return [n, p]; }
  function len16(p) { if (p + 2 > end) invalid('AXML_STRINGS', '문자열 길이가 잘렸습니다.'); const n = dv.getUint16(p, true); p += 2; if (n & 0x8000) { if (p + 2 > end) invalid('AXML_STRINGS', '문자열 길이가 잘렸습니다.'); return [((n & 0x7fff) * 65536) + dv.getUint16(p, true), p + 2]; } return [n, p]; }
  for (let i = 0; i < count; i++) {
    let p = start + stringsStart + dv.getUint32(start + headerSize + i * 4, true);
    if (p < start + stringsStart || p >= end) invalid('AXML_STRINGS', 'Android 문자열 오프셋이 잘못되었습니다.');
    if (flags & 0x100) {
      let chars, length; [chars, p] = len8(p); [length, p] = len8(p);
      if (p + length >= end || bytes[p + length] !== 0) invalid('AXML_STRINGS', 'Android UTF-8 문자열이 잘렸습니다.');
      const text = decode(bytes.subarray(p, p + length), 'Android 문자열');
      if (text.length !== chars) invalid('AXML_STRINGS', 'Android UTF-8 문자 수가 일치하지 않습니다.');
      strings.push(text);
    } else {
      let length; [length, p] = len16(p);
      if (length > ARTIFACT_LIMITS.manifestBytes / 2 || p + length * 2 + 2 > end || dv.getUint16(p + length * 2, true) !== 0)
        invalid('AXML_STRINGS', 'Android UTF-16 문자열이 잘렸습니다.');
      try { strings.push(new TextDecoder('utf-16le', { fatal: true }).decode(bytes.subarray(p, p + length * 2))); }
      catch { invalid('AXML_STRINGS', 'Android UTF-16 문자열을 해석할 수 없습니다.'); }
    }
  }
  return strings;
}
function parseBinaryXML(bytes) {
  const dv = view(bytes); range(bytes, 0, 8, 'AXML header');
  if (dv.getUint16(0, true) !== 3 || dv.getUint16(2, true) !== 8 || dv.getUint32(4, true) !== bytes.length)
    invalid('AXML_HEADER', 'Android 바이너리 XML 헤더가 잘못되었습니다.');
  let strings = null, resourceIds = [], root = null, nodeCount = 0; const stack = [], warnings = [];
  const str = index => { if (!strings || index >= strings.length) invalid('AXML_INDEX', 'Android 문자열 인덱스가 잘못되었습니다.'); return strings[index]; };
  for (let pos = 8; pos < bytes.length;) {
    range(bytes, pos, 8, 'AXML chunk');
    const type = dv.getUint16(pos, true), header = dv.getUint16(pos + 2, true), size = dv.getUint32(pos + 4, true);
    if (header < 8 || size < header || pos + size > bytes.length) invalid('AXML_CHUNK', 'Android XML 청크 길이가 잘못되었습니다.');
    if (type === 1) { if (strings) invalid('AXML_STRINGS', '중복된 Android 문자열 풀입니다.'); strings = stringPool(bytes, pos, header, size); }
    else if (type === 0x180) {
      if (header !== 8 || (size - 8) % 4) invalid('AXML_RESOURCE_MAP', 'Android 리소스 맵이 잘못되었습니다.');
      resourceIds = Array.from({ length: (size - 8) / 4 }, (_, i) => dv.getUint32(pos + 8 + i * 4, true));
    } else if (type === 0x102) {
      if (header !== 16 || size < 36) invalid('AXML_NODE', 'Android XML 시작 태그가 잘렸습니다.');
      const name = str(dv.getUint32(pos + 20, true));
      const attrStart = dv.getUint16(pos + 24, true), attrSize = dv.getUint16(pos + 26, true), attrCount = dv.getUint16(pos + 28, true);
      if (attrStart < 20 || attrSize < 20 || 16 + attrStart + attrSize * attrCount > size) invalid('AXML_ATTRIBUTES', 'Android XML 속성 범위가 잘못되었습니다.');
      const attrs = Object.create(null);
      for (let i = 0; i < attrCount; i++) {
        const p = pos + 16 + attrStart + i * attrSize, nsIndex = dv.getUint32(p, true), nameIndex = dv.getUint32(p + 4, true), raw = dv.getUint32(p + 8, true);
        const ns = nsIndex === 0xffffffff ? '' : str(nsIndex); let attribute = str(nameIndex);
        const valueSize = dv.getUint16(p + 12, true), valueType = bytes[p + 15], data = dv.getUint32(p + 16, true);
        if (valueSize !== 8) invalid('AXML_VALUE', 'Android typed value 크기가 잘못되었습니다.');
        if (ns === ANDROID_NS) {
          const resourceId = resourceIds[nameIndex];
          if (resourceId && KNOWN_ANDROID_ATTRIBUTES[resourceId]) attribute = KNOWN_ANDROID_ATTRIBUTES[resourceId];
          else if (KNOWN_ANDROID_NAMES.has(attribute)) {
            warnings.push('일부 Android 속성의 리소스 ID를 검증하지 못해 해당 값을 확정하지 않았습니다.');
            continue;
          }
          attribute = `android:${attribute}`;
        } else if (ns) attribute = `{${ns}}${attribute}`;
        let value;
        if (valueType === 0x03) value = str(data);
        else if (valueType === 0x12) value = data !== 0;
        else if (valueType === 0x10 || valueType === 0x11) value = data;
        else if (valueType === 0x01 || valueType === 0x02) value = `@0x${data.toString(16).padStart(8, '0')}`;
        else if (raw !== 0xffffffff) value = str(raw);
        else value = null;
        if (Object.hasOwn(attrs, attribute)) invalid('AXML_DUPLICATE_ATTRIBUTE', 'Android XML 속성이 중복되었습니다.');
        attrs[attribute] = value;
      }
      const node = { name, attrs, children: [] };
      if (++nodeCount > ARTIFACT_LIMITS.xmlNodes || stack.length >= ARTIFACT_LIMITS.xmlDepth) invalid('XML_LIMIT', 'XML 크기/깊이 제한을 넘었습니다.');
      if (stack.length) stack.at(-1).children.push(node); else if (root) invalid('XML_ROOT', 'XML 루트가 여러 개입니다.'); else root = node;
      stack.push(node);
    } else if (type === 0x103) {
      if (header !== 16 || size < 24 || !stack.length || stack.at(-1).name !== str(dv.getUint32(pos + 20, true))) invalid('AXML_END', 'Android XML 종료 태그가 일치하지 않습니다.');
      stack.pop();
    } else if (![0x100, 0x101, 0x104].includes(type)) invalid('AXML_CHUNK_TYPE', '지원하지 않는 Android XML 청크입니다.');
    pos += size;
  }
  if (!root || stack.length || root.name !== 'manifest') invalid('XML_ROOT', '완전한 Android manifest 루트를 찾지 못했습니다.');
  return { root, warnings: [...new Set(warnings)], format: 'binary-xml' };
}
function xmlEntities(text) {
  return text.replace(/&([^;]+);/g, (_, token) => {
    const predefined = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    if (Object.hasOwn(predefined, token)) return predefined[token];
    const match = token.match(/^#(x[0-9a-f]+|[0-9]+)$/i);
    if (!match) invalid('XML_ENTITY', '사용자 정의 XML 엔터티는 지원하지 않습니다.');
    const point = match[1][0].toLowerCase() === 'x' ? parseInt(match[1].slice(1), 16) : Number(match[1]);
    if (!Number.isSafeInteger(point) || point < 1 || point > 0x10ffff || point >= 0xd800 && point <= 0xdfff) invalid('XML_ENTITY', '잘못된 XML 문자 참조입니다.');
    return String.fromCodePoint(point);
  });
}
function parseTextXML(bytes) {
  const text = decode(bytes, 'XML').replace(/^\ufeff/, '');
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) invalid('XML_DTD', 'DTD와 외부 XML 엔터티는 지원하지 않습니다.');
  const stack = []; let root = null, cursor = 0, count = 0;
  while (cursor < text.length) {
    const start = text.indexOf('<', cursor);
    if (start < 0) { if (text.slice(cursor).trim()) invalid('XML_TEXT', 'XML 태그 밖에 텍스트가 있습니다.'); break; }
    if (text.slice(cursor, start).trim()) invalid('XML_TEXT', 'Manifest에 지원하지 않는 텍스트 노드가 있습니다.');
    if (text.startsWith('<!--', start)) { const end = text.indexOf('-->', start + 4); if (end < 0) invalid('XML_COMMENT', 'XML 주석이 잘렸습니다.'); cursor = end + 3; continue; }
    if (text.startsWith('<?', start)) { const end = text.indexOf('?>', start + 2); if (end < 0) invalid('XML_PI', 'XML 처리 지시문이 잘렸습니다.'); cursor = end + 2; continue; }
    let end = start + 1, quote = '';
    for (; end < text.length; end++) { const ch = text[end]; if (quote) { if (ch === quote) quote = ''; } else if (ch === '"' || ch === "'") quote = ch; else if (ch === '>') break; else if (ch === '<') invalid('XML_TAG', 'XML 태그가 잘못되었습니다.'); }
    if (end >= text.length) invalid('XML_TAG', 'XML 태그가 잘렸습니다.');
    let body = text.slice(start + 1, end).trim(); cursor = end + 1;
    if (body.startsWith('/')) { const name = body.slice(1).trim(); if (!stack.length || stack.at(-1).node.name !== name) invalid('XML_END', 'XML 종료 태그가 일치하지 않습니다.'); stack.pop(); continue; }
    const selfClosing = body.endsWith('/'); if (selfClosing) body = body.slice(0, -1).trimEnd();
    const nameMatch = body.match(/^([A-Za-z_][\w:.-]*)/); if (!nameMatch) invalid('XML_TAG', 'XML 태그 이름이 잘못되었습니다.');
    const name = nameMatch[1]; let tail = body.slice(name.length); const raw = Object.create(null);
    while (tail.trim()) {
      const match = tail.match(/^\s+([A-Za-z_][\w:.-]*)\s*=\s*(["'])([\s\S]*?)\2/);
      if (!match || Object.hasOwn(raw, match[1]) || match[3].includes('<')) invalid('XML_ATTRIBUTE', 'XML 속성이 잘못되었거나 중복되었습니다.');
      raw[match[1]] = xmlEntities(match[3]); tail = tail.slice(match[0].length);
    }
    const ns = { ...(stack.at(-1)?.ns || {}) }, attrs = Object.create(null);
    for (const [key, value] of Object.entries(raw)) if (key === 'xmlns') ns[''] = value; else if (key.startsWith('xmlns:')) ns[key.slice(6)] = value;
    for (const [key, value] of Object.entries(raw)) {
      if (key === 'xmlns' || key.startsWith('xmlns:')) continue;
      let final = key;
      if (key.includes(':')) { const [prefix, local] = key.split(':'); if (!ns[prefix]) invalid('XML_NAMESPACE', '정의되지 않은 XML 네임스페이스입니다.'); final = ns[prefix] === ANDROID_NS ? `android:${local}` : `{${ns[prefix]}}${local}`; }
      if (Object.hasOwn(attrs, final)) invalid('XML_ATTRIBUTE', '동일한 네임스페이스 속성이 중복되었습니다.'); attrs[final] = value;
    }
    const node = { name, attrs, children: [] };
    if (++count > ARTIFACT_LIMITS.xmlNodes || stack.length >= ARTIFACT_LIMITS.xmlDepth) invalid('XML_LIMIT', 'XML 크기/깊이 제한을 넘었습니다.');
    if (stack.length) stack.at(-1).node.children.push(node); else if (root) invalid('XML_ROOT', 'XML 루트가 여러 개입니다.'); else root = node;
    if (!selfClosing) stack.push({ node, ns });
  }
  if (!root || stack.length || root.name !== 'manifest') invalid('XML_ROOT', '완전한 Android manifest 루트를 찾지 못했습니다.');
  return { root, warnings: [], format: 'text-xml' };
}
function bool(value) { return value === true || value === 'true' ? true : value === false || value === 'false' ? false : null; }
function int(value) { return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : typeof value === 'string' && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null; }
function string(value) { return typeof value === 'string' || typeof value === 'number' ? String(value) : null; }
function attr(node, name) { return node?.attrs[`android:${name}`]; }
function resolvedComponent(pkg, name) { if (!name || name.startsWith('@')) return name || null; return name.startsWith('.') ? (pkg || '') + name : name.includes('.') ? name : pkg ? `${pkg}.${name}` : name; }
export function parseAndroidManifest(input) {
  const bytes = asBytes(input);
  if (bytes.length > ARTIFACT_LIMITS.manifestBytes) invalid('MANIFEST_SIZE', 'Manifest 크기 제한을 넘었습니다.');
  const parsed = bytes.length >= 8 && view(bytes).getUint16(0, true) === 3 ? parseBinaryXML(bytes) : parseTextXML(bytes);
  const { root } = parsed, app = root.children.find(n => n.name === 'application'), sdk = root.children.find(n => n.name === 'uses-sdk');
  const packageId = string(root.attrs.package);
  const components = (app?.children || []).filter(n => ['activity', 'activity-alias', 'service', 'receiver', 'provider'].includes(n.name)).map(n => {
    const filters = n.children.filter(c => c.name === 'intent-filter').map(c => ({
      actions: c.children.filter(x => x.name === 'action').map(x => string(attr(x, 'name'))).filter(Boolean),
      categories: c.children.filter(x => x.name === 'category').map(x => string(attr(x, 'name'))).filter(Boolean)
    }));
    return { type: n.name, name: resolvedComponent(packageId, string(attr(n, 'name'))), targetActivity: resolvedComponent(packageId, string(attr(n, 'targetActivity'))), exported: bool(attr(n, 'exported')), enabled: bool(attr(n, 'enabled')), permission: string(attr(n, 'permission')),
      launcher: filters.some(f => f.actions.includes('android.intent.action.MAIN') && (f.categories.includes('android.intent.category.LAUNCHER') || f.categories.includes('android.intent.category.LEANBACK_LAUNCHER'))), intentFilters: filters };
  });
  return {
    format: parsed.format, packageId, versionName: string(attr(root, 'versionName')), versionCode: string(attr(root, 'versionCode')), versionCodeMajor: string(attr(root, 'versionCodeMajor')),
    minSdk: int(attr(sdk, 'minSdkVersion')), targetSdk: int(attr(sdk, 'targetSdkVersion')),
    debuggable: app && attr(app, 'debuggable') === undefined ? (parsed.warnings.length ? null : false) : bool(attr(app, 'debuggable')),
    usesCleartextTraffic: bool(attr(app, 'usesCleartextTraffic')), extractNativeLibs: bool(attr(app, 'extractNativeLibs')), allowBackup: bool(attr(app, 'allowBackup')),
    networkSecurityConfig: string(attr(app, 'networkSecurityConfig')),
    permissions: [...new Set(root.children.filter(n => /^(uses-permission|uses-permission-sdk-23)$/.test(n.name)).map(n => string(attr(n, 'name'))).filter(Boolean))].sort(),
    applicationEnabled: bool(attr(app, 'enabled')),
    components, launcherActivities: bool(attr(app, 'enabled')) === false ? [] : components.filter(c => c.launcher && c.enabled !== false).map(c => c.name).filter(Boolean),
    parseWarnings: parsed.warnings
  };
}

export function inspectELF(input) {
  const bytes = asBytes(input), dv = view(bytes); range(bytes, 0, 16, 'ELF identifier');
  if (bytes[0] !== 127 || bytes[1] !== 69 || bytes[2] !== 76 || bytes[3] !== 70) invalid('ELF_MAGIC', 'ELF 라이브러리 형식이 아닙니다.');
  const cls = bytes[4], little = bytes[5] === 1;
  if (![1, 2].includes(cls) || ![1, 2].includes(bytes[5])) invalid('ELF_FORMAT', '지원하지 않는 ELF 형식입니다.');
  range(bytes, 0, cls === 2 ? 64 : 52, 'ELF header');
  const number64 = pos => { range(bytes, pos, 8, 'ELF uint64'); const n = dv.getBigUint64(pos, little); if (n > BigInt(Number.MAX_SAFE_INTEGER)) invalid('ELF_RANGE', 'ELF 값이 안전한 정수 범위를 넘었습니다.'); return Number(n); };
  const phoff = cls === 2 ? number64(32) : dv.getUint32(28, little), phentsize = dv.getUint16(cls === 2 ? 54 : 42, little), phnum = dv.getUint16(cls === 2 ? 56 : 44, little);
  if (!phnum || phnum === 65535 || phnum > 4096 || phentsize < (cls === 2 ? 56 : 32)) invalid('ELF_PROGRAM_HEADERS', 'ELF 프로그램 헤더가 없거나 지원 범위를 넘었습니다.');
  range(bytes, phoff, phentsize * phnum, 'ELF program headers');
  const loadSegments = [], gnuRelro = [];
  for (let i = 0; i < phnum; i++) {
    const p = phoff + i * phentsize, type = dv.getUint32(p, little);
    if (type !== 1 && type !== 0x6474e552) continue;
    const offset = cls === 2 ? number64(p + 8) : dv.getUint32(p + 4, little), vaddr = cls === 2 ? number64(p + 16) : dv.getUint32(p + 8, little);
    const fileSize = cls === 2 ? number64(p + 32) : dv.getUint32(p + 16, little), memSize = cls === 2 ? number64(p + 40) : dv.getUint32(p + 20, little), align = cls === 2 ? number64(p + 48) : dv.getUint32(p + 28, little);
    if (offset + fileSize > bytes.length || fileSize > memSize) invalid('ELF_SEGMENT', 'ELF 세그먼트 범위가 잘못되었습니다.');
    if (type === 1) loadSegments.push({ offset, vaddr, fileSize, memSize, alignment: align, aligned16k: align >= 16384 && Number.isInteger(Math.log2(align)) && offset % 16384 === vaddr % 16384 });
    else gnuRelro.push({ offset, vaddr, fileSize, memSize, startAligned16k: vaddr % 16384 === 0, endAligned16k: (vaddr + memSize) % 16384 === 0 });
  }
  if (!loadSegments.length) invalid('ELF_NO_LOAD', 'ELF LOAD 세그먼트가 없습니다.');
  return { bits: cls === 2 ? 64 : 32, endianness: little ? 'little' : 'big', machine: dv.getUint16(18, little), loadSegments, loadAlignment16k: loadSegments.every(s => s.aligned16k), gnuRelro, full16kCompatibility: 'not-tested' };
}
function signingInfo(bytes, zip) {
  const v1SignatureFiles = zip.entries.filter(e => /^META-INF\/[^/]+\.(?:RSA|DSA|EC)$/i.test(e.name)).map(e => e.name).slice(0, 30);
  const offset = zip.centralDirectoryOffset; let blockPresent = false, blockSizeValid = false;
  if (offset >= 24) {
    const magic = new TextDecoder().decode(bytes.subarray(offset - 16, offset));
    if (magic === 'APK Sig Block 42') {
      blockPresent = true;
      const dv = view(bytes), size = dv.getBigUint64(offset - 24, true);
      if (size >= 24n && size <= BigInt(offset - 8)) { const start = offset - Number(size) - 8; blockSizeValid = dv.getBigUint64(start, true) === size; }
    }
  }
  return { presenceOnly: true, v2OrV3BlockPresent: blockPresent, blockSizeValid, v1SignatureFiles, cryptographicallyVerified: false };
}

const SIGNALS = [
  { id: 'ART-JS-PAYMENT', title: '외부 결제·상점 연결 후보', category: 'payment', pattern: /(?:checkout\.stripe\.com|paypal\.com|kakaopay|tosspayments|PortOne|IMP\.request_pay|requestPayment\s*\()/i, detail: '결제 관련 문자열을 찾았습니다. 상품 종류, 스토어 국가와 예외 프로그램, 실제 결제 경로를 확인해야 합니다.' },
  { id: 'ART-JS-BRIDGE', title: '웹·네이티브 브리지 후보', category: 'bridge', pattern: /(?:addJavascriptInterface|JavascriptInterface|webkit\.messageHandlers|ReactNativeWebView|postMessage\s*\(|JavaScriptBridge|JavaScript\.get_interface)/i, detail: '브리지 후보를 찾았습니다. 호출 origin, 허용 명령, 사용자·상품 바인딩과 권한 동의를 실제 호스트에서 확인해야 합니다.' },
  { id: 'ART-MEDIA-YOUTUBE', title: 'YouTube 재생·API 사용 후보', category: 'media', pattern: /(?:youtube(?:-nocookie)?\.com|youtu\.be|youtubei\.googleapis\.com|YT\.Player|youtube_player)/i, detail: 'YouTube 관련 문자열을 찾았습니다. 공식 플레이어/API 이용, UI·광고·재생 제한 및 콘텐츠 권한을 검토해야 합니다.' },
  { id: 'ART-MEDIA-DOWNLOAD', title: '미디어 다운로드 기능 후보', category: 'media', pattern: /(?:yt-dlp|youtube-dl|ytdl-core|downloadVideo|downloadAudio|extractAudio|audioOnly|backgroundPlayback|background_playback)/i, detail: '다운로드·오디오 전용·백그라운드 관련 후보를 찾았습니다. 실제 기능과 서비스 약관 적용 여부를 확인해야 합니다.' },
  { id: 'ART-JS-CLEARTEXT', title: 'HTTP 통신 문자열 후보', category: 'network', pattern: /http:\/\/(?!localhost\b|127\.0\.0\.1\b|www\.w3\.org\b|schemas\.android\.com\b)[a-z0-9.-]+/i, detail: 'HTTP URL 후보를 찾았습니다. 주석·문서·개발 URL인지와 실제 전송 데이터, TLS 적용 여부를 확인해야 합니다.' },
  { id: 'ART-JS-REMOTE-CODE', title: '동적 코드 실행 후보', category: 'content', pattern: /(?:\beval\s*\(|new\s+Function\s*\(|loadstring\s*\(|load_from_buffer\s*\()/i, detail: '동적 실행 후보를 찾았습니다. 로드 대상·서명·권한 경계·심사 공개 범위를 확인해야 합니다. 문자열만으로 정책 위반을 확정하지 않습니다.' }
];
function evidencePath(path, line) { return line ? `${path}:${line}` : path; }
function recordText(text, path, state) {
  state.textCount++;
  for (const rule of SIGNALS) {
    const match = rule.pattern.exec(text); if (!match) continue;
    const evidence = state.signals.get(rule.id) || [];
    if (evidence.length < 12) evidence.push(evidencePath(path, text.slice(0, match.index).split('\n').length));
    state.signals.set(rule.id, evidence);
  }
  if (/(?:^|\/)package\.json$/i.test(path)) {
    try {
      const pkg = JSON.parse(text);
      if (pkg && typeof pkg === 'object' && !Array.isArray(pkg)) state.packages.push({ path, name: typeof pkg.name === 'string' ? pkg.name.slice(0, 160) : null, version: typeof pkg.version === 'string' ? pkg.version.slice(0, 80) : null,
        scripts: pkg.scripts && typeof pkg.scripts === 'object' ? Object.keys(pkg.scripts).slice(0, 100).map(s => s.slice(0, 160)) : [], dependencies: [...new Set([...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {})])].sort().slice(0, 200).map(s => s.slice(0, 180)) });
    } catch { state.invalidPackages.push(path); }
  }
  if (/(?:^|\/)project\.godot$/i.test(path)) {
    const version = text.match(/^config_version\s*=\s*(\d+)/m), name = text.match(/^config\/name\s*=\s*"([^"\r\n]{0,160})"/m), features = text.match(/^config\/features\s*=\s*([^\r\n]{0,250})/m);
    state.forgeProjects.push({ path, configVersion: version ? Number(version[1]) : null, projectName: name?.[1] || null, features: features?.[1] || null });
  }
  if (/(?:^|\/)export_presets\.cfg$/i.test(path)) {
    state.exportPresets.push({ path, platforms: [...new Set([...text.matchAll(/^platform\s*=\s*"([^"\r\n]{1,80})"/gm)].map(m => m[1]))], containsAndroidPreset: /^platform\s*=\s*"Android"/m.test(text) });
  }
}

/** Input validation failures are report findings with metadata.inputError, not app policy verdicts. */
export async function analyzeArtifact(input, options = {}) {
  const bytes = asBytes(input), filename = safeName(options.filename), selected = options.kind || 'auto';
  if (!['auto', 'javascript', 'forge', 'apk'].includes(selected)) throw new TypeError('Unknown artifact kind.');
  const report = {
    schemaVersion: 1, analyzerVersion: ANALYZER_VERSION, kind: selected === 'auto' ? 'unknown' : selected,
    file: { name: filename, size: bytes.length, sha256: null }, inspectedAt: new Date().toISOString(),
    metadata: {}, files: { total: 0, inspected: 0, skipped: 0, textFiles: 0, nativeLibraries: 0, opaqueEntries: 0, samples: [] }, findings: [],
    limitations: ['업로드한 파일의 정적 검사입니다. 앱 실행, 실제 기기, 로그인, 결제, 서버 응답 또는 스토어 콘솔을 시험하지 않았습니다.', '문자열 후보는 실행 경로 또는 정책 위반의 확정 증거가 아닙니다.'],
    coverage: { scope: 'static-artifact', complete: false, allEntriesRead: false, inputBytes: bytes.length, declaredExpandedBytes: 0, inspectedBytes: 0, skippedReasons: [], deviceTested: false, sourceExecuted: false, remoteContentInspected: false }
  };
  const finding = (id, title, status, category, severity, detail, evidence = []) => report.findings.push({ id, title, status, category, severity, detail, evidence });
  let zip;
  try {
    if (!bytes.length) invalid('EMPTY', '빈 파일은 분석할 수 없습니다.');
    if (bytes.length > ARTIFACT_LIMITS.inputBytes) invalid('INPUT_SIZE', `파일 크기가 ${ARTIFACT_LIMITS.inputBytes / 1048576} MiB 제한을 넘었습니다.`);
    report.file.sha256 = await sha256(bytes);
    const isZIP = bytes.length >= 4 && (view(bytes).getUint32(0, true) === 0x04034b50 || /\.(?:zip|apk)$/i.test(filename));
    if (isZIP) {
      zip = readZip(bytes);
      report.metadata.zip = { localExtraPadding: zip.localExtraPadding,
        compatibilityPolicy: 'stored-aligned4-local-zero-tail-only' };
      if (zip.localExtraPadding.length) report.limitations.push(`저장 방식 ZIP 항목 ${zip.localExtraPadding.length}개의 4바이트 정렬용 local extra 0 패딩을 허용했습니다. 중앙 디렉터리·데이터 경계·읽은 항목의 CRC 검증을 유지하며, APK 서명 또는 zipalign 명령의 성공을 의미하지 않습니다.`);
    }
    else if (selected === 'apk' || /\.apk$/i.test(filename)) invalid('APK_ZIP', 'APK의 ZIP 컨테이너를 읽을 수 없습니다.');
    else if (!TEXT_EXT.test(filename)) invalid('INPUT_FORMAT', 'APK, ZIP 또는 지원되는 소스 텍스트 파일을 선택하세요. PCK/네이티브 바이너리 단독 분석은 지원하지 않습니다.');
    const entries = zip ? zip.entries.filter(e => !e.directory) : [{ name: filename, size: bytes.length }];
    const manifestEntry = entries.find(e => e.name === 'AndroidManifest.xml');
    const forgeSignals = entries.some(e => /(?:^|\/)(?:project\.godot|export_presets\.cfg)$|\.(?:pck|gd|lua)$/i.test(e.name));
    report.kind = selected === 'auto' ? (manifestEntry && zip ? 'apk' : forgeSignals ? 'forge' : 'javascript') : selected;
    if (report.kind === 'apk' && (!zip || !manifestEntry)) invalid('APK_MANIFEST', 'APK 루트 AndroidManifest.xml을 찾지 못했습니다. AAB는 APK 입력으로 지원하지 않습니다.');
    if (report.kind !== 'apk' && manifestEntry && zip) report.limitations.push('APK 구조가 있지만 선택한 입력 종류를 우선했습니다. Android 분석에는 APK 종류를 선택하세요.');
    report.files.total = entries.length; report.files.samples = entries.slice(0, 40).map(e => e.name);
    report.files.opaqueEntries = entries.filter(e => OPAQUE_EXT.test(e.name)).length;
    report.coverage.declaredExpandedBytes = zip?.expandedBytes ?? bytes.length;
    const state = { signals: new Map(), packages: [], forgeProjects: [], exportPresets: [], textCount: 0, invalidPackages: [] };
    const skipped = new Map();
    const skip = reason => skipped.set(reason, (skipped.get(reason) || 0) + 1);
    if (report.kind === 'apk') {
      const data = await zip.extract(manifestEntry, ARTIFACT_LIMITS.manifestBytes);
      if (!data) invalid('MANIFEST_SIZE', 'APK Manifest가 정적 검사 제한을 넘었습니다.');
      const android = parseAndroidManifest(data); report.metadata.android = android;
      report.metadata.signing = signingInfo(bytes, zip);
      finding('ART-APK-MANIFEST', 'Android Manifest 구조 분석', 'pass', 'artifact', 'info', `${android.format}를 해석했습니다. 패키지·버전·SDK 값의 존재 여부와 실제 설치 가능 여부는 별도입니다.`, ['AndroidManifest.xml']);
      if (android.format === 'text-xml') finding('ART-APK-TEXT-MANIFEST', 'APK 안의 텍스트 Manifest', 'review', 'artifact', 'high', '텍스트 XML은 해석했지만 Android 설치용으로 컴파일된 Manifest가 아닙니다. 실제 빌드 APK로 재검사하세요.', ['AndroidManifest.xml']);
      if (android.parseWarnings.length) finding('ART-APK-MANIFEST-RESOURCES', 'Manifest 속성 리소스 확인', 'review', 'artifact', 'high', android.parseWarnings.join(' '), ['AndroidManifest.xml']);
      finding('ART-APK-DEBUGGABLE', '패키지 디버그 허용 설정', android.debuggable === true ? 'fail' : android.debuggable === false ? 'pass' : 'review', 'configuration', 'high', android.debuggable === true ? 'Manifest에 android:debuggable=true가 선언되어 있습니다. 출시용 빌드 설정을 수정하세요.' : android.debuggable === false ? '분석한 Manifest의 debuggable 값은 false입니다. 이 결과는 다른 디버그 경로나 실제 배포 설정을 검증하지 않습니다.' : 'debuggable 값을 확정하지 못했습니다.', ['AndroidManifest.xml']);
      finding('ART-APK-SDK', 'Android SDK 수준 추출', 'review', 'policy', 'high', `minSdk=${android.minSdk ?? '미확인'}, targetSdk=${android.targetSdk ?? '미확인'}. 제출일·기기 종류·신규/업데이트 구분에 맞는 현행 정책과 대조해야 합니다.`, ['AndroidManifest.xml']);
      const unexported = android.components.filter(c => c.intentFilters.length && c.exported === null);
      if (android.targetSdk >= 31 && unexported.length) finding('ART-APK-EXPORTED', 'Intent filter 컴포넌트의 exported 명시', android.parseWarnings.length ? 'review' : 'fail', 'configuration', 'high', `targetSdk 31 이상이며 intent-filter 컴포넌트 ${unexported.length}개에서 명시적인 exported 값을 확인하지 못했습니다.`, unexported.slice(0, 12).map(c => c.name || c.type));
      else finding('ART-APK-EXPORTED', 'Intent filter 컴포넌트의 exported 명시', android.targetSdk !== null && android.targetSdk >= 31 && !android.parseWarnings.length ? 'pass' : 'review', 'configuration', 'medium', 'Manifest에 선언된 intent-filter 컴포넌트의 exported 속성 범위만 검사했습니다. 외부 호출 권한과 실제 접근 제어는 실행 검증이 필요합니다.', ['AndroidManifest.xml']);
      if (android.usesCleartextTraffic === true) finding('ART-APK-CLEARTEXT', '평문 통신 허용 설정', 'review', 'network', 'high', 'usesCleartextTraffic=true입니다. 실제 전송 내용과 Network Security Config를 확인하세요. 설정만으로 전송 또는 정책 위반을 확정하지 않습니다.', ['AndroidManifest.xml']);
      finding('ART-APK-SIGNATURE', 'APK 서명 검증', 'review', 'signing', 'high', '서명 파일/블록의 외형만 조사했습니다. apksigner verify 및 서명 인증서·키 소유 확인이 필요합니다.', ['APK container']);
      const libs = entries.filter(e => /^lib\/[^/]+\/[^/]+\.so$/i.test(e.name));
      report.files.nativeLibraries = libs.length; report.metadata.abis = [...new Set(libs.map(e => e.name.split('/')[1]))].sort(); report.metadata.nativeLibraries = [];
      for (const entry of libs.slice(0, ARTIFACT_LIMITS.nativeFiles)) {
        const library = { path: entry.name, abi: entry.name.split('/')[1], size: entry.size, compression: entry.method === 0 ? 'stored' : 'deflate', zipDataOffset: entry.dataOffset, zipAligned16k: entry.dataOffset % 16384 === 0, inspected: false };
        const data = await zip.extract(entry, ARTIFACT_LIMITS.elfBytes);
        if (!data) {
          library.skipReason = entry.size > ARTIFACT_LIMITS.elfBytes ? 'native-entry-size-limit' : 'inspection-total-budget';
          library.requiredBytes = entry.size;
          library.limitBytes = entry.size > ARTIFACT_LIMITS.elfBytes ? ARTIFACT_LIMITS.elfBytes : Math.max(0, ARTIFACT_LIMITS.inspectedBytes - zip.inspectedBytes);
          skip(library.skipReason);
        }
        else {
          try { Object.assign(library, inspectELF(data), { inspected: true }); }
          catch (error) { if (!(error instanceof ArtifactError)) throw error; library.error = error.code; library.skipReason = 'unparsed-native-library'; skip(library.skipReason); }
        }
        report.metadata.nativeLibraries.push(library);
      }
      if (libs.length > ARTIFACT_LIMITS.nativeFiles) skip('native-file-count-limit');
      const inspected = report.metadata.nativeLibraries.filter(l => l.inspected);
      const inspected64 = inspected.filter(l => l.bits === 64), misaligned = inspected64.filter(l => !l.loadAlignment16k);
      const expected64 = libs.filter(e => /^lib\/(arm64-v8a|x86_64)\//.test(e.name));
      const skippedNative = report.metadata.nativeLibraries.filter(l => !l.inspected);
      report.coverage.nativeLibraries = {
        total: libs.length, inspected: inspected.length, skipped: libs.length - inspected.length,
        complete: inspected.length === libs.length, perLibraryLimitBytes: ARTIFACT_LIMITS.elfBytes,
        totalInspectionLimitBytes: ARTIFACT_LIMITS.inspectedBytes,
        skippedLibraries: [
          ...skippedNative.map(({ path, size, skipReason, requiredBytes, limitBytes, error }) =>
            ({ path, size, reason: skipReason, ...(requiredBytes === undefined ? {} : { requiredBytes, limitBytes }), ...(error ? { error } : {}) })),
          ...libs.slice(ARTIFACT_LIMITS.nativeFiles).map(entry => ({ path: entry.name, size: entry.size, reason: 'native-file-count-limit' }))
        ]
      };
      const narrowStatus = misaligned.length ? 'fail' : inspected64.length && !skippedNative.length && inspected64.length >= expected64.length ? 'pass' : libs.length ? 'review' : 'na';
      finding('ART-APK-ELF-LOAD', '검사한 64비트 ELF LOAD 세그먼트의 16KB 정렬', narrowStatus, 'compatibility', 'high', libs.length ? `네이티브 라이브러리 ${libs.length}개 중 ${inspected.length}개를 해석했습니다. 64비트 ELF ${inspected64.length}개 중 ${misaligned.length}개에서 16KB LOAD 정렬 조건 불충족을 확인했습니다. 32비트 ELF의 정렬 값은 기록하지만 이 64비트 호환성 판정에 포함하지 않습니다. RELRO·패키징·실제 16KB 실행은 별도입니다.` : 'APK lib/ 경로에 .so 파일이 없습니다. 동적으로 로드하는 라이브러리는 확인하지 않았습니다.', (misaligned.length ? misaligned : inspected64).slice(0, 12).map(l => l.path));
      finding('ART-APK-16KB-RUNTIME', '16KB 환경 설치·실행 및 패키징 검증', 'review', 'compatibility', 'high', 'ELF LOAD 정렬, GNU_RELRO 경계, APK ZIP 정렬/압축 설정, 의존 라이브러리와 실제 16KB 기기 실행을 함께 검증해야 합니다. 현행 적용 일정은 공식 문서로 확인하세요.', ['Android APK']);
      finding('ART-APK-NATIVE-RUNTIME', 'Android 설치·실행 시험', 'review', 'runtime', 'high', '실기기/에뮬레이터에서 설치, 첫 실행, WebView·브리지, 로그인, 결제, 권한, 백그라운드 복귀를 시험하지 않았습니다.', ['Android APK']);
      report.limitations.push('DEX, resources.arsc와 PCK 내부 코드는 역컴파일하지 않았습니다. APK 서명은 암호학적으로 검증하지 않았습니다.');
    }
    const orderedText = [...entries].sort((a, b) => (/package\.json$|project\.godot$|export_presets\.cfg$|index\.html$/.test(b.name) ? 1 : 0) - (/package\.json$|project\.godot$|export_presets\.cfg$|index\.html$/.test(a.name) ? 1 : 0));
    for (const entry of orderedText) {
      if (!TEXT_EXT.test(entry.name) || report.kind === 'apk' && entry.name === 'AndroidManifest.xml') continue;
      if (SKIP_PATH.test(entry.name) || SECRET_PATH.test(entry.name)) { skip('dependency-generated-or-sensitive-path'); continue; }
      if (state.textCount >= ARTIFACT_LIMITS.textFiles) { skip('text-file-count-limit'); continue; }
      const data = zip ? await zip.extract(entry, ARTIFACT_LIMITS.textBytes) : (entry.size <= ARTIFACT_LIMITS.textBytes ? bytes : null);
      if (!data) { skip('text-size-or-total-budget'); continue; }
      try { recordText(decode(data, '소스 텍스트'), entry.name, state); }
      catch (error) { if (!(error instanceof ArtifactError)) throw error; skip('non-utf8-text'); }
    }
    report.files.textFiles = state.textCount;
    report.metadata.javascript = { packages: state.packages.slice(0, 30), scriptsExecuted: false };
    report.metadata.forge = { projects: state.forgeProjects.slice(0, 30), exports: state.exportPresets.slice(0, 30), luaFiles: entries.filter(e => /\.lua$/i.test(e.name)).length, gdscriptFiles: entries.filter(e => /\.gd$/i.test(e.name)).length, pckFiles: entries.filter(e => /\.pck$/i.test(e.name)).length, wasmFiles: entries.filter(e => /\.wasm$/i.test(e.name)).length };
    for (const rule of SIGNALS) if (state.signals.has(rule.id)) finding(rule.id, rule.title, 'review', rule.category, 'medium', rule.detail, state.signals.get(rule.id));
    if (state.invalidPackages.length) finding('ART-JS-PACKAGE-JSON', 'package.json 구문 검사', 'fail', 'configuration', 'medium', '검사한 package.json 중 JSON으로 해석되지 않는 파일이 있습니다.', state.invalidPackages.slice(0, 12));
    if (report.kind === 'javascript') {
      finding('ART-JS-INVENTORY', 'JavaScript 앱 구조 목록', state.textCount ? 'pass' : 'review', 'inventory', 'info', `${state.textCount}개 텍스트 파일과 package.json ${state.packages.length}개의 구조를 확인했습니다. 빌드·테스트 스크립트는 실행하지 않았습니다.`, state.packages.map(p => p.path).slice(0, 12));
      finding('ART-JS-RUNTIME', 'JavaScript 앱 실행 시험', 'review', 'runtime', 'high', '실제 배포 환경에서 초기 로딩, 오류, API 응답, 저장, 로그인, 결제와 모바일 호스트 동작을 시험해야 합니다.', []);
    }
    if (report.kind === 'forge') {
      finding('ART-FORGE-INVENTORY', 'Forge 게임 소스·내보내기 구조', state.forgeProjects.length || report.metadata.forge.pckFiles || report.metadata.forge.luaFiles || report.metadata.forge.gdscriptFiles ? 'pass' : 'review', 'inventory', 'info', `project.godot ${state.forgeProjects.length}개, Lua ${report.metadata.forge.luaFiles}개, GDScript ${report.metadata.forge.gdscriptFiles}개, PCK ${report.metadata.forge.pckFiles}개의 존재를 조사했습니다. 파일 존재는 내보내기 또는 실행 성공을 뜻하지 않습니다.`, state.forgeProjects.map(p => p.path).slice(0, 12));
      finding('ART-FORGE-EXPORT', 'Forge Android 내보내기 결과', 'review', 'runtime', 'high', '프로젝트/웹 내보내기만으로 Android를 통과 처리하지 않습니다. 실제 Android APK의 런타임·렌더링·입력·저장·복귀·호스트 브리지를 확인해야 합니다.', state.exportPresets.map(p => p.path).slice(0, 12));
      report.limitations.push('PCK와 WASM 내부 구현은 해석하지 않았습니다. Forge 버전·커스텀 런타임과 Android 내보내기 템플릿은 별도 확인이 필요합니다.');
    }
    report.files.inspected = zip ? zip.inspectedNames.length : state.textCount;
    report.files.skipped = Math.max(0, report.files.total - report.files.inspected);
    report.coverage.inspectedBytes = zip ? zip.inspectedBytes : state.textCount ? bytes.length : 0;
    report.coverage.skippedReasons = [...skipped.entries()].map(([reason, count]) => ({ reason, count }));
    report.coverage.allEntriesRead = report.files.skipped === 0 && !report.metadata.inputError;
    if (report.files.skipped || report.files.opaqueEntries) report.limitations.push(`전체 ${report.files.total}개 파일 중 ${report.files.inspected}개를 읽었습니다. 읽지 않은 파일과 불투명한 바이너리, 원격 콘텐츠의 기능·안전성은 미확인입니다.`);
    finding('ART-SCOPE', '정적 분석 범위와 재현 정보', 'pass', 'inventory', 'info', `SHA-256으로 입력 파일을 식별했습니다. ${report.files.inspected}/${report.files.total}개 파일을 제한된 범위에서 읽었으며 코드 실행과 기기 시험은 0회입니다.`, [`sha256:${report.file.sha256}`]);
  } catch (error) {
    if (!(error instanceof ArtifactError)) throw error;
    report.metadata.inputError = { code: error.code, message: error.message };
    report.coverage.complete = false;
    if (zip) { report.coverage.inspectedBytes = zip.inspectedBytes; report.files.inspected = zip.inspectedNames.length; report.files.skipped = Math.max(0, report.files.total - report.files.inspected); }
    finding('ART-INPUT', '입력 파일 분석 중단', 'fail', 'input', 'high', `${error.message} 이 결과는 입력 형식/분석 가능성에 대한 실패이며 앱 정책 위반의 확정 판정이 아닙니다.`, []);
  }
  report.summary = Object.fromEntries(['pass', 'fail', 'review', 'na'].map(status => [status, report.findings.filter(f => f.status === status).length]));
  report.summary.gate = report.metadata.inputError ? 'invalid-input' : report.summary.fail ? 'blocked-static' : 'pending-runtime';
  return report;
}
