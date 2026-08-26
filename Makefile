# DinGelSchwinG NEXUS-BUILDER – Makefile
# make install / build / up / down / logs / reset / test

VENV      := .gui-venv
PY        := $(VENV)/bin/python
PIP       := $(VENV)/bin/pip
SERVICES  := server/app.py server/pty_bridge.py server/discovery.py server/status_board.py
PIDDIR    := .pids
LOGDIR    := .logs

.PHONY: install build up down logs reset test test-suite test-stress test-chain

$(VENV)/bin/python:
	python3 -m venv $(VENV)
	$(PIP) install --upgrade pip
	$(PIP) install -r server/requirements.txt

install: $(VENV)/bin/python
	npm ci
	$(PIP) install -r server/requirements.txt

build:
	npm run build

up:
	./start.sh

down:
	./start.sh stop

logs:
	@for f in $(LOGDIR)/*.log; do [ -f "$$f" ] && { echo "===== $$f ====="; tail -n 20 "$$f"; }; done

reset:
	rm -f data.db data.db-wal data.db-shm
	@echo "SQLite-DB zurückgesetzt (data.db)"

test: test-suite test-stress test-chain
	@echo "Alle Test-Suiten grün."

test-suite: $(VENV)/bin/python
	$(PY) tests/suite.py

test-stress: $(VENV)/bin/python
	$(PY) tests/stress.py

test-chain: $(VENV)/bin/python
	$(PY) tests/chain.py
