#!/usr/bin/env node
// SoulWorker 캐릭터 관련 에셋 수집·인덱싱 및 순수 Node DDS(DXT1/DXT5) → PNG 미리보기 추출기.
// 외부 패키지 의존성 없음 (Node 24 내장 node:fs, node:path, node:zlib, node:url만 사용).
//
// 사용법:
//   node collect-soulworker.mjs [--source "h:\내 드라이브\SoulWorker"] [--out <dir>] [--skip-previews]

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_SOURCE = 'h:\\내 드라이브\\SoulWorker';
const DEFAULT_ASSETLIB = 'AssetMgmt_data/Assets.W8DESKTOP1511.kang.assetlib';
const DEFAULT_GENERATED_AT = '2026-12-20';

const CHARACTER_ROSTER = [
  {
    id: 'PC_A',
    nameKo: '하루 에스티아',
    nameEn: 'Haru Estia',
    weaponKo: '소울럼 소드',
    weaponCode: 'SoulumSword',
    role: '근접 검술 · 밸런스',
    accent: '#ef6b6b',
    status: 'assetlib_only',
    notes: 'Character/Player/PC_A, Item/Equipment/PC_A(Normal·Premium·Special), Item/Weapon/PC_A 및 Camera/PC_A_CAM(디스크 보유).',
  },
  {
    id: 'PC_B',
    nameKo: '어윈 아크라이트',
    nameEn: 'Erwin Arclight',
    weaponKo: '건재즈',
    weaponCode: 'GunJazz',
    role: '원거리 쌍권총 · 기동',
    accent: '#59a6ff',
    status: 'assetlib_only',
    notes: 'test.scene.Layers/Main layer.Layer에 ToonMask 커스텀 머티리얼 세트로 PC_B.model 참조됨.',
  },
  {
    id: 'PC_C',
    nameKo: '릴리 블룸메르헨',
    nameEn: 'Lily Bloommerchen',
    weaponKo: '미스트 사이드',
    weaponCode: 'MystSythe',
    role: '광역 낫 · 버서커',
    accent: '#c07cff',
    status: 'assetlib_only',
    notes: 'Character/Player/PC_C, 코스튬 Normal/Premium/Special, 무기/아바타 및 컷씬 애니메이션 인덱스 보유.',
  },
  {
    id: 'PC_D',
    nameKo: '진 세이파츠',
    nameEn: 'Jin Seipatsu',
    weaponKo: '스피릿 암즈',
    weaponCode: 'SpiritArms',
    role: '권갑 · 탱커/반격',
    accent: '#f0b44c',
    status: 'assetlib_only',
    notes: '플레이어 중 Character/Player 애니메이션·모델·텍스처 수 최다(253개). Camera/PC_D 및 무기 아바타 10건 포함.',
  },
  {
    id: 'PC_E',
    nameKo: '스텔라 유니벨',
    nameEn: 'Stella Unibell',
    weaponKo: '하울링 기타',
    weaponCode: 'HowlingGuitar',
    role: '서포트 · 음파 공격',
    accent: '#48d3a5',
    status: 'assetlib_only',
    notes: 'Character/Player/PC_E, 코스튬 Normal/Premium/Special 590건 및 소울스피릿 컷씬 포함.',
  },
  {
    id: 'PC_F',
    nameKo: '이리스 헤븐로드 / 유마 프로토타입',
    nameEn: 'Iris Heavenroad (UI) · Fiction_PC_F_01 (WIP)',
    weaponKo: '해머/픽션 리그 (WIP)',
    weaponCode: 'Fiction_PC_F_01',
    role: '프로토타입 · Fiction 셰이더 검증',
    accent: '#ff8a4c',
    status: 'assetlib_only',
    notes: 'classSelectScene_I20.dds에는 IRIS HEAVENROAD 실루엣으로 표기. Main layer.Layer에 Fiction/Fiction_PC_F_01/woman_rig.model 배치 기록. Item/Weapon/PC_F(12)와 FX/Icon 일부 존재.',
  },
];

const PORTRAIT_SPECS = [
  { id: 'PC_A', src: 'GUI/classSelectScene_I1A.dds', x: 300, y: 0, w: 260, h: 635, outName: 'portrait-pc-a.png', accent: [239, 107, 107] },
  { id: 'PC_B', src: 'GUI/classSelectScene_I4.dds', x: 10, y: 0, w: 282, h: 635, outName: 'portrait-pc-b.png', accent: [89, 166, 255] },
  { id: 'PC_C', src: 'GUI/classSelectScene_I1A.dds', x: 10, y: 0, w: 262, h: 635, outName: 'portrait-pc-c.png', accent: [192, 124, 255] },
  { id: 'PC_D', src: 'GUI/classSelectScene_I4.dds', x: 300, y: 0, w: 264, h: 635, outName: 'portrait-pc-d.png', accent: [240, 180, 76] },
  { id: 'PC_E', src: 'GUI/classSelectScene_I20.dds', x: 288, y: 0, w: 286, h: 635, outName: 'portrait-pc-e.png', accent: [72, 211, 165] },
  { id: 'PC_F', src: 'GUI/classSelectScene_I20.dds', x: 10, y: 0, w: 258, h: 635, outName: 'portrait-pc-f.png', accent: [255, 138, 76] },
];

const PREVIEW_SPECS = [
  { rel: 'Textures/ToonTexture.dds', outName: 'toon-texture.png', label: 'Toon Ramp LUT (ToonTexture.dds)', category: 'lut', maxDim: 256 },
  { rel: 'Textures/WrappedDiffuse_ToonTexture_0.5.png', outName: 'wrapped-diffuse-05.png', label: 'Wrapped Diffuse LUT 0.5', category: 'lut', copyDirect: true },
  { rel: 'Textures/WrappedDiffuse_ToonTexture1.png', outName: 'wrapped-diffuse-10.png', label: 'Wrapped Diffuse LUT 1.0', category: 'lut', copyDirect: true },
  { rel: 'GUI/classSelectScene_I4A.dds', outName: 'gui-class-select-4a.png', label: '클래스 선택 씬 아틀라스 (I4A · 2048×2048)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/classSelectScene_I4.dds', outName: 'gui-class-select-4.png', label: '클래스 선택 씬 아틀라스 (I4)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/classSelectScene_I1A.dds', outName: 'gui-class-select-1a.png', label: '클래스 선택 씬 아틀라스 (I1A)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/classSelectScene_I20.dds', outName: 'gui-class-select-20.png', label: '클래스 선택 씬 아틀라스 (I20)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/classSelectScene_I2D.dds', outName: 'gui-class-select-2d.png', label: '클래스 선택 씬 아틀라스 (I2D)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/classSelectScene_IE.dds', outName: 'gui-class-select-ie.png', label: '클래스 선택 씬 아틀라스 (IE)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/characterSelectScene_I4.dds', outName: 'gui-char-select-4.png', label: '캐릭터 선택 씬 아틀라스 (I4)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/characterSelectScene_I7.dds', outName: 'gui-char-select-7.png', label: '캐릭터 선택 씬 아틀라스 (I7)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/customizingScene_I4.dds', outName: 'gui-customizing-4.png', label: '커스터마이징 씬 아틀라스 (I4)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/characterinfo_I49.dds', outName: 'gui-char-info-49.png', label: '캐릭터 정보 UI 아틀라스 (I49)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/NPC_conv_I4.dds', outName: 'gui-npc-conv-4.png', label: 'NPC 대화 UI 아틀라스 (I4)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/NPC_conv_I6D.dds', outName: 'gui-npc-conv-6d.png', label: 'NPC 대화 UI 아틀라스 (I6D)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/equip_I2.dds', outName: 'gui-equip-2.png', label: '장비 창 UI 아틀라스 (I2)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/akashiceffect_I5.dds', outName: 'gui-akashic-fx-5.png', label: '아카식 이펙트 UI 아틀라스 (I5)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/akashicrecordmake_I12.dds', outName: 'gui-akashic-make-12.png', label: '아카식 레코드 제작 UI 아틀라스 (I12)', category: 'gui', maxDim: 512 },
  { rel: 'GUI/bossstring_I4.dds', outName: 'gui-boss-string-4.png', label: '보스 타이틀 UI 아틀라스 (I4)', category: 'gui', maxDim: 512 },
];

