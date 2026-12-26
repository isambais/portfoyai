"""Veritabanı tabloları (ORM). Tabloları schema.sql oluşturur; burada yalnızca eşlenir.

Sütun adları schema.sql ile birebir aynıdır (İngilizce); Python sınıf adları Türkçedir.
"""
import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, LargeBinary, SmallInteger, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Taban(DeclarativeBase):
    pass


class Kullanici(Taban):
    __tablename__ = 'users'
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    full_name: Mapped[str] = mapped_column(Text)
    email_enc: Mapped[bytes] = mapped_column(LargeBinary)
    email_hash: Mapped[bytes] = mapped_column(LargeBinary)
    phone_enc: Mapped[bytes] = mapped_column(LargeBinary)
    phone_hash: Mapped[bytes] = mapped_column(LargeBinary)
    password_hash: Mapped[str] = mapped_column(Text)
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    phone_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    role: Mapped[str] = mapped_column(Text, default='user')
    risk_profile: Mapped[str] = mapped_column(Text, default='dengeli')
    language: Mapped[str] = mapped_column(Text, default='tr')
    theme: Mapped[str] = mapped_column(Text, default='system')
    failed_logins: Mapped[int] = mapped_column(SmallInteger, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(Text, default='pending')
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DogrulamaKodu(Taban):
    __tablename__ = 'verification_codes'
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'))
    channel: Mapped[str] = mapped_column(Text)               # email | sms
    purpose: Mapped[str] = mapped_column(Text)               # register | login | reset | contact_change
    code_hash: Mapped[str] = mapped_column(Text)
    attempts: Mapped[int] = mapped_column(SmallInteger, default=0)
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class GirisOturumu(Taban):
    __tablename__ = 'sessions'
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'))
    refresh_token_hash: Mapped[str] = mapped_column(Text, unique=True)
    device_label: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class OnayBelgesi(Taban):
    __tablename__ = 'consent_documents'
    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    kind: Mapped[str] = mapped_column(Text)                  # kvkk | disclaimer
    version: Mapped[str] = mapped_column(Text)
    body_sha256: Mapped[str] = mapped_column(Text)
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class KullaniciOnayi(Taban):
    __tablename__ = 'user_consents'
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    document_id: Mapped[int] = mapped_column(ForeignKey('consent_documents.id'), primary_key=True)
    accepted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ── Piyasa ve portföy ─────────────────────────────────────────────────────────
from decimal import Decimal                                    # noqa: E402

from datetime import date                                       # noqa: E402

from sqlalchemy import Boolean, Date, Numeric                   # noqa: E402
from sqlalchemy.dialects.postgresql import JSONB as JSONB_      # noqa: E402


class Varlik(Taban):
    __tablename__ = 'assets'
    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    symbol: Mapped[str] = mapped_column(Text, unique=True)
    name: Mapped[str] = mapped_column(Text)
    asset_type: Mapped[str] = mapped_column(Text)
    sector: Mapped[str | None] = mapped_column(Text)
    quote_currency: Mapped[str] = mapped_column(Text, default='TRY')
    tradable: Mapped[bool] = mapped_column(Boolean, default=True)


class Portfoy(Taban):
    __tablename__ = 'portfolios'
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'))
    name: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(Text)                   # virtual | real
    initial_capital: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    cash: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal('0'))
    auto_topup_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))    # FR-032
    auto_topup_day: Mapped[int | None] = mapped_column(SmallInteger)
    auto_topup_since: Mapped['date | None'] = mapped_column(Date)
    model_config: Mapped[dict | None] = mapped_column(JSONB_)   # FR-028: izlenen model {"model": "maks_sharpe"}
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PortfoyEvreni(Taban):
    __tablename__ = 'portfolio_universe'
    portfolio_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('portfolios.id', ondelete='CASCADE'), primary_key=True)
    asset_id: Mapped[int] = mapped_column(ForeignKey('assets.id'), primary_key=True)


class NakitHareketi(Taban):
    __tablename__ = 'cash_movements'
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    portfolio_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('portfolios.id', ondelete='CASCADE'))
    kind: Mapped[str] = mapped_column(Text)                   # initial | topup | auto_topup
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    card_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('virtual_cards.id', ondelete='SET NULL'))  # v1.4


class SanalKart(Taban):
    """Cüzdan → Kartlarım (v1.4). Gerçek kart değildir; son 4 hane rastgele üretilir."""
    __tablename__ = 'virtual_cards'
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    portfolio_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('portfolios.id', ondelete='CASCADE'))
    name: Mapped[str] = mapped_column(Text)
    color: Mapped[str] = mapped_column(Text)
    last4: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    design: Mapped[str] = mapped_column(Text, default='klasik')                     # v1.5
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)                   # v1.5
    monthly_limit: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))            # v1.5
    network: Mapped[str] = mapped_column(Text, default='troy')                       # v1.6


# ── Pozisyonlar, emirler ve işlemler (FR-035, FR-036, FR-129) ────────────────
from datetime import date                                       # noqa: E402

from sqlalchemy import Date                                     # noqa: E402
from sqlalchemy.dialects.postgresql import JSONB                # noqa: E402


class Pozisyon(Taban):
    __tablename__ = 'holdings'
    portfolio_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('portfolios.id', ondelete='CASCADE'), primary_key=True)
    asset_id: Mapped[int] = mapped_column(ForeignKey('assets.id'), primary_key=True)
    quantity: Mapped[Decimal] = mapped_column(Numeric(20, 6))
    avg_cost_try: Mapped[Decimal | None] = mapped_column(Numeric(18, 6))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Emir(Taban):
    __tablename__ = 'orders'
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    portfolio_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('portfolios.id', ondelete='CASCADE'))
    asset_id: Mapped[int] = mapped_column(ForeignKey('assets.id'))
    side: Mapped[str] = mapped_column(Text)                   # buy | sell
    amount_try: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    quantity: Mapped[Decimal | None] = mapped_column(Numeric(20, 6))
    status: Mapped[str] = mapped_column(Text, default='pending')   # pending | executed | cancelled | rejected
    order_date: Mapped[date] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    executed_on: Mapped[date | None] = mapped_column(Date)
    rebalance_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('rebalances.id'))
    reject_reason: Mapped[str | None] = mapped_column(Text)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Uygulama(Taban):
    """Bir öneri uygulaması ya da serbest al/sat (rebalances)."""
    __tablename__ = 'rebalances'
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    portfolio_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('portfolios.id', ondelete='CASCADE'))
    recommendation_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    kind: Mapped[str] = mapped_column(Text)                   # applied | edited | manual
    confirmed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    executed_on: Mapped[date] = mapped_column(Date)
    old_weights: Mapped[dict] = mapped_column(JSONB)
    new_weights: Mapped[dict] = mapped_column(JSONB)
    total_cost_try: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal('0'))
    value_before_try: Mapped[Decimal] = mapped_column(Numeric(16, 2))


class Islem(Taban):
    """Bir uygulamanın içindeki tek bir al / sat (trades)."""
    __tablename__ = 'trades'
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    rebalance_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('rebalances.id', ondelete='CASCADE'))
    asset_id: Mapped[int] = mapped_column(ForeignKey('assets.id'))
    side: Mapped[str] = mapped_column(Text)
    quantity: Mapped[Decimal] = mapped_column(Numeric(20, 6))
    price_try: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    commission_try: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal('0'))
    slippage_try: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal('0'))
    tax_try: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal('0'))
