; setup.nsi - the Avelrik Windows setup, with the C toolchain inside.
;
; Built with makensis (NSIS 3.10). What it does, and why each piece is here:
;   - installs into %LOCALAPPDATA%\Avelrik, no administrator rights
;   - puts that folder on the user PATH once, and takes it out again on uninstall
;   - writes the Add or Remove Programs entry and an uninstaller
;   - carries node.exe (the runtime), the compiler tree, and toolchain\mingw64,
;     which is what makes `avelrik run` build a native program on a machine
;     with no C compiler of its own
Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "WinMessages.nsh"

!define APPNAME "Avelrik"
!define VERSION "1.3.42"
!define PUBLISHER "Avelrik"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Avelrik"

Name "${APPNAME} ${VERSION}"
OutFile "AvelrikSetup-${VERSION}-toolchain.exe"
InstallDir "$LOCALAPPDATA\Avelrik"
InstallDirRegKey HKCU "Software\Avelrik" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 16
SetDatablockOptimize on
CRCCheck on
BrandingText "${APPNAME} ${VERSION}"

VIProductVersion "1.3.41.0"
VIAddVersionKey /LANG=1033 "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=1033 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1033 "FileDescription" "${APPNAME} setup"
VIAddVersionKey /LANG=1033 "FileVersion" "${VERSION}"

; ---- licences -------------------------------------------------------------
; The setup redistributes GCC and binutils, which are GPLv3. The licence texts
; alone are not the offer of source: NOTICE.txt carries the written offer and
; SOURCES.txt names the exact archives. A payload missing either one fails the
; build here rather than shipping a setup that cannot lawfully be handed out.
!if /FileExists "payload\LICENSES\NOTICE.txt"
!else
  !error "payload\LICENSES\NOTICE.txt is missing: it carries the written offer of source for GCC and binutils"
!endif
!if /FileExists "payload\LICENSES\SOURCES.txt"
!else
  !error "payload\LICENSES\SOURCES.txt is missing: it names the source archives the offer points at"
!endif
!if /FileExists "payload\LICENSES\COPYING3.txt"
!else
  !error "payload\LICENSES\COPYING3.txt is missing: the GPLv3 text has to travel with the binaries"
!endif

!insertmacro MUI_PAGE_WELCOME
; the offer is shown, not only installed: a text file nobody opens is a weak
; way to accompany binaries with an offer
!insertmacro MUI_PAGE_LICENSE "payload\LICENSES\NOTICE.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_LANGUAGE "English"

; ---- install --------------------------------------------------------------
Section "Avelrik" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"
  File /r "payload\*.*"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  Call AddToPath

  WriteRegStr HKCU "Software\Avelrik" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${APPNAME} ${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${REGKEY}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\uninstall.exe"
  WriteRegStr HKCU "${REGKEY}" "URLInfoAbout" "https://avelrik.github.io/"
  ; the written offer of source for the bundled compiler, where a user can find it
  WriteRegStr HKCU "${REGKEY}" "Comments" "The C toolchain in this install includes GCC and binutils under GPLv3. The written offer of source and the exact source archives are in LICENSES\SOURCES.txt."
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
  ; what Add or Remove Programs shows, in KB (the installed tree, measured)
  WriteRegDWORD HKCU "${REGKEY}" "EstimatedSize" 284672
SectionEnd

; ---- PATH, on install -----------------------------------------------------
; A plain substring test would match C:\Avelrik2 for C:\Avelrik, so PATH is
; walked element by element.
Function AddToPath
  ReadRegStr $0 HKCU "Environment" "Path"
  StrCpy $2 0
  StrCpy $3 0
  ${Do}
    StrCpy $4 $0 1 $3
    ${If} $4 == ""
      StrCpy $5 $0 "" $3
      ${If} $5 == "$INSTDIR"
        StrCpy $2 1
      ${EndIf}
      ${ExitDo}
    ${ElseIf} $4 == ";"
      StrCpy $5 $0 $3
      ${If} $5 == "$INSTDIR"
        StrCpy $2 1
        ${ExitDo}
      ${EndIf}
      IntOp $3 $3 + 1
    ${Else}
      IntOp $3 $3 + 1
    ${EndIf}
  ${Loop}
  ${If} $2 == 1
    DetailPrint "PATH already has $INSTDIR"
  ${ElseIf} $0 == ""
    WriteRegStr HKCU "Environment" "Path" "$INSTDIR"
    DetailPrint "PATH set to $INSTDIR"
  ${Else}
    WriteRegStr HKCU "Environment" "Path" "$0;$INSTDIR"
    DetailPrint "added $INSTDIR to PATH"
  ${EndIf}
  SendMessage ${HWND_BROADCAST} ${WM_WININICHANGE} 0 "STR:Environment" /TIMEOUT=5000
FunctionEnd

; ---- uninstall ------------------------------------------------------------
Section "Uninstall"
  Call un.RemoveFromPath
  DeleteRegKey HKCU "${REGKEY}"
  DeleteRegKey HKCU "Software\Avelrik"
  RMDir /r "$INSTDIR"
  SendMessage ${HWND_BROADCAST} ${WM_WININICHANGE} 0 "STR:Environment" /TIMEOUT=5000
SectionEnd

; PATH is rebuilt element by element with $INSTDIR dropped, which is simpler to
; get right than removing a substring and repairing the separators afterwards.
Function un.RemoveFromPath
  ReadRegStr $0 HKCU "Environment" "Path"
  StrCpy $1 ""
  StrCpy $2 0
  ${Do}
    StrCpy $3 $0 1 $2
    ${If} $3 == ""
      StrCpy $4 $0 "" $2
      ${If} $4 != ""
      ${AndIf} $4 != "$INSTDIR"
        ${If} $1 == ""
          StrCpy $1 "$4"
        ${Else}
          StrCpy $1 "$1;$4"
        ${EndIf}
      ${EndIf}
      ${ExitDo}
    ${ElseIf} $3 == ";"
      StrCpy $4 $0 $2
      ${If} $4 != ""
      ${AndIf} $4 != "$INSTDIR"
        ${If} $1 == ""
          StrCpy $1 "$4"
        ${Else}
          StrCpy $1 "$1;$4"
        ${EndIf}
      ${EndIf}
      IntOp $2 $2 + 1
    ${Else}
      IntOp $2 $2 + 1
    ${EndIf}
  ${Loop}
  WriteRegStr HKCU "Environment" "Path" "$1"
FunctionEnd
