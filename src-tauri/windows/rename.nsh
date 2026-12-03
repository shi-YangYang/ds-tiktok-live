; The old current-user NSIS installer keyed its app and shortcuts by display
; name, not bundle identifier. Keep its directory so private Python stays valid.
!define DS_OLD_NAME "大肥鱼的摸鱼工位"
!define DS_OLD_KEY "Software\whalewave\${DS_OLD_NAME}"
!define DS_OLD_ARP "Software\Microsoft\Windows\CurrentVersion\Uninstall\${DS_OLD_NAME}"
Var DsLegacyDir
!define MUI_CUSTOMFUNCTION_GUIINIT DsChooseExistingDefault

Function DsReadExisting
  StrCpy $DsLegacyDir ""
  ReadRegStr $0 HKCU "${DS_OLD_KEY}" ""
  StrCmp $0 "" done
  ReadRegStr $1 HKCU "${DS_OLD_ARP}" "InstallLocation"
  StrCmp $1 '$\"$0$\"' 0 done
  ReadRegStr $1 HKCU "${DS_OLD_ARP}" "MainBinaryName"
  StrCmp $1 "whalewave-live.exe" 0 done
  ReadRegStr $1 HKCU "${DS_OLD_ARP}" "Publisher"
  StrCmp $1 "whalewave" 0 done
  IfFileExists "$0\whalewave-live.exe" 0 done
  IfFileExists "$0\service\server.mjs" 0 done
  StrCpy $DsLegacyDir "$0"
  done:
FunctionEnd

Function DsChooseExistingDefault
  StrCmp $INSTDIR "$LOCALAPPDATA\ds-live" 0 done
  ; NSIS strips /D= from $CMDLINE. The actual command line still contains it.
  System::Call 'kernel32::GetCommandLineW() w.r0'
  ClearErrors
  ${GetOptions} "$0" "/D=" $1
  IfErrors 0 done
  ReadRegStr $0 HKCU "Software\whalewave\ds-live" ""
  StrCmp $0 "" 0 done
  Call DsReadExisting
  StrCmp $DsLegacyDir "" done
  StrCpy $INSTDIR "$DsLegacyDir"
  done:
  ClearErrors
FunctionEnd

!macro NSIS_HOOK_PREINSTALL
  ; .onGUIInit does not run in silent mode. Never override an explicit /D=
  ; or an interactive selection from the directory page.
  ${If} ${Silent}
  ${AndIf} $CmdLineInstallDir == ""
    Call DsChooseExistingDefault
    SetOutPath "$INSTDIR"
  ${EndIf}
  Call DsReadExisting
  ${If} $DsLegacyDir != ""
  ${AndIf} $INSTDIR == $DsLegacyDir
    !insertmacro CheckIfAppIsRunning "$INSTDIR\whalewave-live.exe" "ds-live"
  ${EndIf}
!macroend

; Some Shell links contain an ANSI-only LinkInfo path but retain the Unicode
; target in the item ID list. Only remove a link resolving to our exact exe.
!macro DsMatchesShortcut shortcut target
  !insertmacro IsShortcutTarget "${shortcut}" "${target}"
  Pop $5
  ${If} $5 == 0
  ${AndIf} ${FileExists} "${shortcut}"
    !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
    ${If} $0 P<> 0
      ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
      ${If} $1 P<> 0
        ${IPersistFile::Load} $1 '("${shortcut}", ${STGM_READ}).r4'
        ${If} $4 == 0
          StrCpy $2 0
          ${IShellLink::GetIDList} $0 '(.r2).r4'
          ${If} $2 P<> 0
            System::Call 'shell32::SHGetPathFromIDListW(p r2,w .r3)i.r4'
            ${If} $4 != 0
            ${AndIf} $3 == "${target}"
              StrCpy $5 1
            ${EndIf}
            System::Call 'ole32::CoTaskMemFree(p r2)'
          ${EndIf}
        ${EndIf}
        ${IUnknown::Release} $1 ""
      ${EndIf}
      ${IUnknown::Release} $0 ""
    ${EndIf}
  ${EndIf}
  Push $5
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${If} $DsLegacyDir != ""
  ${AndIf} $INSTDIR == $DsLegacyDir
    !insertmacro DsMatchesShortcut "$SMPROGRAMS\${DS_OLD_NAME}.lnk" "$INSTDIR\whalewave-live.exe"
    Pop $0
    ${If} $0 == 1
      Delete "$SMPROGRAMS\${DS_OLD_NAME}.lnk"
    ${EndIf}
    !insertmacro DsMatchesShortcut "$DESKTOP\${DS_OLD_NAME}.lnk" "$INSTDIR\whalewave-live.exe"
    Pop $0
    ${If} $0 == 1
      Delete "$DESKTOP\${DS_OLD_NAME}.lnk"
      Call CreateOrUpdateDesktopShortcut
    ${EndIf}
    Delete "$INSTDIR\whalewave-live.exe"
    DeleteRegKey HKCU "${DS_OLD_ARP}"
    DeleteRegKey HKCU "${DS_OLD_KEY}"
  ${EndIf}
!macroend
