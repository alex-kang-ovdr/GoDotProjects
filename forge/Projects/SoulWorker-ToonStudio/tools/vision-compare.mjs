#!/usr/bin/env node
// Side-by-side Havok Vision 2014.2 vModelViewer (DX11) vs Godot 4.7.2 comparison suite.
// Pure Node 24 (zero external deps).
//
// Usage:
//   node vision-compare.mjs --export-only
//   node vision-compare.mjs --capture-vision
//   node vision-compare.mjs --metrics-only
//   node vision-compare.mjs (runs export + vision capture + metrics if godot PNGs exist)

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { godotPosToVision } from './vision-port.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_DIR = path.resolve(__dirname, '..');
const COMPARE_DIR = path.join(PROJECT_DIR, 'local', 'compare');
const REPORT_OUT = path.join(PROJECT_DIR, 'assets', 'data', 'parity-report.json');
const SOURCE_MAGE_GLB = 'D:\\Github\\GoDotProjects\\forge\\Godot\\addons\\playforge_avatar\\assets\\skins\\Mage.glb';
const VISION_BIN_DIR = 'E:\\HavokSDK\\Vision-2014.2\\Bin\\x64_vs2012_win7\\release\\DX11';
const VMODEL_VIEWER_EXE = path.join(VISION_BIN_DIR, 'vModelViewer.exe');
const VDUMP_STREAM_EXE = path.join(VISION_BIN_DIR, 'vDumpStream.exe');
const VISION_MAGICBALL_MODEL = 'E:\\HavokSDK\\Vision-2014.2\\Data\\Vision\\Base\\Models\\MagicBall.model';
const SKIP_NODES = new Set(['Spellbook', 'Spellbook_open', '1H_Wand']);

// ---------- Pure Node PNG Encoder / Decoder ----------
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
export function encodePngRgba(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })), pngChunk('IEND', Buffer.alloc(0))]);
}
function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}
export function decodePngRgba(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('Invalid PNG');
  let off = 8, width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idats = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString('ascii');
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') idats.push(data);
    else if (type === 'IEND') break;
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idats));
  const dec = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    const dstStart = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowStart + x];
      const a = x >= bpp ? dec[dstStart + x - bpp] : 0;
      const b = y > 0 ? dec[dstStart - stride + x] : 0;
      const c = (y > 0 && x >= bpp) ? dec[dstStart - stride + x - bpp] : 0;
      if (filter === 0) dec[dstStart + x] = val;
      else if (filter === 1) dec[dstStart + x] = (val + a) & 0xff;
      else if (filter === 2) dec[dstStart + x] = (val + b) & 0xff;
      else if (filter === 3) dec[dstStart + x] = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) dec[dstStart + x] = (val + paeth(a, b, c)) & 0xff;
      else throw new Error(`Unsupported PNG filter: ${filter}`);
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = dec[i * bpp];
    rgba[i * 4 + 1] = dec[i * bpp + 1];
    rgba[i * 4 + 2] = dec[i * bpp + 2];
    rgba[i * 4 + 3] = bpp === 4 ? dec[i * bpp + 3] : 255;
  }
  return { width, height, rgba };
}

// ---------- Uncompressed BGRA8888 DDS Writer (Vision DX11 Native) ----------
function writeBgraDds(outPath, width, height, rgba) {
  const hdr = Buffer.alloc(128, 0);
  hdr.write('DDS ', 0, 'ascii');
  hdr.writeUInt32LE(124, 4);         // dwSize
  hdr.writeUInt32LE(0x0002100f, 8);  // CAPS | HEIGHT | WIDTH | PITCH | PIXELFORMAT
  hdr.writeUInt32LE(height, 12);
  hdr.writeUInt32LE(width, 16);
  hdr.writeUInt32LE(width * 4, 20);  // dwPitchOrLinearSize
  hdr.writeUInt32LE(32, 76);         // ddspf.dwSize
  hdr.writeUInt32LE(0x41, 80);       // DDPF_RGB | DDPF_ALPHAPIXELS
  hdr.writeUInt32LE(32, 88);         // dwRGBBitCount
  hdr.writeUInt32LE(0x00ff0000, 92); // RMask
  hdr.writeUInt32LE(0x0000ff00, 96); // GMask
  hdr.writeUInt32LE(0x000000ff, 100);// BMask
  hdr.writeUInt32LE(0xff000000, 104);// AMask
  hdr.writeUInt32LE(0x1000, 108);    // DDSCAPS_TEXTURE

  const pixels = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    pixels[i * 4] = rgba[i * 4 + 2];     // B
    pixels[i * 4 + 1] = rgba[i * 4 + 1]; // G
    pixels[i * 4 + 2] = rgba[i * 4];     // R
    pixels[i * 4 + 3] = rgba[i * 4 + 3]; // A
  }
  fs.writeFileSync(outPath, Buffer.concat([hdr, pixels]));
}

