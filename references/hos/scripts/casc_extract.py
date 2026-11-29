#!/usr/bin/env python3
"""
Heroes of the Storm (CASC v2 / BLTE / MNDX) read-only extractor.

Usage:
  py casc_extract.py --inspect
  py casc_extract.py --list "GameData/.*\\.xml$" --limit 30
  py casc_extract.py --stats
  py casc_extract.py --extract "mods/heroesdata.stormmod/base.stormdata/GameData/HeroData.xml" --out out.xml
"""

import argparse
import bisect
import re
import struct
import sys
import zlib
from collections import Counter
from pathlib import Path

DEFAULT_GAME_DIR = Path(r"d:\games\Heroes of the Storm")


def parse_build_info(game_dir: Path) -> dict:
    p = game_dir / ".build.info"
    lines = [ln.strip() for ln in p.read_text(encoding="utf-8").splitlines() if ln.strip()]
    headers = [h.split("!")[0] for h in lines[0].split("|")]
    for ln in lines[1:]:
        cols = ln.split("|")
        row = dict(zip(headers, cols))
        if row.get("Active") == "1":
            return row
    raise RuntimeError("No active build found in .build.info")


def parse_build_config(game_dir: Path, build_key: str) -> dict:
    p = game_dir / "HeroesData" / "config" / build_key[:2] / build_key[2:4] / build_key
    cfg = {}
    for ln in p.read_text(encoding="utf-8").splitlines():
        ln = ln.strip()
        if not ln or ln.startswith("#"):
            continue
        if "=" in ln:
            k, v = ln.split("=", 1)
            cfg[k.strip()] = v.strip().split()
    return cfg


def load_idx_files(data_dir: Path) -> dict[bytes, tuple[int, int, int]]:
    """Returns mapping: ekey_prefix (9 bytes) -> (archive_index, offset, size)."""
    by_bucket: dict[str, Path] = {}
    for idx_path in sorted(data_dir.glob("*.idx")):
        bucket = idx_path.name[:2].lower()
        by_bucket[bucket] = idx_path

    index: dict[bytes, tuple[int, int, int]] = {}
    for _, idx_path in sorted(by_bucket.items()):
        raw = idx_path.read_bytes()
        header_len, _ = struct.unpack_from("<II", raw, 0)
        _, _, _, enc_size_len, offset_len, ekey_len, offset_bits = struct.unpack_from("<HBBBBBB", raw, 8)
        pos = (8 + header_len + 15) & ~15
        entries_size, _ = struct.unpack_from("<II", raw, pos)
        pos += 8
        entry_size = ekey_len + offset_len + enc_size_len
        end = pos + entries_size
        offset_mask = (1 << offset_bits) - 1

        while pos + entry_size <= end:
            ekey = raw[pos : pos + ekey_len]
            off_bytes = raw[pos + ekey_len : pos + ekey_len + offset_len]
            size_bytes = raw[pos + ekey_len + offset_len : pos + entry_size]
            pos += entry_size

            off_val = int.from_bytes(off_bytes, "big")
            archive_idx = off_val >> offset_bits
            archive_off = off_val & offset_mask
            size = int.from_bytes(size_bytes, "little")
            index[ekey] = (archive_idx, archive_off, size)

    return index


def decode_blte(data: bytes) -> bytes:
    if data[:4] != b"BLTE":
        raise ValueError(f"Not BLTE data (magic={data[:4]!r})")
    header_size = struct.unpack_from(">I", data, 4)[0]
    if header_size == 0:
        chunks = [(len(data) - 8, 0)]
        payload_off = 8
    else:
        chunk_count = int.from_bytes(data[9:12], "big")
        chunks = []
        p = 12
        for _ in range(chunk_count):
            csize, dsize = struct.unpack_from(">II", data, p)
            p += 24
            chunks.append((csize, dsize))
        payload_off = header_size

    out = bytearray()
    p = payload_off
    for csize, _ in chunks:
        chunk = data[p : p + csize]
        p += csize
        mode = chunk[0:1]
        body = chunk[1:]
        if mode == b"N":
            out.extend(body)
        elif mode == b"Z":
            out.extend(zlib.decompress(body))
        elif mode == b"F":
            out.extend(decode_blte(body))
        elif mode == b"E":
            raise ValueError("Encrypted BLTE chunk encountered")
        else:
            raise ValueError(f"Unknown BLTE chunk mode: {mode!r}")
    return bytes(out)


