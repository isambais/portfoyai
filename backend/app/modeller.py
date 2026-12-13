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

from sqlalchemy import Boolean, Numeric                         # noqa: E402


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