const SHADER_INC_DESCRIPTIONS = {
  'WrappedDiffuseLightingHelper.inc': 'Half-Lambert / Wrapped Diffuse((dot(N,L)+0.5)/2.25) 방향광·점광원 식',
  'DynamicLightingEquationsMobile.inc': '모바일 동적 조명 방정식',
  'DynamicLightingMobileHelpers.inc': '모바일 동적 조명 보조 함수',
  'DynamicLightingMobilePS_Perm.inc': '모바일 동적 조명 픽셀 셰이더 퍼뮤테이션',
  'DynamicLightingMobileVS_Perm.inc': '모바일 동적 조명 버텍스 셰이더 퍼뮤테이션',
  'ShaderHelpers.inc': '공용 셰이더 수학·유틸리티 함수',
  'ShadowMapMobileHelpers.inc': '모바일 섀도우 맵 샘플링 헬퍼',
  'SkinningSharedVS.inc': '하드웨어 스키닝 공유 본 행렬 처리',
  'SkinningVS.inc': '버텍스 스키닝 진입 함수',
  'StaticLightingMobileHelpers.inc': '모바일 정적 라이트맵 헬퍼',
  'StaticLightingMobilePS_Perm.inc': '모바일 정적 조명 픽셀 셰이더 퍼뮤테이션',
  'StaticLightingMobileVS_Perm.inc': '모바일 정적 조명 버텍스 셰이더 퍼뮤테이션',
  'VisionCommon.inc': 'Havok Vision Engine 공통 매크로·상수 정의',
  'vMaterialHelpers.inc': 'vMaterial 머티리얼 샘플링 헬퍼',
};

const GUI_CHAR_FILE_RE = /classSelect|characterSelect|characterinfo|customizing|NPC_conv|NPC_quest|akashic|equip|bossstring|cinamatalk|gacha/i;

function parseArgs(argv) {
  const opts = { source: DEFAULT_SOURCE, out: __dirname, skipPreviews: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--source' && argv[i + 1]) opts.source = argv[++i];
    else if (arg === '--out' && argv[i + 1]) opts.out = path.resolve(argv[++i]);
    else if (arg === '--skip-previews') opts.skipPreviews = true;
  }
  return opts;
}

// ---------- CRC32 & PNG Encoder (pure Node) ----------
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, rowStart + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([signature, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

// ---------- DDS (DXT1 / DXT5) Decoder ----------
function rgb565ToRgb888(c) {
  const r5 = (c >> 11) & 0x1f;
  const g6 = (c >> 5) & 0x3f;
  const b5 = c & 0x1f;
  return [
    (r5 << 3) | (r5 >> 2),
    (g6 << 2) | (g6 >> 4),
    (b5 << 3) | (b5 >> 2),
  ];
}

function decodeColorBlock(buf, off, isDxt1, outRgb, outA) {
  const c0 = buf.readUInt16LE(off);
  const c1 = buf.readUInt16LE(off + 2);
  const bits = buf.readUInt32LE(off + 4);
  const p0 = rgb565ToRgb888(c0);
  const p1 = rgb565ToRgb888(c1);
  const palette = [
    [p0[0], p0[1], p0[2], 255],
    [p1[0], p1[1], p1[2], 255],
    [0, 0, 0, 255],
    [0, 0, 0, 255],
  ];
  if (!isDxt1 || c0 > c1) {
    palette[2] = [Math.round((2 * p0[0] + p1[0]) / 3), Math.round((2 * p0[1] + p1[1]) / 3), Math.round((2 * p0[2] + p1[2]) / 3), 255];
    palette[3] = [Math.round((p0[0] + 2 * p1[0]) / 3), Math.round((p0[1] + 2 * p1[1]) / 3), Math.round((p0[2] + 2 * p1[2]) / 3), 255];
  } else {
    palette[2] = [(p0[0] + p1[0]) >> 1, (p0[1] + p1[1]) >> 1, (p0[2] + p1[2]) >> 1, 255];
    palette[3] = [0, 0, 0, 0];
  }
  for (let i = 0; i < 16; i++) {
    const idx = (bits >>> (i * 2)) & 0x3;
    const px = palette[idx];
    outRgb[i * 3] = px[0];
    outRgb[i * 3 + 1] = px[1];
    outRgb[i * 3 + 2] = px[2];
    if (outA) outA[i] = px[3];
  }
}

function decodeDxt5AlphaBlock(buf, off, outA) {
  const a0 = buf[off];
  const a1 = buf[off + 1];
  const table = new Uint8Array(8);
  table[0] = a0;
  table[1] = a1;
  if (a0 > a1) {
    for (let i = 1; i <= 6; i++) {
      table[i + 1] = Math.round(((7 - i) * a0 + i * a1) / 7);
    }
  } else {
    for (let i = 1; i <= 4; i++) {
      table[i + 1] = Math.round(((5 - i) * a0 + i * a1) / 5);
    }
    table[6] = 0;
    table[7] = 255;
  }
  // 48-bit little-endian stream of 16 × 3-bit indices
  let lo = buf.readUInt32LE(off + 2);
  let hi = buf.readUInt16LE(off + 6);
  let bits = BigInt(lo) | (BigInt(hi) << 32n);
  for (let i = 0; i < 16; i++) {
    const idx = Number(bits & 7n);
    outA[i] = table[idx];
    bits >>= 3n;
  }
}

function decodeDds(buf) {
  if (buf.length < 128 || buf.slice(0, 4).toString('ascii') !== 'DDS ') {
    throw new Error('Invalid DDS magic header');
  }
  const height = buf.readUInt32LE(12);
  const width = buf.readUInt32LE(16);
  const fourCC = buf.slice(84, 88).toString('ascii').replace(/\0/g, '');
  if (fourCC !== 'DXT1' && fourCC !== 'DXT5') {
    throw new Error(`Unsupported DDS FourCC: ${fourCC || '(none)'}`);
  }
  const isDxt1 = fourCC === 'DXT1';
  const blockSize = isDxt1 ? 8 : 16;
  const blocksX = Math.max(1, Math.ceil(width / 4));
  const blocksY = Math.max(1, Math.ceil(height / 4));
  const rgba = new Uint8Array(width * height * 4);
  const tmpRgb = new Uint8Array(16 * 3);
  const tmpA = new Uint8Array(16);
  let pos = 128;

  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      if (pos + blockSize > buf.length) {
        throw new Error(`Truncated DDS data at block (${bx}, ${by})`);
      }
      if (isDxt1) {
        decodeColorBlock(buf, pos, true, tmpRgb, tmpA);
      } else {
        decodeDxt5AlphaBlock(buf, pos, tmpA);
        decodeColorBlock(buf, pos + 8, false, tmpRgb, null);
      }
      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const si = py * 4 + px;
          const di = (y * width + x) * 4;
          rgba[di] = tmpRgb[si * 3];
          rgba[di + 1] = tmpRgb[si * 3 + 1];
          rgba[di + 2] = tmpRgb[si * 3 + 2];
          rgba[di + 3] = tmpA[si];
        }
      }
      pos += blockSize;
    }
  }
  return { width, height, fourCC, rgba };
}

function downscaleBox(width, height, rgba, maxDim) {
  if (!maxDim || (width <= maxDim && height <= maxDim)) {
    return { width, height, rgba };
  }
  const scale = maxDim / Math.max(width, height);
  const dstW = Math.max(1, Math.round(width * scale));
  const dstH = Math.max(1, Math.round(height * scale));
  const out = new Uint8Array(dstW * dstH * 4);
  const xRatio = width / dstW;
  const yRatio = height / dstH;

  for (let dy = 0; dy < dstH; dy++) {
    const sy0 = Math.floor(dy * yRatio);
    const sy1 = Math.max(sy0 + 1, Math.min(height, Math.ceil((dy + 1) * yRatio)));
    for (let dx = 0; dx < dstW; dx++) {
      const sx0 = Math.floor(dx * xRatio);
      const sx1 = Math.max(sx0 + 1, Math.min(width, Math.ceil((dx + 1) * xRatio)));
      let r = 0, g = 0, b = 0, a = 0, count = 0;
      let aWeight = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          const si = (sy * width + sx) * 4;
          const sa = rgba[si + 3];
          r += rgba[si] * sa;
          g += rgba[si + 1] * sa;
          b += rgba[si + 2] * sa;
          a += sa;
          aWeight += sa;
          count++;
        }
      }
      const di = (dy * dstW + dx) * 4;
      if (aWeight > 0) {
        out[di] = Math.round(r / aWeight);
        out[di + 1] = Math.round(g / aWeight);
        out[di + 2] = Math.round(b / aWeight);
        out[di + 3] = Math.round(a / count);
      } else {
        out[di] = 0;
        out[di + 1] = 0;
        out[di + 2] = 0;
        out[di + 3] = 0;
      }
    }
  }
  return { width: dstW, height: dstH, rgba: out };
}

