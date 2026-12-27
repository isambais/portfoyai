"""Portföyler arası para aktarma, hediye hisse/altın ve piyasa takvimi (v1.16).

- Aktarma: nakit bir sanal portföyden diğerine geçer (bankalardaki virman). İki portföyde de cash_movements'a
  transfer_out / transfer_in yazılır; getiri hesabında eklenen / çekilen para sayılır, kazanç sayılmaz.
- Hediye: elindeki bir varlığın bir kısmı, e-postasıyla bulunan başka bir kullanıcının ilk sanal portföyüne geçer.
  Alıcıya o günkü son kapanış fiyatıyla eklenir (maliyeti o fiyattır). İki tarafta da değer akışı sayılır.
- Takvim: önümüzdeki günlerin önemli tarihleri — TCMB faiz kararları, TÜFE açıklaması, elindeki hisselerin
  tahmini temettü günü, kendi talimatların, otomatik para ekleme ve bekleyen emirlerin gerçekleşme günü.
"""
import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.api.portfoyler import _sahip_olunan
from app.bildirim.olustur import kullaniciya, tl
from app.core.guvenlik import eposta_normal, ozet
from app.core.veritabani import oturum_al
from app.emir import hesap
from app.modeller import Kullanici, Pozisyon

router = APIRouter(tags=['ek-islemler'])
PF = '/api/v1/portfoyler/{portfoy_id}'

# TCMB Para Politikası Kurulu faiz kararı günleri (tcmb.gov.tr › Duyurular › Takvim; 2027 takvimi 18.12.2026'da
# yayımlandı). Ekim 2027 toplantısının günü kaynağımızda yok; bulununca eklenmeli.
PPK = [date(2027, 1, 21), date(2027, 3, 18), date(2027, 4, 22), date(2027, 6, 10), date(2027, 7, 22),
       date(2027, 9, 16), date(2027, 12, 16)]
AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']


async def _sanal(db, portfoy_id, k):
    p = await _sahip_olunan(db, portfoy_id, k)
    if p.kind != 'virtual':
        raise HTTPException(422, 'Yalnız sanal portföyde kullanılır')
    return p


# ── Portföyler arası para aktar ──
class AktarIstek(BaseModel):
    hedef: uuid.UUID
    tutar: Decimal = Field(gt=0, le=1_000_000)


class AktarYaniti(BaseModel):
    kaynak_nakit: Decimal
    hedef_nakit: Decimal


@router.post(PF + '/aktar', response_model=AktarYaniti, summary='Nakdi başka bir portföyüne aktar')
async def aktar(portfoy_id: uuid.UUID, istek: AktarIstek, k: Kullanici = Depends(aktif_kullanici),
                db: AsyncSession = Depends(oturum_al)):
    if istek.hedef == portfoy_id:
        raise HTTPException(422, 'Aynı portföye aktarılamaz')
    kaynak = await _sanal(db, portfoy_id, k)
    hedef = await _sanal(db, istek.hedef, k)
    await db.refresh(kaynak, with_for_update=True)
    await db.refresh(hedef, with_for_update=True)
    serbest, _ = await hesap.kullanilabilir(db, kaynak.id, kaynak.cash)
    tutar = istek.tutar.quantize(hesap.KURUS)
    if tutar > serbest:
        raise HTTPException(422, f'Aktarılabilir nakit {tl(max(serbest, Decimal(0)))} (bekleyen alış emirleri düşüldü)')
    kaynak.cash -= tutar
    hedef.cash += tutar
    await db.execute(text(
        'INSERT INTO cash_movements (portfolio_id, kind, amount, other_portfolio_id) VALUES '
        "(:k, 'transfer_out', :eksi, :h), (:h, 'transfer_in', :t, :k)"), {'k': kaynak.id, 'h': hedef.id, 't': tutar, 'eksi': -tutar})
    await db.commit()
    return AktarYaniti(kaynak_nakit=kaynak.cash, hedef_nakit=hedef.cash)


# ── Hediye hisse / altın ──
class HediyeIstek(BaseModel):
    eposta: str = Field(min_length=5, max_length=200)
    varlik: str
    miktar: Decimal = Field(gt=0)
    not_: str | None = Field(None, alias='not', max_length=140)


class Hediye(BaseModel):
    id: uuid.UUID
    yon: Literal['giden', 'gelen']
    kisi: str                    # karşı tarafın adı (soyadının baş harfiyle)
    varlik: str
    ad: str
    miktar: Decimal
    fiyat: Decimal
    deger: Decimal
    not_: str | None
    zaman: datetime


def _kisa_ad(ad: str | None) -> str:
    p = (ad or '').split()
    return 'Bir kullanıcı' if not p else (p[0] if len(p) == 1 else f'{p[0]} {p[-1][0]}.')


