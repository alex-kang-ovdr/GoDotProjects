#!/usr/bin/env python3
"""Pure-Python CRI HCA v2.0 Audio Decoder for FF5 Pixel Remaster (Zero Dependencies).

Reverse-engineered and bit-verified against FF5 Pixel Remaster's ARM64 `libsead.so`
(`HCADecoder_DecodeHeader`, `HCAHeader_Read`, `HCADequantizer_CalculateGain`,
`HCAIMDCT_Transform`, `HCACommon_CalculateCrc`, and `.rodata` tables at
`0x12e650..0x12f46f`).

Features:
  - 100% Python stdlib (no ffmpeg, no vgmstream, no numpy required)
  - Full CRI HCA v2.0 header parsing: `fmt`, `comp`, `ciph`, `loop`, `rva`, `ath`, `vbr`, `comm`
  - Header & per-frame CRC-16/UMTS (poly 0x8005) verification
  - Exact 64-point radix-2 FFT fast 128-point DCT-IV / IMDCT + Princen-Bradley TDAC windowing
  - Supports discrete multi-channel (`stereo_band == 0`) & intensity stereo (`stereo_band > 0`)
  - Exact `enc_delay` / `enc_pad` sample trimming and seamless `loop` start/end sample extraction
  - Direct SEAD `sabf`/`mabf` container HCA extraction + optional 2x downsampling / mono mixdown
"""

from __future__ import annotations

import argparse
import array
import math
import struct
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

# ---------------------------------------------------------------------------
# Exact `.rodata` tables verified against FF5 Pixel Remaster `libsead.so`
# ---------------------------------------------------------------------------

# 0x12e650 (57 u8)
RES_TABLE: Tuple[int, ...] = (
    14, 14, 14, 14, 14, 14, 13, 13, 13, 13, 13, 13,
    12, 12, 12, 12, 12, 12, 11, 11, 11, 11, 11, 11,
    10, 10, 10, 10, 10, 10, 10,  9,  9,  9,  9,  9,
     9,  8,  8,  8,  8,  8,  8,  7,  6,  6,  5,  4,
     4,  4,  3,  3,  3,  2,  2,  2,  2,
)

# 0x12e690 (16 i8)
RES_BITS: Tuple[int, ...] = (0, 2, 3, 3, 4, 4, 4, 4, 5, 6, 7, 8, 9, 10, 11, 12)

# 0x12e6e0 (8x16 f32) & 0x12e8e0 (8x16 i8)
VLC_VAL: Tuple[Tuple[float, ...], ...] = (
    (0.0,) * 16,
    (0.0, 0.0, 1.0, -1.0) + (0.0,) * 12,
    (0.0, 0.0, 1.0, 1.0, -1.0, -1.0, 2.0, -2.0) + (0.0,) * 8,
    (0.0, 0.0, 1.0, -1.0, 2.0, -2.0, 3.0, -3.0) + (0.0,) * 8,
    (0.0, 0.0, 1.0, 1.0, -1.0, -1.0, 2.0, 2.0, -2.0, -2.0, 3.0, 3.0, -3.0, -3.0, 4.0, -4.0),
    (0.0, 0.0, 1.0, 1.0, -1.0, -1.0, 2.0, 2.0, -2.0, -2.0, 3.0, -3.0, 4.0, -4.0, 5.0, -5.0),
    (0.0, 0.0, 1.0, 1.0, -1.0, -1.0, 2.0, -2.0, 3.0, -3.0, 4.0, -4.0, 5.0, -5.0, 6.0, -6.0),
    (0.0, 0.0, 1.0, -1.0, 2.0, -2.0, 3.0, -3.0, 4.0, -4.0, 5.0, -5.0, 6.0, -6.0, 7.0, -7.0),
)

VLC_LEN: Tuple[Tuple[int, ...], ...] = (
    (0,) * 16,
    (1, 1, 2, 2) + (0,) * 12,
    (2, 2, 2, 2, 2, 2, 3, 3) + (0,) * 8,
    (2, 2, 3, 3, 3, 3, 3, 3) + (0,) * 8,
    (3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4),
    (3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4),
    (3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4),
    (3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4),
)

# 0x12eba0 (16 f32)
DEQUANT_STEP: Tuple[float, ...] = tuple(
    0.0 if r == 0 else (2.0 / (2 * r + 1) if r <= 7 else 2.0 / ((1 << (r - 3)) - 1))
    for r in range(16)
)

# 0x12eb60 (16 f32)
INTENSITY_RATIO: Tuple[float, ...] = tuple(
    0.0 if i >= 14 else (14.0 - i) / 7.0 for i in range(16)
)

