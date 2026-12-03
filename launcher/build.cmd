
@echo off
setlocal
cd /d "%~dp0"

set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"

"%CSC%" /nologo ^
 /target:winexe ^
 /platform:anycpu ^
 /optimize+ ^
 /reference:System.Windows.Forms.dll ^
 /reference:System.Drawing.dll ^
 /reference:System.Web.Extensions.dll ^
 /reference:System.IO.Compression.dll ^
 /reference:System.IO.Compression.FileSystem.dll ^
 /win32icon:MiniX.ico ^
 /resource:..\icons\feather128.png,MiniX.Logo ^
 /out:"Mini-X Launcher.exe" ^
 Program.cs Updater.cs

if errorlevel 1 exit /b 1

echo Build completed.
dir "Mini-X Launcher.exe"
