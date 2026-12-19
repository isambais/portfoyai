"""Fiyat verisi: geçmişin veritabanına yüklenmesi ve günlük güncelleme (FR-035, FR-091 – 094, FR-103 – 105).

donustur.py     veri hattının (defter 02) kuralları — saf pandas, ağ ve veritabanı yok
depo.py         prices_daily / fetch_runs / data_quality_issues okuma-yazma
gecmis_yukle.py data/clean → prices_daily (bir kez)
guncelle.py     Yahoo'dan yeni günler → aynı kurallar → prices_daily (her akşam)
"""
