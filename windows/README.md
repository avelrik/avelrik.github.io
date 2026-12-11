# The Windows setup, and how the CI run builds it

`.github/workflows/windows-setup.yml` builds this setup on a clean `windows-latest`
runner and then tests what it built. Nothing is handed to the job: no prebuilt
installer, no uploaded binary.

## What each file is

| file | where it came from |
| --- | --- |
| `make-toolchain.sh` | cut the C toolchain the setup carries: the pinned winlibs mingw-w64 release, reduced to the C front end, the assembler, the linker, the Win32 headers and the import libraries |
| `setup.nsi` | the installer: `%LOCALAPPDATA%\Avelrik`, no administrator rights, the folder on the user PATH once, an uninstaller, the Add or Remove Programs entry |
| `avelrik-launcher.patch` | the launcher change that looks for the compiler in this install before the machine's PATH, and names the backend on every run |
| `cut-headers.sh` | the record of the header cut: it needs `/tmp/all.d`, the dependency list from the one translation unit that names every header the emitter can reach, and `/tmp/rel/validate.sh`. **The workflow does not run it.** `make-toolchain.sh` already does its own header trimming; `cut-headers.sh` cut further, and the setup built in CI is therefore larger than the 40,115,791-byte one built by hand, not different in what it can build |

The patch's two header lines were rewritten from `--- avelrik.js.orig` / `+++ app/bin/avelrik.js`
to `--- a/bin/avelrik.js` / `+++ b/bin/avelrik.js` so `git apply` reaches the right
file. The hunks are byte-identical to the patch as written.

## What the run proves, in order

1. no C compiler anywhere on the runner before the install (the job fails rather than warns, because a compiler already present would make a green run prove nothing)
2. the pinned winlibs zip matches its sha256
3. the toolchain cuts from it with `make-toolchain.sh`
4. the payload assembles from what the site already serves: the 1.3.41 archive, and `node.exe` and `avelrik.cmd` taken out of the published 1.3.41 setup
5. the launcher patch applies and the result parses
6. `makensis` builds the setup
7. it installs silently, with exit code 0
8. the install landed and the user PATH carries it
9. `avelrik run` reports `native build via` and not `javascript backend`, and the program prints its output
10. `avelrik build --target windows` produces an exe that runs
11. the GUI target links

## Licences, before this setup is published

The toolchain carries GCC and binutils binaries under GPLv3 with the GCC Runtime
Library Exception, and mingw-w64 headers and import libraries under permissive
terms. Redistributing the binaries is allowed; the offer of source is not
optional. A published setup needs the licence texts (COPYING3, COPYING.RUNTIME,
COPYING3.LIB) inside it and a written offer of, or a link to, the exact sources
of the versions it carries. `setup.nsi` as it stands carries neither, so this is
work to do before the setup goes on the download page, not after.