async def _hediyeler(db, uid) -> list[Hediye]:
    rows = (await db.execute(text(
        'SELECT g.*, a.symbol, a.name, fu.full_name AS gonderen, tu.full_name AS alan FROM gifts g '
        'JOIN assets a ON a.id = g.asset_id LEFT JOIN users fu ON fu.id = g.from_user_id '
        'LEFT JOIN users tu ON tu.id = g.to_user_id WHERE g.from_user_id = :u OR g.to_user_id = :u '
        'ORDER BY g.created_at DESC LIMIT 50'), {'u': uid})).mappings().all()
    return [Hediye(id=r['id'], yon='giden' if r['from_user_id'] == uid else 'gelen',
                   kisi=_kisa_ad(r['alan'] if r['from_user_id'] == uid else r['gonderen']), varlik=r['symbol'], ad=r['name'],
                   miktar=r['quantity'], fiyat=r['price_try'], deger=(r['quantity'] * r['price_try']).quantize(hesap.KURUS),
                   not_=r['note'], zaman=r['created_at']) for r in rows]


@router.get('/api/v1/hediyeler', response_model=list[Hediye], summary='Gönderdiğin ve aldığın hediyeler')
async def hediyeler(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    return await _hediyeler(db, k.id)


@router.post(PF + '/hediye', response_model=Hediye, status_code=201, summary='Bir arkadaşına hisse / altın hediye et')
async def hediye_gonder(portfoy_id: uuid.UUID, istek: HediyeIstek, k: Kullanici = Depends(aktif_kullanici),
                        db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    alici = await db.scalar(select(Kullanici).where(Kullanici.email_hash == ozet(eposta_normal(istek.eposta))))
    if alici is None or alici.status == 'deleted':
        raise HTTPException(404, 'Bu e-postayla kayıtlı bir PortföyAI kullanıcısı yok')
    if alici.id == k.id:
        raise HTTPException(422, 'Kendine hediye gönderemezsin; portföyler arası aktarmayı kullan')
    hedef = await db.scalar(text("SELECT id FROM portfolios WHERE user_id = :u AND kind = 'virtual' AND deleted_at IS NULL "
                                 'ORDER BY created_at LIMIT 1'), {'u': alici.id})
    if hedef is None:
        raise HTTPException(409, 'Alıcının sanal portföyü yok; önce bir portföy oluşturması gerekiyor')
    a = await db.scalar(text('SELECT id FROM assets WHERE symbol = :s'), {'s': istek.varlik.strip().upper()})
    if a is None:
        raise HTTPException(404, 'Varlık bulunamadı')
    _, eldeki = await hesap.kullanilabilir(db, p.id, p.cash)
    if istek.miktar > eldeki.get(a, Decimal(0)):
        raise HTTPException(422, f'Hediye edilebilir miktar {eldeki.get(a, Decimal(0)).normalize():f} (bekleyen satışlar düşüldü)')
    f = (await hesap.son_fiyatlar(db, [a])).get(a)
    if f is None:
        raise HTTPException(409, 'Bu varlığın fiyatı yok')
    fiyat = f[1]
    gonderen = await db.get(Pozisyon, (p.id, a), with_for_update=True)
    gonderen.quantity -= istek.miktar
    if gonderen.quantity == 0:
        await db.delete(gonderen)
    alan = await db.get(Pozisyon, (hedef, a), with_for_update=True)
    if alan is None:
        db.add(Pozisyon(portfolio_id=hedef, asset_id=a, quantity=istek.miktar, avg_cost_try=fiyat))
    else:
        eski = alan.quantity * (alan.avg_cost_try or fiyat)
        alan.quantity += istek.miktar
        alan.avg_cost_try = ((eski + istek.miktar * fiyat) / alan.quantity).quantize(hesap.BIRIM)
    await db.execute(text('INSERT INTO portfolio_universe (portfolio_id, asset_id) VALUES (:p, :a) ON CONFLICT DO NOTHING'),
                     {'p': hedef, 'a': a})
    gid = await db.scalar(text(
        'INSERT INTO gifts (from_portfolio_id, to_portfolio_id, from_user_id, to_user_id, asset_id, quantity, price_try, note) '
        'VALUES (:fp, :tp, :fu, :tu, :a, :q, :f, :n) RETURNING id'),
        {'fp': p.id, 'tp': hedef, 'fu': k.id, 'tu': alici.id, 'a': a, 'q': istek.miktar, 'f': fiyat, 'n': istek.not_})
    sembol = istek.varlik.strip().upper()
    await kullaniciya(db, alici.id, 'system', f'{_kisa_ad(k.full_name)} sana {sembol} hediye etti',
                      f'{istek.miktar.normalize():f} adet (≈ {tl(istek.miktar * fiyat)}) portföyüne eklendi.'
                      + (f' Not: “{istek.not_}”' if istek.not_ else ''), '/hediye')
    await db.flush()
    await db.commit()
    return next(x for x in await _hediyeler(db, k.id) if x.id == gid)


# ── Piyasa takvimi ──
class Olay(BaseModel):
    gun: date
    tur: Literal['faiz', 'enflasyon', 'temettu', 'talimat', 'otomatik_para', 'emir']
    baslik: str
    alt: str
    tahmini: bool = False


def _is_gunu_sonra(g: date) -> date:
    g += timedelta(days=1)
    while g.weekday() >= 5:
        g += timedelta(days=1)
    return g


@router.get(PF + '/takvim', response_model=list[Olay], summary='Önümüzdeki önemli günler (90 gün)')
async def takvim(portfoy_id: uuid.UUID, gun: int = 90, k: Kullanici = Depends(aktif_kullanici),
                 db: AsyncSession = Depends(oturum_al)):
    from app.portfoy.otomatik import sonraki_odeme
    p = await _sahip_olunan(db, portfoy_id, k)
    bugun = hesap.bugun()
    son = bugun + timedelta(days=max(7, min(gun, 180)))
    o: list[Olay] = []
    for g in PPK:
        if bugun <= g <= son:
            o.append(Olay(gun=g, tur='faiz', baslik='TCMB faiz kararı', alt='Para Politikası Kurulu · 14:00'))
    d = date(bugun.year, bugun.month, 3)
    while d <= son:                                       # TÜİK enflasyonu genelde ayın 3'ünde, 10:00'da açıklar
        if d >= bugun:
            onceki = AYLAR[(d.month - 2) % 12]
            o.append(Olay(gun=d, tur='enflasyon', baslik=f'{onceki} enflasyonu açıklanır', alt='TÜİK · 10:00', tahmini=True))
        d = date(d.year + d.month // 12, d.month % 12 + 1, 3)
    # Elindeki hisselerin son temettüsünden bir yıl sonrası (tahmini)
    for s_, _ad, ex, tutar in (await db.execute(text(
            "SELECT a.symbol, a.name, max(d.ex_date), (array_agg(d.amount_try ORDER BY d.ex_date DESC))[1] FROM holdings h "
            "JOIN assets a ON a.id = h.asset_id JOIN dividends d ON d.asset_id = h.asset_id "
            "WHERE h.portfolio_id = :p AND a.asset_type = 'stock' GROUP BY a.symbol, a.name"), {'p': p.id})).all():
        tahmin = ex.replace(year=ex.year + 1) if not (ex.month == 2 and ex.day == 29) else date(ex.year + 1, 2, 28)
        if bugun <= tahmin <= son:
            o.append(Olay(gun=tahmin, tur='temettu', baslik=f'{s_} temettüsü', alt=f'Geçen yıl hisse başı {tl(tutar)}', tahmini=True))
    if p.kind == 'virtual':
        for s_, tutar, g in (await db.execute(text(
                'SELECT a.symbol, r.amount_try, r.next_date FROM recurring_orders r JOIN assets a ON a.id = r.asset_id '
                'WHERE r.portfolio_id = :p AND r.active AND r.next_date <= :s'), {'p': p.id, 's': son})).all():
            o.append(Olay(gun=g, tur='talimat', baslik=f'Düzenli yatırım: {s_}', alt=f'{tl(tutar)} alış emri verilir'))
        if p.auto_topup_amount and p.auto_topup_day and p.auto_topup_since:
            g = sonraki_odeme(p.auto_topup_since, p.auto_topup_day, bugun - timedelta(days=1))
            while g <= son:
                o.append(Olay(gun=g, tur='otomatik_para', baslik='Otomatik para ekleme', alt=f'{tl(p.auto_topup_amount)} bakiyene eklenir'))
                g = sonraki_odeme(p.auto_topup_since, p.auto_topup_day, g)
        for s_, yon, og in (await db.execute(text(
                "SELECT a.symbol, o.side, o.order_date FROM orders o JOIN assets a ON a.id = o.asset_id "
                "WHERE o.portfolio_id = :p AND o.status = 'pending'"), {'p': p.id})).all():
            g = max(_is_gunu_sonra(og), bugun)
            o.append(Olay(gun=g, tur='emir', baslik=f'{s_} {"alış" if yon == "buy" else "satış"} emrin', alt='Kapanışta gerçekleşir'))
    return sorted(o, key=lambda x: (x.gun, x.tur))