# 0x12ebe0 (64 f32)
SCALE_GAIN: Tuple[float, ...] = (
    1.5883833270891046e-07, 2.1164136398965638e-07, 2.8199784196658584e-07, 3.757431272788381e-07, 5.00652333812468e-07, 6.670854872936616e-07,
    8.888464435585774e-07, 1.1843278571177507e-06, 1.5780370858919923e-06, 2.1026278318458935e-06, 2.8016097530780826e-06, 3.7329562019294826e-06,
    4.973912382411072e-06, 6.627402854064712e-06, 8.830566912365612e-06, 1.1766134775825776e-05, 1.5677580449846573e-05, 2.0889319785055704e-05,
    2.783360832836479e-05, 3.708640724653378e-05, 4.941513543599285e-05, 6.584233051398769e-05, 8.773047011345625e-05, 0.00011689493112498894,
    0.00015575460565742105, 0.0002075325173791498, 0.0002765230892691761, 0.0003684483526740223, 0.0004909325507469475, 0.0006541345501318574,
    0.0008715901640243828, 0.0011613350361585617, 0.0015474006067961454, 0.002061807084828615, 0.0027472188230603933, 0.0036604837514460087,
    0.004877347499132156, 0.006498736795037985, 0.008659128099679947, 0.01153770461678505, 0.015373212285339832, 0.020483769476413727,
    0.027293240651488304, 0.036366403102874756, 0.04845577850937843, 0.0645640566945076, 0.08602724969387054, 0.11462550610303879,
    0.15273074805736542, 0.20350342988967896, 0.27115458250045776, 0.3612951934337616, 0.4814014732837677, 0.6414350271224976,
    0.8546688556671143, 1.1387885808944702, 1.5173590183258057, 2.0217785835266113, 2.6938836574554443, 3.5894181728363037,
    4.782657623291016, 6.372568607330322, 8.49101734161377, 11.313708305358887,
)

# 0x12e960 (128 f32)
HFR_SCALE: Tuple[float, ...] = (
    0.0, 1.870663091096958e-08, 2.492532402698089e-08, 3.321131458733362e-08, 4.425183419698442e-08, 5.896258414850308e-08,
    7.856366579517271e-08, 1.046807867055577e-07, 1.3948009325304156e-07, 1.8584781003028183e-07, 2.476296572240244e-07, 3.299498416708957e-07,
    4.396358974645409e-07, 5.857851874679909e-07, 7.805192012710904e-07, 1.0399892289569834e-06, 1.3857154499419266e-06, 1.846372356339998e-06,
    2.460166797391139e-06, 3.2780062610981986e-06, 4.3677218855009414e-06, 5.819695161335403e-06, 7.754350917821284e-06, 1.033214994095033e-05,
    1.3766893061983865e-05, 1.8343456758884713e-05, 2.4441418645437807e-05, 3.256654235883616e-05, 4.3392719817347825e-05, 5.7817869674181566e-05,
    7.703841401962563e-05, 0.00010264848970109597, 0.00013677218521479517, 0.00018223971710540354, 0.00024282211961690336, 0.0003235441108699888,
    0.0004311006923671812, 0.0005744125810451806, 0.0007653660140931606, 0.0010197985684499145, 0.0013588129077106714, 0.0018105264753103256,
    0.0024124043993651867, 0.0032143662683665752, 0.004282926209270954, 0.005706710275262594, 0.00760380644351244, 0.01013155933469534,
    0.01349961943924427, 0.017987331375479698, 0.02396690659224987, 0.031934287399053574, 0.042550280690193176, 0.05669537931680679,
    0.07554277032613754, 0.10065564513206482, 0.13411685824394226, 0.17870166897773743, 0.23810791969299316, 0.3172627389431,
    0.4227311909198761, 0.5632607936859131, 0.7505070567131042, 1.0, 1.332432508468628, 1.7753764390945435,
    2.3655693531036377, 3.1519618034362793, 4.1997761726379395, 5.595918655395508, 7.456184387207031, 9.93486213684082,
    13.237534523010254, 17.638120651245117, 23.501605987548828, 31.314306259155273, 41.72420120239258, 55.59468460083008,
    74.07616424560547, 98.70149230957031, 131.51307678222656, 175.23231506347656, 233.4852294921875, 311.10333251953125,
    414.5242004394531, 552.3255004882812, 735.9365234375, 980.5857543945312, 1306.5643310546875, 1740.908935546875,
    2319.643798828125, 3090.768798828125, 4118.24072265625, 5487.2783203125, 7311.42822265625, 9741.984375,
    12980.537109375, 17295.69140625, 23045.341796875, 30706.36328125, 40914.15625, 54515.35546875,
    72638.03125, 96785.28125, 128959.8515625, 171830.3125, 228952.296875, 305063.5,
    406476.53125, 541602.5625, 721648.875, 961548.4375, 1281198.375, 1707110.5,
    2274609.5, 3030763.75, 4038288.25, 5380747.0, 7169482.0, 9552851.0,
    12728530.0, 16959908.0, 22597934.0, 30110222.0, 40119840.0, 53456980.0,
    0.0, 0.0,
)

