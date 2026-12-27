# PortföyAI backend imajı (İP8): API ve günlük zamanlayıcı aynı imajdan çalışır.
# Derleme bağlamı proje KÖKÜDÜR (config/ ve docs/database/ da gerekir):  docker compose build
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1 TZ=Europe/Istanbul

WORKDIR /proj/backend
COPY backend/requirements.txt .
RUN pip install -r requirements.txt

COPY backend/ /proj/backend/
COPY config/ /proj/config/
COPY docs/database/ /proj/docs/database/

# Kök olmayan kullanıcı; data/ ve logs/ compose ile bağlanır
RUN useradd --create-home --uid 1000 portfoyai && mkdir -p /proj/data /proj/logs && chown -R portfoyai /proj
USER portfoyai

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://localhost:8000/health', timeout=4).status == 200 else 1)"
ENV API_WORKERS=2
CMD ["sh", "-c", "python -m app.sema_guncelle && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*' --workers $API_WORKERS"]
