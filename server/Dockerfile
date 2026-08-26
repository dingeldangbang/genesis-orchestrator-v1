# DinGelSchwinG NEXUS-BUILDER – Plattform-Dienste (ein Image, 4 Einstiege)
#
#   docker build -t dgs-platform -f server/Dockerfile .
#   docker run dgs-platform python server/app.py            # Auth
#   docker run dgs-platform python server/pty_bridge.py     # PTY
#   ... (oder docker compose up)

FROM python:3.11-slim

WORKDIR /app

COPY server/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY server/ ./server/

ENV AUTH_PORT=5000 PTY_PORT=8765 DISCOVERY_PORT=8766 STATUS_PORT=8767
EXPOSE 5000 8765 8766 8767

CMD ["python", "server/app.py"]