function cropRgba(srcW, srcH, srcRgba, x, y, w, h) {
  const x0 = Math.max(0, Math.min(srcW, x));
  const y0 = Math.max(0, Math.min(srcH, y));
  const cw = Math.max(1, Math.min(srcW - x0, w));
  const ch = Math.max(1, Math.min(srcH - y0, h));
  const out = new Uint8Array(cw * ch * 4);
  for (let row = 0; row < ch; row++) {
    const srcStart = ((y0 + row) * srcW + x0) * 4;
    const dstStart = row * cw * 4;
    out.set(srcRgba.subarray(srcStart, srcStart + cw * 4), dstStart);
  }
  return { width: cw, height: ch, rgba: out };
}

function buildThumbnailPng(portraits) {
  const W = 640;
  const H = 360;
  const canvas = new Uint8Array(W * H * 4);
  // Dark studio gradient background
  for (let y = 0; y < H; y++) {
    const ty = y / H;
    for (let x = 0; x < W; x++) {
      const tx = x / W;
      const i = (y * W + x) * 4;
      canvas[i] = Math.round(11 + 14 * (1 - ty) + 10 * tx);
      canvas[i + 1] = Math.round(14 + 18 * (1 - ty));
      canvas[i + 2] = Math.round(24 + 28 * (1 - ty) + 8 * (1 - tx));
      canvas[i + 3] = 255;
    }
  }
  const slotW = W / Math.max(1, portraits.length);
  portraits.forEach((p, idx) => {
    const sx = Math.round(idx * slotW);
    const sw = Math.round((idx + 1) * slotW) - sx;
    // Top accent bar
    const [ar, ag, ab] = p.accent;
    for (let y = 0; y < 5; y++) {
      for (let x = sx; x < sx + sw; x++) {
        const i = (y * W + x) * 4;
        canvas[i] = ar;
        canvas[i + 1] = ag;
        canvas[i + 2] = ab;
        canvas[i + 3] = 255;
      }
    }
    // Scale portrait to cover slot height cleanly
    const targetH = H - 14;
    const targetW = Math.max(1, Math.round(p.width * (targetH / p.height)));
    const scaled = downscaleBox(p.width, p.height, p.rgba, Math.max(targetW, targetH));
    const offsetX = sx + Math.round((sw - scaled.width) / 2);
    const offsetY = 12;
    for (let py = 0; py < scaled.height; py++) {
      const dy = offsetY + py;
      if (dy < 5 || dy >= H) continue;
      for (let px = 0; px < scaled.width; px++) {
        const dx = offsetX + px;
        if (dx < sx + 1 || dx >= sx + sw - 1) continue;
        const si = (py * scaled.width + px) * 4;
        const a = scaled.rgba[si + 3] / 255;
        if (a <= 0.01) continue;
        const di = (dy * W + dx) * 4;
        canvas[di] = Math.round(scaled.rgba[si] * a + canvas[di] * (1 - a));
        canvas[di + 1] = Math.round(scaled.rgba[si + 1] * a + canvas[di + 1] * (1 - a));
        canvas[di + 2] = Math.round(scaled.rgba[si + 2] * a + canvas[di + 2] * (1 - a));
        canvas[di + 3] = 255;
      }
    }
    // Subtle vertical divider
    if (idx > 0) {
      for (let y = 0; y < H; y++) {
        const di = (y * W + sx) * 4;
        canvas[di] = 8;
        canvas[di + 1] = 10;
        canvas[di + 2] = 18;
        canvas[di + 3] = 255;
      }
    }
  });
  return encodePngRgba(W, H, canvas);
}

function readPngDimensions(buf) {
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  return { width: 0, height: 0 };
}

// ---------- Disk Walk ----------
function walkSourceDisk(sourceRoot) {
  const diskMap = new Map();
  let totalFiles = 0;
  let totalBytes = 0;

  function recurse(absDir, relPrefix) {
    let entries;
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const full = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        recurse(full, rel);
      } else if (entry.isFile()) {
        let stat;
        try {
          stat = fs.statSync(full);
        } catch {
          continue;
        }
        const topDir = rel.includes('/') ? rel.split('/')[0] : '(root)';
        const ext = path.extname(entry.name).toLowerCase();
        diskMap.set(rel.toLowerCase(), { relPath: rel, bytes: stat.size, ext, topDir });
        totalFiles++;
        totalBytes += stat.size;
      }
    }
  }

  recurse(sourceRoot, '');
  return { diskMap, totalFiles, totalBytes };
}

// ---------- Parsers for NPR Shaders & Scene ----------
function xmlTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? m[1].trim() : '';
}

function parseColorRgba(str) {
  if (!str) return null;
  const nums = str.split(',').map(s => Number(s.trim())).filter(n => Number.isFinite(n));
  if (nums.length < 3) return null;
  const clampByte = v => Math.max(0, Math.min(255, Math.round(v * 255)));
  const r = clampByte(nums[0]);
  const g = clampByte(nums[1]);
  const b = clampByte(nums[2]);
  const a = nums.length >= 4 ? Number(nums[3].toFixed(3)) : 1;
  const hex = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
  return { raw: nums, hex, alpha: a };
}

function parseShaderSetsXml(xmlText) {
  const presets = [];
  const re = /<MaterialName>([\s\S]*?)<Shader>([\s\S]*?)(?=<MaterialName>|<\/ShaderSets>)/gi;
  let match;
  while ((match = re.exec(xmlText)) !== null) {
    const materialName = match[1].trim();
    const rest = '<Shader>' + match[2];
    const effectLibrary = xmlTag(rest, 'EffectLibrary').replace(/\\/g, '/');
    const effectName = xmlTag(rest, 'EffectName');
    const inflateRaw = xmlTag(rest, 'Inflate');
    const glowPowerRaw = xmlTag(rest, 'glowPower');
    presets.push({
      materialName,
      effectLibrary,
      effectName,
      inflate: inflateRaw ? Number(inflateRaw) : null,
      shadowColor: parseColorRgba(xmlTag(rest, 'ShadowColor')),
      shadowMaskMap: xmlTag(rest, 'ShadowMaskMap').replace(/\\/g, '/'),
      specularMap: xmlTag(rest, 'SpecularMap').replace(/\\/g, '/'),
      toonTexture: xmlTag(rest, 'ToonTexture').replace(/\\/g, '/'),
      cubeTexture: xmlTag(rest, 'CubeTexture').replace(/\\/g, '/'),
      glowEffectTexture: xmlTag(rest, 'glowEffectTexture').replace(/\\/g, '/'),
      glowMask: xmlTag(rest, 'glowMask').replace(/\\/g, '/'),
      glowColor: parseColorRgba(xmlTag(rest, 'glowColor')),
      glowPower: glowPowerRaw ? Number(glowPowerRaw) : null,
      soulFlowSpeed: xmlTag(rest, 'soulFlowSpeed'),
      uvSpeed: xmlTag(rest, 'UvSpeed'),
      baseTexture: xmlTag(rest, 'BaseTexture').replace(/\\/g, '/'),
    });
  }
  return presets;
}

function extractBraceBlock(text, openBraceIdx) {
  let depth = 0;
  for (let i = openBraceIdx; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) return text.slice(openBraceIdx + 1, i);
    }
  }
  return '';
}

