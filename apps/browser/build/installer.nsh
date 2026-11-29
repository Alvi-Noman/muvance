; Registers Muvance Browser with Windows as a web browser, so it appears in
; Settings > Apps > Default apps and can be chosen for http/https links and .html files.
; SHCTX is HKCU for a per-user install and HKLM for an all-users install.

!define MUVANCE_CLIENT "Software\Clients\StartMenuInternet\MuvanceBrowser"
!define MUVANCE_URL_PROGID "MuvanceBrowserURL"
!define MUVANCE_HTML_PROGID "MuvanceBrowserHTML"

!macro customInstall
  StrCpy $0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}"

  ; ProgIDs Windows launches for links and files.
  WriteRegStr SHCTX "Software\Classes\${MUVANCE_URL_PROGID}" "" "Muvance Browser URL"
  WriteRegStr SHCTX "Software\Classes\${MUVANCE_URL_PROGID}" "URL Protocol" ""
  WriteRegStr SHCTX "Software\Classes\${MUVANCE_URL_PROGID}\DefaultIcon" "" "$0,0"
  WriteRegStr SHCTX "Software\Classes\${MUVANCE_URL_PROGID}\shell\open\command" "" '"$0" "%1"'
  WriteRegStr SHCTX "Software\Classes\${MUVANCE_URL_PROGID}\Application" "ApplicationName" "Muvance Browser"
  WriteRegStr SHCTX "Software\Classes\${MUVANCE_URL_PROGID}\Application" "ApplicationIcon" "$0,0"
  WriteRegStr SHCTX "Software\Classes\${MUVANCE_URL_PROGID}\Application" "AppUserModelId" "com.muvance.browser"

  WriteRegStr SHCTX "Software\Classes\${MUVANCE_HTML_PROGID}" "" "Muvance Browser HTML Document"
  WriteRegStr SHCTX "Software\Classes\${MUVANCE_HTML_PROGID}\DefaultIcon" "" "$0,0"
  WriteRegStr SHCTX "Software\Classes\${MUVANCE_HTML_PROGID}\shell\open\command" "" '"$0" "%1"'
  WriteRegStr SHCTX "Software\Classes\${MUVANCE_HTML_PROGID}\Application" "ApplicationName" "Muvance Browser"
  WriteRegStr SHCTX "Software\Classes\${MUVANCE_HTML_PROGID}\Application" "AppUserModelId" "com.muvance.browser"

  ; Browser registration and its capabilities.
  WriteRegStr SHCTX "${MUVANCE_CLIENT}" "" "Muvance Browser"
  WriteRegStr SHCTX "${MUVANCE_CLIENT}\DefaultIcon" "" "$0,0"
  WriteRegStr SHCTX "${MUVANCE_CLIENT}\shell\open\command" "" '"$0"'
  WriteRegStr SHCTX "${MUVANCE_CLIENT}\Capabilities" "ApplicationName" "Muvance Browser"
  WriteRegStr SHCTX "${MUVANCE_CLIENT}\Capabilities" "ApplicationIcon" "$0,0"
  WriteRegStr SHCTX "${MUVANCE_CLIENT}\Capabilities" "ApplicationDescription" "Fast, private browsing with Chrome extensions."
  WriteRegStr SHCTX "${MUVANCE_CLIENT}\Capabilities\StartMenu" "StartMenuInternet" "MuvanceBrowser"
  WriteRegStr SHCTX "${MUVANCE_CLIENT}\Capabilities\URLAssociations" "http" "${MUVANCE_URL_PROGID}"
  WriteRegStr SHCTX "${MUVANCE_CLIENT}\Capabilities\URLAssociations" "https" "${MUVANCE_URL_PROGID}"
  WriteRegStr SHCTX "${MUVANCE_CLIENT}\Capabilities\FileAssociations" ".htm" "${MUVANCE_HTML_PROGID}"
  WriteRegStr SHCTX "${MUVANCE_CLIENT}\Capabilities\FileAssociations" ".html" "${MUVANCE_HTML_PROGID}"
  WriteRegStr SHCTX "${MUVANCE_CLIENT}\Capabilities\FileAssociations" ".shtml" "${MUVANCE_HTML_PROGID}"
  WriteRegStr SHCTX "${MUVANCE_CLIENT}\Capabilities\FileAssociations" ".xhtml" "${MUVANCE_HTML_PROGID}"
  WriteRegStr SHCTX "${MUVANCE_CLIENT}\Capabilities\FileAssociations" ".pdf" "${MUVANCE_HTML_PROGID}"
  WriteRegStr SHCTX "Software\RegisteredApplications" "Muvance Browser" "${MUVANCE_CLIENT}\Capabilities"

  ; Tell Explorer the associations changed.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  DeleteRegValue SHCTX "Software\RegisteredApplications" "Muvance Browser"
  DeleteRegKey SHCTX "${MUVANCE_CLIENT}"
  DeleteRegKey SHCTX "Software\Classes\${MUVANCE_URL_PROGID}"
  DeleteRegKey SHCTX "Software\Classes\${MUVANCE_HTML_PROGID}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
