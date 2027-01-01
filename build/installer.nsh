# electron-builder adds this to the uninstaller. The folder holds copies of the installer.
# An update runs the uninstaller too, and needs those copies to download only what changed.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    RMDir /r "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater"
  ${endIf}
!macroend
