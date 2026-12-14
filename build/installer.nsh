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
; so updating is one click on "Install". A new install asks instead which agents Tern starts.
!macro customPageAfterChangeDir
  Page custom ternUpdatePage
  Page custom ternAgentsPage ternAgentsLeave

  Var ternAgents     ; claude | opencode | both
  Var ternOcTheme    ; 1: OpenCode sessions in Tern use the Tern theme
  Var ternRadioClaude
  Var ternRadioOc
  Var ternRadioBoth
  Var ternOcCheck

  Function ternAgentsPage
    ${If} ${isUpdated}
      Abort
    ${EndIf}
    ${If} $ternAgents == ""
      StrCpy $ternAgents "claude"
      StrCpy $ternOcTheme "0"
    ${EndIf}
    ${If} $LANGUAGE == 1031
      !insertmacro MUI_HEADER_TEXT "Coding-Agenten" "Womit arbeitest du in Tern?"
      StrCpy $R1 "Tern startet Sessions mit:"
      StrCpy $R2 "Claude Code und OpenCode"
      StrCpy $R3 "OpenCode mit dem Tern-Theme starten"
      StrCpy $R4 "Aus: OpenCode behält dein eigenes Theme. An: OpenCode-Sessions in Tern übernehmen die Farben deines Tern-Themes; deine OpenCode-Konfiguration wird dabei nicht verändert."
      StrCpy $R5 "Beides kannst du später in Tern unter Einstellungen → Agenten ändern."
    ${Else}
      !insertmacro MUI_HEADER_TEXT "Coding agents" "What do you work with in Tern?"
      StrCpy $R1 "Tern starts sessions with:"
      StrCpy $R2 "Claude Code and OpenCode"
      StrCpy $R3 "Start OpenCode with the Tern theme"
      StrCpy $R4 "Off: OpenCode keeps your own theme. On: OpenCode sessions in Tern take the colors of your Tern theme; your OpenCode configuration is not changed."
      StrCpy $R5 "You can change both later in Tern under Settings → Agents."
    ${EndIf}
    nsDialogs::Create 1018
    Pop $R0
    ${NSD_CreateLabel} 0 0 100% 12u $R1
    Pop $R0
    ${NSD_CreateRadioButton} 10u 16u 90% 12u "Claude Code"
    Pop $ternRadioClaude
    ${NSD_CreateRadioButton} 10u 30u 90% 12u "OpenCode"
    Pop $ternRadioOc
    ${NSD_CreateRadioButton} 10u 44u 90% 12u $R2
    Pop $ternRadioBoth
    ${NSD_CreateCheckbox} 0 68u 100% 12u $R3
    Pop $ternOcCheck
    ${NSD_CreateLabel} 12u 82u 88% 30u $R4
    Pop $R0
    ${NSD_CreateLabel} 0 124u 100% 12u $R5
    Pop $R0
    ${If} $ternAgents == "opencode"
      ${NSD_Check} $ternRadioOc
    ${ElseIf} $ternAgents == "both"
      ${NSD_Check} $ternRadioBoth
    ${Else}
      ${NSD_Check} $ternRadioClaude
    ${EndIf}
    ${If} $ternOcTheme == "1"
      ${NSD_Check} $ternOcCheck
    ${EndIf}
    ${NSD_OnClick} $ternRadioClaude ternAgentsClick
    ${NSD_OnClick} $ternRadioOc ternAgentsClick
    ${NSD_OnClick} $ternRadioBoth ternAgentsClick
    Call ternAgentsSync
    nsDialogs::Show
  FunctionEnd

  Function ternAgentsClick
    Pop $R9 ; the clicked control
    Call ternAgentsSync
  FunctionEnd

  ; the theme choice only matters when OpenCode is one of the agents
  Function ternAgentsSync
    ${NSD_GetState} $ternRadioClaude $R9
    ${If} $R9 == ${BST_CHECKED}
      EnableWindow $ternOcCheck 0
    ${Else}
      EnableWindow $ternOcCheck 1
    ${EndIf}
  FunctionEnd

  Function ternAgentsLeave
    ${NSD_GetState} $ternRadioOc $R9
    ${NSD_GetState} $ternRadioBoth $R8
    ${If} $R9 == ${BST_CHECKED}
      StrCpy $ternAgents "opencode"
    ${ElseIf} $R8 == ${BST_CHECKED}
      StrCpy $ternAgents "both"
    ${Else}
      StrCpy $ternAgents "claude"
    ${EndIf}
    ${NSD_GetState} $ternOcCheck $R9
    ${If} $R9 == ${BST_CHECKED}
      StrCpy $ternOcTheme "1"
    ${Else}
      StrCpy $ternOcTheme "0"
    ${EndIf}
  FunctionEnd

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
  ; The choices from the agents page; Tern applies them on its next start, also over existing
  ; settings, and deletes the file (main.js). Updates and silent installs show no page and write nothing.
  ${If} $ternAgents != ""
    CreateDirectory "$APPDATA\Tern"
    WriteINIStr "$APPDATA\Tern\installer-setup.ini" "Tern" "agents" "$ternAgents"
    WriteINIStr "$APPDATA\Tern\installer-setup.ini" "Tern" "opencodeTernTheme" "$ternOcTheme"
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
      Delete "$APPDATA\Tern\installer-setup.ini"
      Goto ternUninstallDone
    ternWipeAll:
      RMDir /r "$APPDATA\Tern"
    ternUninstallDone:
  ${EndIf}
!macroend
