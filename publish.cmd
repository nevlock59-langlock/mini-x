@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0"
where git >nul 2>&1 || goto :fail
where gh >nul 2>&1 || goto :fail
where python >nul 2>&1 || goto :fail
for /f "delims=" %%B in ('git branch --show-current') do set "BRANCH=%%B"
if not "%BRANCH%"=="main" goto :fail
git diff --quiet || goto :dirty
git diff --cached --quiet || goto :dirty
git fetch origin main || goto :fail
for /f %%H in ('git rev-parse HEAD') do set "COMMIT=%%H"
for /f %%H in ('git rev-parse origin/main') do set "REMOTE=%%H"
if not defined COMMIT goto :fail
if not "%COMMIT%"=="%REMOTE%" goto :fail
for /f "delims=" %%V in ('python -c "import json,re; v=json.load(open('manifest.json',encoding='utf-8-sig'))['version']; assert re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+',v); print(v)"') do set "VERSION=%%V"
if not defined VERSION goto :fail
set "TAG=v%VERSION%"
set "ZIP=dist\mini-x-%TAG%.zip"
git ls-remote --exit-code --tags origin "refs/tags/%TAG%" >nul 2>&1
if not errorlevel 1 goto :exists
if errorlevel 3 goto :fail
if not errorlevel 2 goto :fail
gh auth status || goto :fail
if not exist dist mkdir dist
call launcher\build.cmd || goto :fail
if not exist launcher\mini-x-launcher.exe goto :fail
copy /Y launcher\mini-x-launcher.exe dist\mini-x-launcher.exe >nul || goto :fail
git archive --format=zip --output="%ZIP%" HEAD manifest.json bookmarks.js bookmark-resume.html bookmark-resume.js agent.js background.js budget.js context.js llm.js overlay.js retrieval.js openrouter.js provider-settings.css provider-settings.html provider-settings.js icons lib licenses THIRD_PARTY_NOTICES.md || goto :fail
python -c "import zipfile,json,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; m=json.loads(z.read('manifest.json')); assert m['version']==sys.argv[2]; assert 'identity' in m['permissions']; assert 'https://openrouter.ai/*' in m['host_permissions']; assert all(p in z.namelist() for p in ['background.js','bookmarks.js','bookmark-resume.html','bookmark-resume.js','openrouter.js','provider-settings.html','provider-settings.js','provider-settings.css','lib/katex/katex.min.css']); print('ZIP validation OK')" "%ZIP%" "%VERSION%" || goto :fail
certutil -hashfile "%ZIP%" SHA256 || goto :fail
echo.
echo Ready to publish %TAG% from %COMMIT%.
choice /C YN /N /M "Create public GitHub release? [Y/N] "
if errorlevel 2 exit /b 0
if not errorlevel 1 goto :fail
gh release create "%TAG%" "%ZIP%" "dist\mini-x-launcher.exe" --repo nevlock59-langlock/mini-x --target "%COMMIT%" --title "Mini-X %TAG%" --generate-notes --latest || goto :fail
echo Release published.
exit /b 0
:dirty
echo Commit tracked changes before publishing.
exit /b 1
:exists
echo Tag already exists. Refusing to overwrite.
exit /b 1
:fail
echo Publish stopped. Review the output above.
exit /b 1