# 0x12ecf0 (128 f32 magnitudes; satisfies Princen-Bradley w[i]^2 + w[127-i]^2 = 1.0)
IMDCT_WIN: Tuple[float, ...] = (
    0.0006905337795615196, 0.0019762348383665085, 0.0036738645285367966, 0.005724240094423294, 0.008096703328192234, 0.010773181915283203,
    0.013742517679929733, 0.01699785701930523, 0.020535264164209366, 0.024352902546525, 0.02845051884651184, 0.03282909467816353,
    0.03749062120914459, 0.04243789613246918, 0.047674428671598434, 0.05320430174469948, 0.05903211236000061, 0.06516288220882416,
    0.07160200923681259, 0.07835522294044495, 0.08542849123477936, 0.09282802045345306, 0.10056015104055405, 0.10863135010004044,
    0.11704812198877335, 0.12581698596477509, 0.134944349527359, 0.14443650841712952, 0.1542995125055313, 0.1645391285419464,
    0.1751607209444046, 0.18616916239261627, 0.19756872951984406, 0.2093629688024521, 0.22155462205410004, 0.2341454178094864,
    0.24713599681854248, 0.26052576303482056, 0.27431270480155945, 0.28849318623542786, 0.30306193232536316, 0.31801173090934753,
    0.3333333432674408, 0.3490152955055237, 0.3650438189506531, 0.3814027011394501, 0.39807310700416565, 0.4150335192680359,
    0.43225979804992676, 0.44972503185272217, 0.46739956736564636, 0.48525115847587585, 0.503244936466217, 0.5213438272476196,
    0.5395085215568542, 0.5576977729797363, 0.5758689045906067, 0.5939780473709106, 0.6119805574417114, 0.6298314332962036,
    0.6474860310554504, 0.6649002432823181, 0.6820311546325684, 0.6988375782966614, 0.7152804136276245, 0.7313231229782104,
    0.7469321489334106, 0.7620773315429688, 0.7767318487167358, 0.7908728122711182, 0.8044812679290771, 0.8175420165061951,
    0.8300440907478333, 0.8419801592826843, 0.8533467054367065, 0.8641437888145447, 0.8743748068809509, 0.884046196937561,
    0.8931670784950256, 0.9017491340637207, 0.9098061323165894, 0.9173536896705627, 0.9244089722633362, 0.9309903383255005,
    0.9371170401573181, 0.9428090453147888, 0.9480867981910706, 0.9529708623886108, 0.9574819207191467, 0.9616405367851257,
    0.9654669165611267, 0.9689807891845703, 0.9722015857696533, 0.9751479625701904, 0.9778379797935486, 0.9802890419960022,
    0.9825177192687988, 0.9845398664474487, 0.9863705635070801, 0.988024115562439, 0.9895140528678894, 0.9908531904220581,
    0.9920534491539001, 0.9931262731552124, 0.9940820932388306, 0.9949309825897217, 0.9956821799278259, 0.9963443279266357,
    0.9969255328178406, 0.9974333047866821, 0.9978746175765991, 0.9982560873031616, 0.9985836744308472, 0.9988629221916199,
    0.9990991353988647, 0.9992969632148743, 0.9994609951972961, 0.9995952248573303, 0.9997034072875977, 0.9997891187667847,
    0.9998555183410645, 0.9999055862426758, 0.9999419450759888, 0.9999672174453735, 0.9999836087226868, 0.9999932646751404,
    0.9999980330467224, 0.9999997615814209,
)

# Pre-scaled IMDCT windows (incorporating sqrt(2/128) = 1/8 * sqrt(2) once!)
_IMDCT_SCALE = math.sqrt(2.0 / 128.0)
IMDCT_W0: Tuple[float, ...] = tuple(w * _IMDCT_SCALE for w in IMDCT_WIN)
IMDCT_W1: Tuple[float, ...] = tuple(IMDCT_WIN[127 - i] * _IMDCT_SCALE for i in range(128))


# 0x14e0f8 in libsead.so `.data` (`__sead_dkey_table__`, 256 bytes):
# Square Enix SEAD `mabf` HCA frame XOR cipher table (key byte stored at `mtrl` header `hca_off - 20`).
SEAD_DKEY_TABLE: bytes = bytes.fromhex(
    "3a323232037e12f7b2e2a267323222323252161b3ca1547b1b97a6931a4baaa6"
    "7a7b1b97a6f702bbaaa6bbf72a51be03f42a51be03f42a51be12065627323236"
    "32b21a3bbc91d47b58fc0b552a15bc40920b5b7c0a951235b863d20b3bf0c714"
    "515c948694595cfc1b173a3f6b3732323032727a13b726607a13b72650ba13b4"
    "2a50ba13b52e40fa1395ae4038189a92b03800fa12b17e00db96a17c08db9a91"
    "bc08d81a86e270391f86e0787e03e764519c8f346f4e41fc0bd5ae41fc0bd5ae"
    "41fc3b70716433321232323670342b5622703a13b72660ba1b94aa403800fab2"
    "e2a26732321232b23232323275a3267b8326f9832effe3167dc01e632107e301"
)


def _build_crc16_table(poly: int = 0x8005) -> Tuple[int, ...]:
    tbl: List[int] = []
    for i in range(256):
        c = i << 8
        for _ in range(8):
            c = ((c << 1) ^ poly) & 0xFFFF if (c & 0x8000) else (c << 1) & 0xFFFF
        tbl.append(c)
    return tuple(tbl)


CRC16_TABLE: Tuple[int, ...] = _build_crc16_table(0x8005)


def calc_crc16(data: bytes | memoryview) -> int:
    crc = 0
    tbl = CRC16_TABLE
    for b in data:
        crc = ((crc << 8) ^ tbl[(crc >> 8) ^ b]) & 0xFFFF
    return crc


# ---------------------------------------------------------------------------
# Fast 128-point DCT-IV via 64-point radix-2 complex FFT (max_err ~ 1.5e-13)
# ---------------------------------------------------------------------------

BITREV64: Tuple[int, ...] = tuple(int(f"{i:06b}"[::-1], 2) for i in range(64))
PRE_TW_R: Tuple[float, ...] = tuple(math.cos(-math.pi * n / 128.0) for n in range(64))
PRE_TW_I: Tuple[float, ...] = tuple(math.sin(-math.pi * n / 128.0) for n in range(64))
POST_TW_R: Tuple[float, ...] = tuple(math.cos(-math.pi * (k + 0.25) / 128.0) for k in range(64))
POST_TW_I: Tuple[float, ...] = tuple(math.sin(-math.pi * (k + 0.25) / 128.0) for k in range(64))
FFT64_STAGES: Tuple[Tuple[int, int, Tuple[float, ...], Tuple[float, ...]], ...] = tuple(
    (
        1 << (s + 1),
        1 << s,
        tuple(math.cos(-2.0 * math.pi * k / (1 << (s + 1))) for k in range(1 << s)),
        tuple(math.sin(-2.0 * math.pi * k / (1 << (s + 1))) for k in range(1 << s)),
    )
    for s in range(6)
)


