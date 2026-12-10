; HOW TO REBUILD THIS SETUP (no Windows machine needed to build it, only to run it)
;
;   curl -fsSLO https://avelrik.github.io/download/avelrik-1.3.34.tar.gz
;   mkdir -p payload && tar -xzf avelrik-1.3.34.tar.gz -C payload --strip-components=1
;   # the two files that make the tree runnable on a machine with no Node:
;   cp node.exe avelrik.cmd payload/          # node.exe v20.18.1 win-x64, sha256 06c1dec1...
;   apt-get download nsis nsis-common && 7z x nsis.deb && 7z x nsis-common.deb
;   NSISDIR=$PWD/usr/share/nsis ./usr/bin/makensis avelrik-setup.nsi
;   sha256sum AvelrikSetup-1.3.34.exe         # then rename to AvelrikSetup-1.3.34-<first 8>.exe
;
; The tool is NSIS 3.08-3+deb12u1, the same version that built the 1.3.20 setup. The
; payload is verified by opening the built setup with 7z and comparing every file with
; the archive: 461 files, no difference. Nothing here was run on a Windows machine.
;
; Avelrik Windows setup - NSIS 3.08, the same tool that built the 1.3.20 setup.
;
; What it does is what install.html says it does: installs into %LOCALAPPDATA%\Avelrik
; with no administrator rights, appends that folder to the user PATH once, writes an
; Add or Remove Programs entry, and installs an uninstaller that takes the PATH entry
; out again. Nothing else.
;
; The payload is the release tree plus the two files that make it runnable on a machine
; with no Node installed: node.exe (v20.18.1, win-x64) and avelrik.cmd, which calls it.
Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "StrFunc.nsh"
${Using:StrFunc} StrStr
${Using:StrFunc} StrRep
${Using:StrFunc} UnStrStr
${Using:StrFunc} UnStrRep

!define APPNAME "Avelrik"
!define VERSION "1.3.34"
!define PAYLOAD "payload"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Avelrik"

Name "${APPNAME} ${VERSION}"
OutFile "AvelrikSetup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Avelrik"
InstallDirRegKey HKCU "${UNINST_KEY}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails show
ShowUninstDetails show

!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ; Two setups on one PATH is the failure install.html warns about, so refuse rather
  ; than install a second copy over the first.
  ReadRegStr $0 HKCU "${UNINST_KEY}" "UninstallString"
  ${If} $0 != ""
    MessageBox MB_OK|MB_ICONEXCLAMATION "Avelrik is already installed. Uninstall it first: two setups would leave two entries on your PATH."
    Abort
  ${EndIf}
FunctionEnd

Section "Avelrik" SecMain
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD}\*.*"

  WriteUninstaller "$INSTDIR\uninstall.exe"

  ; The user PATH, appended once. A new terminal is needed to see it, which is why the
  ; finish page says so.
  ReadRegStr $0 HKCU "Environment" "PATH"
  ${StrStr} $1 "$0" "$INSTDIR"
  ${If} $1 == ""
    ${If} $0 == ""
      WriteRegExpandStr HKCU "Environment" "PATH" "$INSTDIR"
    ${Else}
      WriteRegExpandStr HKCU "Environment" "PATH" "$0;$INSTDIR"
    ${EndIf}
    SendMessage ${HWND_BROADCAST} ${WM_WININICHANGE} 0 "STR:Environment" /TIMEOUT=5000
  ${EndIf}

  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APPNAME} ${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${APPNAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\node.exe"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  DeleteRegKey HKCU "${UNINST_KEY}"

  ; Take the PATH entry out again, with or without the separator it was added with.
  ReadRegStr $0 HKCU "Environment" "PATH"
  ${If} $0 != ""
    ${UnStrStr} $1 "$0" "$INSTDIR"
    ${If} $1 != ""
      ${UnStrRep} $2 "$0" ";$INSTDIR" ""
      ${UnStrRep} $2 "$2" "$INSTDIR;" ""
      ${UnStrRep} $2 "$2" "$INSTDIR" ""
      WriteRegExpandStr HKCU "Environment" "PATH" "$2"
      SendMessage ${HWND_BROADCAST} ${WM_WININICHANGE} 0 "STR:Environment" /TIMEOUT=5000
    ${EndIf}
  ${EndIf}

  RMDir /r "$INSTDIR"
SectionEnd
