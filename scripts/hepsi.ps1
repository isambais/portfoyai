# PortföyAI · tek komutla her şey:  .\scripts\hepsi.ps1   (proje kökünde)
# 1) veritabanı  2) şema göçleri  3) testler  4) makro + fiyat + emirler + günlük değerler
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$env:PYTHONIOENCODING = 'utf-8'
$kok = Split-Path -Parent $PSScriptRoot
Set-Location $kok
Write-Host "`n== 1/4 Veritabanı ==" -ForegroundColor Cyan
docker compose up -d | Out-Null
Start-Sleep -Seconds 3
Set-Location "$kok\backend"
cmd /c "python -m pip install -q -r requirements.txt 2>&1" | Where-Object { $_ -notmatch '^\s*$|notice' }
Write-Host "`n== 2/4 Şema göçleri ==" -ForegroundColor Cyan
cmd /c "python -m app.sema_guncelle 2>&1"
Write-Host "`n== 3/4 Testler ==" -ForegroundColor Cyan
cmd /c "python -u -m pytest -q 2>&1" | Select-Object -Last 3
Write-Host "`n== 4/4 Günlük güncelleme (makro, fiyat, öneriler, emirler, portföy değerleri) ==" -ForegroundColor Cyan
cmd /c "python -u -m app.fiyat.guncelle 2>&1" | Where-Object { $_ -notmatch 'possibly delisted|Failed download|crumb|^\s*$|^\[' }
Set-Location $kok
Write-Host "`nBitti. Bu pencerenin tamamını kopyalayıp Claude'a gönder." -ForegroundColor Green
