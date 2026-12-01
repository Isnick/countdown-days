/**
 * build/installer.nsh —— 安装器自定义逻辑：覆盖安装 + 清掉旧文件
 * ------------------------------------------------------------------
 * electron-builder 默认在升级时也会先跑一遍旧版卸载器，但这一步再收紧三处：
 *   1. 装之前先查本机有没有旧版本（注册表 DisplayVersion，查不到再看安装目录），
 *      有就明确告诉用户「要覆盖安装」，而不是让安装器自己闷头删；
 *   2. 由主模板的 CHECK_APP_RUNNING 先结束正在跑的旧版本 —— 否则 exe / dll 被占用，
 *      文件既删不掉也写不进去，最后只会得到一句 "Can't rename"；
 *   3. 直接把安装目录整个清空再解包，避免旧版本残留的 dll / resources 混进新版本。
 *
 * 只清程序目录，不动用户数据：设置和 API Key 在 %APPDATA%\countdown-days，
 * 覆盖安装后原样保留。要连用户数据一起清，只能先卸载再手动删那个目录。
 */

!include "LogicLib.nsh"

# 卸载器那一次编译用不到这些（customInit 只在安装器里插入），
# 声明了会被 NSIS 6001「变量未使用」警告 —— 而 electron-builder 把警告当错误
!ifndef BUILD_UNINSTALLER
Var /GLOBAL oldAppVersion

!macro customInit
  StrCpy $oldAppVersion ""

  # 默认按当前用户安装；也兼容以前装成「所有用户」的情况
  ReadRegStr $R0 HKCU "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
  ${if} $R0 == ""
    ReadRegStr $R0 HKLM "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
  ${endif}
  ${if} $R0 != ""
    StrCpy $oldAppVersion "$R0"
  ${elseif} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    # 注册表被手动清过，但程序文件还在原目录
    StrCpy $oldAppVersion "unknown"
  ${endif}

  ${if} $oldAppVersion != ""
    ${ifNot} ${Silent}
      ${if} $oldAppVersion == "unknown"
        MessageBox MB_OK|MB_ICONINFORMATION "检测到安装目录里还有旧版本的程序文件：$\r$\n$INSTDIR$\r$\n$\r$\n安装前会先清空这个目录，再写入新版本。$\r$\n个人设置与 API Key 保存在用户目录，不受影响。"
      ${else}
        MessageBox MB_OK|MB_ICONINFORMATION "检测到本机已安装 v$oldAppVersion，将覆盖安装。$\r$\n$\r$\n安装前会关闭正在运行的旧版本并清空安装目录，避免旧文件混进新版本。$\r$\n个人设置与 API Key 保存在用户目录，不受影响。"
      ${endif}
    ${endif}
  ${endif}
!macroend

!endif # BUILD_UNINSTALLER

!macro customRemoveFiles
  SetOutPath $TEMP
  DetailPrint "清理旧版本文件：$INSTDIR"
  # 整个目录一起删：旧版本多出来的 dll、resources、asar 都不会留下
  RMDir /r "$INSTDIR"

  # 主程序还在，说明有东西占着文件（另开的实例 / 杀软 / 资源管理器预览）。
  # 这时继续装只会写一半、报一句看不懂的写入失败，不如在这里说清楚并停下。
  ${if} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    DetailPrint "旧版本文件仍被占用，停止安装"
    ${ifNot} ${Silent}
      MessageBox MB_OK|MB_ICONEXCLAMATION "旧版本的程序文件还被占用，删不掉：$\r$\n$INSTDIR$\r$\n$\r$\n请先退出「倒数日」（托盘图标右键 → 退出），必要时把杀软的实时防护暂停一下，再重新运行安装包。"
    ${endif}
    SetErrorLevel 3
    Quit
  ${endif}
!macroend
