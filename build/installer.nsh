; Extra steps for the Simple 3D Viewer installer (electron-builder NSIS).
; The registry work itself lives in desktop/winreg.js; the installed app runs it in helper mode.

!macro customInstall
  ; list the app in "Open with" and Settings -> Default apps (defaults are chosen in the app on first start)
  ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --s3v-register'
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; remove the file associations and every other registry entry the app made
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --s3v-unregister'
    ; downloaded updates
    SetShellVarContext current
    RMDir /r "$LOCALAPPDATA\simple-3d-viewer-updater"
    SetShellVarContext all
  ${endIf}
!macroend
