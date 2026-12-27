"""Kayıt, giriş ve oturum uç noktaları (UC-01, UC-02 · FR-001 – FR-010).

Akış:  kayit → kayit/dogrula  ·  giris → giris/dogrula → (erişim + yenileme token'ı)
       yenile (token yenileme)  ·  cikis  ·  ben (giriş yapmış kullanıcı)
"""
import base64
import hashlib
import hmac
import json
import uuid
from datetime import datetime
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select, text, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.api.bagimliliklar import aktif_kullanici, mevcut_oturum
from app.core.dil import ceviri
from app.core import bildirim
from app.core.guvenlik import (ERISIM_SURESI, KILIT_ESIGI, KILIT_SURESI, KOD_DENEME_SINIRI, KOD_SURESI,
                               SAHTE_OZET, TEKRAR_BEKLEME, YENILEME_SURESI, coz, eposta_normal,
                               erisim_token_uret, kod_ozeti, kod_uret, ozet, sifre_dogru, sifre_eksikleri,
                               sifre_hashle, sifrele, simdi, telefon_maskele, telefon_normal,
                               yenileme_ozeti, yenileme_token_uret, sifirlama_token_coz, sifirlama_token_uret,
                               sifre_izi)
from app.core.veritabani import oturum_al
from app.modeller import DogrulamaKodu, GirisOturumu, Kullanici, KullaniciOnayi, OnayBelgesi
from app.oneri.risk import KATSAYI, Profil, profil_sec

router = APIRouter(prefix='/api/v1/auth', tags=['kimlik'])

HATALI = 'Bilgiler hatalı'                                   # FR-009: hangisinin yanlış olduğu söylenmez
METINLER = Path(__file__).resolve().parents[1] / 'metinler'
BELGELER = {'kvkk': ('1.0', METINLER / 'kvkk_v1.md'),
            'disclaimer': ('1.0', METINLER / 'yatirim_tavsiyesi_degildir_v1.md')}


# ── İstek / yanıt şemaları ────────────────────────────────────────────────────
class KayitIstegi(BaseModel):
    ad_soyad: str = Field(min_length=2, max_length=80, examples=['Isam B.'])
    eposta: EmailStr = Field(examples=['isam@ornek.com'])
    telefon: str = Field(examples=['0532 123 45 67'])
    sifre: str = Field(max_length=128, examples=['Portfoy2026'])
    kvkk_onay: bool
    tavsiye_degil_onay: bool


class EpostaKodIstegi(BaseModel):
    eposta: EmailStr
    kod: str = Field(pattern=r'^\d{6}$')


class EpostaIstegi(BaseModel):
    eposta: EmailStr


class GirisIstegi(BaseModel):
    kimlik: str = Field(description='E-posta ya da telefon', examples=['isam@ornek.com'])
    sifre: str = Field(max_length=128)


class GirisKodIstegi(BaseModel):
    kimlik: str
    kod: str = Field(pattern=r'^\d{6}$')
    cihaz: str | None = Field(default=None, max_length=80, examples=['Android · Pixel 7'])


class SifirlamaIstegi(BaseModel):
    kimlik: str = Field(description='E-posta ya da telefon (kod bu kanala gider)')


class SifirlamaKodIstegi(BaseModel):
    kimlik: str
    kod: str = Field(pattern=r'^\d{6}$')


class SifirlamaTokenYaniti(BaseModel):
    sifirlama_token: str
    sure_sn: int = 600


class YeniSifreIstegi(BaseModel):
    sifirlama_token: str
    yeni_sifre: str = Field(max_length=128)


class YenilemeIstegi(BaseModel):
    yenileme_token: str


class Mesaj(BaseModel):
    mesaj: str


class KayitYaniti(BaseModel):
    kullanici_id: uuid.UUID
    mesaj: str


class TokenYaniti(BaseModel):
    erisim_token: str
    yenileme_token: str
    token_turu: str = 'bearer'
    sure_sn: int = int(ERISIM_SURESI.total_seconds())


class BenYaniti(BaseModel):
    id: uuid.UUID
    ad_soyad: str
    eposta: str
    telefon: str                     # maskeli
    eposta_dogrulandi: bool
    telefon_dogrulandi: bool
    rol: str
    risk_profili: str
    dil: str
    tema: str
    pin_anahtari: str                # FR-138: aynı hesap + aynı şifre → telefondaki PIN korunur; şifre değişince değişir
    uye_tarihi: datetime | None = None          # hesabın açıldığı an
    kvkk_surum: str | None = None               # onaylanan en son KVKK aydınlatma metni sürümü (FR-005)
    kvkk_tarih: datetime | None = None          # onay zamanı
    foto: str | None = None                     # profil görseli: data URL (data:image/jpeg;base64,...) — yoksa None
    iki_adim: bool = True                       # FR-007: her girişte doğrulama kodu istenir (kapatılamaz)


class OnayMetni(BaseModel):
    tur: str
    surum: str
    metin: str


# ── Yardımcılar ───────────────────────────────────────────────────────────────
def _kimlik_coz(kimlik: str) -> tuple[str, bytes]:
    """'@' varsa e-posta, yoksa telefon. Dönen: (kod kanalı, arama özeti)."""
    if '@' in kimlik:
        return 'email', ozet(eposta_normal(kimlik))
    return 'sms', ozet(telefon_normal(kimlik))


async def _kullanici_bul(db: AsyncSession, kimlik: str) -> tuple[Kullanici | None, str]:
    try:
        kanal, h = _kimlik_coz(kimlik)
    except ValueError:
        return None, 'email'
    sutun = Kullanici.email_hash if kanal == 'email' else Kullanici.phone_hash
    return await db.scalar(select(Kullanici).where(sutun == h)), kanal


