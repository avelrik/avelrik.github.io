#!/bin/sh
# make-toolchain.sh - cut the C toolchain the Windows setup carries.
#
#   sh make-toolchain.sh winlibs.zip out/mingw64
#
# A machine with no compiler is the whole point of the setup, and the setup as
# shipped carries none: `avelrik run` then falls back to JavaScript, and
# `avelrik build --target windows` refuses. This script turns a stock winlibs
# mingw-w64 release into the subset that builds what Avelrik emits: the C
# front end, the assembler, the linker, the Win32 headers and import libraries,
# and nothing else. C++, Fortran, gdb, cmake, the DirectX and MSHTML headers,
# and the Windows-API-set import libraries are all dropped; they are two thirds
# of the 955 MB a winlibs zip unpacks to.
#
# The pinned build, so a later run cuts the same toolchain:
#   winlibs-x86_64-posix-seh-gcc-16.2.0-mingw-w64ucrt-14.0.0-r3.zip
#   https://github.com/brechtsanders/winlibs_mingw/releases/download/16.2.0posix-23.1.3-14.0.0-ucrt-r3/
#   sha256 3c69305081e4a647144339a936244fcf7d3d9e558319e1ad7be2cd2886d4b6a1
#   276,414,382 bytes -> 201 MB unpacked, 21.8 MB as a solid LZMA2 archive
#
# Licences, because this goes inside an installer someone else downloads:
#   GCC 16.2.0 and binutils 2.47 - GPLv3 with the GCC Runtime Library Exception.
#     Redistributing the binaries is allowed, and the offer of source is not
#     optional: ship the licence texts (COPYING3, COPYING.RUNTIME, COPYING3.LIB)
#     and a written offer of, or a link to, the exact sources of these three
#     versions.
#   mingw-w64 14.0.0 headers and import libraries - permissive (ZPL OR MIT for
#     the runtime, public domain for most headers).
#   winlibs r3 is only the packaging of the above.
set -e
zip=${1:?usage: sh make-toolchain.sh winlibs.zip out/mingw64}
out=${2:?usage: sh make-toolchain.sh winlibs.zip out/mingw64}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

echo "unpacking $zip"
unzip -q "$zip" -d "$tmp"
src=$(find "$tmp" -maxdepth 3 -type d -name mingw64 | head -1)
[ -n "$src" ] || { echo "no mingw64 directory inside $zip" >&2; exit 1; }
ver=$(sed -n 's/^[^ ]* \([0-9][0-9.]*\)$/\1/p' /dev/null; ls "$src/lib/gcc/x86_64-w64-mingw32" | head -1)
[ -n "$ver" ] || { echo "cannot tell the GCC version from $src/lib/gcc" >&2; exit 1; }
echo "gcc $ver"

rm -rf "$out"
mkdir -p "$out/bin" "$out/libexec/gcc/x86_64-w64-mingw32/$ver" \
         "$out/lib/gcc/x86_64-w64-mingw32/$ver" \
         "$out/x86_64-w64-mingw32/bin" "$out/x86_64-w64-mingw32/include" "$out/x86_64-w64-mingw32/lib"

# the driver, and the DLLs it loads
for f in gcc.exe x86_64-w64-mingw32-gcc.exe libwinpthread-1.dll libgcc_s_seh-1.dll \
         libgmp-10.dll libmpfr-6.dll libmpc-3.dll libisl-23.dll zlib1.dll libzstd.dll \
         libiconv-2.dll libintl-8.dll; do
  cp -a "$src/bin/$f" "$out/bin/"
done

# the C front end, the collector, and the DLLs they load from their own directory
for f in cc1.exe collect2.exe lto-wrapper.exe liblto_plugin.dll \
         libwinpthread-1.dll libgcc_s_seh-1.dll libgmp-10.dll libmpfr-6.dll libmpc-3.dll \
         libisl-23.dll zlib1.dll libzstd.dll libiconv-2.dll; do
  cp -a "$src/libexec/gcc/x86_64-w64-mingw32/$ver/$f" "$out/libexec/gcc/x86_64-w64-mingw32/$ver/"
done

# start files and libgcc
for f in crtbegin.o crtend.o crtfastmath.o libgcc.a libgcc_eh.a; do
  cp -a "$src/lib/gcc/x86_64-w64-mingw32/$ver/$f" "$out/lib/gcc/x86_64-w64-mingw32/$ver/"
done
cp -a "$src/lib/gcc/x86_64-w64-mingw32/$ver/include" "$out/lib/gcc/x86_64-w64-mingw32/$ver/"

# the assembler and the linker live where the driver looks for them (its own
# prefix, not bin/), and load five DLLs, which the zip keeps in bin/.
# libiconv-2 is not optional: libintl-8 imports it, so without it as.exe exits
# with no message at all and gcc reports only "collect2: error".
for f in as.exe ld.exe; do
  cp -a "$src/x86_64-w64-mingw32/bin/$f" "$out/x86_64-w64-mingw32/bin/"
done
for f in libintl-8.dll libwinpthread-1.dll libzstd.dll zlib1.dll libiconv-2.dll; do
  cp -a "$src/bin/$f" "$out/x86_64-w64-mingw32/bin/"
done

cp -a "$src/x86_64-w64-mingw32/include/." "$out/x86_64-w64-mingw32/include/"
cp -a "$src/x86_64-w64-mingw32/lib/." "$out/x86_64-w64-mingw32/lib/"

# Headers and import libraries nothing in this language reaches: DirectX, MSHTML,
# the Windows API sets, the old MSVC runtimes, the kernel driver kit. msxml.h
# stays: urlmon.h includes it, and windows.h includes urlmon.h, so dropping it
# breaks every program with a "msxml.h: No such file or directory" far from the
# line that caused it.
I="$out/x86_64-w64-mingw32/include"
rm -rf "$I/ddk" "$I/GL" "$I/idl"
rm -f "$I"/mshtml*.h "$I"/mshtml.idl "$I"/uiautomationclient.h "$I"/d3d12.h \
      "$I"/d3d11*.h "$I"/d2d1*.h "$I"/dwrite*.h "$I"/dxgi*.h "$I"/msxml2*.h \
      "$I"/msxml6*.h "$I"/sapi*.h "$I"/windows.ui.notifications.h
L="$out/x86_64-w64-mingw32/lib"
rm -f "$L"/libonecore*.a "$L"/libwindowsapp.a "$L"/libnanosrv.a "$L"/libwsmsvc.a \
      "$L"/libwindowscoreheadless_apiset.a "$L"/libmincore.a "$L"/libfastprox.a \
      "$L"/libiis*.a "$L"/libnetui*.a "$L"/libntdll.a "$L"/libntoskrnl.a \
      "$L"/libicu.a "$L"/libucrtbased.a "$L"/libucrtapp.a "$L"/libmsvcp*.a \
      "$L"/libmsvcr100*.a "$L"/libmsvcr110*.a "$L"/libmsvcr120*.a \
      "$L"/libmsvcr80*.a "$L"/libmsvcr90*.a "$L"/libmsvcrt-os.a "$L"/libmsvcrtd.a
# libmsvcrt.a stays: it is the C runtime every link line names

size=$(du -sk "$out" | cut -f1)
echo "wrote $out ($((size / 1024)) MB unpacked)"
echo "the setup carries this as toolchain/mingw64/ beside bin/, and bin/avelrik.js finds it there"
echo "verify it where it will run:  avelrik build examples/starcatch.avk --target windows --gui -o starcatch.exe"