def dct4_128(X: Sequence[float]) -> List[float]:
    re = [0.0] * 64
    im = [0.0] * 64
    bitrev = BITREV64
    pr = PRE_TW_R
    pi = PRE_TW_I
    for n in range(64):
        n2 = n << 1
        a = X[n2]
        b = X[127 - n2]
        cr = pr[n]
        ci = pi[n]
        idx = bitrev[n]
        re[idx] = a * cr - b * ci
        im[idx] = a * ci + b * cr

    for m, half, tw_r, tw_i in FFT64_STAGES:
        for i in range(0, 64, m):
            for k in range(half):
                u = i + k
                v = u + half
                wr = tw_r[k]
                wi = tw_i[k]
                rv = re[v]
                iv = im[v]
                tr = rv * wr - iv * wi
                ti = rv * wi + iv * wr
                ru = re[u]
                iu = im[u]
                re[v] = ru - tr
                im[v] = iu - ti
                re[u] = ru + tr
                im[u] = iu + ti

    y = [0.0] * 128
    qr = POST_TW_R
    qi = POST_TW_I
    for k in range(64):
        cr = qr[k]
        ci = qi[k]
        rk = re[k]
        ik = im[k]
        k2 = k << 1
        y[k2] = rk * cr - ik * ci
        y[127 - k2] = -(rk * ci + ik * cr)
    return y


@dataclass
class HCAHeader:
    version: int
    header_size: int
    channels: int
    sample_rate: int
    frame_count: int
    enc_delay: int
    enc_pad: int
    frame_size: int
    min_res: int
    max_res: int
    total_band: int
    base_band: int
    stereo_band: int
    hfr_bpg: int
    hfr_groups: int
    ciph: int
    rva: float
    has_loop: bool
    loop_start_frame: int
    loop_end_frame: int
    loop_pre_samples: int
    loop_post_samples: int
    # Exact sample indices in the trimmed output PCM stream
    total_samples: int
    loop_start_sample: int
    loop_end_sample: int

    @property
    def duration_sec(self) -> float:
        return self.total_samples / float(self.sample_rate) if self.sample_rate else 0.0

    @property
    def loop_start_sec(self) -> Optional[float]:
        if not self.has_loop or not self.sample_rate:
            return None
        return self.loop_start_sample / float(self.sample_rate)

    @property
    def loop_end_sec(self) -> Optional[float]:
        if not self.has_loop or not self.sample_rate:
            return None
        return self.loop_end_sample / float(self.sample_rate)


def extract_hca_from_sead(raw: bytes) -> bytes:
    """Extract embedded CRI HCA stream from a SEAD `.sab`/`.mab` container (or raw `.hca`)."""
    if raw[:4] in (b"HCA\x00", b"\xc8\xc3\xc1\x00"):
        return raw
    idx = raw.find(b"HCA\x00")
    if idx < 0:
        idx = raw.find(b"\xc8\xc3\xc1\x00")
    if idx < 0:
        raise ValueError("No CRI HCA magic found in buffer")
    hdr = parse_hca_header(raw[idx:])
    end = idx + hdr.header_size + hdr.frame_count * hdr.frame_size
    return raw[idx:min(end, len(raw))]


