-- PortföyAI · şema kurallarının testi
-- Çalıştırma: boş bir veritabanında önce schema.sql, sonra bu dosya:
--   psql -d portfoyai_test -f docs/database/schema.sql
--   psql -d portfoyai_test -f docs/database/schema_test.sql
-- Her "T" satırından sonra ya beklenen ERROR ya da beklenen sonuç görünmelidir.
\set ON_ERROR_STOP 0
\pset tuples_only on
-- örnek veri
INSERT INTO users (id, full_name, email_enc, email_hash, phone_enc, phone_hash, password_hash, status)
VALUES ('11111111-1111-1111-1111-111111111111','Isam B.','\x01','\xaa','\x02','\xbb','argon2id$...','active');
SELECT 'T1 aynı e-posta reddedilmeli (FR-001):';
INSERT INTO users (full_name, email_enc, email_hash, phone_enc, phone_hash, password_hash) VALUES ('X Y','\x01','\xaa','\x02','\xcc','h');
SELECT 'T2 portföy 1000 TL altı reddedilmeli (FR-029):';
INSERT INTO portfolios (user_id,name,kind,initial_capital) VALUES ('11111111-1111-1111-1111-111111111111','Az','virtual',500);
INSERT INTO portfolios (id,user_id,name,kind,initial_capital,cash) VALUES ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','Ana portföy','virtual',100000,100000);
INSERT INTO assets (symbol,name,asset_type) VALUES ('THYAO','Türk Hava Yolları','stock'),('XAU_G','Gram altın','gold'),('USDTRY','Dolar','fx');
INSERT INTO model_versions (semver,mlflow_run_id,artifact_uri,config,metrics,trained_at,data_until,status) VALUES ('v1.3.0','r1','s3://m/v1.3.0.onnx','{}','{}','2026-10-01','2026-09-30','live');
SELECT 'T3 ikinci canlı model reddedilmeli:';
INSERT INTO model_versions (semver,mlflow_run_id,artifact_uri,config,metrics,trained_at,data_until,status) VALUES ('v1.4.0','r2','x','{}','{}','2026-11-01','2026-10-30','live');
-- öneri + ağırlıklar (toplam 100)
BEGIN;
INSERT INTO recommendations (id,portfolio_id,rec_date,model_version_id,risk_profile,confidence,explanation,agent_contrib)
VALUES ('33333333-3333-3333-3333-333333333333','22222222-2222-2222-2222-222222222222','2026-11-06',1,'dengeli','high','Açıklama','{}');
INSERT INTO recommendation_weights VALUES ('33333333-3333-3333-3333-333333333333',1,40,40,0.5),('33333333-3333-3333-3333-333333333333',2,30,35,0.4),('33333333-3333-3333-3333-333333333333',3,30,25,0.3);
COMMIT;
SELECT 'T4 tek varlık %45 reddedilmeli (FR-053):';
INSERT INTO recommendation_weights VALUES ('33333333-3333-3333-3333-333333333333',1,0,45,0) ON CONFLICT DO NOTHING;
SELECT 'T5 ağırlık toplamı %80 olan öneri COMMIT anında reddedilmeli (FR-053):';
BEGIN;
INSERT INTO recommendations (id,portfolio_id,rec_date,model_version_id,risk_profile,confidence,explanation,agent_contrib)
VALUES ('44444444-4444-4444-4444-444444444444','22222222-2222-2222-2222-222222222222','2026-11-07',1,'dengeli','high','x','{}');
INSERT INTO recommendation_weights VALUES ('44444444-4444-4444-4444-444444444444',1,40,40,0),('44444444-4444-4444-4444-444444444444',2,35,40,0);
COMMIT;
SELECT count(*) || ' öneri (beklenen 1: %80 olan kaydedilmedi)' FROM recommendations;
SELECT 'T6 yeni öneri gelince eskisi expired olmalı (FR-131):';
BEGIN;
INSERT INTO recommendations (id,portfolio_id,rec_date,model_version_id,risk_profile,confidence,explanation,agent_contrib)
VALUES ('55555555-5555-5555-5555-555555555555','22222222-2222-2222-2222-222222222222','2026-11-09',1,'dengeli','low','x','{}');
INSERT INTO recommendation_weights VALUES ('55555555-5555-5555-5555-555555555555',1,40,30,0),('55555555-5555-5555-5555-555555555555',2,35,40,0),('55555555-5555-5555-5555-555555555555',3,25,30,0);
COMMIT;
SELECT rec_date, status FROM recommendations ORDER BY rec_date;
SELECT 'T7 reddet + sebep (FR-130):';
UPDATE recommendations SET status='rejected', reject_reason='risky', decided_at=now() WHERE id='55555555-5555-5555-5555-555555555555';
SELECT status, reject_reason FROM recommendations WHERE id='55555555-5555-5555-5555-555555555555';
SELECT 'T8 bekleyen öneride sebep olamaz:';
UPDATE recommendations SET reject_reason='cost' WHERE id='33333333-3333-3333-3333-333333333333';
SELECT 'T9 11. aktif alarm reddedilmeli (FR-099):';
INSERT INTO alarms (user_id,kind,asset_id,direction,threshold) SELECT '11111111-1111-1111-1111-111111111111','price_pct',1,'above',5 FROM generate_series(1,10);
INSERT INTO alarms (user_id,kind,asset_id,direction,threshold) VALUES ('11111111-1111-1111-1111-111111111111','price_pct',1,'above',5);
SELECT count(*) || ' aktif alarm' FROM alarms;
SELECT 'T10 denetim kaydı silinememeli (FR-126):';
INSERT INTO audit_log (actor_id,action,target) VALUES ('11111111-1111-1111-1111-111111111111','rollback','v1.2.0');
DELETE FROM audit_log;
SELECT 'T11 kullanıcı silinince verisi gitmeli, audit kalmalı (FR-013):';
DELETE FROM users WHERE id='11111111-1111-1111-1111-111111111111';
SELECT (SELECT count(*) FROM portfolios) || ' portföy, ' || (SELECT count(*) FROM recommendations) || ' öneri, ' || (SELECT count(*) FROM alarms) || ' alarm, ' || (SELECT count(*) FROM audit_log) || ' audit';
