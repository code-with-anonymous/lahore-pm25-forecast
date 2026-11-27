# Rebuild and redeploy the static archive site to Vercel (https://lahore-pm25-forecast.vercel.app).
# Run from the repository root:  powershell -ExecutionPolicy Bypass -File web\deploy-archive.ps1
# Requires: python run.py webdata already run (hourly test-period files exist locally) and `npx vercel login` done once.
$ErrorActionPreference = "Stop"
.\.venv\Scripts\python.exe run.py webdata
Push-Location web
npm run build:archive
if (Test-Path deploy\lahore-pm25-forecast) { Get-ChildItem deploy\lahore-pm25-forecast -Exclude .vercel | Remove-Item -Recurse -Force }
New-Item -ItemType Directory -Force deploy\lahore-pm25-forecast | Out-Null
Copy-Item -Recurse dist\* deploy\lahore-pm25-forecast\
Push-Location deploy\lahore-pm25-forecast
npx --yes vercel@latest deploy --prod --yes
Pop-Location
Pop-Location