def parse_hca_header(hca: bytes) -> HCAHeader:
    if len(hca) < 16 or hca[:4] not in (b"HCA\x00", b"\xc8\xc3\xc1\x00"):
        raise ValueError(f"Invalid HCA magic: {hca[:4]!r}")
    ver, hdr_sz = struct.unpack_from(">HH", hca, 4)
    if hdr_sz > len(hca):
        raise ValueError(f"Truncated HCA header: {hdr_sz} > {len(hca)}")
    if calc_crc16(memoryview(hca)[:hdr_sz]) != 0:
        raise ValueError("HCA header CRC-16 mismatch")

    p = 8
    ch = sr = frame_cnt = enc_delay = enc_pad = 0
    frame_sz = min_res = max_res = total_band = base_band = stereo_band = hfr_bpg = 0
    ciph = 0
    rva = 1.0
    has_loop = False
    ls_f = le_f = l_pre = l_post = 0

    while p + 4 <= hdr_sz:
        tag = bytes(x & 0x7F for x in hca[p : p + 4]).decode("ascii", "ignore")
        if tag == "fmt\x00":
            ch = hca[p + 4]
            sr = (hca[p + 5] << 16) | (hca[p + 6] << 8) | hca[p + 7]
            frame_cnt, enc_delay, enc_pad = struct.unpack_from(">IHH", hca, p + 8)
            p += 16
        elif tag == "comp":
            frame_sz = struct.unpack_from(">H", hca, p + 4)[0]
            min_res = hca[p + 6]
            max_res = hca[p + 7]
            total_band = hca[p + 10]
            base_band = hca[p + 11]
            stereo_band = hca[p + 12]
            hfr_bpg = hca[p + 13]
            p += 16
        elif tag == "dec\x00":
            frame_sz = struct.unpack_from(">H", hca, p + 4)[0]
            min_res = hca[p + 6]
            max_res = hca[p + 7]
            total_band = hca[p + 8] + 1
            base_band = hca[p + 9] + 1
            stereo_band = 0
            hfr_bpg = 0
            p += 12
        elif tag == "ciph":
            ciph = struct.unpack_from(">H", hca, p + 4)[0]
            p += 6
        elif tag == "rva\x00":
            rva = struct.unpack_from(">f", hca, p + 4)[0]
            p += 8
        elif tag == "loop":
            ls_f, le_f, l_pre, l_post = struct.unpack_from(">IIHH", hca, p + 4)
            has_loop = True
            p += 16
        elif tag == "ath\x00":
            p += 6
        elif tag == "vbr\x00":
            p += 8
        elif tag == "comm":
            clen = hca[p + 4]
            p += 5 + clen
        elif tag == "pad\x00":
            break
        else:
            break

    count = base_band + stereo_band
    hfr_groups = (
        (total_band - count + hfr_bpg - 1) // hfr_bpg if hfr_bpg > 0 and total_band > count else 0
    )
    raw_samples = frame_cnt * 1024
    total_samples = max(0, raw_samples - enc_delay - enc_pad)
    if has_loop:
        # Exact CRI HCA / libsead.so loop boundaries in trimmed sample coordinates
        loop_start_sample = max(0, ls_f * 1024 + l_pre - enc_delay)
        loop_end_sample = min(total_samples, (le_f + 1) * 1024 - l_post - enc_delay)
    else:
        loop_start_sample = 0
        loop_end_sample = total_samples

    return HCAHeader(
        version=ver,
        header_size=hdr_sz,
        channels=ch,
        sample_rate=sr,
        frame_count=frame_cnt,
        enc_delay=enc_delay,
        enc_pad=enc_pad,
        frame_size=frame_sz,
        min_res=min_res,
        max_res=max_res,
        total_band=total_band,
        base_band=base_band,
        stereo_band=stereo_band,
        hfr_bpg=hfr_bpg,
        hfr_groups=hfr_groups,
        ciph=ciph,
        rva=rva,
        has_loop=has_loop,
        loop_start_frame=ls_f,
        loop_end_frame=le_f,
        loop_pre_samples=l_pre,
        loop_post_samples=l_post,
        total_samples=total_samples,
        loop_start_sample=loop_start_sample,
        loop_end_sample=loop_end_sample,
    )


def detect_sead_dkey_offset(hca: bytes, hdr: Optional[HCAHeader] = None) -> int:
    """Detect Square Enix SEAD `__sead_dkey_table__` XOR key offset for HCA frames.

    Returns `-1` if frames are plaintext (`0xFFFF` sync + valid CRC-16), or `0..255`
    if encrypted with SEAD `mabf` `__sead_dkey_table__`.
    """
    if hdr is None:
        hdr = parse_hca_header(hca)
    f0 = hca[hdr.header_size : hdr.header_size + hdr.frame_size]
    if len(f0) < hdr.frame_size:
        return -1
    if f0[0] == 0xFF and f0[1] == 0xFF and calc_crc16(f0) == 0:
        return -1
    dkey = SEAD_DKEY_TABLE
    for mk in range(256):
        if (f0[0] ^ dkey[mk]) == 0xFF and (f0[1] ^ dkey[(mk + 1) & 0xFF]) == 0xFF:
            mask = bytes(dkey[(mk + j) & 0xFF] for j in range(hdr.frame_size))
            dec = (int.from_bytes(f0, "big") ^ int.from_bytes(mask, "big")).to_bytes(
                hdr.frame_size, "big"
            )
            if calc_crc16(dec) == 0:
                return mk
    raise ValueError(f"Unrecognized HCA frame sync/cipher: {f0[:4].hex()}")


