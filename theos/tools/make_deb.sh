#!/bin/sh
# Package the built dylib into a .deb, twice: the classic (rootful) layout and
# the rootless one, so the same file lands where the device's jailbreak looks.
#
#   ./make_deb.sh
#
# Needs: dpkg-deb, and ../dist/SultanWatusi.dylib already built.
set -e

HERE=$(cd "$(dirname "$0")" && pwd)
THEOS=$(cd "$HERE/.." && pwd)
DIST="$THEOS/dist"
VERSION=$(sed -n 's/^Version: //p' "$THEOS/control")
NAME=SultanWatusi

[ -f "$DIST/$NAME.dylib" ] || { echo "build the dylib first: ./build_native.sh" >&2; exit 1; }

build_one() {
	root=$1
	out=$2
	work=$(mktemp -d)
	base="$work/pkg"
	if [ -n "$root" ]; then
		libdir="$base/$root/Library/MobileSubstrate/DynamicLibraries"
		prefsdir="$base/$root/Library/PreferenceLoader/Preferences"
		defaultsdir="$base/$root/var/mobile/Library/Preferences"
	else
		libdir="$base/Library/MobileSubstrate/DynamicLibraries"
		prefsdir="$base/Library/PreferenceLoader/Preferences"
		defaultsdir="$base/var/mobile/Library/Preferences"
	fi
	mkdir -p "$libdir" "$prefsdir" "$defaultsdir" "$base/DEBIAN"

	cp "$DIST/$NAME.dylib" "$libdir/$NAME.dylib"
	cp "$THEOS/layout/Library/MobileSubstrate/DynamicLibraries/$NAME.plist" "$libdir/$NAME.plist"
	cp "$THEOS/layout/Library/PreferenceLoader/Preferences/$NAME.plist" "$prefsdir/$NAME.plist"
	cp -R "$THEOS/prefs/$NAME.bundle" "$prefsdir/$NAME.bundle"
	cp "$DIST/com.sultan.watusi.plist" "$defaultsdir/com.sultan.watusi.plist"

	chmod 644 "$libdir"/* "$prefsdir/$NAME.plist" "$defaultsdir"/*.plist
	find "$prefsdir/$NAME.bundle" -type f -exec chmod 644 {} \;

	installed=$(du -sk "$base" | cut -f1)
	{
		grep -v -e '^Installed-Size:' -e '^Version:' "$THEOS/control"
		echo "Version: $VERSION"
		echo "Installed-Size: $installed"
	} > "$base/DEBIAN/control"

	( cd "$work" && dpkg-deb -Zxz --root-owner-group --build pkg "$out" >/dev/null )
	rm -rf "$work"
	echo "built $out"
}

mkdir -p "$DIST"
build_one ""       "$DIST/${NAME}_${VERSION}_iphoneos-arm64.deb"
build_one "var/jb" "$DIST/${NAME}_${VERSION}_iphoneos-arm64-rootless.deb"
