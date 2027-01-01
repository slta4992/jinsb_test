#!/usr/bin/env python3
"""Clear MH_NOUNDEFS on a Mach-O dylib.

ld64.lld copies the flag from the object even when the link asked for
-undefined dynamic_lookup, and a dylib that says "no undefined symbols" while
carrying a bind table is a promise dyld may take at face value. The bit is the
low bit of the flags word in the mach header, so it is cleared here instead of
being left to chance.
"""
import struct
import sys

MH_NOUNDEFS = 0x1


def main(path: str) -> int:
    with open(path, "rb") as fh:
        data = bytearray(fh.read())
    magic = struct.unpack_from("<I", data, 0)[0]
    if magic != 0xFEEDFACF:
        print("not a 64-bit Mach-O: %s" % path, file=sys.stderr)
        return 1
    flags = struct.unpack_from("<I", data, 24)[0]
    if flags & MH_NOUNDEFS:
        struct.pack_into("<I", data, 24, flags & ~MH_NOUNDEFS)
        with open(path, "wb") as fh:
            fh.write(bytes(data))
        print("cleared MH_NOUNDEFS (0x%x -> 0x%x)" % (flags, flags & ~MH_NOUNDEFS))
    else:
        print("MH_NOUNDEFS was not set")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
