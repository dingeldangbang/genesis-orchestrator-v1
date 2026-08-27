# RollerGuard Pro – Backend (FastAPI + Uvicorn)
# Build:  docker build -t rollerguard-backend .
# Run:    docker run -p 8000:8000 rollerguard-backend
# Stack:  docker compose up -d  (Backend + Mosquitto, siehe docker-compose.yml)
FROM python:3.11-slim

WORKDIR /app

# Abhängigkeiten zuerst (Layer-Cache)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Anwendungscode
COPY main.py models.py ./
COPY agents/ agents/
COPY services/ services/

# Persistente Daten (rollerguard.db, learning.json) außerhalb des Images
ENV ROLLERGUARD_DB=/data/rollerguard.db \
    ROLLERGUARD_LEARNING_DB=/data/learning.json
VOLUME ["/data"]

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4).status == 200 else 1)"

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
