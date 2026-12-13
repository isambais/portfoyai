"""Varlık evreni: portföy oluştururken seçilebilecek varlıklar (FR-028)."""
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.veritabani import oturum_al
from app.modeller import Varlik

router = APIRouter(prefix='/api/v1/varliklar', tags=['varlık'])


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