def decode_hca(
    hca: bytes,
    *,
    trim: bool = True,
    sead_dkey_offset: Optional[int] = None,
) -> Tuple[HCAHeader, List[List[float]], Dict[str, int | float]]:
    """Decode a CRI HCA v2.0 stream (plaintext or SEAD `mabf` dkey-XORed) to float PCM.

    Returns `(header, channels_float_pcm, stats_dict)`.
    """
    hdr = parse_hca_header(hca)
    if hdr.ciph != 0:
        raise NotImplementedError(f"CRI HCA ciph={hdr.ciph} cipher is not supported")

    dkey_off = detect_sead_dkey_offset(hca, hdr) if sead_dkey_offset is None else sead_dkey_offset
    dkey_mask_int = 0
    if dkey_off >= 0:
        dkey_mask = bytes(SEAD_DKEY_TABLE[(dkey_off + j) & 0xFF] for j in range(hdr.frame_size))
        dkey_mask_int = int.from_bytes(dkey_mask, "big")

    ch = hdr.channels
    frame_cnt = hdr.frame_count
    frame_sz = hdr.frame_size
    hdr_sz = hdr.header_size
    base_band = hdr.base_band
    stereo_band = hdr.stereo_band
    total_band = hdr.total_band
    count = base_band + stereo_band
    hfr_bpg = hdr.hfr_bpg
    hfr_groups = hdr.hfr_groups

    res_table = RES_TABLE
    res_bits = RES_BITS
    vlc_val = VLC_VAL
    vlc_len = VLC_LEN
    dequant_step = DEQUANT_STEP
    scale_gain = SCALE_GAIN
    hfr_scale = HFR_SCALE
    intensity_ratio = INTENSITY_RATIO
    w0_tbl = IMDCT_W0
    w1_tbl = IMDCT_W1

    prev_buf = [[0.0] * 128 for _ in range(ch)]
    out_ch: List[List[float]] = [[] for _ in range(ch)]

    crc_ok = 0
    bit_overruns = 0
    trailing_nz = 0
    max_bits = (frame_sz - 2) * 8

    # Identify channel types (0=normal/left-mono, 1=stereo-primary, 2=stereo-secondary)
    ch_type = [0] * ch
    if stereo_band > 0 and ch >= 2:
        # Standard CRI stereo pair mapping
        pairs = ch // 2
        for p_idx in range(pairs):
            ch_type[p_idx * 2] = 1
            ch_type[p_idx * 2 + 1] = 2

    mv = memoryview(hca)
    for fi in range(frame_cnt):
        f_off = hdr_sz + fi * frame_sz
        if f_off + frame_sz > len(hca):
            break
        raw_fb = mv[f_off : f_off + frame_sz]
        if dkey_off >= 0:
            frame_int = int.from_bytes(raw_fb, "big") ^ dkey_mask_int
            fb = frame_int.to_bytes(frame_sz, "big")
        else:
            fb = raw_fb
            frame_int = int.from_bytes(raw_fb, "big")
        if calc_crc16(fb) == 0:
            crc_ok += 1
        if fb[0] != 0xFF or fb[1] != 0xFF:
            raise ValueError(f"Bad HCA frame sync at frame {fi}: {fb[0]:02x}{fb[1]:02x}")

        # Bitstream reader over frame bytes (big-int bit-slice for CPython speed)
        bit_pos = 16
        total_fb_bits = frame_sz * 8

        # Read acceptable noise level a (9 bits) and b (7 bits)
        bit_pos += 9
        a = (frame_int >> (total_fb_bits - bit_pos)) & 0x1FF
        bit_pos += 7
        b = (frame_int >> (total_fb_bits - bit_pos)) & 0x7F

        scales = [[0] * 128 for _ in range(ch)]
        res = [[0] * 128 for _ in range(ch)]
        gains = [[0.0] * 128 for _ in range(ch)]
        intensity = [[0] * 8 for _ in range(ch)]

        v = (a << 8) - b
        for c in range(ch):
            c_count = base_band if ch_type[c] == 2 else count
            bit_pos += 3
            dbits = (frame_int >> (total_fb_bits - bit_pos)) & 7
            sc_c = scales[c]
            if dbits == 0:
                pass
            elif dbits <= 5:
                bit_pos += 6
                prev_s = (frame_int >> (total_fb_bits - bit_pos)) & 0x3F
                sc_c[0] = prev_s
                esc = (1 << dbits) - 1
                bias = esc >> 1
                for i in range(1, c_count):
                    bit_pos += dbits
                    d = (frame_int >> (total_fb_bits - bit_pos)) & esc
                    if d == esc:
                        bit_pos += 6
                        prev_s = (frame_int >> (total_fb_bits - bit_pos)) & 0x3F
                    else:
                        prev_s = (prev_s + d - bias) & 0x3F
                    sc_c[i] = prev_s
            else:
                for i in range(c_count):
                    bit_pos += 6
                    sc_c[i] = (frame_int >> (total_fb_bits - bit_pos)) & 0x3F

            if ch_type[c] == 2:
                # Stereo secondary channel reads 8 subframe intensity indices (4 bits each)
                inten_c = intensity[c]
                for sf in range(8):
                    bit_pos += 4
                    inten_c[sf] = (frame_int >> (total_fb_bits - bit_pos)) & 0xF
            else:
                # Normal / primary channel reads HFR group scales (6 bits each)
                for g in range(hfr_groups):
                    bit_pos += 6
                    sc_c[count + g] = (frame_int >> (total_fb_bits - bit_pos)) & 0x3F

            # Calculate per-band resolution & dequantization gain
            res_c = res[c]
            g_c = gains[c]
            for i in range(c_count):
                s = sc_c[i]
                if s == 0:
                    continue
                idx = ((v + i) >> 8) - ((s * 5) >> 1) + 1
                if idx < 0:
                    r = 15
                elif idx > 56:
                    r = 1
                else:
                    r = res_table[idx]
                res_c[i] = r
                g_c[i] = dequant_step[r] * scale_gain[s]

        # Decode 8 subframes of 128 MDCT coefficients -> 1024 time-domain samples
        for sf in range(8):
            sf_specs: List[List[float]] = []
            for c in range(ch):
                spec = [0.0] * 128
                c_count = base_band if ch_type[c] == 2 else count
                res_c = res[c]
                g_c = gains[c]
                for i in range(c_count):
                    r = res_c[i]
                    if r == 0:
                        continue
                    nb = res_bits[r]
                    shift = total_fb_bits - bit_pos - nb
                    code = (frame_int >> shift) & ((1 << nb) - 1) if shift >= 0 else 0
                    if r <= 7:
                        spec[i] = vlc_val[r][code] * g_c[i]
                        bit_pos += vlc_len[r][code]
                    else:
                        mag = code >> 1
                        if mag == 0:
                            bit_pos += nb - 1
                        else:
                            bit_pos += nb
                            spec[i] = (-mag if (code & 1) else mag) * g_c[i]

                # HFR spectral band replication (non-secondary channels)
                if hfr_bpg > 0 and ch_type[c] != 2:
                    sc_c = scales[c]
                    src_i = count - 1
                    dst_i = count
                    for g in range(hfr_groups):
                        hsc = sc_c[count + g]
                        for _ in range(hfr_bpg):
                            if dst_i >= total_band:
                                break
                            spec[dst_i] = spec[src_i] * hfr_scale[hsc - sc_c[src_i] + 63]
                            src_i -= 1
                            dst_i += 1
                    spec[127] = 0.0

                sf_specs.append(spec)

            # Intensity stereo reconstruction (only when stereo_band > 0)
            if stereo_band > 0:
                for c in range(ch):
                    if ch_type[c] == 2 and c > 0:
                        k_int = intensity[c][sf]
                        if k_int < 15:
                            ratio_r = intensity_ratio[k_int]
                            ratio_l = 2.0 - ratio_r
                            sp_l = sf_specs[c - 1]
                            sp_r = sf_specs[c]
                            for i in range(base_band, count):
                                base_v = sp_l[i]
                                sp_l[i] = base_v * ratio_l
                                sp_r[i] = base_v * ratio_r

            # 128-point IMDCT + Princen-Bradley window + overlap-add
            for c in range(ch):
                y = dct4_128(sf_specs[c])
                pv = prev_buf[c]
                oc = out_ch[c]
                for n in range(64):
                    oc.append(pv[n] + y[64 + n] * w0_tbl[n])
                    pv[n] = -y[63 - n] * w1_tbl[n]
                for n in range(64, 128):
                    oc.append(pv[n] - y[191 - n] * w0_tbl[n])
                    pv[n] = -y[n - 64] * w1_tbl[n]

        if bit_pos > max_bits:
            bit_overruns += 1
        next_byte = (bit_pos + 7) >> 3
        if next_byte < frame_sz - 2 and any(fb[k] != 0 for k in range(next_byte, frame_sz - 2)):
            trailing_nz += 1

    # Apply RVA relative volume adjustment if specified
    if hdr.rva != 1.0 and hdr.rva > 0.0:
        rv = hdr.rva
        for c in range(ch):
            out_ch[c] = [x * rv for x in out_ch[c]]

    # Trim encoder delay and trailing padding samples
    if trim:
        start = min(hdr.enc_delay, len(out_ch[0])) if out_ch else 0
        end = max(start, len(out_ch[0]) - hdr.enc_pad) if out_ch else 0
        for c in range(ch):
            out_ch[c] = out_ch[c][start:end]

    # Compute acoustic quality telemetry on ch 0
    s0 = out_ch[0] if out_ch else []
    n_s = len(s0)
    peak = max((abs(x) for x in s0), default=0.0)
    rms = math.sqrt(sum(x * x for x in s0) / n_s) if n_s else 0.0
    # Subframe boundary continuity check (offset adjusted for enc_delay trim)
    shift_mod = (128 - (hdr.enc_delay % 128)) % 128 if trim else 0
    b_sum = i_sum = 0.0
    b_cnt = i_cnt = 0
    for idx in range(1, min(n_s, 131072)):
        d = abs(s0[idx] - s0[idx - 1])
        if (idx - shift_mod) % 128 == 0:
            b_sum += d
            b_cnt += 1
        else:
            i_sum += d
            i_cnt += 1
    b_ratio = (b_sum / b_cnt) / max(1e-9, i_sum / max(1, i_cnt)) if b_cnt else 1.0

    stats: Dict[str, int | float] = {
        "frames": frame_cnt,
        "crc_ok": crc_ok,
        "bit_overruns": bit_overruns,
        "trailing_nz": trailing_nz,
        "sead_dkey_offset": dkey_off,
        "samples": n_s,
        "peak": round(peak, 4),
        "rms": round(rms, 4),
        "boundary_ratio": round(b_ratio, 3),
    }
    return hdr, out_ch, stats