function parseShaderLib(text, fileRel) {
  const renderStates = [];
  const rsRe = /RENDER_STATE\s+([A-Za-z0-9_]+)\s*\{/g;
  let m;
  while ((m = rsRe.exec(text)) !== null) {
    const body = extractBraceBlock(text, m.index + m[0].length - 1);
    const compiledClass = (body.match(/compiledClass\s*=\s*"([^"]+)"/) || [])[1] || '';
    const cullmode = (body.match(/cullmode\s*=\s*([A-Za-z0-9_]+)/) || [])[1] || '';
    const alphatestenabled = /alphatestenabled\s*=\s*true/i.test(body);
    const alphatestref = (body.match(/alphatestref\s*=\s*(\d+)/) || [])[1] || '';
    if (compiledClass || cullmode || alphatestenabled) {
      renderStates.push({
        id: m[1],
        compiledClass,
        cullmode,
        alphatestenabled,
        alphatestref: alphatestref ? Number(alphatestref) : null,
      });
    }
  }

  const shaderClasses = [...new Set(renderStates.map(r => r.compiledClass).filter(Boolean))].sort();
  const effects = [];
  const fxRe = /EFFECT\s+([A-Za-z0-9_]+)\s*\{/g;
  while ((m = fxRe.exec(text)) !== null) {
    const body = extractBraceBlock(text, m.index + m[0].length - 1);
    const params = [];
    const pmRe = /PARAMCOMMENT\s*=\s*\{([^}]*)\}/g;
    let pm;
    while ((pm = pmRe.exec(body)) !== null) {
      const tokens = [];
      const tokRe = /"((?:[^"\\]|\\.)*)"|([A-Za-z0-9_.+-]+)/g;
      let tm;
      while ((tm = tokRe.exec(pm[1])) !== null) {
        tokens.push((tm[1] !== undefined ? tm[1] : tm[2]).replace(/\\\\/g, '\\'));
      }
      if (tokens[0]) {
        params.push({
          name: tokens[0],
          description: tokens[1] || '',
          defaultValue: (tokens[2] || '').replace(/\\/g, '/'),
          type: tokens[3] || '',
        });
      }
    }
    const techniques = [];
    const techRe = /TECHNIQUE\s+"([^"]+)"\s*\{/g;
    let t;
    while ((t = techRe.exec(body)) !== null) {
      const tBody = extractBraceBlock(body, t.index + t[0].length - 1);
      const passesRaw = (tBody.match(/passes\s*=\s*([^;]+);/) || [])[1] || '';
      const passes = [...passesRaw.matchAll(/"([^"]+)"/g)].map(x => x[1]);
      techniques.push({ name: t[1], passes });
    }
    effects.push({
      name: m[1],
      library: fileRel,
      params,
      techniques,
      hasOutlinePass: techniques.some(tech => tech.passes.some(p => /line|outline/i.test(p))),
    });
  }

  return {
    file: fileRel,
    bytes: Buffer.byteLength(text, 'utf8'),
    effectCount: effects.length,
    shaderClasses,
    invertedHullStates: renderStates.filter(r => r.cullmode === 'front').length,
    effects,
  };
}

function parseMainLayerScene(text) {
  const lines = text.split(/\r?\n/);
  const entities = [];
  let current = null;

  for (const line of lines) {
    if (/^\s*-\s*!|^\s*class:\s*/.test(line) && current && (current.modelFile || current.effectFile)) {
      entities.push(current);
      current = null;
    }
    const shapeM = line.match(/_shapeName:\s*!string\s+(.+)$/);
    if (shapeM) {
      if (current && (current.modelFile || current.effectFile)) entities.push(current);
      current = { shapeName: shapeM[1].trim(), modelFile: '', customMaterialSetName: '', effectFile: '' };
      continue;
    }
    const matM = line.match(/_customMaterialSetName:\s*!string\s+(.+)$/);
    if (matM) {
      if (!current) current = { shapeName: '', modelFile: '', customMaterialSetName: '', effectFile: '' };
      current.customMaterialSetName = matM[1].trim();
      continue;
    }
    const modelM = line.match(/_modelFile:\s*!string\s+(.+)$/);
    if (modelM) {
      if (!current) current = { shapeName: '', modelFile: '', customMaterialSetName: '', effectFile: '' };
      current.modelFile = modelM[1].trim().replace(/\\/g, '/');
      continue;
    }
    const fxM = line.match(/_effectFile:\s*!string\s+(.+)$/);
    if (fxM) {
      if (!current) current = { shapeName: '', modelFile: '', customMaterialSetName: '', effectFile: '' };
      current.effectFile = fxM[1].trim().replace(/\\/g, '/');
    }
  }
  if (current && (current.modelFile || current.effectFile)) entities.push(current);

  // De-duplicate model placements cleanly while preserving duplicates with index
  const models = entities.filter(e => e.modelFile);
  const effects = entities.filter(e => e.effectFile);
  return {
    sceneFile: 'test.scene.Layers/Main layer.Layer',
    modelCount: models.length,
    effectCount: effects.length,
    models: models.map(m => ({
      shapeName: m.shapeName,
      modelFile: m.modelFile,
      customMaterialSetName: m.customMaterialSetName || 'default',
    })),
    sampleEffects: effects.slice(0, 12).map(e => e.effectFile),
  };
}

