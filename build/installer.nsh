; Additions to Tern's installer (electron-builder inserts these macros into its NSIS script).
!include nsDialogs.nsh

!macro customHeader
  ; The developer credit, at the bottom of every installer page.
  BrandingText "Tern  ·  developed by Mitar Nikolic"
  ; Ask for the language only on the first install: later runs (updates) reuse the stored choice.
  !define MUI_LANGDLL_REGISTRY_ROOT HKCU
  !define MUI_LANGDLL_REGISTRY_KEY "Software\Tern"
  !define MUI_LANGDLL_REGISTRY_VALUENAME "InstallerLanguage"
!macroend

; Always install for the current user only: no admin rights, no "for whom" page.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; An update started from Tern's "Install update" chip skips the folder page; this page takes its place,
; so updating is one click on "Install".
!macro customPageAfterChangeDir
  Page custom ternUpdatePage

  Function ternUpdatePage
    ${IfNot} ${isUpdated}
      Abort
    ${EndIf}
    ${If} $LANGUAGE == 1031
      !insertmacro MUI_HEADER_TEXT "Update auf Tern ${VERSION}" "Die neue Version ist heruntergeladen."
      StrCpy $R1 "Tern ${VERSION} ist bereit. Deine Einstellungen bleiben erhalten, die alte Version wird vollständig ersetzt.$\r$\n$\r$\nKlicke auf Installieren. Danach startet Tern von selbst."
    ${Else}
      !insertmacro MUI_HEADER_TEXT "Update to Tern ${VERSION}" "The new version has been downloaded."
      StrCpy $R1 "Tern ${VERSION} is ready. Your settings stay, the old version is replaced completely.$\r$\n$\r$\nClick Install. Tern starts again by itself afterwards."
    ${EndIf}
    nsDialogs::Create 1018
    Pop $R0
    ${NSD_CreateLabel} 0 0 100% 60u $R1
    Pop $R0
    GetDlgItem $R0 $HWNDPARENT 1
    SendMessage $R0 ${WM_SETTEXT} 0 "STR:$(^InstallBtn)"
    nsDialogs::Show
  FunctionEnd
!macroend

; After an update Tern restarts right away; a fresh install ends on the usual page with "Run Tern".
!macro customFinishPage
  Function ternStartApp
    ; Started through Explorer, not directly: a virus scanner checks the freshly written Tern.exe on its
    ; first start, and a direct Exec waits inside that check, so the installer hung for ~10 s after
    ; Finish. Explorer itself starts at once and hands the start over; Tern then runs as if started
    ; from the Start menu. (The installer never runs elevated, so nothing is lost by that.)
    SetOutPath "$INSTDIR"
    Exec '"$WINDIR\explorer.exe" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
  FunctionEnd

  Function ternFinishPre
    ${If} ${isUpdated}
      Call ternStartApp
      Abort
    ${EndIf}
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_PRE ternFinishPre
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION ternStartApp
  !insertmacro MUI_PAGE_FINISH
!macroend

; The language picked in the installer becomes the app's language on its first start
; (main.js reads it only when there are no settings yet).
!macro customInstall
  ; electron-builder's installer has just stored a copy of itself (~115 MB) as the base for differential
  ; updates; Tern always downloads updates whole (main.js), so the copy is removed right away.
  Delete "$LOCALAPPDATA\tern-updater\installer.exe"
  WriteRegStr HKCU "Software\Tern" "InstallerLanguage" "$LANGUAGE"
  ${If} $LANGUAGE == 1031
    WriteRegStr HKCU "Software\Tern" "Language" "de"
  ${Else}
    WriteRegStr HKCU "Software\Tern" "Language" "en"
  ${EndIf}
!macroend

; Uninstall leaves nothing behind except, if wanted, the settings. Updates run the old uninstaller too
; (with --updated); then only the program files are replaced and everything here is skipped.
!macro customUnInstall
  ${IfNot} ${isUpdated}
    RMDir /r "$LOCALAPPDATA\tern-updater"
    Delete "$PROFILE\.config\opencode\themes\tern.json"
    RMDir "$PROFILE\.config\opencode\themes"
    DeleteRegKey HKCU "Software\Tern"

    ${If} $LANGUAGE == 1031
      StrCpy $R1 "Auch deine Tern-Einstellungen und eigenen Themes löschen?$\r$\n$\r$\nWähle Nein, um sie für eine spätere Neuinstallation zu behalten."
    ${Else}
      StrCpy $R1 "Also delete your Tern settings and custom themes?$\r$\n$\r$\nChoose No to keep them for a later reinstall."
    ${EndIf}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 $R1 /SD IDNO IDYES ternWipeAll
      ; keep config.json, themes and local storage; drop caches and generated files
      RMDir /r "$APPDATA\Tern\Cache"
      RMDir /r "$APPDATA\Tern\Code Cache"
      RMDir /r "$APPDATA\Tern\GPUCache"
      RMDir /r "$APPDATA\Tern\GPUPersistentCache"
      RMDir /r "$APPDATA\Tern\DawnGraphiteCache"
      RMDir /r "$APPDATA\Tern\DawnWebGPUCache"
      RMDir /r "$APPDATA\Tern\GrShaderCache"
      RMDir /r "$APPDATA\Tern\ShaderCache"
      RMDir /r "$APPDATA\Tern\Shared Dictionary"
      RMDir /r "$APPDATA\Tern\blob_storage"
      RMDir /r "$APPDATA\Tern\Crashpad"
      Delete "$APPDATA\Tern\opencode-tui.json"
      Delete "$APPDATA\Tern\opencode-plugin.js"
      Delete "$APPDATA\Tern\claude-status.json"
      Goto ternUninstallDone
    ternWipeAll:
      RMDir /r "$APPDATA\Tern"
    ternUninstallDone:
  ${EndIf}
!macroend
