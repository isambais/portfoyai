"""Gerçek hesaplarım (UC-15): SADECE TAKİP — kullanıcı banka hesaplarının bakiyesini elle yazar.

Para hareket etmez; banka adı, IBAN, şifre ya da kart bilgisi istenmez ve tutulmaz. Bir kullanıcı en çok 20 hesap ekler.
Her işlem güncel listeyi döner (ekran tek istekle yenilenir).
"""
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.core.veritabani import oturum_al
from app.modeller import Kullanici

router = APIRouter(prefix='/api/v1/gercek-hesaplar', tags=['gerçek hesaplar'])
EN_FAZLA = 20
Tur = Literal['vadesiz', 'vadeli', 'doviz', 'altin']


class Hesap(BaseModel):
    id: uuid.UUID
    ad: str
    tur: Tur
    bakiye: Decimal
    not_: str | None = None
    guncellendi: datetime


class HesapGirdisi(BaseModel):
    ad: str = Field(min_length=1, max_length=40)
    tur: Tur
    bakiye: Decimal = Field(ge=0, le=1_000_000_000, decimal_places=2)
    not_: str | None = Field(default=None, max_length=80)


class HesapDegisikligi(BaseModel):
    ad: str | None = Field(default=None, min_length=1, max_length=40)
    tur: Tur | None = None
    bakiye: Decimal | None = Field(default=None, ge=0, le=1_000_000_000, decimal_places=2)
    not_: str | None = Field(default=None, max_length=80)


async def _liste(db: AsyncSession, k: Kullanici) -> list[Hesap]:
    r = await db.execute(text(
        'SELECT id, name, kind, balance_try, note, updated_at FROM tracked_accounts WHERE user_id = :u ORDER BY created_at'), {'u': k.id})
    return [Hesap(id=x.id, ad=x.name, tur=x.kind, bakiye=x.balance_try, not_=x.note, guncellendi=x.updated_at) for x in r]


def _temiz(s: str | None) -> str | None:
    s = (s or '').strip()
    return s or None


@router.get('', response_model=list[Hesap], summary='Gerçek hesaplarım')
async def listele(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    return await _liste(db, k)


@router.post('', response_model=list[Hesap], status_code=status.HTTP_201_CREATED, summary='Hesap ekle')
async def ekle(g: HesapGirdisi, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    ad = g.ad.strip()
    if not ad:
        raise HTTPException(422, 'Hesabın adını yaz.')
    sayi = await db.scalar(text('SELECT count(*) FROM tracked_accounts WHERE user_id = :u'), {'u': k.id})
    if sayi >= EN_FAZLA:
        raise HTTPException(409, f'En fazla {EN_FAZLA} hesap ekleyebilirsin.')
    await db.execute(text('INSERT INTO tracked_accounts (user_id, name, kind, balance_try, note) VALUES (:u, :a, :t, :b, :n)'),
                     {'u': k.id, 'a': ad, 't': g.tur, 'b': g.bakiye, 'n': _temiz(g.not_)})
    await db.commit()
    return await _liste(db, k)


@router.patch('/{hesap_id}', response_model=list[Hesap], summary='Hesabı düzenle / bakiyeyi güncelle')
async def degistir(hesap_id: uuid.UUID, g: HesapDegisikligi, k: Kullanici = Depends(aktif_kullanici),
                   db: AsyncSession = Depends(oturum_al)):
    alanlar = g.model_dump(exclude_unset=True)
    if 'ad' in alanlar and not (g.ad or '').strip():
        raise HTTPException(422, 'Hesabın adını yaz.')
    r = await db.execute(text(
        'UPDATE tracked_accounts SET name = COALESCE(:a, name), kind = COALESCE(:t, kind), balance_try = COALESCE(:b, balance_try), '
        'note = CASE WHEN :not_var THEN :n ELSE note END, updated_at = now() WHERE id = :id AND user_id = :u'),
        {'a': g.ad.strip() if g.ad else None, 't': g.tur, 'b': g.bakiye, 'not_var': 'not_' in alanlar, 'n': _temiz(g.not_),
         'id': hesap_id, 'u': k.id})
    if r.rowcount == 0:
        raise HTTPException(404, 'Hesap bulunamadı')
    await db.commit()
    return await _liste(db, k)


@router.delete('/{hesap_id}', response_model=list[Hesap], summary='Hesabı sil')
async def sil(hesap_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    r = await db.execute(text('DELETE FROM tracked_accounts WHERE id = :id AND user_id = :u'), {'id': hesap_id, 'u': k.id})
    if r.rowcount == 0:
        raise HTTPException(404, 'Hesap bulunamadı')
    await db.commit()
    return await _liste(db, k)
