"""Makro veriler (TÜFE, TCMB fonlama maliyeti, TCMB USD/TRY) — yayın tarihiyle (FR-041 – 043, FR-106 · NFR-027).

depo.py         macro_series / macro_values okuma-yazma, "o gün ne biliniyordu?" sorgusu
gecmis_yukle.py data/clean/makro_uzun.parquet → veritabanı (bir kez)
guncelle.py     TCMB EVDS'ten yeni gözlemler (her akşam, fiyat güncellemesiyle birlikte)
"""