def _align8(pos: int, base: int) -> int:
    return base + (((pos - base) + 7) & ~7)


def _read_generic_array(buf: bytes, pos: int, base: int) -> tuple[bytes, int]:
    pos = _align8(pos, base)
    blen = struct.unpack_from("<Q", buf, pos)[0]
    pos += 8
    data = buf[pos : pos + blen]
    pos = _align8(pos + blen, base)
    return data, pos


def _read_sparse_array(buf: bytes, pos: int, base: int) -> tuple[dict, int]:
    bits, pos = _read_generic_array(buf, pos, base)
    total_items, valid_items = struct.unpack_from("<II", buf, pos)
    pos += 8
    for _ in range(3):
        _, pos = _read_generic_array(buf, pos, base)
    return {"bits": bits, "total": total_items, "valid": valid_items}, pos


class MarTrie:
    """Blizzard MNDX TFileNameDatabase (LOUDS + fragment trie)."""

    def __init__(self, buf: bytes, pos: int, base: int):
        self.louds, pos = _read_sparse_array(buf, pos, base)
        self.is_term, pos = _read_sparse_array(buf, pos, base)
        self.frag_mask, pos = _read_sparse_array(buf, pos, base)
        self.edge_chars, pos = _read_generic_array(buf, pos, base)

        self.hi_bits_data, pos = _read_generic_array(buf, pos, base)
        self.hi_bits_per_entry, self.hi_bit_mask = struct.unpack_from("<II", buf, pos)
        pos += 8
        self.hi_entry_count = struct.unpack_from("<Q", buf, pos)[0]
        pos += 8

        self.raw_frags, pos = _read_generic_array(buf, pos, base)
        self.sub_trie: MarTrie | None = None
        if len(self.raw_frags) == 0 and pos + 48 <= len(buf):
            next_louds_len = struct.unpack_from("<Q", buf, pos + 40)[0]
            if next_louds_len > 0:
                # 40 bytes of empty TNameFrag metadata before nested TFileNameDatabase
                self.sub_trie = MarTrie(buf, pos + 40, base)
                pos = self.sub_trie.end_pos
        self.end_pos = pos
        self._decoded_bytes: list[bytes] | None = None

    def _get_hi_bits(self, frag_idx: int) -> int:
        if self.hi_bits_per_entry == 0:
            return 0
        bit_off = frag_idx * self.hi_bits_per_entry
        byte_off = bit_off >> 3
        shift = bit_off & 7
        val = int.from_bytes(self.hi_bits_data[byte_off : byte_off + 4], "little")
        return (val >> shift) & self.hi_bit_mask

    def decode_all_bytes(self) -> list[bytes]:
        if self._decoded_bytes is not None:
            return self._decoded_bytes

        sub_frags = self.sub_trie.decode_all_bytes() if self.sub_trie is not None else None
        raw_frags = self.raw_frags

        louds_bits = self.louds["bits"]
        louds_total = self.louds["total"]
        term_bits = self.is_term["bits"]
        frag_bits = self.frag_mask["bits"]
        edge_chars = self.edge_chars
        num_nodes = self.louds["valid"]

        # Build parent array from LOUDS bitvector (initial '10' is super-root -> node 0)
        parent = [-1] * num_nodes
        cur_parent = -1
        next_node = 0
        for b_idx in range(louds_total):
            if (louds_bits[b_idx >> 3] >> (b_idx & 7)) & 1:
                if next_node < num_nodes:
                    parent[next_node] = cur_parent
                next_node += 1
            else:
                cur_parent += 1

        prefix: list[bytes] = [b""] * num_nodes
        has_term = self.is_term["total"] > 0
        results: list[bytes] = []
        frag_rank = 0

        for node in range(num_nodes):
            is_frag = (frag_bits[node >> 3] >> (node & 7)) & 1
            if node == 0:
                if is_frag:
                    frag_rank += 1
                prefix[0] = b""
                if has_term and (term_bits[0] & 1):
                    results.append(b"")
                continue

            p = parent[node]
            base_b = prefix[p] if p >= 0 else b""
            if is_frag:
                f_idx = (self._get_hi_bits(frag_rank) << 8) | edge_chars[node]
                frag_rank += 1
                if sub_frags is not None:
                    seg = sub_frags[f_idx]
                else:
                    end = raw_frags.find(b"\x00", f_idx)
                    seg = raw_frags[f_idx:end]
            else:
                seg = bytes([edge_chars[node]])

            full = (base_b + seg) if has_term else (seg + base_b)
            prefix[node] = full
            if has_term and ((term_bits[node >> 3] >> (node & 7)) & 1):
                results.append(full)

        self._decoded_bytes = results if has_term else prefix
        return self._decoded_bytes

    def decode_all(self) -> list[str]:
        return [b.decode("utf-8", errors="replace") for b in self.decode_all_bytes()]


