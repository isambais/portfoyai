"""Locust senaryosu (İP9 · NFR-002, NFR-042): gerçekçi bir kullanıcının uygulamada gezinmesi.

Her sanal kullanıcı kendi token'ı ve portföyüyle: ana sayfa (portföy listesi, piyasa özeti, bildirimler),
portföy ekranı (pozisyonlar, performans), öneri ekranı ve varlık listesi. Ağırlıklar uygulamadaki sıklığa göre.
Kullanıcılar arasında 1–3 sn düşünme süresi var (gerçek bir telefon kullanıcısı gibi).
"""
import json
import random
from pathlib import Path

from locust import HttpUser, between, task

TOKENLAR = json.loads(Path(__file__).with_name('tokenlar.json').read_text(encoding='utf-8'))
PF = '/api/v1/portfoyler'


class Kullanici(HttpUser):
    wait_time = between(1, 3)

    def on_start(self):
        k = random.choice(TOKENLAR)
        self.client.headers['Authorization'] = f"Bearer {k['token']}"
        self.pid = k['portfoy']

    @task(5)
    def ana_sayfa(self):
        self.client.get(PF, name='GET /portfoyler')
        self.client.get('/api/v1/piyasa/ozet', name='GET /piyasa/ozet')
        self.client.get('/api/v1/bildirimler', name='GET /bildirimler')

    @task(4)
    def portfoy_ekrani(self):
        self.client.get(f'{PF}/{self.pid}/pozisyonlar', name='GET /pozisyonlar')
        self.client.get(f'{PF}/{self.pid}/performans?donem=1A', name='GET /performans')

    @task(2)
    def oneri(self):
        self.client.get(f'{PF}/{self.pid}/oneri', name='GET /oneri')

    @task(1)
    def varliklar(self):
        self.client.get('/api/v1/varliklar', name='GET /varliklar')