// ---------- Minimal Mat4 / TRS Math (glTF column-major) ----------
function mat4Identity() {
  return [1, 0, 0, 0,  0, 1, 0, 0,  0, 0, 1, 0,  0, 0, 0, 1];
}
function mat4Mul(a, b) {
  const out = new Array(16).fill(0);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = s;
    }
  }
  return out;
}
function nodeLocalMat4(n) {
  if (Array.isArray(n.matrix) && n.matrix.length === 16) return n.matrix;
  const t = n.translation || [0, 0, 0];
  const r = n.rotation || [0, 0, 0, 1];
  const s = n.scale || [1, 1, 1];
  const [x, y, z, w] = r;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0],       (xz - wy) * s[0],       0,
    (xy - wz) * s[1],       (1 - (xx + zz)) * s[1], (yz + wx) * s[1],       0,
    (xz + wy) * s[2],       (yz - wx) * s[2],       (1 - (xx + yy)) * s[2], 0,
    t[0],                   t[1],                   t[2],                   1,
  ];
}
function mulPos(m, v) {
  return [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14],
  ];
}
function mulDir(m, v) {
  const x = m[0] * v[0] + m[4] * v[1] + m[8] * v[2];
  const y = m[1] * v[0] + m[5] * v[1] + m[9] * v[2];
  const z = m[2] * v[0] + m[6] * v[1] + m[10] * v[2];
  const len = Math.hypot(x, y, z);
  return len > 1e-8 ? [x / len, y / len, z / len] : [0, 1, 0];
}

function readAccessor(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const baseOff = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
  const total = acc.count * comps;
  const out = new Array(total);
  if (acc.componentType === 5126) {
    const stride = bv.byteStride || comps * 4;
    for (let i = 0; i < acc.count; i++) for (let c = 0; c < comps; c++) {
      out[i * comps + c] = bin.readFloatLE(baseOff + i * stride + c * 4);
    }
  } else if (acc.componentType === 5123) {
    const stride = bv.byteStride || comps * 2;
    for (let i = 0; i < acc.count; i++) for (let c = 0; c < comps; c++) {
      out[i * comps + c] = bin.readUInt16LE(baseOff + i * stride + c * 2);
    }
  } else if (acc.componentType === 5125) {
    const stride = bv.byteStride || comps * 4;
    for (let i = 0; i < acc.count; i++) for (let c = 0; c < comps; c++) {
      out[i * comps + c] = bin.readUInt32LE(baseOff + i * stride + c * 4);
    }
  } else if (acc.componentType === 5121) {
    const stride = bv.byteStride || comps;
    for (let i = 0; i < acc.count; i++) for (let c = 0; c < comps; c++) {
      out[i * comps + c] = bin.readUInt8(baseOff + i * stride + c);
    }
  } else {
    throw new Error(`Unsupported accessor componentType: ${acc.componentType}`);
  }
  return out;
}