class MNDXRoot:
    """Parses Blizzard MNDX v2 root file (used by Heroes of the Storm / StarCraft II)."""

    def __init__(self, raw: bytes):
        if raw[:4] != b"MNDX":
            raise ValueError(f"Not MNDX root (magic={raw[:4]!r})")
        (
            _,
            self.header_ver,
            self.format_ver,
            self.build1,
            self.build2,
            self.mar_info_off,
            self.mar_info_cnt,
            self.mar_info_sz,
            self.ft_off,
            self.ft_cnt,
            self.name_cnt,
            self.ft_entry_sz,
            _,
        ) = struct.unpack_from("<4s12I", raw, 0)
        self.raw = raw
        self.mars: list[MarTrie] = []
        for i in range(self.mar_info_cnt):
            idx, sz, _, off, _ = struct.unpack_from("<5I", raw, self.mar_info_off + i * self.mar_info_sz)
            assert raw[off : off + 4] == b"MAR\x00"
            self.mars.append(MarTrie(raw[off : off + sz], 4, 4))

    def get_file_table_entry(self, idx: int) -> tuple[int, bytes, int]:
        """Returns (flags, ckey_16b, content_size)."""
        off = self.ft_off + idx * self.ft_entry_sz
        return struct.unpack_from("<I16sI", self.raw, off)

    def iter_entries(self):
        """
        Yields (full_path, ckey_16b, content_size, flags) for all file_table entries.
        In MNDX v2:
          - MAR 0 holds package/container prefixes (1,556 entries).
          - MAR 1 holds relative paths (236,629 entries).
          - file_table has 236,629 groups terminated by (flags & 0x80000000);
            (flags & 0x00FFFFFF) indexes into MAR 0.
        """
        m0 = self.mars[0].decode_all()
        m1 = self.mars[1].decode_all()
        grp = 0
        for i in range(self.ft_cnt):
            fl, ck, csz = self.get_file_table_entry(i)
            pkg_idx = fl & 0x00FFFFFF
            pkg = m0[pkg_idx] if pkg_idx < len(m0) else ""
            short = m1[grp]
            full_path = f"{pkg}/{short}" if pkg else short
            yield full_path, ck, csz, fl
            if fl & 0x80000000:
                grp += 1

    def build_path_map(self) -> dict[str, tuple[bytes, int, int]]:
        """Builds mapping: lowercase_path -> (ckey, content_size, flags)."""
        path_map: dict[str, tuple[bytes, int, int]] = {}
        for full_path, ck, csz, fl in self.iter_entries():
            path_map[full_path.lower()] = (ck, csz, fl)
        return path_map


