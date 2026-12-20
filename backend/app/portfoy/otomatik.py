"""Otomatik sanal para ekleme (FR-032): "her ayın X'inde Y TL".

Çalıştırma (backend/ klasöründe):  python -m app.portfoy.otomatik
Günlük güncellemede (python -m app.fiyat.guncelle) emirlerden ÖNCE kendiliğinden çalışır: o gün eklenen
para, aynı gün gerçekleşecek alış emirleri için kullanılabilir. Tekrar çalıştırmak güvenlidir.

Kurallar
  · Ödeme günleri: planın kurulduğu günden (auto_topup_since) SONRAKİ her ayın X'i (X = 1–28; her ayda var).
  · Kaçırılan günler (ör. bilgisayar kapalıydı) sonraki çalıştırmada tamamlanır; her ödeme günü EN FAZLA bir kez.
  · Kayıt, ödeme gününün tarihiyle yazılır: günlük değer ve getiri hesabı parayı doğru güne koyar.
"""
import asyncio
from datetime import date, datetime, time

from sqlalchemy import select

from app.emir.hesap import ISTANBUL, bugun
from app.modeller import NakitHareketi, Portfoy


def odeme_gunleri(baslangic: date, gun: int, son: date) -> list[date]:
    """baslangic'tan SONRA, son dahil, her ayın `gun`'ü."""
    y, m = baslangic.year, baslangic.month
    if baslangic.day >= gun:                      # bu ayın ödeme günü geçti ya da bugün → sonraki ay
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    sonuc = []
    while (d := date(y, m, gun)) <= son:
        sonuc.append(d)
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return sonuc


def sonraki_odeme(baslangic: date, gun: int, bugun_: date) -> date:
    """Bugünden sonraki (bugün dahil değil) ilk ödeme günü."""
    return odeme_gunleri(max(baslangic, bugun_), gun, date(bugun_.year + 1, 12, 31))[0]


async def uygula(db, bugun_: date | None = None) -> int:
    """Vadesi gelmiş bütün otomatik eklemeleri yapar. Döner: eklenen kayıt sayısı."""
    bugun_ = bugun_ or bugun()
    plani = list(await db.scalars(select(Portfoy).where(
        Portfoy.deleted_at.is_(None), Portfoy.kind == 'virtual', Portfoy.auto_topup_amount.is_not(None),
        Portfoy.auto_topup_day.is_not(None), Portfoy.auto_topup_since.is_not(None)).with_for_update()))
    n = 0
    for p in plani:
        yapilan = {h.created_at.astimezone(ISTANBUL).date() for h in await db.scalars(
            select(NakitHareketi).where(NakitHareketi.portfolio_id == p.id, NakitHareketi.kind == 'auto_topup'))}
        for d in odeme_gunleri(p.auto_topup_since, p.auto_topup_day, bugun_):
            if d in yapilan:
                continue
            db.add(NakitHareketi(portfolio_id=p.id, kind='auto_topup', amount=p.auto_topup_amount,
                                 created_at=datetime.combine(d, time(9, 0), ISTANBUL)))
            p.cash += p.auto_topup_amount
            n += 1
            from app.bildirim.olustur import ekle, tl
            await ekle(db, p.id, 'system', 'Otomatik para eklendi', f'{tl(p.auto_topup_amount)} sanal bakiyene eklendi ({d:%d.%m.%Y}).', '/portfoy')
    await db.commit()
    return n


async def _ana():
    from app.core.veritabani import Oturum, motor
    try:
        async with Oturum() as db:
            n = await uygula(db)
    finally:
        await motor.dispose()
    print(f'Otomatik para ekleme · yapılan: {n}')


if __name__ == '__main__':
    asyncio.run(_ana())
