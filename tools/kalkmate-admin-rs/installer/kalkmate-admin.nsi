; Instalator KalkMate Admin (Rust/egui) — NSIS 3, kompilowany przez build_installer.ps1.
; Instaluje per-użytkownik (bez UAC) do %LOCALAPPDATA%\Programs\KalkMate Admin 2,
; żeby SumatraPDF i programator mogły zapisywać ustawienia obok siebie.
; Nie koliduje ze starą aplikacją Electron (C:\Program Files\KalkMate Admin).
; Dane użytkownika (%APPDATA%\KalkMate — config, klucze, log produkcji) NIE są
; ani instalowane, ani usuwane przez deinstalator.
;
; Wymagane definicje: VERSION, SRC (folder dist\KalkMate-Admin), OUTFILE, ICON.

Unicode true
SetCompressor /SOLID lzma

!ifndef VERSION | SRC | OUTFILE | ICON
  !error "Uruchamiaj przez build_installer.ps1 (brak VERSION/SRC/OUTFILE/ICON)"
!endif

!define APPNAME   "KalkMate Admin 2"
!define APPEXE    "kalkmate-admin.exe"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\KalkMateAdminRs"
!define RUNKEY    "Software\Microsoft\Windows\CurrentVersion\Run"

Name "${APPNAME}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APPNAME}"
InstallDirRegKey HKCU "${UNINSTKEY}" "InstallLocation"
RequestExecutionLevel user
BrandingText "KalkMate"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName"     "${APPNAME}"
VIAddVersionKey "FileDescription" "Instalator ${APPNAME}"
VIAddVersionKey "FileVersion"     "${VERSION}"
VIAddVersionKey "ProductVersion"  "${VERSION}"
VIAddVersionKey "CompanyName"     "KalkMate"
VIAddVersionKey "LegalCopyright"  "KalkMate"

!include "MUI2.nsh"
!include "LogicLib.nsh"

!define MUI_ICON   "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APPEXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Uruchom ${APPNAME}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Polish"

; Czeka, aż użytkownik zamknie działający panel / programator (pliki byłyby zablokowane).
!macro WAIT_CLOSED PROC LABEL
  ${Do}
    nsExec::Exec 'cmd /c tasklist /FI "IMAGENAME eq ${PROC}" /NH | find /I "${PROC}"'
    Pop $0
    ${If} $0 != 0
      ${Break}
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${LABEL} jest uruchomiony.$\n$\nZamknij go i kliknij Ponów." IDRETRY +2
    Abort
  ${Loop}
!macroend

Function .onInit
  !insertmacro WAIT_CLOSED "${APPEXE}" "KalkMate Admin"
  !insertmacro WAIT_CLOSED "KalkMateFlasher.exe" "Programator (KalkMateFlasher)"
FunctionEnd

Function un.onInit
  !insertmacro WAIT_CLOSED "${APPEXE}" "KalkMate Admin"
  !insertmacro WAIT_CLOSED "KalkMateFlasher.exe" "Programator (KalkMateFlasher)"
FunctionEnd

Section "KalkMate Admin" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"

  ; Aktualizacja: stary programator usuwamy w całości, żeby nie zostały
  ; nieaktualne pliki firmware/bibliotek z poprzedniej wersji.
  RMDir /r "$INSTDIR\flasher"

  File "${SRC}\${APPEXE}"
  File "${SRC}\SumatraPDF.exe"
  File /r "${SRC}\flasher"

  WriteUninstaller "$INSTDIR\Odinstaluj.exe"

  CreateShortCut "$SMPROGRAMS\${APPNAME}.lnk" "$INSTDIR\${APPEXE}" "" "$INSTDIR\${APPEXE}" 0
  CreateShortCut "$DESKTOP\${APPNAME}.lnk"    "$INSTDIR\${APPEXE}" "" "$INSTDIR\${APPEXE}" 0

  ; Autostart z Windows (bieżący użytkownik); deinstalator usuwa wpis.
  WriteRegStr   HKCU "${RUNKEY}" "${APPNAME}" '"$INSTDIR\${APPEXE}"'

  WriteRegStr   HKCU "${UNINSTKEY}" "DisplayName"     "${APPNAME}"
  WriteRegStr   HKCU "${UNINSTKEY}" "DisplayVersion"  "${VERSION}"
  WriteRegStr   HKCU "${UNINSTKEY}" "Publisher"       "KalkMate"
  WriteRegStr   HKCU "${UNINSTKEY}" "DisplayIcon"     "$INSTDIR\${APPEXE}"
  WriteRegStr   HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr   HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Odinstaluj.exe"'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\${APPNAME}.lnk"
  Delete "$DESKTOP\${APPNAME}.lnk"

  ; Tylko pliki z instalatora + to, co SumatraPDF zapisuje obok siebie.
  ; %APPDATA%\KalkMate (config, klucze, log produkcji) zostaje nietknięte.
  RMDir /r "$INSTDIR\flasher"
  Delete "$INSTDIR\${APPEXE}"
  Delete "$INSTDIR\SumatraPDF.exe"
  Delete "$INSTDIR\SumatraPDF-settings.txt"
  RMDir /r "$INSTDIR\sumatrapdfcache"
  Delete "$INSTDIR\Odinstaluj.exe"
  RMDir "$INSTDIR"

  DeleteRegValue HKCU "${RUNKEY}" "${APPNAME}"
  DeleteRegKey HKCU "${UNINSTKEY}"
SectionEnd
