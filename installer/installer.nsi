; Installateur Windows du site de révision hors ligne.
; Compiler depuis la racine du dépôt :  makensis installer/installer.nsi
; (après  node src/build.js)
; Version :  makensis -DVERSION=1.2.0 installer/installer.nsi

Unicode true
!include "MUI2.nsh"

!define NOM      "Révisions CFPT"
!ifndef VERSION
  !define VERSION "1.0.1"      ; remplacé par makensis -DVERSION=x.y.z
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

; Si une version est déjà installée, on la désinstalle d'abord (sans fenêtre),
; même si elle était dans un autre dossier, puis on installe la nouvelle.
Function SupprimerAncienneVersion
  ReadRegStr $0 HKCU "${CLE_DESINST}" "InstallLocation"
  StrCmp $0 "" 0 +2
    ReadRegStr $0 HKCU "Software\${DOSSIER}" "Dossier"
  StrCmp $0 "" fin
  IfFileExists "$0\Desinstaller.exe" 0 fichiers
    ReadRegStr $1 HKCU "${CLE_DESINST}" "DisplayVersion"
    DetailPrint "Suppression de l'ancienne version $1 ($0)..."
    ; _?= : attend la fin du désinstallateur au lieu qu'il se copie ailleurs
    ExecWait '"$0\Desinstaller.exe" /S _?=$0'
    Delete "$0\Desinstaller.exe"
  fichiers:
  ; filet de sécurité : fichiers d'une version sans désinstallateur
  RMDir /r "$0\modules"
  Delete "$0\index.html"
  Delete "$0\README.md"
  Delete "$0\icone.ico"
  RMDir "$0"
  Delete "$DESKTOP\${NOM}.lnk"
  RMDir /r "$SMPROGRAMS\${NOM}"
  fin:
FunctionEnd

Section "Installer"
  Call SupprimerAncienneVersion
  ; au cas où le dossier choisi contient des restes d'une installation manuelle
  RMDir /r "$INSTDIR\modules"
  SetOutPath "$INSTDIR"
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