async def _kod_gonder(db: AsyncSession, k: Kullanici, amac: str, kanal: str) -> None:
    """FR-008: yeni kod en erken 60 sn sonra; kod 5 dk geçerli."""
    son = await db.scalar(select(DogrulamaKodu)
                          .where(DogrulamaKodu.user_id == k.id, DogrulamaKodu.purpose == amac,
                                 DogrulamaKodu.channel == kanal)
                          .order_by(DogrulamaKodu.sent_at.desc()).limit(1))
    t = simdi()
    if son and t - son.sent_at < TEKRAR_BEKLEME:
        kalan = int((TEKRAR_BEKLEME - (t - son.sent_at)).total_seconds()) + 1
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, f'Yeni kod için {kalan} saniye bekleyin')
    kod = kod_uret()
    db.add(DogrulamaKodu(user_id=k.id, channel=kanal, purpose=amac, code_hash=kod_ozeti(kod, k.id, amac),
                         sent_at=t, expires_at=t + KOD_SURESI))
    alici = coz(k.email_enc) if kanal == 'email' else coz(k.phone_enc)
    try:
        await run_in_threadpool(bildirim.kod_gonder, kanal, alici, kod, amac)
    except bildirim.KodGonderilemedi:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, 'Doğrulama kodu şu anda gönderilemiyor') from None


async def _kod_dogru(db: AsyncSession, k: Kullanici, amac: str, kanal: str, kod: str) -> bool:
    """Son kodu kontrol eder: süresi dolmuş, kullanılmış ya da 5 kez yanlış girilmişse geçersiz."""
    son = await db.scalar(select(DogrulamaKodu)
                          .where(DogrulamaKodu.user_id == k.id, DogrulamaKodu.purpose == amac,
                                 DogrulamaKodu.channel == kanal)
                          .order_by(DogrulamaKodu.sent_at.desc()).limit(1))
    t = simdi()
    if son is None or son.used_at or son.expires_at <= t or son.attempts >= KOD_DENEME_SINIRI:
        return False
    if not hmac.compare_digest(son.code_hash, kod_ozeti(kod, k.id, amac)):
        son.attempts += 1
        return False
    son.used_at = t                                              # tek kullanımlık
    return True


async def _hatali_deneme(db: AsyncSession, k: Kullanici) -> None:
    """FR-009: 5. hatalı denemede hesap 15 dk kilitlenir."""
    k.failed_logins += 1
    if k.failed_logins >= KILIT_ESIGI:
        k.locked_until = simdi() + KILIT_SURESI
        k.failed_logins = 0
    await db.commit()


def _kilitli_mi(k: Kullanici) -> None:
    if k.locked_until and k.locked_until > simdi():
        dk = int((k.locked_until - simdi()).total_seconds() // 60) + 1
        raise HTTPException(status.HTTP_423_LOCKED,
                            f'Çok fazla hatalı deneme. {dk} dakika sonra tekrar deneyin')


async def _oturum_ac(db: AsyncSession, k: Kullanici, cihaz: str | None) -> TokenYaniti:
    token, h = yenileme_token_uret()
    sid = uuid.uuid4()
    db.add(GirisOturumu(id=sid, user_id=k.id, refresh_token_hash=h, device_label=cihaz,
                        expires_at=simdi() + YENILEME_SURESI))
    await db.commit()
    return TokenYaniti(erisim_token=erisim_token_uret(k.id, k.role, oturum=sid), yenileme_token=token)


async def _onay_belgesi_idleri(db: AsyncSession) -> list[int]:
    """Metin dosyalarının SHA-256'sı ile belge kaydı (yoksa oluşturulur). FR-005: hangi sürüm onaylandı."""
    idler = []
    for tur, (surum, yol) in BELGELER.items():
        await db.execute(pg_insert(OnayBelgesi)
                         .values(kind=tur, version=surum,
                                 body_sha256=hashlib.sha256(yol.read_bytes()).hexdigest(), published_at=simdi())
                         .on_conflict_do_nothing(index_elements=['kind', 'version']))
        idler.append(await db.scalar(select(OnayBelgesi.id)
                                     .where(OnayBelgesi.kind == tur, OnayBelgesi.version == surum)))
    return idler


# ── Uç noktalar ───────────────────────────────────────────────────────────────
@router.get('/onay-metinleri', response_model=list[OnayMetni], summary='KVKK ve "tavsiye değildir" metinleri')
async def onay_metinleri():
    return [OnayMetni(tur=t, surum=s, metin=y.read_text(encoding='utf-8')) for t, (s, y) in BELGELER.items()]


@router.post('/kayit', response_model=KayitYaniti, status_code=status.HTTP_201_CREATED,
             summary='Kayıt ol (FR-001, 002, 003, 005)')
async def kayit(istek: KayitIstegi, db: AsyncSession = Depends(oturum_al)):
    eksik = sifre_eksikleri(istek.sifre)
    if eksik:
        raise HTTPException(422, {'mesaj': 'Şifre kurala uymuyor', 'eksik': eksik})          # FR-002
    if not (istek.kvkk_onay and istek.tavsiye_degil_onay):
        raise HTTPException(422, {'mesaj': 'KVKK ve "yatırım tavsiyesi değildir" onayları gerekli'})  # FR-005
    try:
        telefon = telefon_normal(istek.telefon)
    except ValueError as e:
        raise HTTPException(422, {'mesaj': str(e)}) from e
    eposta = eposta_normal(istek.eposta)
    e_ozet, t_ozet = ozet(eposta), ozet(telefon)

    var = await db.scalar(select(Kullanici.id).where((Kullanici.email_hash == e_ozet) |
                                                     (Kullanici.phone_hash == t_ozet)))
    if var:
        raise HTTPException(status.HTTP_409_CONFLICT, 'Bu bilgiyle kayıtlı bir hesap var')       # FR-001

    k = Kullanici(full_name=istek.ad_soyad.strip(), email_enc=sifrele(eposta), email_hash=e_ozet,
                  phone_enc=sifrele(telefon), phone_hash=t_ozet, password_hash=sifre_hashle(istek.sifre))
    db.add(k)
    try:
        await db.flush()
    except IntegrityError:                     # aynı anda iki kayıt: veritabanındaki UNIQUE son sözü söyler
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, 'Bu bilgiyle kayıtlı bir hesap var') from None
    for belge_id in await _onay_belgesi_idleri(db):
        db.add(KullaniciOnayi(user_id=k.id, document_id=belge_id))
    await _kod_gonder(db, k, 'register', 'email')                                          # FR-003
    await db.commit()
    return KayitYaniti(kullanici_id=k.id, mesaj='Doğrulama kodu e-posta adresinize gönderildi')


