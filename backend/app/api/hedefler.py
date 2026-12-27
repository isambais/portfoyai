"""Hedeflerim (UC-08 · FR-019 – 021): finansal hedefler — ev, araba, eğitim, tatil, acil durum fonu, diğer.

Tutarlar bugünkü TL'dir. Hedef tarihi ay olarak tutulur ("2029-06"; veritabanında ayın 1'i).
Hesaplar (ayda ne kadar biriktirmeli, yolunda mı, bu hızla ne zaman biter, enflasyonla gelecekteki fiyatı)
istemcide yapılır; burada kayıt tutulur. Bir kullanıcının en fazla 20 hedefi olabilir.

v1.9: birikimdeki her değişiklik goal_movements'a yazılır (hareket geçmişi). Otomatik aylık birikim açıksa
ayın seçilen gününde tutar kendiliğinden eklenir: ayrı bir iş gerekmez, kullanıcı hedeflerini her açtığında
kaçırılan aylar (en fazla 24) tamamlanır. Hedef tamamlanınca otomatik ekleme durur.
Hedefler sanal bir kumbaradır: para portföy nakdinden düşülmez.

v1.10:
- Portföye bağlı hedef: birikim, portföyün güncel değeridir (nakit + varlıklar × son fiyat). Bu hedefe elle
  para eklenmez, otomatik birikim açılmaz; ilerleme portföyle birlikte değişir.
- Tamamlanma: birikim hedefe ilk ulaştığında completed_at yazılır (uygulama kutlama gösterir); altına düşerse silinir.
- Hatırlatmalar (bildirim merkezi, kind = 'goal'): hedef plana göre gerideyse ayda bir; ayın 25'inden sonra o ay
  hiç para eklenmemişse ayda bir. Bildirimler açılırken ve hedefler listelenirken üretilir; ayarlardan kapatılabilir.
"""
import uuid
from datetime import date, datetime, time
from decimal import Decimal
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.core.veritabani import oturum_al
from app.emir import hesap
from app.modeller import Kullanici, Portfoy, Pozisyon

router = APIRouter(prefix='/api/v1/hedefler', tags=['hedef'])
ISTANBUL = ZoneInfo('Europe/Istanbul')
EN_FAZLA_HEDEF = 20
EN_FAZLA_TUTAR = Decimal('100000000')          # 100 milyon TL (numeric(14,2) sınırının çok altında)
AY_SONU = 25                                    # bu günden sonra "bu ay para eklemedin" hatırlatması
Kategori = Literal['ev', 'araba', 'egitim', 'tatil', 'acil', 'diger']


def _ay(deger: str) -> date:
    """'2029-06' → 2029-06-01"""
    try:
        y, m = (int(x) for x in deger.split('-'))
        return date(y, m, 1)
    except (ValueError, TypeError):
        raise ValueError('Tarih YYYY-AA biçiminde olmalı (ör. 2029-06)') from None


def _bugun() -> date:
    return datetime.now(ISTANBUL).date()


def _bu_ay() -> date:
    b = _bugun()
    return date(b.year, b.month, 1)


def _ay_farki(a: date, b: date) -> int:
    return (b.year - a.year) * 12 + b.month - a.month