class CASCStorage:
    def __init__(self, game_dir: Path = DEFAULT_GAME_DIR):
        self.game_dir = Path(game_dir)
        self.data_dir = self.game_dir / "HeroesData" / "data"
        self.build_info = parse_build_info(self.game_dir)
        self.build_config = parse_build_config(self.game_dir, self.build_info["Build Key"])
        self.idx = load_idx_files(self.data_dir)
        self._data_files: dict[int, object] = {}
        self._enc_data: bytes | None = None
        self._enc_page_keys: list[bytes] = []
        self._enc_pages_off: int = 0
        self._enc_page_size: int = 0
        self._enc_ckey_size: int = 16
        self._enc_ekey_size: int = 16

    def close(self):
        for f in self._data_files.values():
            f.close()
        self._data_files.clear()

    def _get_data_file(self, archive_idx: int):
        f = self._data_files.get(archive_idx)
        if f is None:
            f = open(self.data_dir / f"data.{archive_idx:03d}", "rb")
            self._data_files[archive_idx] = f
        return f

    def read_by_ekey(self, ekey: bytes) -> bytes:
        entry = self.idx.get(ekey[:9])
        if entry is None:
            raise KeyError(f"EKey not in local idx: {ekey.hex()}")
        archive_idx, archive_off, size = entry
        f = self._get_data_file(archive_idx)
        f.seek(archive_off)
        raw = f.read(size)
        return decode_blte(raw[30:])

    def load_encoding(self):
        if self._enc_data is not None:
            return
        enc_ekey = bytes.fromhex(self.build_config["encoding"][1])
        enc = self.read_by_ekey(enc_ekey)
        if enc[:2] != b"EN":
            raise ValueError(f"Invalid encoding magic: {enc[:2]!r}")
        _, ckey_size, ekey_size, ce_kb, _, ce_cnt, _, _, espec_size = struct.unpack_from(">BBBHHIIBI", enc, 2)
        self._enc_ckey_size = ckey_size
        self._enc_ekey_size = ekey_size
        self._enc_page_size = ce_kb * 1024
        idx_start = 22 + espec_size
        idx_entry_size = ckey_size + 16
        self._enc_page_keys = [
            enc[idx_start + i * idx_entry_size : idx_start + i * idx_entry_size + ckey_size]
            for i in range(ce_cnt)
        ]
        self._enc_pages_off = idx_start + ce_cnt * idx_entry_size
        self._enc_data = enc

    def ckey_to_ekey(self, ckey: bytes) -> bytes | None:
        self.load_encoding()
        page_idx = bisect.bisect_right(self._enc_page_keys, ckey) - 1
        if page_idx < 0:
            return None
        start = self._enc_pages_off + page_idx * self._enc_page_size
        end = start + self._enc_page_size
        enc = self._enc_data
        p = start
        cs = self._enc_ckey_size
        es = self._enc_ekey_size
        while p + 6 + cs <= end:
            key_count = enc[p]
            if key_count == 0:
                break
            entry_ckey = enc[p + 6 : p + 6 + cs]
            if entry_ckey == ckey:
                return enc[p + 6 + cs : p + 6 + cs + es]
            if entry_ckey > ckey:
                return None
            p += 6 + cs + key_count * es
        return None

    def read_by_ckey(self, ckey: bytes) -> bytes:
        ekey = self.ckey_to_ekey(ckey)
        if ekey is None:
            raise KeyError(f"CKey not found in encoding: {ckey.hex()}")
        return self.read_by_ekey(ekey)

    def read_root_raw(self) -> bytes:
        root_ckey = bytes.fromhex(self.build_config["root"][0])
        return self.read_by_ckey(root_ckey)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--game-dir", type=Path, default=DEFAULT_GAME_DIR)
    ap.add_argument("--inspect", action="store_true")
    ap.add_argument("--stats", action="store_true")
    ap.add_argument("--list", dest="pattern", default=None)
    ap.add_argument("--limit", type=int, default=40)
    ap.add_argument("--extract", dest="extract_path", default=None)
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()

    casc = CASCStorage(args.game_dir)
    try:
        root = MNDXRoot(casc.read_root_raw())
        if args.inspect:
            print(f"Build: {casc.build_info['Version']} (Build Key: {casc.build_info['Build Key']})")
            print(f"IDX entries: {len(casc.idx):,}")
            print(f"MNDX file_table_count={root.ft_cnt:,}, name_cnt(MAR1)={root.name_cnt:,}")
            m0 = root.mars[0].decode_all()
            print(f"MAR 0 (packages): {len(m0):,} sample={m0[:8]}")
        if args.stats:
            ext_cnt: Counter[str] = Counter()
            top_mod_cnt: Counter[str] = Counter()
            heromods: set[str] = set()
            battlegrounds: set[str] = set()
            gamedata_xmls: list[str] = []
            galaxy_files: list[str] = []
            layout_files: list[str] = []
            local_ok = 0
            total = 0
            for path, ck, csz, fl in root.iter_entries():
                total += 1
                low = path.lower()
                ext = Path(low).suffix or "(none)"
                ext_cnt[ext] += 1
                parts = low.split("/")
                if len(parts) >= 2 and parts[0] == "mods":
                    top_mod_cnt[parts[1]] += 1
                    if parts[1] == "heromods" and len(parts) >= 3 and parts[2].endswith(".stormmod"):
                        heromods.add(parts[2])
                    if parts[1] == "heroesmapmods" and len(parts) >= 4 and parts[2] == "battlegroundmapmods" and parts[3].endswith(".stormmod"):
                        battlegrounds.add(parts[3])
                if "/gamedata/" in low and low.endswith(".xml"):
                    gamedata_xmls.append(path)
                elif low.endswith(".galaxy"):
                    galaxy_files.append(path)
                elif low.endswith(".stormlayout"):
                    layout_files.append(path)
            print(f"Total MNDX file entries: {total:,}")
            print("Top extensions:", ext_cnt.most_common(15))
            print("Top mods/* buckets:", top_mod_cnt.most_common(15))
            print(f"HeroMods (*.stormmod): {len(heromods)} -> {sorted(heromods)[:15]} ...")
            print(f"BattlegroundMapMods (*.stormmod): {len(battlegrounds)} -> {sorted(battlegrounds)}")
            print(f"GameData XMLs: {len(gamedata_xmls):,}")
            print(f"Galaxy scripts (.galaxy): {len(galaxy_files):,}")
            print(f"UI layouts (.StormLayout): {len(layout_files):,}")
        if args.pattern:
            rx = re.compile(args.pattern, re.IGNORECASE)
            hits = [(p, sz) for p, _, sz, _ in root.iter_entries() if rx.search(p)]
            print(f"Matched {len(hits):,} paths:")
            for p, sz in hits[: args.limit]:
                print(f"  {p} ({sz:,} B)")
        if args.extract_path:
            target = args.extract_path.lower().replace("\\", "/")
            found = None
            for p, ck, csz, fl in root.iter_entries():
                if p.lower() == target:
                    found = (p, ck, csz, fl)
                    break
            if found is None:
                print(f"Path not found: {args.extract_path}", file=sys.stderr)
                sys.exit(1)
            data = casc.read_by_ckey(found[1])
            if args.out:
                args.out.parent.mkdir(parents=True, exist_ok=True)
                args.out.write_bytes(data)
                print(f"Extracted {len(data):,} bytes -> {args.out}")
            else:
                print(data[:1200].decode("utf-8", errors="replace"))
    finally:
        casc.close()


if __name__ == "__main__":
    main()