@router.post('/kayit/dogrula', response_model=Mesaj, summary='E-posta kodunu doğrula (FR-003)')
async def kayit_dogrula(istek: EpostaKodIstegi, db: AsyncSession = Depends(oturum_al)):
    k, _ = await _kullanici_bul(db, istek.eposta)
    if k is None or not await _kod_dogru(db, k, 'register', 'email', istek.kod):
        await db.commit()                                         # yanlış deneme sayısı kaydedilsin
        raise HTTPException(400, 'Kod hatalı veya süresi dolmuş')
    k.email_verified_at = simdi()
    k.status = 'active'
    await db.commit()
    return Mesaj(mesaj='E-posta doğrulandı, giriş yapabilirsiniz')


@router.post('/kayit/kod-tekrar', response_model=Mesaj, summary='Kayıt kodunu tekrar gönder (FR-008)')
async def kayit_kod_tekrar(istek: EpostaIstegi, db: AsyncSession = Depends(oturum_al)):
    k, _ = await _kullanici_bul(db, istek.eposta)
    if k is not None and k.status == 'pending':
        await _kod_gonder(db, k, 'register', 'email')
        await db.commit()
    return Mesaj(mesaj='Hesap varsa ve doğrulanmamışsa yeni kod gönderildi')   # hesap varlığı sızdırılmaz


@router.post('/giris', response_model=Mesaj, summary='Giriş 1. adım: şifre (FR-006, 007, 009)')
async def giris(istek: GirisIstegi, db: AsyncSession = Depends(oturum_al)):
    k, kanal = await _kullanici_bul(db, istek.kimlik)
    if k is None:
        sifre_dogru(istek.sifre, SAHTE_OZET)                     # süre farkından bilgi sızmasın
        raise HTTPException(401, HATALI)
    _kilitli_mi(k)
    if not sifre_dogru(istek.sifre, k.password_hash):
        await _hatali_deneme(db, k)
        raise HTTPException(401, HATALI)
    if k.status != 'active':
        raise HTTPException(403, 'E-posta adresiniz henüz doğrulanmadı')
    if kanal == 'sms' and k.phone_verified_at is None:
        raise HTTPException(403, 'E-posta ile giriş yaptıktan sonra telefonunuzu doğrulayın')
    k.failed_logins = 0
    await _kod_gonder(db, k, 'login', kanal)                      # FR-007: girişte kullanılan kanala
    await db.commit()
    yer = 'e-posta adresinize' if kanal == 'email' else 'telefonunuza'
    return Mesaj(mesaj=f'Giriş kodu {yer} gönderildi')


@router.post('/giris/dogrula', response_model=TokenYaniti, summary='Giriş 2. adım: kod → token (FR-007)')
async def giris_dogrula(istek: GirisKodIstegi, db: AsyncSession = Depends(oturum_al)):
    k, kanal = await _kullanici_bul(db, istek.kimlik)
    if k is None:
        raise HTTPException(401, HATALI)
    if kanal == 'sms' and k.phone_verified_at is None:
        raise HTTPException(401, HATALI)
    _kilitli_mi(k)
    if not await _kod_dogru(db, k, 'login', kanal, istek.kod):
        await _hatali_deneme(db, k)                               # FR-009: hatalı kod da sayılır
        raise HTTPException(401, HATALI)
    k.failed_logins = 0
    return await _oturum_ac(db, k, istek.cihaz)


@router.post('/yenile', response_model=TokenYaniti, summary='Token yenile (NFR-011)')
async def yenile(istek: YenilemeIstegi, db: AsyncSession = Depends(oturum_al)):
    o = await db.scalar(select(GirisOturumu)
                        .where(GirisOturumu.refresh_token_hash == yenileme_ozeti(istek.yenileme_token)))
    if o is None or o.revoked_at or o.expires_at <= simdi():
        raise HTTPException(401, 'Oturum geçersiz, tekrar giriş yapın')
    k = await db.get(Kullanici, o.user_id)
    o.revoked_at = simdi()                                        # rotasyon: eski token bir daha çalışmaz
    return await _oturum_ac(db, k, o.device_label)


