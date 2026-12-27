"""Varlık evreni: portföy oluştururken seçilebilecek varlıklar (FR-028).

Şirket logoları: config/logolar/ klasörüne hisse koduyla adlandırılmış dosyalar konur (THYAO.png …).
Uygulama listeyi /logolar'dan alır; logosu olan hissede logo, olmayanda kodlu rozet gösterir.
Logolar şirketlerin markasıdır; klasöre kullanıcı kendi kaynağından koyar, depoda logo bulunmaz.

Kategori fotoğrafları: config/kategoriler/ klasörüne kategori koduyla adlandırılmış dosyalar konur (bankalar.jpg …).
Piyasa sekmesindeki kategori kartları ve kategori sayfası fotoğrafı buradan alır; olmayan kategoride ikon görünür.
"""
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.veritabani import oturum_al
from app.modeller import Varlik

router = APIRouter(prefix='/api/v1/varliklar', tags=['varlık'])
LOGO_DIZINI = Path(__file__).resolve().parents[3] / 'config' / 'logolar'
LOGO_UZANTI = {'.png', '.jpg', '.jpeg', '.webp'}


KATEGORI_DIZINI = Path(__file__).resolve().parents[3] / 'config' / 'kategoriler'


def _dosyalar(dizin: Path) -> dict[str, Path]:
    if not dizin.is_dir():
        return {}
    return {f.stem.lower(): f for f in dizin.iterdir() if f.is_file() and f.suffix.lower() in LOGO_UZANTI}


def _logolar() -> dict[str, Path]:
    if not LOGO_DIZINI.is_dir():
        return {}
    return {f.stem.upper(): f for f in LOGO_DIZINI.iterdir() if f.is_file() and f.suffix.lower() in LOGO_UZANTI}


@router.get('/logolar', response_model=list[str], summary='Logosu eklenmiş varlıkların kodları')
async def logolar():
    return sorted(_logolar())


@router.get('/logolar/{sembol}', summary='Varlığın logo dosyası', response_class=FileResponse)
async def logo(sembol: str):
    f = _logolar().get(sembol.upper())
    if not f:
        raise HTTPException(404, 'Logo yok.')
    return FileResponse(f, headers={'Cache-Control': 'public, max-age=86400'})


class VarlikYaniti(BaseModel):
    sembol: str
    ad: str
    tur: str
    sektor: str | None
    para_birimi: str


@router.get('', response_model=list[VarlikYaniti], summary='Yatırım yapılabilir varlıklar')
async def varliklar(db: AsyncSession = Depends(oturum_al)):
    sonuc = await db.scalars(select(Varlik).where(Varlik.tradable).order_by(Varlik.asset_type, Varlik.symbol))
    return [VarlikYaniti(sembol=v.symbol, ad=v.name, tur=v.asset_type, sektor=v.sector,
                         para_birimi=v.quote_currency) for v in sonuc]


class KategoriFotosu(BaseModel):
    kod: str
    surum: int          # dosyanın değişme zamanı: fotoğraf değişince adres değişsin, telefon eskisini göstermesin


@router.get('/kategori-fotolari', response_model=list[KategoriFotosu], summary='Fotoğrafı eklenmiş piyasa kategorileri')
async def kategori_fotolari():
    return [KategoriFotosu(kod=k, surum=int(f.stat().st_mtime)) for k, f in sorted(_dosyalar(KATEGORI_DIZINI).items())]


@router.get('/kategori-fotolari/{kod}', summary='Kategorinin fotoğrafı', response_class=FileResponse)
async def kategori_fotosu(kod: str):
    f = _dosyalar(KATEGORI_DIZINI).get(kod.lower())
    if not f:
        raise HTTPException(404, 'Fotoğraf yok.')
    return FileResponse(f, headers={'Cache-Control': 'public, max-age=86400'})
