#!/usr/bin/env python3
"""Pure-Python IL2CPP v24.2 (Unity 2019.4) metadata dumper + ARM64 RVA mapper + llvm-objdump disassembler.

Extracts from FF5 Pixel Remaster APK:
  - artifacts/ff5/logic/libil2cpp.so (arm64-v8a) & global-metadata.dat
  - artifacts/ff5/logic/il2cpp_assembly_csharp_dump.cs  (all 6,073 C# classes with fields, methods, tokens, ARM64 RVAs)
  - artifacts/ff5/logic/ff5_domain_symbols.json         (structured index of FF5/Battle/ATB/Job/Map/AI/Master classes)
  - artifacts/ff5/logic/disasm/*.asm                    (ARM64 disassembly of core ATB, Damage, Job, AI methods via llvm-objdump)
"""

from __future__ import annotations

import argparse
import json
import shutil
import struct
import subprocess
import time
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from unityfs_core import DEFAULT_APK_PATH


class Il2CppMetadataV24:
    """Parser for Unity 2019.4.19f1 IL2CPP v24.2 global-metadata.dat."""

    def __init__(self, data: bytes) -> None:
        self.md = data
        hdr = struct.unpack_from("<64I", data, 0)
        if hdr[0] != 0xFAB11BAF:
            raise ValueError(f"Unexpected metadata magic: 0x{hdr[0]:08x}")
        self.version = hdr[1]
        self.str_off = hdr[6]
        self.str_sz = hdr[7]
        self.prop_off, self.prop_sz = hdr[10], hdr[11]
        self.meth_off, self.meth_sz = hdr[12], hdr[13]
        self.param_off, self.param_sz = hdr[22], hdr[23]  # token 0x08xxxxxx
        self.field_off, self.field_sz = hdr[24], hdr[25]  # token 0x04xxxxxx
        self.td_off, self.td_sz = hdr[40], hdr[41]
        self.img_off, self.img_sz = hdr[42], hdr[43]

    def read_str(self, idx: int) -> str:
        if idx < 0 or idx >= self.str_sz:
            return ""
        p = self.str_off + idx
        e = self.md.index(b"\x00", p)
        return self.md[p:e].decode("utf-8", "ignore")

    def parse_images(self) -> List[Dict[str, int | str]]:
        out = []
        for i in range(self.img_sz // 40):
            vals = struct.unpack_from("<10i", self.md, self.img_off + i * 40)
            out.append(
                {
                    "index": i,
                    "name": self.read_str(vals[0]),
                    "assembly_index": vals[1],
                    "type_start": vals[2],
                    "type_count": vals[3],
                }
            )
        return out

    def parse_typedef(self, idx: int) -> Dict[str, int | str]:
        off = self.td_off + idx * 92
        v = struct.unpack_from("<17i", self.md, off)
        u16 = struct.unpack_from("<8H", self.md, off + 17 * 4)
        bitfield, token = struct.unpack_from("<II", self.md, off + 21 * 4)
        return {
            "index": idx,
            "name": self.read_str(v[0]),
            "namespace": self.read_str(v[1]),
            "declaring_type_index": v[4],
            "parent_index": v[5],
            "flags": v[8],
            "field_start": v[9],
            "method_start": v[10],
            "property_start": v[12],
            "method_count": u16[0],
            "property_count": u16[1],
            "field_count": u16[2],
            "event_count": u16[3],
            "nested_count": u16[4],
            "vtable_count": u16[5],
            "bitfield": bitfield,
            "token": token,
        }

    def parse_field(self, idx: int) -> Dict[str, int | str]:
        off = self.field_off + idx * 12
        name_idx, type_idx, token = struct.unpack_from("<iiI", self.md, off)
        return {"index": idx, "name": self.read_str(name_idx), "type_index": type_idx, "token": token}

    def parse_method(self, idx: int) -> Dict[str, int | str]:
        off = self.meth_off + idx * 32
        # v24.2 Il2CppMethodDefinition (32 bytes):
        # 0: nameIndex(i32), 4: declaringType(i32), 8: returnType(i32), 12: parameterStart(i32),
        # 16: genericContainerIndex(i32), 20: token(u32), 24: flags(u16), 26: iflags(u16), 28: slot(u16), 30: parameterCount(u16)
        name_idx, decl_type, ret_type, param_start, gen_cont, token = struct.unpack_from("<iiiiiI", self.md, off)
        flags, iflags, slot, param_count = struct.unpack_from("<HHHH", self.md, off + 24)
        return {
            "index": idx,
            "name": self.read_str(name_idx),
            "declaring_type": decl_type,
            "return_type": ret_type,
            "param_start": param_start,
            "param_count": param_count,
            "token": token,
            "flags": flags,
            "slot": slot,
        }

    def parse_param(self, idx: int) -> Dict[str, int | str]:
        off = self.param_off + idx * 12
        name_idx, token, type_idx = struct.unpack_from("<iIi", self.md, off)
        return {"name": self.read_str(name_idx), "token": token, "type_index": type_idx}


def map_elf_codegen_module(so: bytes, module_name: str = "Assembly-CSharp.dll") -> Tuple[Dict[int, int], List[int]]:
    """Locate Il2CppCodeGenModule for module_name in ELF64 arm64 libil2cpp.so and return token_rid->VA map."""
    e_phoff = struct.unpack_from("<Q", so, 32)[0]
    e_phentsize, e_phnum = struct.unpack_from("<HH", so, 54)
    loads = []
    for i in range(e_phnum):
        p_type, p_flags, p_off, p_vaddr, _paddr, p_filesz, p_memsz, _align = struct.unpack_from(
            "<IIQQQQQQ", so, e_phoff + i * e_phentsize
        )
        if p_type == 1:
            loads.append((p_off, p_off + p_filesz, p_vaddr, p_vaddr + p_memsz))

    def f2v(off: int) -> Optional[int]:
        for fo, fe, vo, _ in loads:
            if fo <= off < fe:
                return vo + (off - fo)
        return None

    def v2f(va: int) -> Optional[int]:
        for fo, fe, vo, _ in loads:
            if vo <= va < vo + (fe - fo):
                return fo + (va - vo)
        return None

    # Locate .rela.dyn
    e_shoff = struct.unpack_from("<Q", so, 40)[0]
    e_shentsize, e_shnum, e_shstrndx = struct.unpack_from("<HHH", so, 58)
    shstr_off = struct.unpack_from("<Q", so, e_shoff + e_shstrndx * e_shentsize + 24)[0]
    rela_off = rela_sz = 0
    for i in range(e_shnum):
        sh_name, _sh_type, _sh_flags, _sh_addr, sh_off, sh_size = struct.unpack_from(
            "<IIQQQQ", so, e_shoff + i * e_shentsize
        )
        end = so.index(b"\x00", shstr_off + sh_name)
        nm = so[shstr_off + sh_name : end].decode("ascii", "ignore")
        if nm == ".rela.dyn":
            rela_off, rela_sz = sh_off, sh_size
            break

    # Build relocation map: target_va -> addend_va (for R_AARCH64_RELATIVE = 1027)
    needle = module_name.encode("ascii") + b"\x00"
    str_vas = set()
    idx = 0
    while True:
        idx = so.find(needle, idx)
        if idx == -1:
            break
        va = f2v(idx)
        if va is not None:
            str_vas.add(va)
        idx += 1

    rela_map: Dict[int, int] = {}
    mod_va: Optional[int] = None
    for p in range(rela_off, rela_off + rela_sz, 24):
        r_offset, r_info, r_addend = struct.unpack_from("<QQq", so, p)
        if (r_info & 0xFFFFFFFF) == 1027:  # R_AARCH64_RELATIVE
            rela_map[r_offset] = r_addend
            if r_addend in str_vas:
                fo = v2f(r_offset)
                if fo is not None:
                    mcnt = struct.unpack_from("<I", so, fo + 8)[0]
                    if 1000 < mcnt < 500000:
                        mod_va = r_offset

    if mod_va is None:
        raise RuntimeError(f"Could not find Il2CppCodeGenModule for {module_name}")

    fo = v2f(mod_va)
    assert fo is not None
    method_cnt = struct.unpack_from("<I", so, fo + 8)[0]
    mp_arr_va = rela_map.get(mod_va + 16)
    if mp_arr_va is None:
        mp_arr_va = struct.unpack_from("<Q", so, fo + 16)[0]

    # Read methodPointers[0..method_cnt-1] via RELA (fallback to raw QWORD)
    rid_to_va: Dict[int, int] = {}
    all_vas = set()
    mp_fo = v2f(mp_arr_va)
    for rid_zero in range(method_cnt):
        elem_va = mp_arr_va + rid_zero * 8
        fn_va = rela_map.get(elem_va)
        if fn_va is None and mp_fo is not None:
            fn_va = struct.unpack_from("<Q", so, mp_fo + rid_zero * 8)[0]
        if fn_va:
            rid_to_va[rid_zero + 1] = fn_va  # .NET MethodDef RID is 1-based
            all_vas.add(fn_va)
    return rid_to_va, sorted(all_vas)


def disassemble_method(objdump: str, so_path: Path, va: int, next_va: int, max_bytes: int = 1600) -> str:
    stop = min(va + max_bytes, next_va if next_va > va else va + max_bytes)
    cmd = [
        objdump,
        "-d",
        f"--start-address=0x{va:x}",
        f"--stop-address=0x{stop:x}",
        str(so_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=False)
    return res.stdout


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract FF5 IL2CPP logic dump & ARM64 disassembly")
    parser.add_argument("--apk", default=DEFAULT_APK_PATH)
    parser.add_argument(
        "--out",
        default=str(Path(__file__).resolve().parents[3] / "artifacts" / "ff5" / "logic"),
    )
    args = parser.parse_args()

    t0 = time.time()
    out_root = Path(args.out)
    out_root.mkdir(parents=True, exist_ok=True)
    so_path = out_root / "libil2cpp.so"
    md_path = out_root / "global-metadata.dat"

    with zipfile.ZipFile(args.apk) as z:
        if not md_path.exists():
            md_path.write_bytes(z.read("assets/bin/Data/Managed/Metadata/global-metadata.dat"))
        if not so_path.exists():
            so_path.write_bytes(z.read("lib/arm64-v8a/libil2cpp.so"))

    md_bytes = md_path.read_bytes()
    so_bytes = so_path.read_bytes()

    meta = Il2CppMetadataV24(md_bytes)
    images = meta.parse_images()
    ac_img = next(im for im in images if im["name"] == "Assembly-CSharp.dll")
    print(f"[logic] Assembly-CSharp.dll: typeStart={ac_img['type_start']}, typeCount={ac_img['type_count']}")

    rid_to_va, sorted_vas = map_elf_codegen_module(so_bytes, "Assembly-CSharp.dll")
    va_next_map = {sorted_vas[i]: sorted_vas[i + 1] for i in range(len(sorted_vas) - 1)}
    print(f"[logic] Mapped {len(rid_to_va)} ARM64 method RVAs from Il2CppCodeGenModule")

    # Dump all Assembly-CSharp.dll classes to CS pseudo-header + structured domain JSON
    cs_lines: List[str] = [
        "// Auto-generated IL2CPP v24.2 Dump for Final Fantasy V Pixel Remaster (Assembly-CSharp.dll)",
        f"// Types: {ac_img['type_count']}, Mapped ARM64 Method RVAs: {len(rid_to_va)}",
        "",
    ]
    domain_classes: List[Dict[str, object]] = []
    ns_counts: Dict[str, int] = defaultdict(int)
    total_methods = 0
    mapped_methods = 0

    t_start = int(ac_img["type_start"])
    t_count = int(ac_img["type_count"])

    # Targeted classes for automatic ARM64 disassembly
    disasm_targets: Dict[str, List[Tuple[str, int, int]]] = defaultdict(list)
    interesting_class_keywords = (
        "BattleProgressATB",
        "BattleDamageCalculation",
        "BattleActExectionFF5",
        "ClacExecuteFF5",
        "FightActFunctionFF5",
        "AimFF5",
        "DanceActFunctionFF5",
        "ThrowFF5ActFunction",
        "JumpConditionFunctionFF5",
        "ShellDyingConditionFunctionFF5",
        "Serial.FF5.Calc.FunctionProvider",
        "Serial.FF5.Calc.UniqueUpdateParameterProvider",
        "OwnedJobData",
        "OwnedCharacterData",
        "JobMaster",
        "BattleAI",
    )
    va_to_sym: Dict[int, str] = {}

    for tidx in range(t_start, t_start + t_count):
        td = meta.parse_typedef(tidx)
        ns = str(td["namespace"])
        name = str(td["name"])
        full = f"{ns}.{name}" if ns else name
        ns_counts[ns or "(global)"] += 1

        fields = []
        f_start = int(td["field_start"])
        f_cnt = int(td["field_count"])
        if f_start >= 0 and f_cnt > 0:
            for k in range(f_cnt):
                fields.append(meta.parse_field(f_start + k))

        methods = []
        m_start = int(td["method_start"])
        m_cnt = int(td["method_count"])
        if m_start >= 0 and m_cnt > 0:
            for k in range(m_cnt):
                m = meta.parse_method(m_start + k)
                total_methods += 1
                rid = int(m["token"]) & 0x00FFFFFF
                va = rid_to_va.get(rid, 0)
                if va:
                    mapped_methods += 1
                params = []
                ps = int(m["param_start"])
                pc = int(m["param_count"])
                if ps >= 0 and pc > 0:
                    for pi in range(pc):
                        params.append(meta.parse_param(ps + pi)["name"])
                m_entry = {
                    "name": m["name"],
                    "params": params,
                    "token": f"0x{m['token']:08x}",
                    "rva": f"0x{va:x}" if va else None,
                    "va": va,
                }
                methods.append(m_entry)
                if va:
                    va_to_sym[va] = f"{full}.{m['name']}({', '.join(params)})"
                if va and any(kw in name or kw in full for kw in interesting_class_keywords):
                    if not str(m["name"]).startswith(("get_", "set_", ".ctor", ".cctor")):
                        disasm_targets[full].append((str(m["name"]), va, va_next_map.get(va, va + 512)))

        # Write CS pseudo-declaration
        cs_lines.append(f"// Token: 0x{td['token']:08x} | TypeIndex: {tidx}")
        cs_lines.append(f"namespace {ns or 'Global'} {{")
        cs_lines.append(f"  class {name} {{")
        for f in fields:
            cs_lines.append(f"    field {f['name']}; // token=0x{f['token']:08x}")
        for m in methods:
            pstr = ", ".join(m["params"])
            rva_s = m["rva"] or "abstract/generic"
            cs_lines.append(f"    method {m['name']}({pstr}); // RVA: {rva_s} Token: {m['token']}")
        cs_lines.append("  }\n}\n")

        if ns.startswith(("Serial.FF5", "Serial.Template.Battle", "Last.Battle", "Last.Data.Master", "Last.Data.User", "Last.Map")) or "FF5" in name:
            domain_classes.append(
                {
                    "namespace": ns,
                    "name": name,
                    "token": f"0x{td['token']:08x}",
                    "fields": [f["name"] for f in fields],
                    "methods": [
                        {"name": m["name"], "params": m["params"], "rva": m["rva"], "token": m["token"]}
                        for m in methods
                    ],
                }
            )

    (out_root / "il2cpp_assembly_csharp_dump.cs").write_text("\n".join(cs_lines), encoding="utf-8")
    (out_root / "ff5_domain_symbols.json").write_text(
        json.dumps(
            {
                "assembly": "Assembly-CSharp.dll",
                "total_types": t_count,
                "total_methods": total_methods,
                "mapped_arm64_methods": mapped_methods,
                "top_namespaces": sorted(ns_counts.items(), key=lambda x: x[1], reverse=True)[:40],
                "domain_class_count": len(domain_classes),
                "classes": domain_classes,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    print(f"[logic] Dumped {t_count} types, {total_methods} methods ({mapped_methods} mapped to ARM64 RVAs)")
    print(f"[logic] Core FF5/Battle/Master/Map domain classes indexed: {len(domain_classes)}")

    # Disassemble selected core methods with llvm-objdump + automatic BL call-target annotation
    import re
    bl_re = re.compile(r"(\bbl\s+0x([0-9a-fA-F]+)\b[^\n]*)")
    objdump = shutil.which("llvm-objdump") or r"C:\Program Files\LLVM\bin\llvm-objdump.exe"
    disasm_dir = out_root / "disasm"
    disasm_dir.mkdir(parents=True, exist_ok=True)
    disasm_manifest: Dict[str, int] = {}
    if Path(objdump).exists():
        for full_cls, mlist in sorted(disasm_targets.items()):
            safe_cls = full_cls.replace(".", "_").replace("<", "_").replace(">", "_")
            out_asm = disasm_dir / f"{safe_cls}.asm"
            chunks = [f"; Class: {full_cls}", f"; Methods disassembled: {len(mlist)}", ""]
            for mname, va, nva in mlist[:40]:
                chunks.append(f"; === {full_cls}.{mname} @ 0x{va:x} (est_size={max(0, nva-va)}B) ===")
                raw_asm = disassemble_method(objdump, so_path, va, nva, max_bytes=1600)
                annotated = bl_re.sub(
                    lambda mt: f"{mt.group(1)}  // -> {va_to_sym[int(mt.group(2), 16)]}"
                    if int(mt.group(2), 16) in va_to_sym
                    else mt.group(1),
                    raw_asm,
                )
                chunks.append(annotated)
            out_asm.write_text("\n".join(chunks), encoding="utf-8")
            disasm_manifest[full_cls] = len(mlist[:40])
        print(f"[logic] Disassembled & annotated {len(disasm_manifest)} core classes -> {disasm_dir}")

    summary = {
        "elapsed_sec": round(time.time() - t0, 2),
        "total_images": len(images),
        "assembly_csharp_types": t_count,
        "assembly_csharp_methods": total_methods,
        "mapped_arm64_rvas": mapped_methods,
        "domain_classes_indexed": len(domain_classes),
        "disassembled_classes": disasm_manifest,
    }
    (out_root / "manifest.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[logic] Done in {summary['elapsed_sec']}s -> {out_root}")


if __name__ == "__main__":
    main()