@router.post('/cikis', status_code=status.HTTP_204_NO_CONTENT, summary='Çıkış')
async def cikis(istek: YenilemeIstegi, db: AsyncSession = Depends(oturum_al)):
    o = await db.scalar(select(GirisOturumu)
                        .where(GirisOturumu.refresh_token_hash == yenileme_ozeti(istek.yenileme_token)))
    if o and o.revoked_at is None:
        o.revoked_at = simdi()
        await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get('/ben', response_model=BenYaniti, summary='Giriş yapmış kullanıcı (token gerekir)')
async def ben(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    kvkk = (await db.execute(text(
        "SELECT d.version, c.accepted_at FROM user_consents c JOIN consent_documents d ON d.id = c.document_id "
        "WHERE c.user_id = :u AND d.kind = 'kvkk' ORDER BY c.accepted_at DESC LIMIT 1"), {'u': k.id})).first()
    foto = (await db.execute(text('SELECT mime, image FROM user_avatars WHERE user_id = :u'), {'u': k.id})).first()
    return BenYaniti(foto=f'data:{foto[0]};base64,{base64.b64encode(foto[1]).decode()}' if foto else None,
                     uye_tarihi=k.created_at, kvkk_surum=kvkk[0] if kvkk else None, kvkk_tarih=kvkk[1] if kvkk else None,
                     id=k.id, ad_soyad=k.full_name, eposta=coz(k.email_enc),
                     telefon=telefon_maskele(coz(k.phone_enc)), eposta_dogrulandi=k.email_verified_at is not None,
                     telefon_dogrulandi=k.phone_verified_at is not None,
                     rol=k.role, risk_profili=k.risk_profile, dil=k.language, tema=k.theme,
                     pin_anahtari=hashlib.sha256(f'{k.id}:{sifre_izi(k.password_hash)}'.encode()).hexdigest()[:24])


class AdIstegi(BaseModel):
    ad_soyad: str | None = Field(default=None, min_length=2, max_length=80)
    dil: Literal['tr', 'en', 'ar'] | None = None                 # uygulama dili (Profil → Tercihler)


@router.patch('/ben', response_model=BenYaniti, summary='Ad soyadı ve/veya uygulama dilini güncelle')
async def ben_guncelle(istek: AdIstegi, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    degisen: dict = {}
    if istek.ad_soyad is not None:
        ad = ' '.join(istek.ad_soyad.split())
        if len(ad) < 2:
            raise HTTPException(422, 'Ad soyad en az 2 karakter olmalı.')
        degisen['full_name'] = ad
    if istek.dil is not None:
        degisen['language'] = istek.dil
    if not degisen:
        return await ben(k, db)
    await db.execute(update(Kullanici).where(Kullanici.id == k.id).values(**degisen))
    await db.commit()
    await db.refresh(k)
    return await ben(k, db)


# ── Güvenlik: açık oturumlar ve şifre değiştirme ──────────────────────────────
class OturumBilgisi(BaseModel):
    id: uuid.UUID
    cihaz: str | None
    son_kullanim: datetime          # oturum her yenilemede tazelenir: son kullanım zamanı
    bu_cihaz: bool


def _oturumlar_sorgu(k: Kullanici):
    return (select(GirisOturumu).where(GirisOturumu.user_id == k.id, GirisOturumu.revoked_at.is_(None),
                                       GirisOturumu.expires_at > simdi()).order_by(GirisOturumu.created_at.desc()))


async def _oturum_listesi(db: AsyncSession, k: Kullanici, sid: uuid.UUID | None) -> list[OturumBilgisi]:
    return [OturumBilgisi(id=o.id, cihaz=o.device_label, son_kullanim=o.created_at, bu_cihaz=o.id == sid)
            for o in (await db.scalars(_oturumlar_sorgu(k))).all()]


@router.get('/oturumlar', response_model=list[OturumBilgisi], summary='Açık oturumlar (bu cihaz işaretli)')
async def oturumlar(k: Kullanici = Depends(aktif_kullanici), sid: uuid.UUID | None = Depends(mevcut_oturum),
                    db: AsyncSession = Depends(oturum_al)):
    return await _oturum_listesi(db, k, sid)


@router.delete('/oturumlar/{oturum_id}', response_model=list[OturumBilgisi], summary='Bir oturumu kapat (o cihaz yeniden giriş yapar)')
async def oturum_kapat(oturum_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), sid: uuid.UUID | None = Depends(mevcut_oturum),
                       db: AsyncSession = Depends(oturum_al)):
    if oturum_id == sid:
        raise HTTPException(409, 'Bu cihazın oturumu buradan kapatılamaz; çıkış yap.')
    n = (await db.execute(update(GirisOturumu).where(GirisOturumu.id == oturum_id, GirisOturumu.user_id == k.id,
                                                     GirisOturumu.revoked_at.is_(None)).values(revoked_at=simdi()))).rowcount
    if not n:
        raise HTTPException(404, 'Oturum bulunamadı')
    await db.commit()
    return await _oturum_listesi(db, k, sid)


@router.post('/oturumlar/digerleri-kapat', response_model=list[OturumBilgisi], summary='Bu cihaz dışındaki tüm oturumları kapat')
async def digerlerini_kapat(k: Kullanici = Depends(aktif_kullanici), sid: uuid.UUID | None = Depends(mevcut_oturum),
                            db: AsyncSession = Depends(oturum_al)):
    kosul = [GirisOturumu.user_id == k.id, GirisOturumu.revoked_at.is_(None)]
    if sid:
        kosul.append(GirisOturumu.id != sid)
    await db.execute(update(GirisOturumu).where(*kosul).values(revoked_at=simdi()))
    await db.commit()
    return await _oturum_listesi(db, k, sid)


class SifreDegistirIstegi(BaseModel):
    eski_sifre: str = Field(min_length=1, max_length=200)
    yeni_sifre: str = Field(min_length=1, max_length=200)


@router.post('/sifre-degistir', response_model=Mesaj, summary='Şifreyi değiştir (mevcut şifre gerekir; diğer cihazlar çıkış yapar)')
async def sifre_degistir(istek: SifreDegistirIstegi, k: Kullanici = Depends(aktif_kullanici),
                         sid: uuid.UUID | None = Depends(mevcut_oturum), db: AsyncSession = Depends(oturum_al)):
    if not sifre_dogru(istek.eski_sifre, k.password_hash):
        raise HTTPException(400, 'Mevcut şifren hatalı.')
    eksik = sifre_eksikleri(istek.yeni_sifre)
    if eksik:
        raise HTTPException(422, {'mesaj': 'Şifre kurala uymuyor', 'eksik': eksik})
    if sifre_dogru(istek.yeni_sifre, k.password_hash):
        raise HTTPException(422, {'mesaj': 'Yeni şifre eskisiyle aynı olamaz'})
    k.password_hash = sifre_hashle(istek.yeni_sifre)
    kosul = [GirisOturumu.user_id == k.id, GirisOturumu.revoked_at.is_(None)]
    if sid:
        kosul.append(GirisOturumu.id != sid)                       # bu cihaz açık kalır, diğerleri kapanır
    await db.execute(update(GirisOturumu).where(*kosul).values(revoked_at=simdi()))
    await db.commit()
    return Mesaj(mesaj=ceviri('Şifren değişti. Diğer cihazlardan çıkış yapıldı.'))


# ── Gizlilik tercihleri (KVKK: açık rıza, hepsi varsayılan kapalı) ─────────────
class Gizlilik(BaseModel):
    tutarlari_gizle: bool = False
    kullanim_istatistigi: bool = False
    modele_katki: bool = False
    kampanya_eposta: bool = False
    guncelleme: datetime | None = None          # son değişiklik (rıza kaydı); hiç değişmediyse None


class GizlilikIstegi(BaseModel):                # yalnız gönderilen alanlar değişir
    tutarlari_gizle: bool | None = None
    kullanim_istatistigi: bool | None = None
    modele_katki: bool | None = None
    kampanya_eposta: bool | None = None


_GIZLILIK_SUTUN = {'tutarlari_gizle': 'hide_amounts', 'kullanim_istatistigi': 'usage_stats',
                   'modele_katki': 'model_contrib', 'kampanya_eposta': 'marketing_email'}


async def _gizlilik(db: AsyncSession, k: Kullanici) -> Gizlilik:
    r = (await db.execute(text('SELECT hide_amounts, usage_stats, model_contrib, marketing_email, updated_at '
                               'FROM user_privacy WHERE user_id = :u'), {'u': k.id})).first()
    if r is None:
        return Gizlilik()
    return Gizlilik(tutarlari_gizle=r[0], kullanim_istatistigi=r[1], modele_katki=r[2], kampanya_eposta=r[3], guncelleme=r[4])


@router.get('/gizlilik', response_model=Gizlilik, summary='Gizlilik tercihleri')
async def gizlilik(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    return await _gizlilik(db, k)


@router.patch('/gizlilik', response_model=Gizlilik, summary='Gizlilik tercihlerini değiştir (yalnız gönderilenler)')
async def gizlilik_guncelle(istek: GizlilikIstegi, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    degisen = {_GIZLILIK_SUTUN[a]: v for a, v in istek.model_dump(exclude_none=True).items()}
    if degisen:
        sutunlar = ', '.join(degisen)
        degerler = ', '.join(f':{c}' for c in degisen)
        guncelle = ', '.join(f'{c} = EXCLUDED.{c}' for c in degisen)
        await db.execute(text(f'INSERT INTO user_privacy (user_id, {sutunlar}) VALUES (:u, {degerler}) '
                              f'ON CONFLICT (user_id) DO UPDATE SET {guncelle}, updated_at = now()'), {'u': k.id, **degisen})
        await db.commit()
    return await _gizlilik(db, k)


# ── Verilerimi indir (FR-012 · KVKK m.11): kişisel verilerin tamamı tek JSON ──────────────────────────
# Gizli alanlar dışarı verilmez: şifre özeti, token özetleri, doğrulama kodları, bildirim token'ı, görselin kendisi.
_P = 'portfolio_id IN (SELECT id FROM portfolios WHERE user_id = :u)'
_R = 'recommendation_id IN (SELECT r.id FROM recommendations r JOIN portfolios p ON p.id = r.portfolio_id WHERE p.user_id = :u)'
_DISA_AKTAR: list[tuple[str, str, str, list[str]]] = [        # (bölüm, tablo, koşul, çıkarılacak sütunlar)
    ('risk_testleri', 'risk_assessments', 'user_id = :u', []),
    ('gizlilik_tercihleri', 'user_privacy', 'user_id = :u', []),
    ('portfoyler', 'portfolios', 'user_id = :u', []),
    ('portfoy_varlik_evreni', 'portfolio_universe', _P, []),
    ('varliklar_elde', 'holdings', _P, []),
    ('sanal_kartlar', 'virtual_cards', _P, []),
    ('nakit_hareketleri', 'cash_movements', _P, []),
    ('gunluk_portfoy_degerleri', 'portfolio_snapshots', _P, []),
    ('ai_onerileri', 'recommendations', _P, []),
    ('ai_oneri_agirliklari', 'recommendation_weights', _R, []),
    ('ai_oneri_secenekleri', 'recommendation_variants', _R, []),
    ('ai_oneri_sonuclari', 'recommendation_outcomes', _R, []),
    ('yeniden_dengelemeler', 'rebalances', _P, []),
    ('emirler', 'orders', _P, []),
    ('duzenli_emirler', 'recurring_orders', _P, []),
    ('sartli_emirler', 'conditional_orders', _P, []),
    ('temettu_odemeleri', 'dividend_payments', _P, []),
    ('hedefler', 'goals', 'user_id = :u', []),
    ('hedef_hareketleri', 'goal_movements', 'goal_id IN (SELECT id FROM goals WHERE user_id = :u)', []),
    ('alarmlar', 'alarms', 'user_id = :u', []),
    ('favoriler', 'favorites', 'user_id = :u', []),
    ('notlar', 'notes', 'user_id = :u', []),
    ('senaryolar', 'scenarios', 'user_id = :u', []),
    ('ya_soyle_yapsaydim', 'whatif_trials', 'user_id = :u', []),
    ('simulator_denemeleri', 'simulation_runs', 'user_id = :u', []),
    ('butce', 'budget_entries', 'user_id = :u', []),
    ('hatirlaticilar', 'recurring_reminders', 'user_id = :u', []),
    ('gercek_hesaplar', 'tracked_accounts', 'user_id = :u', []),
    ('hediyeler', 'gifts', '(from_user_id = :u OR to_user_id = :u)', []),
    ('bildirimler', 'notifications', 'user_id = :u', []),
    ('bildirim_ayarlari', 'notification_settings', 'user_id = :u', []),
    ('bildirim_cihazlari', 'push_devices', 'user_id = :u', ['expo_token']),
    ('asistan_mesajlari', 'assistant_messages', 'user_id = :u', []),
    ('raporlar', 'reports', 'user_id = :u', []),
    ('ders_ilerlemesi', 'lesson_progress', 'user_id = :u', []),
    ('oturumlar', 'sessions', 'user_id = :u', ['refresh_token_hash']),
]


@router.get('/verilerim', summary='Verilerimi indir: hesabındaki tüm kişisel veriler tek JSON (FR-012)')
async def verilerim(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    from fastapi.encoders import jsonable_encoder
    profil = (await ben(k, db)).model_dump(exclude={'pin_anahtari', 'foto'})
    profil['telefon'] = coz(k.phone_enc)                          # kendi verisi: maskesiz
    profil['profil_gorseli_var'] = (await db.scalar(text('SELECT 1 FROM user_avatars WHERE user_id = :u'), {'u': k.id})) is not None
    onaylar = (await db.execute(text(
        "SELECT d.kind, d.version, c.accepted_at FROM user_consents c JOIN consent_documents d ON d.id = c.document_id "
        'WHERE c.user_id = :u ORDER BY c.accepted_at'), {'u': k.id})).all()
    bolumler: dict = {}
    sayilar: dict = {}
    for ad, tablo, kosul, cikar in _DISA_AKTAR:
        haric = 'ARRAY[' + ','.join(f"'{c}'" for c in cikar) + ']::text[]' if cikar else "ARRAY[]::text[]"
        veri = await db.scalar(text(f'SELECT COALESCE(jsonb_agg(to_jsonb(t) - {haric}), \'[]\'::jsonb) FROM {tablo} t WHERE {kosul}'),
                               {'u': k.id})
        bolumler[ad] = veri
        sayilar[ad] = len(veri)
    kullanilan = await db.execute(text(
        'SELECT id, symbol, name FROM assets WHERE id IN (SELECT asset_id FROM holdings WHERE ' + _P +
        ' UNION SELECT asset_id FROM orders WHERE ' + _P + ' UNION SELECT asset_id FROM portfolio_universe WHERE ' + _P + ') ORDER BY symbol'),
        {'u': k.id})
    return jsonable_encoder({
        'aciklama': 'PortföyAI hesabındaki kişisel verilerin (KVKK m.11). Şifre ve güvenlik anahtarları dışarı verilmez. Sanal portföydür.',
        'olusturulma': simdi(),
        'ozet': {ad: n for ad, n in sayilar.items() if n},
        'profil': profil,
        'onaylar': [dict(belge=t, surum=v, onay_zamani=z) for t, v, z in onaylar],
        'varlik_kodlari': [dict(id=i, sembol=sb, ad=n) for i, sb, n in kullanilan.all()],
        **bolumler,
    })


# ── Hesabımı sil (FR-013 · KVKK m.7): kalıcı silme; şifre ve "SİL" onayı gerekir ─────────────────────
class HesapSilIstegi(BaseModel):
    sifre: str = Field(min_length=1, max_length=200)
    onay: str = Field(min_length=1, max_length=10)              # kullanıcı "SİL" yazar


@router.post('/hesap-sil', status_code=status.HTTP_204_NO_CONTENT,
             summary='Hesabı kalıcı olarak sil: profil, portföyler, işlemler, hedefler, alarmlar… (geri alınamaz)')
async def hesap_sil(istek: HesapSilIstegi, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    if istek.onay.strip().upper().replace('I', 'İ') != 'SİL':
        raise HTTPException(422, 'Onaylamak için SİL yaz.')
    if not sifre_dogru(istek.sifre, k.password_hash):
        raise HTTPException(400, 'Şifren hatalı.')
    # Kullanıcıya bağlı her şey ON DELETE CASCADE ile gider; hediyelerdeki karşı taraf kaydı adsız (NULL) kalır
    await db.execute(text('DELETE FROM users WHERE id = :u'), {'u': k.id})
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


FOTO_EN_COK = 400_000          # bayt; telefon görseli 512 piksele küçültüp yollar (~30-80 KB)


class FotoIstegi(BaseModel):
    veri: str = Field(min_length=20, max_length=600_000)   # base64 (data URL öneki olabilir)


@router.put('/ben/foto', response_model=BenYaniti, summary='Profil görselini yükle ya da değiştir (JPEG/PNG, en çok 400 KB)')
async def foto_yukle(istek: FotoIstegi, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    ham = istek.veri.split(',', 1)[1] if istek.veri.startswith('data:') else istek.veri
    try:
        b = base64.b64decode(ham, validate=True)
    except ValueError:
        raise HTTPException(422, 'Görsel okunamadı.') from None
    if b[:3] == b'\xff\xd8\xff':
        mime = 'image/jpeg'
    elif b[:8] == b'\x89PNG\r\n\x1a\n':
        mime = 'image/png'
    else:
        raise HTTPException(422, 'Yalnız JPEG ya da PNG görsel yüklenebilir.')
    if len(b) > FOTO_EN_COK:
        raise HTTPException(413, 'Görsel çok büyük (en çok 400 KB).')
    await db.execute(text(
        'INSERT INTO user_avatars (user_id, mime, image) VALUES (:u, :m, :i) '
        'ON CONFLICT (user_id) DO UPDATE SET mime = EXCLUDED.mime, image = EXCLUDED.image, updated_at = now()'),
        {'u': k.id, 'm': mime, 'i': b})
    await db.commit()
    return await ben(k, db)


@router.delete('/ben/foto', response_model=BenYaniti, summary='Profil görselini kaldır')
async def foto_sil(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await db.execute(text('DELETE FROM user_avatars WHERE user_id = :u'), {'u': k.id})
    await db.commit()
    return await ben(k, db)


class TelefonKodIstegi(BaseModel):
    kod: str = Field(pattern=r'^\d{6}$')


@router.post('/telefon/kod', response_model=Mesaj, summary='Kayıtlı telefona doğrulama kodu gönder (FR-004)')
async def telefon_kod(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    await db.refresh(k, with_for_update=True)
    if k.phone_verified_at is not None:
        raise HTTPException(409, 'Telefon zaten doğrulanmış')
    await _kod_gonder(db, k, 'contact_change', 'sms')
    await db.commit()
    return Mesaj(mesaj='Telefon doğrulama kodu gönderildi')


@router.post('/telefon/dogrula', response_model=Mesaj, summary='Kayıtlı telefonun SMS kodunu doğrula (FR-004)')
async def telefon_dogrula(istek: TelefonKodIstegi, k: Kullanici = Depends(aktif_kullanici),
                          db: AsyncSession = Depends(oturum_al)):
    await db.refresh(k, with_for_update=True)
    if k.phone_verified_at is not None:
        raise HTTPException(409, 'Telefon zaten doğrulanmış')
    if not await _kod_dogru(db, k, 'contact_change', 'sms', istek.kod):
        await db.commit()
        raise HTTPException(400, 'Kod hatalı veya süresi dolmuş')
    k.phone_verified_at = simdi()
    await db.commit()
    return Mesaj(mesaj='Telefon doğrulandı')


class RiskCevabi(BaseModel):
    soru: str = Field(min_length=1, max_length=200)
    cevap: str = Field(min_length=1, max_length=120)


class RiskIstegi(BaseModel):
    cevaplar: list[Annotated[int, Field(strict=True, ge=1, le=3)]] = Field(min_length=6, max_length=6)
    # İsteğe bağlı: geçmişte özet gösterebilmek için soruların ve seçilen cevapların metni
    detay: list[RiskCevabi] | None = Field(default=None, min_length=6, max_length=6)
    kaynak: Literal['ai', 'sabit'] | None = None


class RiskKaydi(BaseModel):
    id: uuid.UUID
    profil: Profil
    puan: int
    tarih: datetime
    kaynak: Literal['ai', 'sabit'] | None = None
    detay: list[RiskCevabi] | None = None


class RiskDurumu(BaseModel):
    profil: Profil
    gecmis: list[RiskKaydi]


async def _risk_durumu(db: AsyncSession, k: Kullanici) -> RiskDurumu:
    rows = await db.execute(text(
        'SELECT id, profile, score, created_at, details FROM risk_assessments WHERE user_id = :uid '
        'ORDER BY created_at DESC, id DESC LIMIT 50'), {'uid': k.id})
    return RiskDurumu(profil=k.risk_profile, gecmis=[
        RiskKaydi(id=rid, profil=profil, puan=puan, tarih=tarih,
                  kaynak=(d or {}).get('kaynak'), detay=(d or {}).get('cevaplar'))
        for rid, profil, puan, tarih, d in rows
    ])


@router.get('/risk-profili', response_model=RiskDurumu, summary='Risk profili ve test geçmişi')
async def risk_durumu(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    return await _risk_durumu(db, k)


@router.post('/risk-profili', response_model=RiskDurumu, summary='Altı risk testi yanıtını kaydet')
async def risk_kaydet(istek: RiskIstegi, k: Kullanici = Depends(aktif_kullanici),
                      db: AsyncSession = Depends(oturum_al)):
    await db.execute(select(Kullanici.id).where(Kullanici.id == k.id).with_for_update())
    puan = sum(istek.cevaplar)
    profil = profil_sec(puan)
    await db.execute(text(
        'INSERT INTO risk_assessments (user_id, answers, score, profile, risk_lambda, details, created_at) '
        'VALUES (:uid, CAST(:cevaplar AS jsonb), :puan, :profil, :katsayi, CAST(:detay AS jsonb), clock_timestamp())'),
        dict(uid=k.id, cevaplar=json.dumps(dict(enumerate(istek.cevaplar, 1))),
             puan=puan, profil=profil, katsayi=KATSAYI[profil],
             detay=json.dumps({'kaynak': istek.kaynak,
                               'cevaplar': [c.model_dump() for c in istek.detay] if istek.detay else None},
                              ensure_ascii=False)))
    await db.execute(update(Kullanici).where(Kullanici.id == k.id).values(risk_profile=profil))
    sonuc = await _risk_durumu(db, k)
    await db.commit()
    return sonuc


@router.delete('/risk-profili/{kayit_id}', response_model=RiskDurumu, summary='Geçmişten bir test kaydını sil')
async def risk_sil(kayit_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici),
                   db: AsyncSession = Depends(oturum_al)):
    """Kayıt silinince profil, kalan en yeni teste göre yeniden belirlenir (hiç kalmazsa varsayılan: dengeli)."""
    await db.execute(select(Kullanici.id).where(Kullanici.id == k.id).with_for_update())
    silinen = await db.execute(text('DELETE FROM risk_assessments WHERE id = :id AND user_id = :uid RETURNING id'),
                               {'id': kayit_id, 'uid': k.id})
    if silinen.first() is None:
        raise HTTPException(404, 'Kayıt bulunamadı')
    son = await db.scalar(text('SELECT profile FROM risk_assessments WHERE user_id = :uid '
                               'ORDER BY created_at DESC, id DESC LIMIT 1'), {'uid': k.id})
    await db.execute(update(Kullanici).where(Kullanici.id == k.id).values(risk_profile=son or 'dengeli'))
    await db.refresh(k)
    sonuc = await _risk_durumu(db, k)
    await db.commit()
    return sonuc


# ── FR-011: şifre sıfırlama ───────────────────────────────────────────────────
GENEL = 'Bu bilgiyle bir hesap varsa birkaç saniye içinde kod gelir'


@router.post('/sifre-sifirla', response_model=Mesaj, summary='Şifre sıfırlama 1: kod gönder (FR-011)')
async def sifre_sifirla(istek: SifirlamaIstegi, db: AsyncSession = Depends(oturum_al)):
    """Hesabın var olup olmadığı SÖYLENMEZ: her durumda aynı yanıt (hesap taraması yapılamasın)."""
    k, kanal = await _kullanici_bul(db, istek.kimlik)
    if k is not None and k.status == 'active' and (kanal != 'sms' or k.phone_verified_at is not None):
        try:
            await _kod_gonder(db, k, 'reset', kanal)
            await db.commit()
        except HTTPException:                                      # 60 sn dolmadıysa da aynı yanıt
            pass
    return Mesaj(mesaj=GENEL)


@router.post('/sifre-sifirla/dogrula', response_model=SifirlamaTokenYaniti, summary='Şifre sıfırlama 2: kod → 10 dk token')
async def sifre_sifirla_dogrula(istek: SifirlamaKodIstegi, db: AsyncSession = Depends(oturum_al)):
    k, kanal = await _kullanici_bul(db, istek.kimlik)
    if (k is None or (kanal == 'sms' and k.phone_verified_at is None)
            or not await _kod_dogru(db, k, 'reset', kanal, istek.kod)):
        await db.commit()                                          # yanlış deneme sayısı kaydedilsin
        raise HTTPException(400, 'Kod hatalı veya süresi dolmuş')
    await db.commit()                                              # kod kullanıldı
    return SifirlamaTokenYaniti(sifirlama_token=sifirlama_token_uret(k.id, k.password_hash))


@router.post('/sifre-sifirla/yeni', response_model=Mesaj, summary='Şifre sıfırlama 3: yeni şifre (FR-011, FR-002)')
async def sifre_sifirla_yeni(istek: YeniSifreIstegi, db: AsyncSession = Depends(oturum_al)):
    import jwt as _jwt
    try:
        uid, iz = sifirlama_token_coz(istek.sifirlama_token)
    except _jwt.InvalidTokenError:
        raise HTTPException(400, 'Sıfırlama süresi doldu, baştan başla') from None
    k = await db.get(Kullanici, uid)
    if k is None or iz != sifre_izi(k.password_hash):              # token zaten kullanılmış
        raise HTTPException(400, 'Sıfırlama süresi doldu, baştan başla')
    eksik = sifre_eksikleri(istek.yeni_sifre)
    if eksik:
        raise HTTPException(422, {'mesaj': 'Şifre kurala uymuyor', 'eksik': eksik})
    if sifre_dogru(istek.yeni_sifre, k.password_hash):
        raise HTTPException(422, {'mesaj': 'Yeni şifre eskisiyle aynı olamaz'})
    k.password_hash = sifre_hashle(istek.yeni_sifre)
    k.failed_logins, k.locked_until = 0, None                      # kilit de açılır
    await db.execute(update(GirisOturumu).where(GirisOturumu.user_id == k.id, GirisOturumu.revoked_at.is_(None))
                     .values(revoked_at=simdi()))                  # açık oturumlar kapanır: eski şifre her yerde biter
    await db.commit()
    return Mesaj(mesaj='Şifren değişti; yeni şifrenle giriş yapabilirsin')
