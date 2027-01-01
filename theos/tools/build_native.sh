#!/bin/sh
# Build SultanWatusi.dylib without a Mac, and without an iOS SDK.
#
# Two pieces are needed:
#   * a clang that can emit Mach-O for an iOS target. This source carries no SDK
#     headers (every runtime and framework symbol is declared in the file and
#     bound by dyld inside the app at load time), so a plain clang -target
#     arm64-apple-ios15.0 -c works. zig cc ships such a clang if none is around.
#   * a Mach-O linker that accepts -undefined dynamic_lookup: ld64.lld, which
#     comes with lld (Linux packages) or inside the Rust toolchain (rust-lld).
#
#   CLANG=clang LLD=ld64.lld ./build_native.sh
#   ./build_native.sh                    # zig cc + rust-lld, both auto-found
#
# Writes ../dist/SultanWatusi.dylib and then reads it back (macho_verify.py).
set -e

HERE=$(cd "$(dirname "$0")" && pwd)
THEOS=$(cd "$HERE/.." && pwd)
SRC="$THEOS/SultanWatusi/sultan_tweak.c"
OUT="$THEOS/dist/SultanWatusi.dylib"

find_lld() {
	if [ -n "$LLD" ]; then echo "$LLD"; return; fi
	for c in "$(command -v ld64.lld 2>/dev/null)" \
	         /usr/bin/ld64.lld \
	         "$(command -v rust-lld 2>/dev/null)" \
	         "$HOME"/.rustup/toolchains/*/lib/rustlib/*/bin/rust-lld; do
		[ -x "$c" ] && { echo "$c"; return; }
	done
}

LLD_PATH=$(find_lld)
[ -n "$LLD_PATH" ] || { echo "no Mach-O linker found; set LLD" >&2; exit 1; }

WORK=${WORK:-$(mktemp -d)}
OBJ="$WORK/sultan_tweak.o"

if [ -n "$CLANG" ]; then
	"$CLANG" -target arm64-apple-ios15.0 -O2 -c "$SRC" -o "$OBJ" -Wno-builtin-requires-header 2>/dev/null \
		|| "$CLANG" -target arm64-apple-ios15.0 -O2 -c "$SRC" -o "$OBJ"
else
	ZIG=${ZIG:-zig}
	"$ZIG" cc -target aarch64-ios.15.0 -O2 -c "$SRC" -o "$OBJ" -Wno-builtin-requires-header
fi

case "$(basename "$LLD_PATH")" in
	ld64.lld) LLD_ARGS="" ;;
	*)        LLD_ARGS="-flavor darwin" ;;
esac

mkdir -p "$THEOS/dist"
rm -f "$OUT"
# shellcheck disable=SC2086
"$LLD_PATH" $LLD_ARGS \
	-arch arm64 \
	-platform_version ios 15.0 26.0 \
	-dylib \
	-undefined dynamic_lookup \
	-no_fixup_chains \
	-install_name /usr/lib/libsultanwatusi.dylib \
	-o "$OUT" "$OBJ"

# ld64.lld keeps MH_NOUNDEFS from the object even though every framework symbol
# is meant to bind at load; clear it so dyld binds the whole table.
python3 "$HERE/macho_no_undefs.py" "$OUT"
python3 "$HERE/macho_verify.py" "$OUT"
echo "built $OUT"