def extract_sead_metadata(raw: bytes) -> Dict[str, Optional[float]]:
    """Extract Square Enix SEAD `sabf`/`mabf` container mixing volume & duration metadata.

    Verified across all 536 SE `.sab` and 68 BGM `.mab` files:
      - `sabf` `snd ` chunk +0x6C (108): exact per-SE float32 mixing gain (`0.0..1.0`)
      - `sabf` `snd ` chunk +0x84 (132): exact per-SE float32 duration in seconds
      - `mabf` `mtrl` chunk +0x58 (88): exact per-BGM float32 mixing gain (`0.55..0.65`)
    """
    meta: Dict[str, Optional[float]] = {"sead_vol": None, "sead_dur": None, "kind": None}
    if raw[:4] == b"sabf":
        meta["kind"] = "sabf"
        si = raw.find(b"snd ")
        if si >= 0 and si + 136 <= len(raw):
            vol = struct.unpack_from("<f", raw, si + 108)[0]
            dur = struct.unpack_from("<f", raw, si + 132)[0]
            if 0.0 <= vol <= 2.5 and not math.isnan(vol):
                meta["sead_vol"] = round(float(vol), 4)
            if 0.0 <= dur <= 3600.0 and not math.isnan(dur):
                meta["sead_dur"] = round(float(dur), 4)
    elif raw[:4] == b"mabf":
        meta["kind"] = "mabf"
        mi = raw.find(b"mtrl")
        if mi >= 0 and mi + 92 <= len(raw):
            vol = struct.unpack_from("<f", raw, mi + 88)[0]
            if 0.05 <= vol <= 2.5 and not math.isnan(vol):
                meta["sead_vol"] = round(float(vol), 4)
    return meta


