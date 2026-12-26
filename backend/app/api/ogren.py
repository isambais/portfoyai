"""Öğren · günün kartı (UC-34): kısa eğitim kartları, finans sözlüğü ve kalıcı ilerleme (lesson_progress tablosu).

Kart içerikleri config/ogren.json'da (kod değiştirmeden güncellenir). Her kart uygulamada ilgili ekrana bağlanır.
Günün kartı: yılın gününe göre sıradaki kart; o kartı tamamladıysan sıradaki tamamlanmamış kart.
"""
import json
from datetime import date
from functools import lru_cache
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.core.veritabani import oturum_al
from app.emir.hesap import bugun
from app.modeller import Kullanici

router = APIRouter(prefix='/api/v1/ogren', tags=['ogren'])
DOSYA = Path(__file__).resolve().parents[3] / 'config' / 'ogren.json'


class Uygulamada(BaseModel):
    ad: str
    yol: str
    not_: str


class Kart(BaseModel):
    id: str
    baslik: str
    dk: int
    metin: str
    ornek: str
    uygulamada: Uygulamada
    tamamlandi: bool = False


class Terim(BaseModel):
    terim: str
    anlam: str


class Ogren(BaseModel):
    gunun_karti: str
    kartlar: list[Kart]
    sozluk: list[Terim]
    tamamlanan: int


@lru_cache(maxsize=1)
def _icerik() -> dict:
    return json.loads(DOSYA.read_text(encoding='utf-8'))


def gunun_karti(ids: list[str], biten: set[str], gun: date) -> str:
    i = gun.timetuple().tm_yday % len(ids)
    for k in range(len(ids)):                              # bugünkü tamamlandıysa sıradaki tamamlanmamış
        aday = ids[(i + k) % len(ids)]
        if aday not in biten:
            return aday
    return ids[i]


@router.get('', response_model=Ogren, summary='Eğitim kartları, sözlük, ilerleme ve günün kartı')
async def ogren(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    ic = _icerik()
    biten = set((await db.execute(text('SELECT lesson_code FROM lesson_progress WHERE user_id = :u'), {'u': k.id})).scalars())
    kartlar = [Kart(**x, tamamlandi=x['id'] in biten) for x in ic['kartlar']]
    ids = [x.id for x in kartlar]
    return Ogren(gunun_karti=gunun_karti(ids, biten, bugun()), kartlar=kartlar, sozluk=[Terim(**t) for t in ic['sozluk']],
                 tamamlanan=sum(x.tamamlandi for x in kartlar))


@router.post('/{kart_id}/tamamla', status_code=204, summary='Kartı tamamlandı say')
async def tamamla(kart_id: str, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    if kart_id not in {x['id'] for x in _icerik()['kartlar']}:
        raise HTTPException(404, 'Kart bulunamadı')
    await db.execute(text('INSERT INTO lesson_progress (user_id, lesson_code) VALUES (:u, :l) ON CONFLICT DO NOTHING'),
                     {'u': k.id, 'l': kart_id})
    await db.commit()


@router.delete('/{kart_id}/tamamla', status_code=204, summary='Tamamlandı işaretini kaldır')
async def geri_al(kart_id: str, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await db.execute(text('DELETE FROM lesson_progress WHERE user_id = :u AND lesson_code = :l'), {'u': k.id, 'l': kart_id})
    await db.commit()
