#!/usr/bin/env python3
"""Read a Mach-O dylib back and say what it is, without running it.

The point is to prove three things a device log would otherwise have to:
  * it is a dylib for iOS (not a bundle, not a macOS binary) and what its
    minimum system version is;
  * it carries a static initialiser, because that is where the hooks are
    installed - a dylib with no __mod_init_func would load and do nothing;
  * every symbol it needs is an undefined one, bound by dyld inside the app at
    load time (objc runtime and libc), and it exports nothing of its own, so it
    cannot shadow anything in WhatsApp.
"""
import struct
import sys

MH_MAGIC_64 = 0xFEEDFACF
MH_DYLIB = 0x6
PLATFORMS = {1: "macos", 2: "ios", 3: "tvos", 4: "watchos", 6: "maccatalyst", 7: "ios-simulator"}

LC_SEGMENT_64 = 0x19
LC_SYMTAB = 0x2
LC_LOAD_DYLIB = 0xC
LC_ID_DYLIB = 0xD
LC_BUILD_VERSION = 0x32
LC_LOAD_DYLINKER = 0xE
LC_DYLD_CHAINED_FIXUPS = 0x80000034

EXPECTED_PREFIXES = (
    "_objc_", "_class_", "_object_", "_sel_", "_method_", "_imp_",
    "_fopen", "_fclose", "_fputs", "_fflush", "_fwrite", "_snprintf", "_vsnprintf",
    "_strcmp", "_strstr", "_strlen", "_memcpy", "_getenv", "_stderr",
    "dyld_stub_binder",
)


def u32(data, off):
    return struct.unpack_from("<I", data, off)[0]


def main(path: str) -> int:
    with open(path, "rb") as fh:
        data = fh.read()
    if u32(data, 0) != MH_MAGIC_64:
        print("FAIL: not a 64-bit Mach-O")
        return 1
    cputype, cpusub, ftype, ncmds = struct.unpack_from("<iiII", data, 4)
    flags = u32(data, 24)
    print("cpu            : %s (subtype 0x%x)" % ("arm64" if cputype == 0x0100000C else hex(cputype), cpusub))
    print("filetype       : %s" % ("dylib" if ftype == MH_DYLIB else "0x%x (expected dylib)" % ftype))
    print("flags          : 0x%x%s" % (flags, "  NOUNDEFS(!)" if flags & 0x1 else ""))

    off = 32
    sections = {}
    undef = []
    exports = 0
    ids = []
    platform = None
    chained = False
    for _ in range(ncmds):
        cmd, size = struct.unpack_from("<II", data, off)
        if cmd == LC_SEGMENT_64:
            seg = data[off + 8:off + 24].split(b"\0")[0].decode()
            nsects = u32(data, off + 64)
            so = off + 72
            for _ in range(nsects):
                sect = data[so:so + 16].split(b"\0")[0].decode()
                addr, sz = struct.unpack_from("<QQ", data, so + 32)
                sections["%s,%s" % (seg, sect)] = (addr, sz, so)
                so += 80
        elif cmd == LC_SYMTAB:
            symoff, nsyms, stroff, _strsize = struct.unpack_from("<IIII", data, off + 8)
            for k in range(nsyms):
                strx, typ = struct.unpack_from("<IB", data, symoff + 16 * k)
                name = data[stroff + strx:].split(b"\0")[0].decode()
                if (typ & 0x0E) == 0:
                    undef.append(name)
                elif (typ & 0x0E) == 0x0E and (typ & 0x01):
                    exports += 1
        elif cmd == LC_ID_DYLIB:
            nameoff = u32(data, off + 8)
            ids.append(data[off + nameoff:off + size].split(b"\0")[0].decode())
        elif cmd == LC_BUILD_VERSION:
            plat, minos = struct.unpack_from("<II", data, off + 8)
            platform = (PLATFORMS.get(plat, str(plat)),
                        "%d.%d.%d" % (minos >> 16, (minos >> 8) & 0xFF, minos & 0xFF))
        elif cmd == LC_DYLD_CHAINED_FIXUPS:
            chained = True
        off += size

    print("platform       : %s, minimum %s" % platform if platform else "platform       : missing")
    print("install name   : %s" % (ids[0] if ids else "?"))
    print("exports        : %d" % exports)
    print("chained fixups : %s" % ("yes" if chained else "no (classic opcodes)"))

    init = sections.get("__DATA_CONST,__mod_init_func") or sections.get("__DATA,__mod_init_func")
    if init:
        content = u32(data, init[2] + 48)
        target = struct.unpack_from("<Q", data, content)[0]
        text = sections.get("__TEXT,__text")
        inside = bool(text and text[0] <= target < text[0] + text[1])
        print("static init    : 1 entry -> 0x%x %s" % (target, "inside __text" if inside else "OUTSIDE __text"))
        ok = inside
    else:
        print("static init    : MISSING - the dylib would load and install nothing")
        ok = False

    print("undefined syms : %d" % len(undef))
    stray = [s for s in undef if not s.startswith(EXPECTED_PREFIXES)]
    if stray:
        print("  unexpected   : %s" % ", ".join(sorted(stray)))
        ok = False
    if exports:
        print("  exports      : unexpected (%d) - the dylib should shadow nothing" % exports)
        ok = False
    if ftype != MH_DYLIB or platform is None or platform[0] != "ios":
        ok = False
    print("RESULT         : %s" % ("OK" if ok else "FAIL"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
