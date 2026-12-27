# Yerel Docker veritabanını (hesaplar, portföyler, fiyat geçmişi) Neon'a taşır.
# Önce: proje kökündeki .env dosyasına bir satır ekle →  NEON_DATABASE_URL=postgresql://...neon.tech/portfoyai?sslmode=require
# Çalıştır (proje kökünde, docker compose açıkken):  powershell -ExecutionPolicy Bypass -File scripts\neon_tasi.ps1
$ErrorActionPreference = 'Stop'
$kok = Split-Path -Parent $PSScriptRoot
$env_satirlari = Get-Content (Join-Path $kok '.env') -Encoding UTF8
function Deger($ad, $varsayilan) {
  $s = $env_satirlari | Where-Object { $_ -match "^$ad=" } | Select-Object -First 1
  if ($s) { return $s.Substring($ad.Length + 1).Trim().Trim('"') } else { return $varsayilan }
}
$hedef = Deger 'NEON_DATABASE_URL' $null
if (-not $hedef) { throw '.env dosyasinda NEON_DATABASE_URL satiri yok.' }
$kul = Deger 'POSTGRES_USER' 'portfoyai'
$db = Deger 'POSTGRES_DB' 'portfoyai'
$dosya = Join-Path $kok 'portfoyai.dump'

Write-Host '1/2  Yerel veritabaninin yedegi aliniyor...'
docker exec portfoyai-db pg_dump -U $kul -d $db -Fc --no-owner -f /tmp/portfoyai.dump
docker cp portfoyai-db:/tmp/portfoyai.dump $dosya

Write-Host '2/2  Neon a yukleniyor (birkac dakika surebilir)...'
$env:HEDEF = $hedef
docker run --rm -e HEDEF -v "${kok}:/d" postgres:16 sh -c 'pg_restore --no-owner --no-privileges --clean --if-exists -d "$HEDEF" /d/portfoyai.dump'
Remove-Item Env:HEDEF
Write-Host 'Tamam. portfoyai.dump yedegi proje kokunde duruyor (git e girmez).'