// ---------- Vision 2014.2 VBIN .model Serializer (verified against Primitive_Sphere.model) ----------
function writeVisionModelBinary({ positionsVision, normalsVision, uvs, indices, textureName }) {
  const vertexCount = positionsVision.length / 3;
  const indexCount = indices.length;
  const stride = 52; // Exact Primitive_Sphere.model layout: pos@0, norm@12, uv0@24, uv1@32, tangent@40
  const is32BitIdx = vertexCount > 65535;
  const idxByteSize = is32BitIdx ? 4 : 2;

  const vb = Buffer.alloc(vertexCount * stride, 0);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertexCount; i++) {
    const px = positionsVision[i * 3], py = positionsVision[i * 3 + 1], pz = positionsVision[i * 3 + 2];
    vb.writeFloatLE(px, i * stride + 0);
    vb.writeFloatLE(py, i * stride + 4);
    vb.writeFloatLE(pz, i * stride + 8);
    vb.writeFloatLE(normalsVision[i * 3], i * stride + 12);
    vb.writeFloatLE(normalsVision[i * 3 + 1], i * stride + 16);
    vb.writeFloatLE(normalsVision[i * 3 + 2], i * stride + 20);
    vb.writeFloatLE(uvs[i * 2], i * stride + 24);
    vb.writeFloatLE(uvs[i * 2 + 1], i * stride + 28);
    vb.writeFloatLE(uvs[i * 2], i * stride + 32); // uv1
    vb.writeFloatLE(uvs[i * 2 + 1], i * stride + 36);
    // tangent orthogonal fallback
    const nx = normalsVision[i * 3], ny = normalsVision[i * 3 + 1];
    const tlen = Math.hypot(-ny, nx);
    vb.writeFloatLE(tlen > 1e-4 ? -ny / tlen : 1, i * stride + 40);
    vb.writeFloatLE(tlen > 1e-4 ? nx / tlen : 0, i * stride + 44);
    vb.writeFloatLE(0, i * stride + 48);
    if (px < min[0]) min[0] = px; if (px > max[0]) max[0] = px;
    if (py < min[1]) min[1] = py; if (py > max[1]) max[1] = py;
    if (pz < min[2]) min[2] = pz; if (pz > max[2]) max[2] = pz;
  }

  const ib = Buffer.alloc(indexCount * idxByteSize);
  for (let i = 0; i < indexCount; i++) {
    if (is32BitIdx) ib.writeUInt32LE(indices[i], i * 4);
    else ib.writeUInt16LE(indices[i], i * 2);
  }

  // Exact header (0x00..0x80) modeled verbatim on Primitive_Sphere.model
  const hdr = Buffer.alloc(0x80, 0);
  hdr.write('VBIN', 0x00, 'ascii');
  hdr.writeUInt32LE(0x00010000, 0x04);
  hdr.writeUInt32LE(0, 0x08);
  hdr.write('HSMV', 0x0c, 'ascii');
  const hsmvDataLen = 0x68 + vb.length + ib.length + 32; // verified: closeOff - 0x18
  hdr.writeUInt32LE(hsmvDataLen, 0x10);
  hdr.write('HSMV', 0x14, 'ascii');
  hdr.writeUInt32LE(1, 0x18);
  hdr.writeUInt32LE(0x4455abcd, 0x1c);
  hdr.writeUInt32LE(1, 0x20);
  Buffer.from([0x0b, 0x0a, 0x02, 0x01]).copy(hdr, 0x24);
  hdr.writeUInt32LE(48, 0x28);        // descSize = 48
  hdr.writeUInt16LE(stride, 0x2c);    // stride = 52
  hdr.writeUInt16LE(0x3000, 0x2e);    // pos FLOAT3 @ 0
  hdr.writeUInt16LE(0xffff, 0x30);    // color none
  hdr.writeUInt16LE(0x300c, 0x32);    // normal FLOAT3 @ 12
  hdr.writeUInt16LE(0x2018, 0x34);    // uv0 FLOAT2 @ 24
  hdr.writeUInt16LE(0x2020, 0x36);    // uv1 FLOAT2 @ 32
  hdr.writeUInt16LE(0x3028, 0x38);    // tangent FLOAT3 @ 40
  for (let o = 0x3a; o < 0x56; o += 2) hdr.writeUInt16LE(0xffff, o);
  hdr.writeUInt8(0xff, 0x56);
  hdr.writeUInt8(0x00, 0x57);
  Buffer.from([0x0b, 0x0a, 0x02, 0x01]).copy(hdr, 0x5c);
  hdr.writeUInt32LE(vertexCount, 0x60);
  hdr.writeUInt32LE(0, 0x64);
  hdr.writeUInt8(is32BitIdx ? 1 : 0, 0x68);
  hdr.writeUInt32LE(indexCount, 0x69);
  hdr.writeUInt32LE(16, 0x6d);
  hdr.writeUInt32LE(Math.floor(indexCount / 3), 0x71); // triangleCount (verified across all 5 Vision models!)
  Buffer.from('0001010000810101000000', 'hex').copy(hdr, 0x75);

  const vmshTail = Buffer.alloc(40, 0);
  for (let i = 0; i < 3; i++) vmshTail.writeFloatLE(min[i], i * 4);
  for (let i = 0; i < 3; i++) vmshTail.writeFloatLE(max[i], 12 + i * 4);
  vmshTail.write('HSMV', 32, 'ascii');
  vmshTail.writeUInt32LE(0, 36);

  // Material chunk (LRTM inside SRTM) matching Primitive_Sphere.model
  const matNameBuf = Buffer.from('Default', 'ascii');
  const texBuf = Buffer.from(textureName, 'ascii');
  const lrtmBody = Buffer.concat([
    Buffer.from([0x06, 0x00]), // version 6
    (() => { const l = Buffer.alloc(4); l.writeUInt32LE(matNameBuf.length, 0); return l; })(),
    matNameBuf,
    Buffer.from([0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
    Buffer.from([0xff, 0xff, 0xff, 0x3f]),
    Buffer.alloc(14, 0),
    (() => { const l = Buffer.alloc(4); l.writeUInt32LE(texBuf.length, 0); return l; })(),
    texBuf,
    Buffer.alloc(23, 0),
    Buffer.from([0xff, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff]),
    Buffer.from([0x8f, 0xc2, 0xf5, 0xbc, 0x8f, 0xc2, 0x75, 0xbc]),
    Buffer.from([0x01, 0x00, 0x00, 0x00]),
    Buffer.alloc(24, 0),
    Buffer.from([0x01, 0x00, 0x00, 0x00]),
  ]);
  const lrtmHdr = Buffer.alloc(8); lrtmHdr.write('LRTM', 0, 'ascii'); lrtmHdr.writeUInt32LE(lrtmBody.length - 4, 4);
  const lrtmClose = Buffer.alloc(8); lrtmClose.write('LRTM', 0, 'ascii'); lrtmClose.writeUInt32LE(0, 4);
  const srtmInner = Buffer.concat([
    (() => { const b = Buffer.alloc(8); b.writeUInt32LE(1, 0); b.writeUInt32LE(1, 4); return b; })(),
    lrtmHdr, lrtmBody, lrtmClose,
  ]);
  const srtmHdr = Buffer.alloc(8); srtmHdr.write('SRTM', 0, 'ascii'); srtmHdr.writeUInt32LE(srtmInner.length - 4, 4);
  const srtmClose = Buffer.alloc(8); srtmClose.write('SRTM', 0, 'ascii'); srtmClose.writeUInt32LE(0, 4);

  // Submesh chunk (MBUS v3, 84 bytes until close, stored len 80)
  const mbusBody = Buffer.alloc(84, 0);
  mbusBody.writeInt32LE(-1, 0);
  mbusBody.writeUInt32LE(3, 4);
  mbusBody.writeUInt32LE(0, 8);
  mbusBody.writeUInt32LE(1, 12);
  mbusBody.writeUInt32LE(0, 16);
  mbusBody.writeUInt32LE(indexCount, 20);
  mbusBody.writeUInt32LE(0, 24);
  mbusBody.writeUInt32LE(0, 28);
  mbusBody.writeUInt32LE(0, 32);
  mbusBody.writeUInt32LE(vertexCount, 36);
  for (let i = 0; i < 3; i++) mbusBody.writeFloatLE(min[i], 48 + i * 4);
  for (let i = 0; i < 3; i++) mbusBody.writeFloatLE(max[i], 60 + i * 4);
  mbusBody.writeInt32LE(-1, 76);
  const mbusHdr = Buffer.alloc(8); mbusHdr.write('MBUS', 0, 'ascii'); mbusHdr.writeUInt32LE(80, 4);
  const mbusClose = Buffer.alloc(8); mbusClose.write('MBUS', 0, 'ascii'); mbusClose.writeUInt32LE(0, 4);

  // RPXE (53 bytes identity transform)
  const rpxeBody = Buffer.alloc(57, 0);
  rpxeBody.writeUInt32LE(1, 0);
  rpxeBody.writeFloatLE(1.0, 4);
  rpxeBody.writeFloatLE(1.0, 24);
  rpxeBody.writeFloatLE(1.0, 44);
  rpxeBody.writeUInt8(1, 48);
  const rpxeHdr = Buffer.alloc(8); rpxeHdr.write('RPXE', 0, 'ascii'); rpxeHdr.writeUInt32LE(53, 4);
  const rpxeClose = Buffer.alloc(8); rpxeClose.write('RPXE', 0, 'ascii'); rpxeClose.writeUInt32LE(0, 4);

  // SDNB (64 bytes bounds — verified byte-for-byte against Primitive_Sphere.model)
  const sdnbBody = Buffer.alloc(68, 0);
  for (let i = 0; i < 3; i++) sdnbBody.writeFloatLE(min[i], i * 4);
  for (let i = 0; i < 3; i++) sdnbBody.writeFloatLE(max[i], 12 + i * 4);
  const r = Math.hypot((max[0] - min[0]) * 0.5, (max[1] - min[1]) * 0.5, (max[2] - min[2]) * 0.5);
  sdnbBody.writeFloatLE(r, 36);
  for (let i = 0; i < 3; i++) sdnbBody.writeFloatLE(min[i], 40 + i * 4);
  for (let i = 0; i < 3; i++) sdnbBody.writeFloatLE(max[i], 52 + i * 4);
  const sdnbHdr = Buffer.alloc(8); sdnbHdr.write('SDNB', 0, 'ascii'); sdnbHdr.writeUInt32LE(64, 4);
  const sdnbClose = Buffer.alloc(8); sdnbClose.write('SDNB', 0, 'ascii'); sdnbClose.writeInt32LE(-1, 4);

  return Buffer.concat([
    hdr, vb, ib, vmshTail,
    srtmHdr, srtmInner, srtmClose,
    mbusHdr, mbusBody, mbusClose,
    rpxeHdr, rpxeBody, rpxeClose,
    sdnbHdr, sdnbBody, sdnbClose,
  ]);
}

function writeBakedGlb({ positions, normals, uvs, indices, pngBuf, name }) {
  const posF = new Float32Array(positions);
  const normF = new Float32Array(normals);
  const uvF = new Float32Array(uvs);
  const idxU = new Uint32Array(indices);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < posF.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (posF[i + k] < min[k]) min[k] = posF[i + k];
      if (posF[i + k] > max[k]) max[k] = posF[i + k];
    }
  }
  const pad4 = (buf, b = 0) => buf.length % 4 ? Buffer.concat([buf, Buffer.alloc(4 - buf.length % 4, b)]) : buf;
  const parts = [
    Buffer.from(posF.buffer), Buffer.from(normF.buffer),
    Buffer.from(uvF.buffer), Buffer.from(idxU.buffer),
    pngBuf,
  ];
  const offs = [];
  let cur = 0;
  for (const p of parts) { offs.push(cur); cur += p.length; }
  const binChunk = pad4(Buffer.concat(parts), 0);
  const gltf = {
    asset: { version: '2.0', generator: 'SoulWorker-ToonStudio vision-compare.mjs' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0, mode: 4 }] }],
    materials: [{
      name: `${name}_Mat`,
      pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0.0, roughnessFactor: 0.65 },
      doubleSided: false,
    }],
    textures: [{ source: 0 }],
    images: [{ bufferView: 4, mimeType: 'image/png', name: `${name}_tex` }],
    buffers: [{ byteLength: binChunk.length }],
    bufferViews: [
      { buffer: 0, byteOffset: offs[0], byteLength: parts[0].length, target: 34962 },
      { buffer: 0, byteOffset: offs[1], byteLength: parts[1].length, target: 34962 },
      { buffer: 0, byteOffset: offs[2], byteLength: parts[2].length, target: 34962 },
      { buffer: 0, byteOffset: offs[3], byteLength: parts[3].length, target: 34963 },
      { buffer: 0, byteOffset: offs[4], byteLength: parts[4].length },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: posF.length / 3, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5126, count: normF.length / 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: uvF.length / 2, type: 'VEC2' },
      { bufferView: 3, componentType: 5125, count: idxU.length, type: 'SCALAR' },
    ],
  };
  const jsonChunk = pad4(Buffer.from(JSON.stringify(gltf), 'utf8'), 0x20);
  const total = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonChunk.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonChunk.copy(out, 20);
  out.writeUInt32LE(binChunk.length, 20 + jsonChunk.length);
  out.writeUInt32LE(0x004e4942, 24 + jsonChunk.length);
  binChunk.copy(out, 28 + jsonChunk.length);
  return out;
}

