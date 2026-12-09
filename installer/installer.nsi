; Installateur Windows du site de révision hors ligne.
; Compiler depuis la racine du dépôt :  makensis installer/installer.nsi
; (après  node src/build.js)
; Version :  makensis -DVERSION=1.2.0 installer/installer.nsi

Unicode true
!include "MUI2.nsh"

!define NOM      "Révisions CFPT"
!ifndef VERSION
  !define VERSION "1.0.0"      ; remplacé par makensis -DVERSION=x.y.z
!endif
!define DOSSIER  "Revisions-CFPT"
!define CLE_DESINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\${DOSSIER}"

Name "${NOM}"
OutFile "..\dist\Revisions-CFPT-Installateur-v${VERSION}.exe"
InstallDir "$LOCALAPPDATA\${DOSSIER}"
InstallDirRegKey HKCU "Software\${DOSSIER}" "Dossier"
RequestExecutionLevel user          ; pas besoin d'être administrateur
SetCompressor /SOLID lzma
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${NOM}"
VIAddVersionKey "FileDescription" "Installateur ${NOM}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"

!define MUI_ICON   "icone.ico"
!define MUI_UNICON "icone.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "Ce programme installe le site de révision hors ligne (Module 319 — C# et CIE 187) sur cet ordinateur.$\r$\n$\r$\nAucune connexion internet n'est nécessaire.$\r$\n$\r$\nUn raccourci sera créé sur le Bureau et dans le menu Démarrer."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Ouvrir ${NOM} maintenant"
!define MUI_FINISHPAGE_RUN_FUNCTION Ouvrir

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "French"

Function Ouvrir
  ExecShell "open" "$INSTDIR\index.html"
FunctionEnd

Section "Installer"
  SetOutPath "$INSTDIR"
  ; supprime une ancienne version pour éviter les fichiers périmés
  RMDir /r "$INSTDIR\modules"
  File "..\index.html"
  File "..\README.md"
  File "icone.ico"
  SetOutPath "$INSTDIR\modules\M319"
  File "..\modules\M319\index.html"
  SetOutPath "$INSTDIR\modules\M187"
  File "..\modules\M187\index.html"
  SetOutPath "$INSTDIR"

  WriteUninstaller "$INSTDIR\Desinstaller.exe"
  CreateShortCut "$DESKTOP\${NOM}.lnk" "$INSTDIR\index.html" "" "$INSTDIR\icone.ico" 0
  CreateDirectory "$SMPROGRAMS\${NOM}"
  CreateShortCut "$SMPROGRAMS\${NOM}\${NOM}.lnk" "$INSTDIR\index.html" "" "$INSTDIR\icone.ico" 0
  CreateShortCut "$SMPROGRAMS\${NOM}\Désinstaller.lnk" "$INSTDIR\Desinstaller.exe"

  WriteRegStr HKCU "Software\${DOSSIER}" "Dossier" "$INSTDIR"
  WriteRegStr HKCU "${CLE_DESINST}" "DisplayName" "${NOM}"
  WriteRegStr HKCU "${CLE_DESINST}" "DisplayIcon" "$INSTDIR\icone.ico"
  WriteRegStr HKCU "${CLE_DESINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${CLE_DESINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${CLE_DESINST}" "UninstallString" '"$INSTDIR\Desinstaller.exe"'
  WriteRegDWORD HKCU "${CLE_DESINST}" "NoModify" 1
  WriteRegDWORD HKCU "${CLE_DESINST}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\${NOM}.lnk"
  RMDir /r "$SMPROGRAMS\${NOM}"
  RMDir /r "$INSTDIR\modules"
  Delete "$INSTDIR\index.html"
  Delete "$INSTDIR\README.md"
  Delete "$INSTDIR\icone.ico"
  Delete "$INSTDIR\Desinstaller.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${CLE_DESINST}"
  DeleteRegKey HKCU "Software\${DOSSIER}"
SectionEnd