// ---------- Classification & Grouping ----------
function detectCharacterCode(relPath) {
  const m = relPath.match(/(?:^|\/|_)(PC_[A-F])(?:\/|_|\.|$)/i);
  if (m) return m[1].toUpperCase();
  if (/^Fiction\/Fiction_PC_F_01\//i.test(relPath) || /Fiction_PC_F/i.test(relPath)) return 'PC_F';
  return 'COMMON';
}

function classifyAssetLibEntry(relPath, rawType) {
  if (relPath.startsWith('Character/Player/') || relPath.startsWith('Character/Common_') || relPath.startsWith('Fiction/')) {
    return 'player';
  }
  if (relPath.startsWith('Item/Equipment/')) return 'equipment';
  if (relPath.startsWith('Item/Weapon/') || relPath.startsWith('Item/WeaponAvartar/')) return 'weapon';
  if (relPath.startsWith('Character/NPC/')) return 'npc';
  if (relPath.startsWith('Character/Monster/')) return 'monster';
  if (relPath.startsWith('Character/Akashic/')) return 'akashic';
  if (
    relPath.startsWith('GUI/Character/') ||
    relPath.startsWith('GUI/Talk_Img/') ||
    relPath.startsWith('GUI/Monster/') ||
    relPath.startsWith('GUI/Parts/') ||
    relPath.startsWith('GUI/Akashic_Records/') ||
    relPath.startsWith('GUI/IllustImage/')
  ) {
    return 'gui';
  }
  if (relPath.startsWith('CutScene/ModelFile/')) return 'cutscene';
  if (relPath.startsWith('Camera/')) return 'camera';
  if (relPath.startsWith('FXs/Character/')) return 'fx';
  return null;
}

function normalizeAssetType(rawType, relPath) {
  const ext = path.extname(relPath).toLowerCase();
  if (rawType === 'Model' || ext === '.model') return 'Model';
  if (rawType === 'Animation' || ext === '.anim') return 'Animation';
  if (rawType === 'Texture' || ext === '.dds' || ext === '.png') return 'Texture';
  if (rawType === 'Particle' || ext === '.vpfx') return 'Particle';
  if (rawType === 'Havok Tagfile' || ext === '.hkt') return 'Havok';
  if (rawType === 'StaticMesh') return 'StaticMesh';
  if (ext === '.shaderlib' || ext === '.inc' || ext === '.xml' || rawType === 'Shader') return 'Shader';
  if (ext === '.gfx') return 'GUI';
  if (ext === '.cam' || ext === '.vtransition') return 'Camera';
  if (ext === '.layer') return 'Scene';
  return rawType || 'Other';
}

function groupInfoForEntry(domain, relPath) {
  const parts = relPath.split('/');
  const character = detectCharacterCode(relPath);

  if (domain === 'player') {
    if (relPath.startsWith('Fiction/')) {
      const sub = parts[1] || 'Fiction';
      return { id: `player:PC_F:${sub}`, name: `PC_F · ${sub}`, tier: 'Prototype', character: 'PC_F', preview: null };
    }
    if (relPath.startsWith('Character/Common_')) {
      return { id: 'player:COMMON', name: '플레이어 공용 텍스처 · 스킬 본', tier: 'Shared', character: 'COMMON', preview: 'previews/toon-texture.png' };
    }
    const pc = parts[2] || 'COMMON';
    const meta = CHARACTER_ROSTER.find(c => c.id === pc);
    return {
      id: `player:${pc}`,
      name: meta ? `${meta.id} · ${meta.nameKo} (${meta.weaponCode})` : pc,
      tier: 'Base',
      character: pc,
      preview: null,
    };
  }

  if (domain === 'equipment') {
    const pc = parts[2] || 'COMMON';
    const tier = parts[3] || 'Normal';
    const setName = parts[4] || 'Unsorted';
    return {
      id: `eq:${pc}:${tier}:${setName}`,
      name: setName.replace(new RegExp(`^${pc}_EQ_`), '').replace(new RegExp(`^${pc}_`), ''),
      tier,
      character: pc,
      preview: null,
    };
  }

  if (domain === 'weapon') {
    const kind = parts[1]; // Weapon or WeaponAvartar
    const pc = parts[2] || 'COMMON';
    const sub = parts[3] || kind;
    const isAvatar = kind === 'WeaponAvartar';
    return {
      id: `wep:${kind}:${pc}:${sub}`,
      name: isAvatar ? `${pc} 무기 아바타 · ${sub}` : sub.replace(new RegExp(`^${pc}_WP_`), 'WP_'),
      tier: isAvatar ? 'Avatar' : 'Weapon',
      character: pc,
      preview: null,
    };
  }

  if (domain === 'npc') {
    const ent = parts[2] || 'NPC_Misc';
    return { id: `npc:${ent}`, name: ent, tier: 'NPC', character: 'COMMON', preview: null };
  }

  if (domain === 'monster') {
    const ent = parts[2] || 'MOB_Misc';
    const isBoss = /MOB_9\d{3}|Primal|Queen|King|Golem|Boss/i.test(ent);
    return { id: `mob:${ent}`, name: ent, tier: isBoss ? 'Boss' : 'Monster', character: 'COMMON', preview: null };
  }

  if (domain === 'akashic') {
    const isCash = parts[2] === 'Cash';
    const ent = isCash ? (parts[3] || 'Cash_Misc') : (parts[2] || 'Akashic_Misc');
    return { id: `aka:${isCash ? 'Cash:' : ''}${ent}`, name: ent, tier: isCash ? 'Cash' : 'Standard', character: 'COMMON', preview: null };
  }

  if (domain === 'gui') {
    const sub = parts[1] || 'UI';
    const sub2 = parts[2] && !parts[2].includes('.') ? parts[2] : '';
    const id = sub2 ? `gui:${sub}:${sub2}` : `gui:${sub}`;
    const name = sub2 ? `GUI / ${sub} / ${sub2}` : `GUI / ${sub}`;
    return { id, name, tier: 'AssetLib UI', character: 'COMMON', preview: null };
  }

  if (domain === 'cutscene') {
    const subType = parts[2] || 'Misc';
    const ent = parts[3] && !parts[3].includes('.') ? parts[3] : subType;
    return { id: `cut:${subType}:${ent}`, name: `컷씬 · ${ent}`, tier: subType, character, preview: null };
  }

  if (domain === 'camera') {
    return { id: 'cam:assetlib', name: '캐릭터·컷씬 카메라 (AssetLib)', tier: 'Camera', character: 'COMMON', preview: null };
  }

  if (domain === 'fx') {
    const pc = parts[2] || 'COMMON';
    return { id: `fx:${pc}`, name: `${pc} 캐릭터 스킬 FX 파티클`, tier: 'FX', character: pc, preview: null };
  }

  return { id: `misc:${domain}`, name: domain, tier: 'Other', character: 'COMMON', preview: null };
}

function classifyOnDiskGuiGroup(fileName) {
  const lower = fileName.toLowerCase();
  if (lower.startsWith('classselectscene')) return { id: 'gui:ondisk:classSelectScene', name: 'GUI 디스크 · 클래스 선택 씬', preview: 'previews/gui-class-select-4a.png' };
  if (lower.startsWith('characterselectscene')) return { id: 'gui:ondisk:characterSelectScene', name: 'GUI 디스크 · 캐릭터 선택 씬', preview: 'previews/gui-char-select-4.png' };
  if (lower.startsWith('customizingscene')) return { id: 'gui:ondisk:customizingScene', name: 'GUI 디스크 · 커스터마이징 씬', preview: 'previews/gui-customizing-4.png' };
  if (lower.startsWith('characterinfo')) return { id: 'gui:ondisk:characterinfo', name: 'GUI 디스크 · 캐릭터 정보 UI', preview: 'previews/gui-char-info-49.png' };
  if (lower.startsWith('npc_conv') || lower.startsWith('npc_quest') || lower.startsWith('cinamatalk')) return { id: 'gui:ondisk:npc_ui', name: 'GUI 디스크 · NPC 대화·퀘스트 UI', preview: 'previews/gui-npc-conv-4.png' };
  if (lower.startsWith('akashic')) return { id: 'gui:ondisk:akashic_ui', name: 'GUI 디스크 · 아카식 UI', preview: 'previews/gui-akashic-make-12.png' };
  if (lower.startsWith('equip')) return { id: 'gui:ondisk:equip_ui', name: 'GUI 디스크 · 장비 창 UI', preview: 'previews/gui-equip-2.png' };
  return { id: 'gui:ondisk:boss_gacha', name: 'GUI 디스크 · 보스 타이틀·가챠 UI', preview: 'previews/gui-boss-string-4.png' };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const sourceRoot = opts.source;
  const outDir = opts.out;
  const previewsDir = path.join(outDir, 'previews');
  const dataDir = path.join(outDir, 'data');

  if (!fs.existsSync(sourceRoot)) {
    console.error(`Source directory not found: ${sourceRoot}`);
    process.exit(1);
  }
  fs.mkdirSync(previewsDir, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });

  console.log(`[1/5] Walking physical files under ${sourceRoot} ...`);
  const diskWalk = walkSourceDisk(sourceRoot);
  console.log(`      Found ${diskWalk.totalFiles} actual files (${(diskWalk.totalBytes / 1024 / 1024).toFixed(2)} MB).`);

  console.log(`[2/5] Parsing ${DEFAULT_ASSETLIB} ...`);
  const assetlibPath = path.join(sourceRoot, DEFAULT_ASSETLIB);
  const assetlib = JSON.parse(fs.readFileSync(assetlibPath, 'utf8'));
  const allAssets = assetlib.Assets || {};
  const allAssetKeys = Object.keys(allAssets);
  console.log(`      Loaded ${allAssetKeys.length} assetlib entries.`);

  // Build top-level disk audit
  const auditTopMap = new Map();
  const ensureAudit = name => {
    if (!auditTopMap.has(name)) {
      auditTopMap.set(name, { folder: name, assetlibCount: 0, onDiskCount: 0, onDiskBytes: 0, status: 'empty_on_disk' });
    }
    return auditTopMap.get(name);
  };
  for (const k of allAssetKeys) {
    const top = k.includes('/') ? k.split('/')[0] : '(root)';
    ensureAudit(top).assetlibCount++;
  }
  for (const rec of diskWalk.diskMap.values()) {
    const item = ensureAudit(rec.topDir);
    item.onDiskCount++;
    item.onDiskBytes += rec.bytes;
  }
  const diskAudit = [...auditTopMap.values()]
    .map(item => {
      let status = 'empty_on_disk';
      if (item.assetlibCount === 0 && item.onDiskCount > 0) status = 'disk_only';
      else if (item.onDiskCount > 0 && item.onDiskCount >= item.assetlibCount) status = 'full_or_active';
      else if (item.onDiskCount > 0) status = 'partial';
      return { ...item, status };
    })
    .sort((a, b) => {
      const priority = { Character: 0, Item: 1, Fiction: 2, Shaders: 3, Shaders_FIC: 4, Textures: 5, GUI: 6, Camera: 7, CutScene: 8, FXs: 9 };
      const pa = priority[a.folder] ?? 50;
      const pb = priority[b.folder] ?? 50;
      return pa !== pb ? pa - pb : a.folder.localeCompare(b.folder);
    });

  console.log('[3/5] Extracting PNG previews & character portraits from DDS (DXT1/DXT5) ...');
  const guiPreviews = [];
  const portraitMap = new Map();
  const decodedDdsCache = new Map();
  if (!opts.skipPreviews) {
    for (const spec of PREVIEW_SPECS) {
      const srcPath = path.join(sourceRoot, spec.rel);
      if (!fs.existsSync(srcPath)) continue;
      const srcBuf = fs.readFileSync(srcPath);
      const outPath = path.join(previewsDir, spec.outName);
      if (spec.copyDirect) {
        fs.writeFileSync(outPath, srcBuf);
        const dims = readPngDimensions(srcBuf);
        guiPreviews.push({
          id: path.basename(spec.outName, '.png'),
          sourcePath: spec.rel,
          previewPath: `previews/${spec.outName}`,
          label: spec.label,
          category: spec.category,
          sourceFormat: 'PNG',
          sourceWidth: dims.width,
          sourceHeight: dims.height,
          previewWidth: dims.width,
          previewHeight: dims.height,
          sourceBytes: srcBuf.length,
          previewBytes: srcBuf.length,
        });
      } else {
        try {
          const decoded = decodeDds(srcBuf);
          if (PORTRAIT_SPECS.some(p => p.src === spec.rel)) {
            decodedDdsCache.set(spec.rel, decoded);
          }
          const resized = downscaleBox(decoded.width, decoded.height, decoded.rgba, spec.maxDim);
          const pngBuf = encodePngRgba(resized.width, resized.height, resized.rgba);
          fs.writeFileSync(outPath, pngBuf);
          guiPreviews.push({
            id: path.basename(spec.outName, '.png'),
            sourcePath: spec.rel,
            previewPath: `previews/${spec.outName}`,
            label: spec.label,
            category: spec.category,
            sourceFormat: decoded.fourCC,
            sourceWidth: decoded.width,
            sourceHeight: decoded.height,
            previewWidth: resized.width,
            previewHeight: resized.height,
            sourceBytes: srcBuf.length,
            previewBytes: pngBuf.length,
          });
          console.log(`      Decoded ${spec.rel} (${decoded.fourCC} ${decoded.width}x${decoded.height}) -> ${resized.width}x${resized.height} (${(pngBuf.length / 1024).toFixed(1)} KB)`);
        } catch (err) {
          console.warn(`      Skipped ${spec.rel}: ${err.message}`);
        }
      }
    }

    // Extract cropped character portraits & composite 640x360 thumbnail.png
    const thumbInputs = [];
    for (const pSpec of PORTRAIT_SPECS) {
      let decoded = decodedDdsCache.get(pSpec.src);
      if (!decoded) {
        const abs = path.join(sourceRoot, pSpec.src);
        if (!fs.existsSync(abs)) continue;
        decoded = decodeDds(fs.readFileSync(abs));
        decodedDdsCache.set(pSpec.src, decoded);
      }
      const cropped = cropRgba(decoded.width, decoded.height, decoded.rgba, pSpec.x, pSpec.y, pSpec.w, pSpec.h);
      const scaled = downscaleBox(cropped.width, cropped.height, cropped.rgba, 420);
      const pngBuf = encodePngRgba(scaled.width, scaled.height, scaled.rgba);
      fs.writeFileSync(path.join(previewsDir, pSpec.outName), pngBuf);
      portraitMap.set(pSpec.id, `previews/${pSpec.outName}`);
      thumbInputs.push({ id: pSpec.id, accent: pSpec.accent, ...cropped });
      console.log(`      Cropped portrait ${pSpec.id} -> ${pSpec.outName} (${scaled.width}x${scaled.height}, ${(pngBuf.length / 1024).toFixed(1)} KB)`);
    }
    if (thumbInputs.length > 0) {
      const thumbBuf = buildThumbnailPng(thumbInputs);
      fs.writeFileSync(path.join(outDir, 'thumbnail.png'), thumbBuf);
      console.log(`      Built thumbnail.png (640x360, ${(thumbBuf.length / 1024).toFixed(1)} KB)`);
    }
  } else {
    for (const pSpec of PORTRAIT_SPECS) {
      const rel = `previews/${pSpec.outName}`;
      if (fs.existsSync(path.join(outDir, rel))) portraitMap.set(pSpec.id, rel);
    }
  }

  console.log('[4/5] Parsing NPR shaders, ShaderSets.xml, and Main layer.Layer ...');
  const shaderSetsPath = path.join(sourceRoot, 'Shaders/ShaderSets.xml');
  const shaderSets = parseShaderSetsXml(fs.readFileSync(shaderSetsPath, 'utf8'));

  const shaderLibs = [
    'Shaders/SWCellShading.ShaderLib',
    'Shaders/SWMonsterShader.ShaderLib',
    'Shaders/SWLoginShader.ShaderLib',
    'Shaders_FIC/Toon.ShaderLib',
    'Shaders_FIC/Fiction.ShaderLib',
  ].map(rel => {
    const full = path.join(sourceRoot, rel);
    return parseShaderLib(fs.readFileSync(full, 'utf8'), rel);
  });

  const shaderDependencyCounts = {};
  for (const [k, v] of Object.entries(allAssets)) {
    if (!k.startsWith('Character/') && !k.startsWith('Item/')) continue;
    for (const d of (v.Common?.Dependencies || [])) {
      const dl = d.toLowerCase();
      if (dl.includes('shader')) {
        shaderDependencyCounts[d] = (shaderDependencyCounts[d] || 0) + 1;
      }
    }
  }
  const shaderDependencyList = Object.entries(shaderDependencyCounts)
    .map(([pathName, count]) => ({ path: pathName, count }))
    .sort((a, b) => b.count - a.count);

  const incFiles = fs.readdirSync(path.join(sourceRoot, 'Shaders_FIC'))
    .filter(f => f.toLowerCase().endsWith('.inc'))
    .sort()
    .map(name => {
      const rel = `Shaders_FIC/${name}`;
      const stat = fs.statSync(path.join(sourceRoot, rel));
      return {
        name,
        path: rel,
        bytes: stat.size,
        description: SHADER_INC_DESCRIPTIONS[name] || 'Vision Mobile / Toon 셰이더 포함 파일',
      };
    });

  const wrappedHelperText = fs.readFileSync(path.join(sourceRoot, 'Shaders_FIC/WrappedDiffuseLightingHelper.inc'), 'utf8');
  const wrappedEquations = [
    { name: 'Directional Wrapped Diffuse', expr: 'saturate((dot(vNormal, vLightDir) + 0.5) / 2.25)' },
    { name: 'Point Light Attenuation', expr: 'saturate(1.0f - LightRadius.y * length(vLightVec)) * saturate((dot(N, L) + 0.5) / 2.25)' },
    { name: 'Source File', expr: wrappedHelperText.includes('/ 2.25') ? 'Shaders_FIC/WrappedDiffuseLightingHelper.inc (verified w=0.5, (1+w)²=2.25)' : 'Shaders_FIC/WrappedDiffuseLightingHelper.inc' },
  ];

  const mainLayerPath = path.join(sourceRoot, 'test.scene.Layers/Main layer.Layer');
  const sceneLineup = parseMainLayerScene(fs.readFileSync(mainLayerPath, 'utf8'));

  console.log('[5/5] Building character asset index, vForge thumbnail matches & group summaries ...');
  const vforgeThumbDir = path.join(sourceRoot, 'AssetMgmt_data', 'thumbnails');
  const vforgeOutDir = path.join(previewsDir, 'vforge');
  const vforgeHashMap = new Map();
  let vforgeThumbnailDiskCount = 0;

  if (fs.existsSync(vforgeThumbDir)) {
    for (const entry of fs.readdirSync(vforgeThumbDir, { withFileTypes: true })) {
      if (!entry.isFile() || !/\.jpg$/i.test(entry.name)) continue;
      vforgeThumbnailDiskCount++;
      const m = entry.name.match(/^(.+)_([0-9a-f]{8})\.jpg$/i);
      if (!m) continue;
      const hashHex = m[2].toLowerCase();
      if (!vforgeHashMap.has(hashHex)) vforgeHashMap.set(hashHex, []);
      vforgeHashMap.get(hashHex).push({
        fileName: entry.name,
        fullPath: path.join(vforgeThumbDir, entry.name),
        stemLower: m[1].toLowerCase(),
      });
    }
  }
  console.log(`      Found ${vforgeThumbnailDiskCount} vForge .jpg thumbnails in AssetMgmt_data/thumbnails/.`);

  const TYPE_PREVIEW_PRIORITY = { Model: 4, StaticMesh: 3, Texture: 2, Animation: 1, Particle: 0 };
  const bestThumbByGroupIdx = new Map();
  let vforgeThumbnailMatchedFiles = 0;

  const groupsMap = new Map();
  const groupOrder = [];
  const fileRows = [];
  const seenPathsLower = new Set();

  function ensureGroup(id, meta) {
    if (!groupsMap.has(id)) {
      const idx = groupOrder.length;
      const g = {
        id,
        idx,
        domain: meta.domain,
        character: meta.character || 'COMMON',
        tier: meta.tier || 'Other',
        name: meta.name,
        preview: meta.preview || null,
        totalCount: 0,
        onDiskCount: 0,
        assetlibOnlyCount: 0,
        diskBytes: 0,
        types: {},
        availability: 'assetlib_only',
        shaders: [],
        _shaderSet: new Set(),
      };
      groupsMap.set(id, g);
      groupOrder.push(g);
    }
    return groupsMap.get(id);
  }

  function addAssetRow({ domain, groupMeta, relPath, rawType, availability, diskBytes, shaders = [] }) {
    const keyLower = relPath.toLowerCase();
    if (seenPathsLower.has(keyLower)) return;
    seenPathsLower.add(keyLower);

    const g = ensureGroup(groupMeta.id, { ...groupMeta, domain });
    const normType = normalizeAssetType(rawType, relPath);
    g.totalCount++;
    if (availability === 'assetlib_only') g.assetlibOnlyCount++;
    else g.onDiskCount++;
    g.diskBytes += diskBytes;
    g.types[normType] = (g.types[normType] || 0) + 1;
    for (const sh of shaders) g._shaderSet.add(sh);

    fileRows.push([
      g.idx,
      relPath,
      normType,
      availability,
      diskBytes,
      shaders.length ? shaders.join('|') : '',
    ]);
  }

  // A) Character-related entries from assetlib
  for (const key of allAssetKeys) {
    const domain = classifyAssetLibEntry(key, allAssets[key].AssetType);
    if (!domain) continue;
    const entry = allAssets[key];
    const diskRec = diskWalk.diskMap.get(key.toLowerCase());
    const availability = diskRec ? 'disk+assetlib' : 'assetlib_only';
    const bytes = diskRec ? diskRec.bytes : 0;
    const deps = entry.Common?.Dependencies || [];
    const shaders = [...new Set(deps.filter(d => /shader/i.test(d)).map(d => path.basename(d)))];
    const gm = groupInfoForEntry(domain, key);
    addAssetRow({
      domain,
      groupMeta: gm,
      relPath: key,
      rawType: entry.AssetType,
      availability,
      diskBytes: bytes,
      shaders,
    });

    const rawHash = entry.File?.Hash;
    if (rawHash != null && vforgeHashMap.size > 0) {
      const hashHex = (Number(rawHash) >>> 0).toString(16).padStart(8, '0');
      const candidates = vforgeHashMap.get(hashHex);
      if (candidates && candidates.length > 0) {
        vforgeThumbnailMatchedFiles++;
        const baseLower = path.basename(key, path.extname(key)).toLowerCase();
        const exact = candidates.find(c => c.stemLower === baseLower);
        const picked = exact || candidates[0];
        const normType = normalizeAssetType(entry.AssetType, key);
        const prio = (TYPE_PREVIEW_PRIORITY[normType] ?? -1) * 10 + (exact ? 5 : 0);
        const gIdx = groupsMap.get(gm.id)?.idx;
        if (gIdx != null) {
          const prev = bestThumbByGroupIdx.get(gIdx);
          if (!prev || prio > prev.prio || (prio === prev.prio && picked.fileName.length < prev.fileName.length)) {
            bestThumbByGroupIdx.set(gIdx, { ...picked, prio, sourceAssetPath: key });
          }
        }
      }
    }
  }

  // B) Physically present NPR shaders, LUTs, character GUI atlases, Camera, Main layer
  for (const rec of diskWalk.diskMap.values()) {
    const rel = rec.relPath;
    if (seenPathsLower.has(rel.toLowerCase())) continue;

    if (
      rel === 'Shaders/SWCellShading.ShaderLib' ||
      rel === 'Shaders/SWMonsterShader.ShaderLib' ||
      rel === 'Shaders/SWLoginShader.ShaderLib' ||
      rel === 'Shaders/ShaderSets.xml'
    ) {
      addAssetRow({
        domain: 'shader',
        groupMeta: {
          id: rel.endsWith('.xml') ? 'shader:ShaderSets' : `shader:${path.basename(rel, '.ShaderLib')}`,
          name: rel.endsWith('.xml') ? 'ShaderSets.xml (27 머티리얼 프리셋)' : path.basename(rel),
          tier: 'NPR Shader',
          character: 'COMMON',
          preview: 'previews/toon-texture.png',
        },
        relPath: rel,
        rawType: 'Shader',
        availability: 'disk_only',
        diskBytes: rec.bytes,
        shaders: [path.basename(rel)],
      });
      continue;
    }

    if (rel.startsWith('Shaders_FIC/') && !rel.includes('.Shaderbin/')) {
      addAssetRow({
        domain: 'shader',
        groupMeta: {
          id: 'shader:Shaders_FIC',
          name: 'Shaders_FIC (모바일 Wrapped Diffuse · Toon)',
          tier: 'Mobile Toon',
          character: 'PC_F',
          preview: 'previews/wrapped-diffuse-05.png',
        },
        relPath: rel,
        rawType: 'Shader',
        availability: 'disk_only',
        diskBytes: rec.bytes,
        shaders: [path.basename(rel)],
      });
      continue;
    }

    if (
      rel === 'Textures/ToonTexture.dds' ||
      rel === 'Textures/WrappedDiffuse_ToonTexture_0.5.png' ||
      rel === 'Textures/WrappedDiffuse_ToonTexture1.png'
    ) {
      addAssetRow({
        domain: 'shader',
        groupMeta: {
          id: 'shader:ToonLUTs',
          name: 'Toon Ramp LUT 텍스처 (3종)',
          tier: 'Toon LUT',
          character: 'COMMON',
          preview: 'previews/toon-texture.png',
        },
        relPath: rel,
        rawType: 'Texture',
        availability: 'disk_only',
        diskBytes: rec.bytes,
      });
      continue;
    }

    if (/^GUI\/[^/]+\.(dds|gfx)$/i.test(rel) && GUI_CHAR_FILE_RE.test(path.basename(rel))) {
      const gm = classifyOnDiskGuiGroup(path.basename(rel));
      addAssetRow({
        domain: 'gui',
        groupMeta: { id: gm.id, name: gm.name, tier: 'On-Disk UI', character: 'COMMON', preview: gm.preview },
        relPath: rel,
        rawType: rec.ext === '.gfx' ? 'GUI' : 'Texture',
        availability: 'disk_only',
        diskBytes: rec.bytes,
      });
      continue;
    }

    if (rel.startsWith('Camera/')) {
      addAssetRow({
        domain: 'camera',
        groupMeta: { id: 'cam:ondisk', name: '캐릭터 카메라 (디스크 보유)', tier: 'On-Disk Camera', character: detectCharacterCode(rel), preview: null },
        relPath: rel,
        rawType: rec.ext === '.anim' ? 'Animation' : rec.ext === '.model' ? 'Model' : 'Camera',
        availability: 'disk_only',
        diskBytes: rec.bytes,
      });
      continue;
    }

    if (rel === 'test.scene.Layers/Main layer.Layer') {
      addAssetRow({
        domain: 'camera',
        groupMeta: { id: 'scene:main_layer', name: '테스트 씬 라인업 (Main layer.Layer)', tier: 'Scene', character: 'COMMON', preview: null },
        relPath: rel,
        rawType: 'Scene',
        availability: 'disk_only',
        diskBytes: rec.bytes,
      });
    }
  }

  // Finalize groups
  const groups = groupOrder.map(g => {
    let availability = 'assetlib_only';
    if (g.onDiskCount > 0 && g.assetlibOnlyCount === 0) availability = 'disk_only';
    else if (g.onDiskCount > 0 && g.assetlibOnlyCount > 0) availability = 'mixed';
    // Check if any row in this group is disk+assetlib
    const out = {
      id: g.id,
      idx: g.idx,
      domain: g.domain,
      character: g.character,
      tier: g.tier,
      name: g.name,
      preview: g.preview,
      totalCount: g.totalCount,
      onDiskCount: g.onDiskCount,
      assetlibOnlyCount: g.assetlibOnlyCount,
      diskBytes: g.diskBytes,
      types: g.types,
      availability,
      shaders: [...g._shaderSet].sort(),
    };
    return out;
  });

  // Refine 'mixed' vs 'disk+assetlib' properly
  const hasDiskAssetlib = new Set();
  for (const row of fileRows) {
    if (row[3] === 'disk+assetlib') hasDiskAssetlib.add(row[0]);
  }
  for (const g of groups) {
    if (g.onDiskCount > 0 && g.assetlibOnlyCount === 0 && hasDiskAssetlib.has(g.idx)) {
      g.availability = 'disk+assetlib';
    }
    if (!g.preview && g.domain === 'player' && portraitMap.has(g.character)) {
      g.preview = portraitMap.get(g.character);
    }
  }

  // Copy best hash-matched vForge .jpg thumbnail per group (max 1 per group, 20 MB safety cap)
  let vforgeThumbnailGroupsAttached = 0;
  let vforgeThumbnailBytes = 0;
  const VFORGE_BYTE_CAP = 20 * 1024 * 1024;
  if (!opts.skipPreviews) {
    if (fs.existsSync(vforgeOutDir)) {
      fs.rmSync(vforgeOutDir, { recursive: true, force: true });
    }
    if (bestThumbByGroupIdx.size > 0) {
      fs.mkdirSync(vforgeOutDir, { recursive: true });
      const usedSafeNames = new Set();
      for (const g of groups) {
        if (g.preview) continue;
        const cand = bestThumbByGroupIdx.get(g.idx);
        if (!cand) continue;
        let buf;
        try {
          buf = fs.readFileSync(cand.fullPath);
        } catch {
          continue;
        }
        // Validate JPEG magic header (FF D8 FF)
        if (buf.length < 3 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) continue;
        if (vforgeThumbnailBytes + buf.length > VFORGE_BYTE_CAP) {
          console.warn(`      Reached vForge thumbnail byte cap (${(VFORGE_BYTE_CAP / 1024 / 1024).toFixed(0)} MB); stopping further copies.`);
          break;
        }
        let safeBase = cand.fileName.replace(/[^A-Za-z0-9._-]/g, '_').replace(/_+/g, '_');
        if (!safeBase.toLowerCase().endsWith('.jpg')) safeBase += '.jpg';
        if (usedSafeNames.has(safeBase.toLowerCase())) {
          const extIdx = safeBase.lastIndexOf('.');
          safeBase = `${safeBase.slice(0, extIdx)}_${g.idx}${safeBase.slice(extIdx)}`;
        }
        usedSafeNames.add(safeBase.toLowerCase());
        fs.writeFileSync(path.join(vforgeOutDir, safeBase), buf);
        g.preview = `previews/vforge/${safeBase}`;
        vforgeThumbnailGroupsAttached++;
        vforgeThumbnailBytes += buf.length;
      }
    }
    console.log(`      Attached ${vforgeThumbnailGroupsAttached} vForge group thumbnails (${(vforgeThumbnailBytes / 1024 / 1024).toFixed(2)} MB).`);
  } else {
    for (const g of groups) {
      if (g.preview) continue;
      const cand = bestThumbByGroupIdx.get(g.idx);
      if (!cand) continue;
      const safeBase = cand.fileName.replace(/[^A-Za-z0-9._-]/g, '_').replace(/_+/g, '_');
      if (fs.existsSync(path.join(vforgeOutDir, safeBase))) {
        g.preview = `previews/vforge/${safeBase}`;
        vforgeThumbnailGroupsAttached++;
      }
    }
  }

  // Compute summary stats
  let onDiskAssetCount = 0;
  let diskAndAssetlibCount = 0;
  let diskOnlyCount = 0;
  let assetlibOnlyCount = 0;
  let catalogOnDiskBytes = 0;
  const domainCounts = {};
  const assetTypeCounts = {};

  for (const row of fileRows) {
    const g = groups[row[0]];
    const avail = row[3];
    const type = row[2];
    const bytes = row[4];
    domainCounts[g.domain] = (domainCounts[g.domain] || 0) + 1;
    assetTypeCounts[type] = (assetTypeCounts[type] || 0) + 1;
    if (avail === 'disk+assetlib') {
      diskAndAssetlibCount++;
      onDiskAssetCount++;
      catalogOnDiskBytes += bytes;
    } else if (avail === 'disk_only') {
      diskOnlyCount++;
      onDiskAssetCount++;
      catalogOnDiskBytes += bytes;
    } else {
      assetlibOnlyCount++;
    }
  }

  // Character roster enriched with counts
  const characters = CHARACTER_ROSTER.map(c => {
    const charGroups = groups.filter(g => g.character === c.id);
    const totalFiles = charGroups.reduce((s, g) => s + g.totalCount, 0);
    const eqGroups = charGroups.filter(g => g.domain === 'equipment');
    const wepGroups = charGroups.filter(g => g.domain === 'weapon');
    const playerFiles = charGroups.filter(g => g.domain === 'player').reduce((s, g) => s + g.totalCount, 0);
    const fxFiles = charGroups.filter(g => g.domain === 'fx').reduce((s, g) => s + g.totalCount, 0);
    const onDiskFiles = charGroups.reduce((s, g) => s + g.onDiskCount, 0);
    return {
      ...c,
      portrait: portraitMap.get(c.id) || null,
      status: onDiskFiles > 0 ? 'partial' : 'assetlib_only',
      stats: {
        groupCount: charGroups.length,
        totalFiles,
        onDiskFiles,
        playerFiles,
        equipmentSets: eqGroups.length,
        equipmentFiles: eqGroups.reduce((s, g) => s + g.totalCount, 0),
        equipmentByTier: {
          Normal: eqGroups.filter(g => g.tier === 'Normal').length,
          Premium: eqGroups.filter(g => g.tier === 'Premium').length,
          Special: eqGroups.filter(g => g.tier === 'Special').length,
        },
        weaponGroups: wepGroups.length,
        weaponFiles: wepGroups.reduce((s, g) => s + g.totalCount, 0),
        fxFiles,
      },
    };
  });

  const cellLib = shaderLibs.find(l => l.file === 'Shaders/SWCellShading.ShaderLib');
  const monsterLib = shaderLibs.find(l => l.file === 'Shaders/SWMonsterShader.ShaderLib');
  const summary = {
    schemaVersion: 1,
    generatedAt: DEFAULT_GENERATED_AT,
    sourceRoot,
    assetlibFile: DEFAULT_ASSETLIB,
    assetlibTotalEntries: allAssetKeys.length,
    totalDiskFiles: diskWalk.totalFiles,
    totalDiskBytes: diskWalk.totalBytes,
    totalCatalogedFiles: fileRows.length,
    totalGroups: groups.length,
    onDiskAssetCount,
    diskAndAssetlibCount,
    diskOnlyCount,
    assetlibOnlyCount,
    catalogOnDiskBytes,
    vforgeThumbnailDiskCount,
    vforgeThumbnailMatchedFiles,
    vforgeThumbnailGroupsAttached,
    vforgeThumbnailBytes,
    domainCounts,
    assetTypeCounts,
    groupCountsByDomain: {
      player: groups.filter(g => g.domain === 'player').length,
      equipment: groups.filter(g => g.domain === 'equipment').length,
      weapon: groups.filter(g => g.domain === 'weapon').length,
      npc: groups.filter(g => g.domain === 'npc').length,
      monster: groups.filter(g => g.domain === 'monster').length,
      akashic: groups.filter(g => g.domain === 'akashic').length,
      gui: groups.filter(g => g.domain === 'gui').length,
      cutscene: groups.filter(g => g.domain === 'cutscene').length,
      camera: groups.filter(g => g.domain === 'camera').length,
      fx: groups.filter(g => g.domain === 'fx').length,
      shader: groups.filter(g => g.domain === 'shader').length,
    },
  };

  const catalogSummary = {
    schemaVersion: 1,
    summary,
    characters,
    groups,
    nprShaders: {
      shaderSets,
      cellShadingEffects: cellLib ? cellLib.effects : [],
      monsterShaderEffects: monsterLib ? monsterLib.effects : [],
      shaderLibs: shaderLibs.map(({ effects, ...meta }) => ({
        ...meta,
        effectNames: effects.map(e => e.name),
      })),
      shaderDependencies: shaderDependencyList,
      wrappedEquations,
      incFiles,
    },
    guiPreviews,
    sceneLineup,
    diskAudit,
  };

  const assetsIndex = {
    schemaVersion: 1,
    fields: ['groupIdx', 'path', 'type', 'availability', 'bytes', 'shaders'],
    groupIds: groups.map(g => g.id),
    rows: fileRows,
  };

  const summaryPath = path.join(dataDir, 'catalog-summary.json');
  const indexPath = path.join(dataDir, 'assets-index.json');
  fs.writeFileSync(summaryPath, JSON.stringify(catalogSummary, null, 2) + '\n', 'utf8');
  fs.writeFileSync(indexPath, JSON.stringify(assetsIndex) + '\n', 'utf8');

  console.log('Done!');
  console.log(`  catalog-summary.json: ${(fs.statSync(summaryPath).size / 1024).toFixed(1)} KB`);
  console.log(`  assets-index.json:    ${(fs.statSync(indexPath).size / 1024).toFixed(1)} KB`);
  console.log(`  Total groups: ${groups.length}, total cataloged rows: ${fileRows.length}`);
  console.log(`  On-disk cataloged: ${onDiskAssetCount} (disk+assetlib=${diskAndAssetlibCount}, disk_only=${diskOnlyCount}), assetlib_only=${assetlibOnlyCount}`);
  console.log(`  Previews generated: ${guiPreviews.length} (+ ${vforgeThumbnailGroupsAttached} vForge group JPG thumbnails, ${vforgeThumbnailMatchedFiles} matched assetlib entries)`);
}

main();