export function exportGlbToVisionModel(glbPath, outDir, baseName = 'CharacterCompare') {
  fs.mkdirSync(outDir, { recursive: true });
  const buf = fs.readFileSync(glbPath);
  const jlen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jlen).toString('utf8'));
  const binOff = 28 + jlen;
  const bin = buf.subarray(binOff);

  // Extract embedded PNG
  const img = gltf.images[0];
  const imgBv = gltf.bufferViews[img.bufferView];
  const pngBuf = Buffer.from(bin.subarray(imgBv.byteOffset || 0, (imgBv.byteOffset || 0) + imgBv.byteLength));
  const decodedTex = decodePngRgba(pngBuf);
  const ddsName = `${baseName}.dds`;
  writeBgraDds(path.join(outDir, ddsName), decodedTex.width, decodedTex.height, decodedTex.rgba);

  // Compute world matrices for all nodes
  const worldMats = new Array(gltf.nodes.length);
  function visit(idx, parentMat) {
    const n = gltf.nodes[idx];
    const wm = mat4Mul(parentMat, nodeLocalMat4(n));
    worldMats[idx] = wm;
    for (const c of n.children || []) visit(c, wm);
  }
  for (const r of gltf.scenes[gltf.scene || 0].nodes) visit(r, mat4Identity());

  // Bake meshes (excluding optional overlapping props)
  const positions = [], normals = [], uvs = [], indices = [];
  for (let ni = 0; ni < gltf.nodes.length; ni++) {
    const n = gltf.nodes[ni];
    if (n.mesh == null || SKIP_NODES.has(n.name)) continue;
    const wm = worldMats[ni] || mat4Identity();
    const mesh = gltf.meshes[n.mesh];
    for (const prim of mesh.primitives) {
      const baseVert = positions.length / 3;
      const pArr = readAccessor(gltf, bin, prim.attributes.POSITION);
      const nArr = prim.attributes.NORMAL != null ? readAccessor(gltf, bin, prim.attributes.NORMAL) : null;
      const uArr = prim.attributes.TEXCOORD_0 != null ? readAccessor(gltf, bin, prim.attributes.TEXCOORD_0) : null;
      const iArr = readAccessor(gltf, bin, prim.indices);
      const vCount = pArr.length / 3;
      for (let v = 0; v < vCount; v++) {
        // Skinned meshes are already authored in bind/root space; unskinned props (hat, cape, staff) use node world transform.
        const useMat = n.skin != null ? mat4Identity() : wm;
        const wp = mulPos(useMat, [pArr[v * 3], pArr[v * 3 + 1], pArr[v * 3 + 2]]);
        const wn = nArr ? mulDir(useMat, [nArr[v * 3], nArr[v * 3 + 1], nArr[v * 3 + 2]]) : [0, 1, 0];
        positions.push(wp[0], wp[1], wp[2]);
        normals.push(wn[0], wn[1], wn[2]);
        uvs.push(uArr ? uArr[v * 2] : 0, uArr ? uArr[v * 2 + 1] : 0);
      }
      for (const idx of iArr) indices.push(baseVert + idx);
    }
  }

  // Ground feet at Y=0 and center X/Z
  let minX = Infinity, maxX = -Infinity, minY = Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    if (positions[i] < minX) minX = positions[i];
    if (positions[i] > maxX) maxX = positions[i];
    if (positions[i + 1] < minY) minY = positions[i + 1];
    if (positions[i + 2] < minZ) minZ = positions[i + 2];
    if (positions[i + 2] > maxZ) maxZ = positions[i + 2];
  }
  const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] -= cx;
    positions[i + 1] -= minY;
    positions[i + 2] -= cz;
  }

  // Write identical baked GLB for Godot
  const bakedGlb = writeBakedGlb({ positions, normals, uvs, indices, pngBuf, name: baseName });
  const outGlb = path.join(outDir, `${baseName}.glb`);
  fs.writeFileSync(outGlb, bakedGlb);

  // Convert Godot RH Y-up m -> Vision RH Z-up cm for .model
  const positionsVision = new Array(positions.length);
  const normalsVision = new Array(normals.length);
  for (let i = 0; i < positions.length; i += 3) {
    const vp = godotPosToVision([positions[i], positions[i + 1], positions[i + 2]]);
    positionsVision[i] = vp[0]; positionsVision[i + 1] = vp[1]; positionsVision[i + 2] = vp[2];
    normalsVision[i] = normals[i];
    normalsVision[i + 1] = -normals[i + 2];
    normalsVision[i + 2] = normals[i + 1];
  }
  const modelBuf = writeVisionModelBinary({ positionsVision, normalsVision, uvs, indices, textureName: ddsName });
  const outModel = path.join(outDir, `${baseName}.model`);
  fs.writeFileSync(outModel, modelBuf);

  // Verify with vDumpStream.exe
  const dump = spawnSync(VDUMP_STREAM_EXE, ['-model', outModel, '-list'], { cwd: VISION_BIN_DIR, encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] });
  if (dump.status !== 0) {
    throw new Error(`vDumpStream failed on ${outModel}: ${dump.stderr || dump.stdout}`);
  }
  return {
    outModel,
    outGlb,
    outDds: path.join(outDir, ddsName),
    vertexCount: positions.length / 3,
    triangleCount: indices.length / 3,
    texWidth: decodedTex.width,
    texHeight: decodedTex.height,
    vdumpStreams: (dump.stdout || '').trim().split(/\r?\n/).filter(Boolean),
  };
}