class HedefIstegi(BaseModel):
    ad: str = Field(min_length=1, max_length=60, examples=['Ev peşinatı'])
    kategori: Kategori = 'diger'
    hedef_tutar: Decimal = Field(gt=0, le=EN_FAZLA_TUTAR, max_digits=14, decimal_places=2)
    biriken: Decimal = Field(default=Decimal('0'), ge=0, le=EN_FAZLA_TUTAR, max_digits=14, decimal_places=2)
    hedef_tarih: str = Field(examples=['2029-06'])
    portfoy_id: uuid.UUID | None = Field(default=None, description='Bağlanırsa birikim bu portföyün değeridir')

    @field_validator('ad')
    @classmethod
    def ad_bos_olmasin(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError('Hedefin adı boş olamaz')
        return v

    @field_validator('hedef_tarih')
    @classmethod
    def tarih_bicimi(cls, v: str) -> str:
        _ay(v)
        return v


class HedefDegisikligi(BaseModel):
    ad: str | None = Field(default=None, min_length=1, max_length=60)
    kategori: Kategori | None = None
    hedef_tutar: Decimal | None = Field(default=None, gt=0, le=EN_FAZLA_TUTAR, max_digits=14, decimal_places=2)
    biriken: Decimal | None = Field(default=None, ge=0, le=EN_FAZLA_TUTAR, max_digits=14, decimal_places=2)
    hedef_tarih: str | None = None
    portfoy_id: uuid.UUID | None = None
    portfoyu_kaldir: bool = False

    @field_validator('hedef_tarih')
    @classmethod
    def tarih_bicimi(cls, v: str | None) -> str | None:
        if v is not None:
            _ay(v)
        return v


class BirikimIstegi(BaseModel):
    tutar: Decimal = Field(description='Eklenecek (artı) ya da çekilecek (eksi) tutar', ge=-EN_FAZLA_TUTAR,
                           le=EN_FAZLA_TUTAR, max_digits=14, decimal_places=2)


class OtomatikIstegi(BaseModel):
    tutar: Decimal = Field(gt=0, le=EN_FAZLA_TUTAR, max_digits=14, decimal_places=2)
    gun: int = Field(default=1, ge=1, le=28, description='Ayın kaçında eklensin (1–28)')


class Otomatik(BaseModel):
    tutar: Decimal
    gun: int
    sonraki: date


class BagliPortfoy(BaseModel):
    id: uuid.UUID
    ad: str


class Hedef(BaseModel):
    id: uuid.UUID
    ad: str
    kategori: Kategori
    hedef_tutar: Decimal
    biriken: Decimal          # portföye bağlıysa portföyün güncel değeri
    hedef_tarih: str          # '2029-06'
    olusturma: str            # '2026-12' (ilerlemenin "olması gereken" çizgisi bu aydan başlar)
    otomatik: Otomatik | None = None
    portfoy: BagliPortfoy | None = None
    tamamlanma: datetime | None = None


Tur = Literal['baslangic', 'ekleme', 'cekme', 'otomatik', 'duzeltme']


class Hareket(BaseModel):
    id: uuid.UUID
    tutar: Decimal            # eksi = çekme
    tur: Tur
    tarih: datetime


class HedefDetayi(BaseModel):
    hedef: Hedef
    hareketler: list[Hareket]  # en yeniden eskiye, en fazla 100


SUTUNLAR = ('g.id, g.name, g.category, g.target_amount, g.current_amount, g.target_date, g.created_at, g.auto_amount, '
            'g.auto_day, g.auto_next, g.portfolio_id, p.name, g.completed_at')


def _ay_ekle(g: date, gun: int, k: int = 1) -> date:
    t = g.year * 12 + g.month - 1 + k
    return date(t // 12, t % 12 + 1, gun)


async def _portfoy_degeri(db: AsyncSession, pid: uuid.UUID) -> Decimal:
    """Nakit + her varlık × son fiyat (Portföy ekranındaki toplam değerle aynı hesap)."""
    p = await db.get(Portfoy, pid)
    if p is None or p.deleted_at is not None:
        return Decimal('0')
    poz = list(await db.scalars(select(Pozisyon).where(Pozisyon.portfolio_id == pid)))
    fiyat = await hesap.son_fiyatlar(db, [x.asset_id for x in poz])
    toplam = p.cash + sum((x.quantity * fiyat[x.asset_id][1] for x in poz if x.asset_id in fiyat), Decimal('0'))
    return toplam.quantize(Decimal('0.01'))


async def _hareket(db: AsyncSession, hid: uuid.UUID, tutar: Decimal, tur: str, zaman: datetime | None = None) -> None:
    if tutar:
        await db.execute(text('INSERT INTO goal_movements (goal_id, amount, kind, created_at) '
                              'VALUES (:g, :t, :k, coalesce(:z, now()))'), dict(g=hid, t=tutar, k=tur, z=zaman))


async def _otomatikleri_isle(db: AsyncSession, k: Kullanici) -> None:
    """Günü gelmiş otomatik birikimleri ekler (kaçırılan aylar dahil, hedef başına en fazla 24)."""
    bugun = _bugun()
    rows = (await db.execute(text('SELECT id, auto_amount, auto_day, auto_next, current_amount, target_amount FROM goals '
                                  'WHERE user_id = :u AND auto_amount IS NOT NULL AND auto_next <= :b '
                                  'AND portfolio_id IS NULL FOR UPDATE'), {'u': k.id, 'b': bugun})).all()
    for hid, tutar, gun, sonraki, biriken, hedef in rows:
        for _ in range(24):
            if sonraki > bugun or biriken >= hedef:
                break
            biriken += tutar
            await _hareket(db, hid, tutar, 'otomatik', datetime.combine(sonraki, time(9), ISTANBUL))
            sonraki = _ay_ekle(sonraki, gun)
        await db.execute(text('UPDATE goals SET current_amount = :b, auto_next = :s, updated_at = now() WHERE id = :id'),
                         dict(b=biriken, s=sonraki, id=hid))


async def _liste(db: AsyncSession, k: Kullanici, hid: uuid.UUID | None = None) -> list[Hedef]:
    """Hedefler (portföye bağlı olanların birikimi canlı hesaplanır). Tamamlanma durumu burada güncel tutulur."""
    kosul = ' AND g.id = :id' if hid else ''
    rows = (await db.execute(text(f'SELECT {SUTUNLAR} FROM goals g LEFT JOIN portfolios p ON p.id = g.portfolio_id '
                                  f'AND p.deleted_at IS NULL WHERE g.user_id = :u{kosul} ORDER BY g.target_date, g.created_at'),
                             {'u': k.id, 'id': hid})).all()
    degerler: dict[uuid.UUID, Decimal] = {}
    sonuc = []
    for (gid, ad, kat, hedef, biriken, tarih, olusturma, oto_tutar, oto_gun, oto_sonraki, pid, pad, tamam) in rows:
        portfoy = None
        if pid and pad:
            if pid not in degerler:
                degerler[pid] = await _portfoy_degeri(db, pid)
            biriken, portfoy = degerler[pid], BagliPortfoy(id=pid, ad=pad)
        if (biriken >= hedef) != (tamam is not None):        # hedefe ulaşıldı ya da altına düşüldü
            tamam = await db.scalar(text('UPDATE goals SET completed_at = CASE WHEN :ok THEN now() END WHERE id = :id '
                                         'RETURNING completed_at'), {'ok': biriken >= hedef, 'id': gid})
        oto = Otomatik(tutar=oto_tutar, gun=oto_gun, sonraki=oto_sonraki) if oto_tutar and not portfoy else None
        sonuc.append(Hedef(id=gid, ad=ad, kategori=kat, hedef_tutar=hedef, biriken=biriken, hedef_tarih=f'{tarih:%Y-%m}',
                           olusturma=f'{olusturma.astimezone(ISTANBUL):%Y-%m}', otomatik=oto, portfoy=portfoy,
                           tamamlanma=tamam))
    return sonuc


async def _portfoy_kontrol(db: AsyncSession, k: Kullanici, pid: uuid.UUID) -> None:
    p = await db.get(Portfoy, pid)
    if p is None or p.deleted_at is not None or p.user_id != k.id:
        raise HTTPException(404, 'Portföy bulunamadı')


def _gelecek_mi(tarih: date) -> None:
    if tarih <= _bu_ay():
        raise HTTPException(422, 'Hedef tarihi en erken gelecek ay olabilir')


async def hatirlatmalari_uret(db: AsyncSession, k: Kullanici) -> int:
    """Hedef hatırlatmalarını bildirim merkezine yazar (her hedef ve tür için ayda en fazla bir). Üretilen sayıyı döner.
    Çağıran commit eder."""
    acik = await db.scalar(text('SELECT goal_reminder FROM notification_settings WHERE user_id = :u'), {'u': k.id})
    if acik is False:
        return 0
    bugun, ay_basi = _bugun(), _bu_ay()
    ay_basi_zaman = datetime.combine(ay_basi, time(0), ISTANBUL)
    uretilen = 0
    for h in await _liste(db, k):
        if h.tamamlanma or h.biriken >= h.hedef_tutar:
            continue
        due, created = _ay(h.hedef_tarih), _ay(h.olusturma)
        kalan, toplam = max(0, _ay_farki(ay_basi, due)), max(1, _ay_farki(created, due))
        beklenen = h.hedef_tutar * Decimal(min(1, max(0, (toplam - kalan) / toplam)))
        mesajlar = []
        if h.biriken + 1 < beklenen:
            fark = int(beklenen - h.biriken)
            mesajlar.append((f'{h.ad} hedefi geride', f'Plana göre {fark:,} TL eksik.'.replace(',', '.')))
        elif bugun.day >= AY_SONU and not h.portfoy and not h.otomatik:
            eklendi = await db.scalar(text('SELECT EXISTS (SELECT 1 FROM goal_movements WHERE goal_id = :g AND amount > 0 '
                                           'AND created_at >= :z)'), {'g': h.id, 'z': ay_basi_zaman})
            if not eklendi:
                mesajlar.append((f'{h.ad}: bu ay ödeme yapılmadı', 'Bu ay hedefe henüz para eklenmedi.'))
        link = f'/hedef/{h.id}'
        for baslik, metin in mesajlar:
            var = await db.scalar(text("SELECT EXISTS (SELECT 1 FROM notifications WHERE user_id = :u AND kind = 'goal' "
                                       'AND deep_link = :l AND title = :t AND created_at >= :z)'),
                                  {'u': k.id, 'l': link, 't': baslik, 'z': ay_basi_zaman})
            if not var:
                from app.bildirim.olustur import kullaniciya           # sessiz saat burada uygulanır
                await kullaniciya(db, k.id, 'goal', baslik, metin, link)
                uretilen += 1
    return uretilen


@router.get('', response_model=list[Hedef], summary='Hedeflerim (FR-019)')
async def listele(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await _otomatikleri_isle(db, k)
    sonuc = await _liste(db, k)
    await db.commit()
    return sonuc


@router.post('', response_model=list[Hedef], status_code=status.HTTP_201_CREATED, summary='Yeni hedef (FR-019)')
async def olustur(istek: HedefIstegi, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    tarih = _ay(istek.hedef_tarih)
    _gelecek_mi(tarih)
    if istek.portfoy_id:
        await _portfoy_kontrol(db, k, istek.portfoy_id)
    sayi = await db.scalar(text('SELECT count(*) FROM goals WHERE user_id = :u'), {'u': k.id})
    if sayi >= EN_FAZLA_HEDEF:
        raise HTTPException(409, f'En fazla {EN_FAZLA_HEDEF} hedef ekleyebilirsin')
    biriken = Decimal('0') if istek.portfoy_id else istek.biriken
    hid = await db.scalar(text('INSERT INTO goals (user_id, name, category, target_amount, current_amount, target_date, '
                               'portfolio_id) VALUES (:u, :ad, :kat, :hedef, :biriken, :tarih, :p) RETURNING id'),
                          dict(u=k.id, ad=istek.ad, kat=istek.kategori, hedef=istek.hedef_tutar, biriken=biriken,
                               tarih=tarih, p=istek.portfoy_id))
    await _hareket(db, hid, biriken, 'baslangic')
    sonuc = await _liste(db, k)
    await db.commit()
    return sonuc


async def _sahip(db: AsyncSession, k: Kullanici, hid: uuid.UUID) -> tuple[Decimal, uuid.UUID | None]:
    """Hedef bu kullanıcınınsa satırı kilitler; (birikim, bağlı portföy) döner."""
    r = (await db.execute(text('SELECT current_amount, portfolio_id FROM goals WHERE id = :id AND user_id = :u FOR UPDATE'),
                          {'id': hid, 'u': k.id})).first()
    if r is None:
        raise HTTPException(404, 'Hedef bulunamadı')
    return r[0], r[1]


async def _detay(db: AsyncSession, k: Kullanici, hid: uuid.UUID) -> HedefDetayi:
    hedefler = await _liste(db, k, hid)
    if not hedefler:
        raise HTTPException(404, 'Hedef bulunamadı')
    hareketler = await db.execute(text('SELECT id, amount, kind, created_at FROM goal_movements WHERE goal_id = :g '
                                       'ORDER BY created_at DESC, id DESC LIMIT 100'), {'g': hid})
    return HedefDetayi(hedef=hedefler[0], hareketler=[Hareket(id=i, tutar=t, tur=tur, tarih=z) for i, t, tur, z in hareketler])


def _bagliysa_reddet(pid: uuid.UUID | None) -> None:
    if pid:
        raise HTTPException(409, 'Bu hedef bir portföye bağlı: birikim portföyün değerinden gelir')


class AylikBirikim(BaseModel):
    ay: str                   # '2026-12'
    tutar: Decimal            # o ay hedeflere eklenen toplam (açılış bakiyesi ve çekmeler hariç)


@router.get('/aylik', response_model=list[AylikBirikim], summary='Son 8 ayda hedeflere eklenen para (özet grafiği)')
async def aylik(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await _otomatikleri_isle(db, k)
    bas = _ay_ekle(_bu_ay(), 1, -7)
    rows = dict((await db.execute(text(
        "SELECT to_char(m.created_at AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM'), sum(m.amount) FROM goal_movements m "
        "JOIN goals g ON g.id = m.goal_id WHERE g.user_id = :u AND m.amount > 0 AND m.kind IN ('ekleme', 'otomatik') "
        "AND m.created_at >= :b GROUP BY 1"), {'u': k.id, 'b': datetime.combine(bas, time(0), ISTANBUL)})).all())
    await db.commit()
    aylar = [f'{_ay_ekle(bas, 1, i):%Y-%m}' for i in range(8)]
    return [AylikBirikim(ay=a, tutar=rows.get(a, Decimal('0'))) for a in aylar]


@router.get('/{hedef_id}', response_model=HedefDetayi, summary='Hedef detayı ve hareket geçmişi')
async def detay(hedef_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await _otomatikleri_isle(db, k)
    sonuc = await _detay(db, k, hedef_id)
    await db.commit()
    return sonuc


@router.put('/{hedef_id}/otomatik', response_model=HedefDetayi, summary='Otomatik aylık birikimi aç / değiştir')
async def otomatik_ac(hedef_id: uuid.UUID, istek: OtomatikIstegi, k: Kullanici = Depends(aktif_kullanici),
                      db: AsyncSession = Depends(oturum_al)):
    _, pid = await _sahip(db, k, hedef_id)
    _bagliysa_reddet(pid)
    bugun = _bugun()
    sonraki = date(bugun.year, bugun.month, istek.gun)
    if sonraki <= bugun:                                  # bu ayın günü geçtiyse ya da bugünse: gelecek ay
        sonraki = _ay_ekle(sonraki, istek.gun)
    await db.execute(text('UPDATE goals SET auto_amount = :t, auto_day = :g, auto_next = :s, updated_at = now() WHERE id = :id'),
                     dict(t=istek.tutar, g=istek.gun, s=sonraki, id=hedef_id))
    sonuc = await _detay(db, k, hedef_id)
    await db.commit()
    return sonuc


@router.delete('/{hedef_id}/otomatik', response_model=HedefDetayi, summary='Otomatik aylık birikimi kapat')
async def otomatik_kapat(hedef_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await _sahip(db, k, hedef_id)
    await db.execute(text('UPDATE goals SET auto_amount = NULL, auto_day = NULL, auto_next = NULL, updated_at = now() '
                          'WHERE id = :id'), {'id': hedef_id})
    sonuc = await _detay(db, k, hedef_id)
    await db.commit()
    return sonuc


@router.patch('/{hedef_id}', response_model=list[Hedef], summary='Hedefi düzenle (FR-019)')
async def degistir(hedef_id: uuid.UUID, istek: HedefDegisikligi, k: Kullanici = Depends(aktif_kullanici),
                   db: AsyncSession = Depends(oturum_al)):
    eski, pid = await _sahip(db, k, hedef_id)
    alanlar: dict = {'name': istek.ad.strip() if istek.ad else None, 'category': istek.kategori,
                     'target_amount': istek.hedef_tutar}
    if istek.ad is not None and not alanlar['name']:
        raise HTTPException(422, 'Hedefin adı boş olamaz')
    if istek.hedef_tarih is not None:
        tarih = _ay(istek.hedef_tarih)
        _gelecek_mi(tarih)
        alanlar['target_date'] = tarih
    if istek.portfoy_id:
        await _portfoy_kontrol(db, k, istek.portfoy_id)
        alanlar['portfolio_id'] = pid = istek.portfoy_id
        await db.execute(text('UPDATE goals SET auto_amount = NULL, auto_day = NULL, auto_next = NULL WHERE id = :id'),
                         {'id': hedef_id})                 # bağlı hedefte otomatik birikim olmaz
    alanlar = {a: v for a, v in alanlar.items() if v is not None}
    if istek.portfoyu_kaldir and not istek.portfoy_id:
        alanlar['portfolio_id'] = pid = None
    if istek.biriken is not None and not pid:              # bağlı hedefte birikim portföyden gelir: yok sayılır
        alanlar['current_amount'] = istek.biriken
    if alanlar:
        atama = ', '.join(f'{a} = :{a}' for a in alanlar)
        await db.execute(text(f'UPDATE goals SET {atama}, updated_at = now() WHERE id = :id'), {**alanlar, 'id': hedef_id})
    if 'current_amount' in alanlar:
        await _hareket(db, hedef_id, istek.biriken - eski, 'duzeltme')
    sonuc = await _liste(db, k)
    await db.commit()
    return sonuc


@router.post('/{hedef_id}/biriktir', response_model=list[Hedef], summary='Hedefe para ekle ya da çek (FR-021)')
async def biriktir(hedef_id: uuid.UUID, istek: BirikimIstegi, k: Kullanici = Depends(aktif_kullanici),
                   db: AsyncSession = Depends(oturum_al)):
    if istek.tutar == 0:
        raise HTTPException(422, 'Tutar sıfır olamaz')
    eski, pid = await _sahip(db, k, hedef_id)
    _bagliysa_reddet(pid)
    yeni = eski + istek.tutar
    if yeni < 0:
        raise HTTPException(422, 'Birikimden fazlasını çekemezsin')
    if yeni > EN_FAZLA_TUTAR:
        raise HTTPException(422, 'Tutar çok büyük')
    await db.execute(text('UPDATE goals SET current_amount = :y, updated_at = now() WHERE id = :id'), {'y': yeni, 'id': hedef_id})
    await _hareket(db, hedef_id, istek.tutar, 'ekleme' if istek.tutar > 0 else 'cekme')
    sonuc = await _liste(db, k)
    await db.commit()
    return sonuc


@router.delete('/{hedef_id}', response_model=list[Hedef], summary='Hedefi sil')
async def sil(hedef_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await _sahip(db, k, hedef_id)
    await db.execute(text('DELETE FROM goals WHERE id = :id'), {'id': hedef_id})
    sonuc = await _liste(db, k)
    await db.commit()
    return sonuc
