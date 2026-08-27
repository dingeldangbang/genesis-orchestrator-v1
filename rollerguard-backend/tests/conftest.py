"""RollerGuard-Backend – pytest-Konfiguration.

Isoliert Persistenz (rollerguard.db, learning.json) in ein Temp-Verzeichnis,
BEVOR die Backend-Module importiert werden (Env-Vars werden beim Import
gelesen). Der Backend-Root liegt auf sys.path, da die Module paket-relativ
importieren (agents/, services/).
"""
from __future__ import annotations

import os
import sys
import tempfile

BACKEND_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND_ROOT)

_TMPDIR = tempfile.mkdtemp(prefix="rollerguard-test-")
os.environ["ROLLERGUARD_DB"] = os.path.join(_TMPDIR, "test.db")
os.environ["ROLLERGUARD_LEARNING_DB"] = os.path.join(_TMPDIR, "learning.json")
