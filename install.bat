@echo off
REM Instaluje panel do Premiere na Windowsie. Odpowiednik install.sh z macOS.
REM Domyslnie link symboliczny (edytujesz - widac od razu). Gdy system go
REM nie pozwoli zrobic, robi kopie. Kliknij prawym > "Uruchom jako administrator",
REM zeby dostac link zamiast kopii.
setlocal EnableExtensions

set "SRC=%~dp0"
if "%SRC:~-1%"=="\" set "SRC=%SRC:~0,-1%"
set "EXT=%APPDATA%\Adobe\CEP\extensions"
set "DST=%EXT%\pl.mateusz.prtoolkit"

echo Zrodlo:   %SRC%
echo Cel:      %DST%
echo.

REM Panel jest niepodpisany - bez tego Premiere go nie wczyta.
for %%v in (9 10 11 12) do (
  reg add "HKCU\Software\Adobe\CSXS.%%v" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul 2>&1
)
echo Tryb debug wlaczony dla CSXS 9-12.

if not exist "%EXT%" mkdir "%EXT%" >nul 2>&1

if exist "%DST%" (
  rd "%DST%" >nul 2>&1
  if exist "%DST%" rmdir /s /q "%DST%" >nul 2>&1
)

mklink /D "%DST%" "%SRC%" >nul 2>&1
if exist "%DST%" goto :ok

echo Bez uprawnien do linku - kopiuje pliki.
robocopy "%SRC%" "%DST%" /E /XD .git test tools /XF install.sh install.bat >nul
if not exist "%DST%" echo BLAD: nie udalo sie zainstalowac panelu.

:ok

echo.
echo Gotowe. Zamknij Premiere calkowicie i odpal ponownie,
echo potem: Okno ^> Rozszerzenia ^> PR Toolkit
echo.
pause