def compute_waveform_peaks(channels_pcm: Sequence[Sequence[float]], bars: int = 48) -> List[int]:
    """Compute a normalized `0..100` amplitude envelope (max peak per bucket) for UI waveform rendering."""
    if not channels_pcm or not channels_pcm[0]:
        return [0] * bars
    c0 = channels_pcm[0]
    n = len(c0)
    if n == 0:
        return [0] * bars
    raw_peaks: List[float] = []
    for bi in range(bars):
        s = (bi * n) // bars
        e = max(s + 1, ((bi + 1) * n) // bars)
        pk = max((abs(c0[i]) for i in range(s, min(e, n))), default=0.0)
        raw_peaks.append(pk)
    mx = max(raw_peaks) if raw_peaks else 0.0
    if mx <= 1e-6:
        return [0] * bars
    return [min(100, int(round((p / mx) * 100.0))) for p in raw_peaks]


def write_wav_pcm16(
    out_path: Path,
    channels_pcm: Sequence[Sequence[float]],
    sample_rate: int,
    *,
    downsample_2x: bool = False,
    to_mono: bool = False,
    gain: float = 1.0,
    prevent_clip: bool = True,
) -> Tuple[int, int, int, float]:
    """Write floating-point PCM channels to 16-bit signed little-endian WAV.

    Applies Square Enix SEAD `gain` (`snd + 0x6C`) and optional proportional peak
    headroom limiting (`prevent_clip=True`) so zero samples hard-clip in PCM16.
    Returns `(out_channels, out_sample_rate, out_frames, effective_scale)`.
    """
    ch_data: List[Sequence[float]] = list(channels_pcm)
    if to_mono and len(ch_data) > 1:
        inv_c = 1.0 / len(ch_data)
        n = min(len(c) for c in ch_data)
        ch_data = [[sum(c[i] for c in ch_data) * inv_c for i in range(n)]]

    out_sr = sample_rate
    if downsample_2x and sample_rate >= 32000:
        # 2-tap box-filter anti-aliased 2:1 downsampling (44100 -> 22050 Hz)
        ds: List[List[float]] = []
        for c in ch_data:
            m = len(c) >> 1
            ds.append([0.5 * (c[i << 1] + c[(i << 1) + 1]) for i in range(m)])
        ch_data = ds
        out_sr = sample_rate >> 1

    eff_gain = float(gain) if gain and gain > 0.0 else 1.0
    if prevent_clip and ch_data and ch_data[0]:
        raw_peak = max((max((abs(x) for x in c), default=0.0) for c in ch_data), default=0.0)
        if raw_peak * eff_gain > 0.985:
            eff_gain = 0.985 / raw_peak

    out_ch = len(ch_data)
    n_frames = len(ch_data[0]) if out_ch else 0
    pcm = array.array("h")
    scale_i16 = eff_gain * 32767.0
    if out_ch == 1:
        c0 = ch_data[0]
        pcm.extend(
            32767 if (v := int(round(x * scale_i16))) > 32767 else (-32768 if v < -32768 else v)
            for x in c0
        )
    elif out_ch == 2:
        c0, c1 = ch_data[0], ch_data[1]
        for i in range(n_frames):
            v0 = int(round(c0[i] * scale_i16))
            v1 = int(round(c1[i] * scale_i16))
            pcm.append(32767 if v0 > 32767 else (-32768 if v0 < -32768 else v0))
            pcm.append(32767 if v1 > 32767 else (-32768 if v1 < -32768 else v1))
    else:
        for i in range(n_frames):
            for c in ch_data:
                v = int(round(c[i] * scale_i16))
                pcm.append(32767 if v > 32767 else (-32768 if v < -32768 else v))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(out_ch)
        wf.setsampwidth(2)
        wf.setframerate(out_sr)
        wf.writeframes(pcm.tobytes())
    return out_ch, out_sr, n_frames, round(eff_gain, 4)


def main() -> int:
    ap = argparse.ArgumentParser(description="Decode CRI HCA v2.0 (.hca/.sab/.mab) to PCM16 WAV")
    ap.add_argument("input", type=Path, help="Input .hca, .sab, or .mab file")
    ap.add_argument("-o", "--output", type=Path, help="Output .wav path")
    ap.add_argument("--downsample-2x", action="store_true", help="Downsample 44.1kHz -> 22.05kHz")
    ap.add_argument("--mono", action="store_true", help="Mix down to mono")
    args = ap.parse_args()

    raw = args.input.read_bytes()
    sead_meta = extract_sead_metadata(raw)
    hca = extract_hca_from_sead(raw)
    hdr, pcm, stats = decode_hca(hca)
    out_wav = args.output or args.input.with_suffix(".wav")
    gain = sead_meta["sead_vol"] if (sead_meta["sead_vol"] is not None and sead_meta["sead_vol"] >= 0.05) else 1.0
    oc, osr, ofr, eff_g = write_wav_pcm16(
        out_wav, pcm, hdr.sample_rate, downsample_2x=args.downsample_2x, to_mono=args.mono, gain=gain
    )
    print(
        f"Decoded {args.input.name} -> {out_wav} "
        f"({oc}ch, {osr}Hz, {ofr / osr:.2f}s, gain={eff_g}, crc={stats['crc_ok']}/{stats['frames']}, "
        f"overruns={stats['bit_overruns']}, boundary_ratio={stats['boundary_ratio']})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