// ---------- Capture Real Havok Vision vModelViewer.exe DX11 Window ----------
export function captureVisionViewer(modelPath, outPngPath) {
  const psScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinCap {
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int W, int H, bool bRepaint);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref POINT pt);
  public struct RECT { public int Left, Top, Right, Bottom; }
  public struct POINT { public int X, Y; }
}
"@
$p = Start-Process -FilePath '${VMODEL_VIEWER_EXE}' -ArgumentList @('"${modelPath.replace(/'/g, "''")}"') -WorkingDirectory '${VISION_BIN_DIR}' -PassThru
try {
  $hwnd = [IntPtr]::Zero
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 400
    $p.Refresh()
    if ($p.HasExited) { throw "vModelViewer exited early with code $($p.ExitCode)" }
    if ($p.MainWindowHandle -ne [IntPtr]::Zero) { $hwnd = $p.MainWindowHandle; break }
  }
  if ($hwnd -eq [IntPtr]::Zero) { throw "No MainWindowHandle found after 12s (WS=$($p.WorkingSet64))" }
  [void][WinCap]::ShowWindow($hwnd, 9)
  [void][WinCap]::MoveWindow($hwnd, 80, 60, 1024, 680, $true)
  [void][WinCap]::SetForegroundWindow($hwnd)
  Start-Sleep -Milliseconds 2200

  $r = New-Object WinCap+RECT
  [void][WinCap]::GetWindowRect($hwnd, [ref]$r)
  $w = $r.Right - $r.Left
  $h = $r.Bottom - $r.Top
  $bmp = New-Object System.Drawing.Bitmap($w, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $hdc = $g.GetHdc()
  $ok = [WinCap]::PrintWindow($hwnd, $hdc, 2)
  $g.ReleaseHdc($hdc)
  $g.Dispose()

  # Check if PrintWindow captured varied pixels (DX11 sometimes needs CopyFromScreen)
  $minL = 255; $maxL = 0
  for ($y = 80; $y -lt ($h - 60); $y += 16) {
    for ($x = 60; $x -lt ($w - 60); $x += 16) {
      $c = $bmp.GetPixel($x, $y)
      $l = [int]($c.R * 0.299 + $c.G * 0.587 + $c.B * 0.114)
      if ($l -lt $minL) { $minL = $l }
      if ($l -gt $maxL) { $maxL = $l }
    }
  }
  $method = 'PrintWindow'
  if (-not $ok -or ($maxL - $minL) -lt 12) {
    $bmp.Dispose()
    $cr = New-Object WinCap+RECT
    [void][WinCap]::GetClientRect($hwnd, [ref]$cr)
    $pt = New-Object WinCap+POINT
    $pt.X = 0; $pt.Y = 0
    [void][WinCap]::ClientToScreen($hwnd, [ref]$pt)
    $cw = $cr.Right - $cr.Left
    $ch = $cr.Bottom - $cr.Top
    $bmp = New-Object System.Drawing.Bitmap($cw, $ch)
    $g2 = [System.Drawing.Graphics]::FromImage($bmp)
    $g2.CopyFromScreen($pt.X, $pt.Y, 0, 0, $bmp.Size)
    $g2.Dispose()
    $method = 'CopyFromScreen'
  }
  $bmp.Save('${outPngPath.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png)
  Write-Output "OK method=$method size=$($bmp.Width)x$($bmp.Height) lumaRange=$minL..$maxL"
  $bmp.Dispose()
} finally {
  if ($p -and -not $p.HasExited) { $p.Kill(); $p.WaitForExit(3000) | Out-Null }
}
`;
function cropVisionViewport(fullPngPath, outPngPath) {
  const img = decodePngRgba(fs.readFileSync(fullPngPath));
  const { width: w, height: h, rgba } = img;
  // Detect exact dark DX11 viewport border around center (640, 250) inside vModelViewer 1024x680 window.
  const isBorderGray = (x, y) => {
    const i = (y * w + x) * 4;
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    // Panel chrome outside viewport is near-white (240+); viewport border is darker (<190).
    return r < 225 && g < 225 && b < 225;
  };
  let left = 389, right = 889, top = 93, bot = 464;
  if (w >= 950 && h >= 550) {
    const midY = Math.min(h - 1, 250);
    const midX = Math.min(w - 1, 640);
    let x = midX;
    while (x > 260 && isBorderGray(x - 1, midY)) x--;
    left = Math.max(260, x + 2);
    x = midX;
    while (x < w - 10 && isBorderGray(x + 1, midY)) x++;
    right = Math.min(w - 10, x - 2);
    let y = midY;
    while (y > 60 && isBorderGray(midX, y - 1)) y--;
    top = Math.max(60, y + 2);
    y = midY;
    while (y < h - 120 && isBorderGray(midX, y + 1)) y++;
    bot = Math.min(h - 120, y - 2);
    if (right - left < 300 || bot - top < 220) {
      left = 389; right = 889; top = 93; bot = 464;
    }
  }
  const cw = right - left + 1;
  const ch = bot - top + 1;
  const cropped = new Uint8Array(cw * ch * 4);
  for (let cy = 0; cy < ch; cy++) {
    const srcStart = ((top + cy) * w + left) * 4;
    cropped.set(rgba.subarray(srcStart, srcStart + cw * 4), cy * cw * 4);
  }
  fs.writeFileSync(outPngPath, encodePngRgba(cw, ch, cropped));
  return { left, top, width: cw, height: ch };
}

  const res = spawnSync('powershell.exe', ['-NoProfile', '-Command', psScript], { encoding: 'utf8', timeout: 30000 });
  if (res.status !== 0) throw new Error(`Vision capture failed: ${res.stderr || res.stdout}`);
  const cropInfo = cropVisionViewport(outPngPath, outPngPath);
  return `${(res.stdout || '').trim()} crop=${cropInfo.width}x${cropInfo.height}@(${cropInfo.left},${cropInfo.top})`;
}

// ---------- Quantitative Parity Metrics ----------
function sampleBgColor(img) {
  const pts = [
    [16, 16], [img.width - 17, 16], [16, img.height - 17], [img.width - 17, img.height - 17],
    [32, 16], [img.width - 33, 16], [16, 48], [img.width - 17, 48],
  ];
  let r = 0, g = 0, b = 0;
  for (const [x, y] of pts) {
    const cx = Math.max(0, Math.min(img.width - 1, x));
    const cy = Math.max(0, Math.min(img.height - 1, y));
    const i = (cy * img.width + cx) * 4;
    r += img.rgba[i]; g += img.rgba[i + 1]; b += img.rgba[i + 2];
  }
  return [Math.round(r / pts.length), Math.round(g / pts.length), Math.round(b / pts.length)];
}

function analyzeForeground(img, crop = null) {
  const x0 = crop ? crop.x : 0, y0 = crop ? crop.y : 0;
  const cw = crop ? crop.w : img.width, ch = crop ? crop.h : img.height;
  const bg = sampleBgColor({
    width: cw,
    height: ch,
    rgba: (() => {
      if (!crop) return img.rgba;
      const tmp = new Uint8Array(cw * ch * 4);
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const si = ((y0 + y) * img.width + (x0 + x)) * 4;
          const di = (y * cw + x) * 4;
          tmp[di] = img.rgba[si]; tmp[di + 1] = img.rgba[si + 1]; tmp[di + 2] = img.rgba[si + 2]; tmp[di + 3] = 255;
        }
      }
      return tmp;
    })(),
  });
  let minX = cw, maxX = 0, minY = ch, maxY = 0;
  let fgCount = 0, rSum = 0, gSum = 0, bSum = 0, lumaSum = 0, satSum = 0, darkEdgeCount = 0;
  const step = 2;
  const maskW = Math.floor(cw / step), maskH = Math.floor(ch / step);
  const mask = new Uint8Array(maskW * maskH);
  for (let my = 0; my < maskH; my++) {
    const y = y0 + my * step;
    for (let mx = 0; mx < maskW; mx++) {
      const x = x0 + mx * step;
      const i = (y * img.width + x) * 4;
      const r = img.rgba[i], g = img.rgba[i + 1], b = img.rgba[i + 2];
      const dist = Math.hypot(r - bg[0], g - bg[1], b - bg[2]);
      if (dist > 26) {
        mask[my * maskW + mx] = 1;
        fgCount++;
        rSum += r; gSum += g; bSum += b;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        lumaSum += luma;
        const mxC = Math.max(r, g, b), mnC = Math.min(r, g, b);
        satSum += mxC > 0 ? (mxC - mnC) / mxC : 0;
        if (luma < 45) darkEdgeCount++;
        const lx = mx * step, ly = my * step;
        if (lx < minX) minX = lx; if (lx > maxX) maxX = lx;
        if (ly < minY) minY = ly; if (ly > maxY) maxY = ly;
      }
    }
  }
  const hasFg = fgCount > 0;
  return {
    bg,
    fgRatio: Number((fgCount / (maskW * maskH)).toFixed(4)),
    meanRgb: hasFg ? [Math.round(rSum / fgCount), Math.round(gSum / fgCount), Math.round(bSum / fgCount)] : bg,
    meanLuma: hasFg ? Number((lumaSum / fgCount).toFixed(2)) : 0,
    meanSat: hasFg ? Number((satSum / fgCount).toFixed(3)) : 0,
    darkRatio: hasFg ? Number((darkEdgeCount / fgCount).toFixed(3)) : 0,
    bboxNorm: hasFg ? {
      minX: Number((minX / cw).toFixed(3)),
      maxX: Number((maxX / cw).toFixed(3)),
      minY: Number((minY / ch).toFixed(3)),
      maxY: Number((maxY / ch).toFixed(3)),
      w: Number(((maxX - minX) / cw).toFixed(3)),
      h: Number(((maxY - minY) / ch).toFixed(3)),
    } : { minX: 0, maxX: 0, minY: 0, maxY: 0, w: 0, h: 0 },
    mask,
    maskW,
    maskH,
  };
}

export function comparePngs(visionPngPath, godotPngPath, options = {}) {
  const vImg = decodePngRgba(fs.readFileSync(visionPngPath));
  const gImg = decodePngRgba(fs.readFileSync(godotPngPath));
  const va = analyzeForeground(vImg, options.visionCrop || null);
  const ga = analyzeForeground(gImg, null);

  // Compute normalized-bbox Silhouette IoU (resampling both bboxes onto 64x64 grid)
  let inter = 0, union = 0;
  const grid = 64;
  for (let gy = 0; gy < grid; gy++) {
    const ny = gy / (grid - 1);
    const vy = Math.round((va.bboxNorm.minY + ny * va.bboxNorm.h) * (va.maskH - 1));
    const py = Math.round((ga.bboxNorm.minY + ny * ga.bboxNorm.h) * (ga.maskH - 1));
    for (let gx = 0; gx < grid; gx++) {
      const nx = gx / (grid - 1);
      const vx = Math.round((va.bboxNorm.minX + nx * va.bboxNorm.w) * (va.maskW - 1));
      const px = Math.round((ga.bboxNorm.minX + nx * ga.bboxNorm.w) * (ga.maskW - 1));
      const vm = va.mask[vy * va.maskW + vx] === 1;
      const gm = ga.mask[py * ga.maskW + px] === 1;
      if (vm && gm) inter++;
      if (vm || gm) union++;
    }
  }
  const silhouetteIoU = union > 0 ? Number((inter / union).toFixed(3)) : 0;
  const bgDeltaRgb = Number(Math.hypot(va.bg[0] - ga.bg[0], va.bg[1] - ga.bg[1], va.bg[2] - ga.bg[2]).toFixed(2));
  const rgbDelta = Number(Math.hypot(va.meanRgb[0] - ga.meanRgb[0], va.meanRgb[1] - ga.meanRgb[1], va.meanRgb[2] - ga.meanRgb[2]).toFixed(2));
  const lumaDelta = Number((ga.meanLuma - va.meanLuma).toFixed(2));
  const heightRatio = va.bboxNorm.h > 0 ? Number((ga.bboxNorm.h / va.bboxNorm.h).toFixed(3)) : 0;
  return {
    visionBg: va.bg,
    godotBg: ga.bg,
    bgDeltaRgb,
    silhouetteIoU,
    heightRatio,
    visionFgLuma: va.meanLuma,
    godotFgLuma: ga.meanLuma,
    lumaDelta,
    visionFgRgb: va.meanRgb,
    godotFgRgb: ga.meanRgb,
    rgbDelta,
    visionSat: va.meanSat,
    godotSat: ga.meanSat,
    visionDarkRatio: va.darkRatio,
    godotDarkRatio: ga.darkRatio,
    visionBbox: va.bboxNorm,
    godotBbox: ga.bboxNorm,
  };
}

// ---------- CLI ----------
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = process.argv.slice(2);
  const doExport = args.includes('--export-only') || (!args.includes('--capture-vision') && !args.includes('--metrics-only'));
  const doCapture = args.includes('--capture-vision') || (!args.includes('--export-only') && !args.includes('--metrics-only'));
  const doMetrics = args.includes('--metrics-only') || (!args.includes('--export-only') && !args.includes('--capture-vision'));

  fs.mkdirSync(COMPARE_DIR, { recursive: true });
  let exported = null;
  if (doExport) {
    exported = exportGlbToVisionModel(SOURCE_MAGE_GLB, COMPARE_DIR, 'CharacterCompare');
    console.log('[vision-compare] Exported:', JSON.stringify(exported));
  }
  const vCharPng = path.join(COMPARE_DIR, 'compare-vision-char.png');
  const vBallPng = path.join(COMPARE_DIR, 'compare-vision-magicball.png');
  if (doCapture) {
    const modelPath = path.join(COMPARE_DIR, 'CharacterCompare.model');
    console.log('[vision-compare] Capturing CharacterCompare.model:', captureVisionViewer(modelPath, vCharPng));
    console.log('[vision-compare] Capturing MagicBall.model:', captureVisionViewer(VISION_MAGICBALL_MODEL, vBallPng));
  }
  if (doMetrics) {
    const gCharPng = path.join(COMPARE_DIR, 'compare-godot-char.png');
    const gNprPng = path.join(COMPARE_DIR, 'compare-godot-npr.png');
    const gBallPng = path.join(COMPARE_DIR, 'compare-godot-magicball.png');
    const report = {
      schemaVersion: 1,
      generatedAt: '2026-12-20',
      model: 'CharacterCompare (Mage.glb baked, 5 props filtered)',
      exported,
      metrics: {},
    };
    if (fs.existsSync(vCharPng) && fs.existsSync(gCharPng)) {
      report.metrics.characterParity = comparePngs(vCharPng, gCharPng);
    }
    if (fs.existsSync(vCharPng) && fs.existsSync(gNprPng)) {
      report.metrics.characterNpr = comparePngs(vCharPng, gNprPng);
    }
    if (fs.existsSync(vBallPng) && fs.existsSync(gBallPng)) {
      report.metrics.magicBallParity = comparePngs(vBallPng, gBallPng);
    }
    fs.mkdirSync(path.dirname(REPORT_OUT), { recursive: true });
    fs.writeFileSync(REPORT_OUT, JSON.stringify(report, null, 2) + '\n', 'utf8');
    console.log('[vision-compare] Metrics:', JSON.stringify(report.metrics, null, 2));
  }
}
