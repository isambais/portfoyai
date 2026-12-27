# PortföyAI · tek komutla her şey:  .\scripts\hepsi.ps1   (proje kökünde)
# 1) Docker: veritabanı + API + zamanlayıcı (imaj gerekirse yeniden derlenir, şema göçleri API açılırken uygulanır)
# 2) testler (bu bilgisayarda, test veritabanıyla)  3) günlük zinciri ŞİMDİ bir kez çalıştır  4) durum
# Not: Zamanlayıcı her gün 19:15'te zinciri kendisi çalıştırır; 3. adım yalnız beklemek istemediğin için.
#      API artık Docker'da (:8000). Elle açtığın bir uvicorn penceresi varsa önce kapat (port çakışır).
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$env:PYTHONIOENCODING = 'utf-8'
$kok = Split-Path -Parent $PSScriptRoot
Set-Location $kok
Write-Host "`n== 1/4 Docker: db + api + zamanlayici ==" -ForegroundColor Cyan
cmd /c "docker compose up -d --build 2>&1" | Where-Object { $_ -match 'Started|Running|Healthy|Built|Error|error' }
Write-Host "`n== 2/4 Testler ==" -ForegroundColor Cyan
Set-Location "$kok\backend"
cmd /c "python -m pip install -q -r requirements.txt 2>&1" | Where-Object { $_ -notmatch '^\s*$|notice' }
cmd /c "python -u -m pytest -q 2>&1" | Select-Object -Last 3
Set-Location $kok
Write-Host "`n== 3/4 Günlük zincir (Docker içinde) ==" -ForegroundColor Cyan
cmd /c "docker compose exec -T zamanlayici python -u -m app.fiyat.guncelle 2>&1" | Where-Object { $_ -notmatch 'possibly delisted|Failed download|crumb|^\s*$|^\[' }
Write-Host "`n== 4/4 Durum ==" -ForegroundColor Cyan
cmd /c "docker compose ps --format ""table {{.Name}}\t{{.Status}}"" 2>&1"
try { $r = Invoke-WebRequest -Uri http://localhost:8000/health -TimeoutSec 5 -UseBasicParsing; Write-Host ("API: " + [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())) }
catch { Write-Host "API'ye ulaşılamadı: docker compose logs api" -ForegroundColor Red }
Write-Host "`nBitti. Bu pencerenin tamamını kopyalayıp Claude'a gönder." -ForegroundColor Green
