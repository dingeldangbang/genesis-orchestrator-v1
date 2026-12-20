#!/usr/bin/env python3
"""Create or update a SQLite account using Argon2 password hashing."""
from __future__ import annotations
import argparse
import getpass
import os
import sys
sys.path.insert(0, os.path.dirname(__file__))
from common import ROLE_RANK, init_db, upsert_user

def main() -> int:
    parser = argparse.ArgumentParser(description="SQLite-Nutzer sicher anlegen")
    parser.add_argument('--email', required=True)
    parser.add_argument('--name', default='Admin')
    parser.add_argument('--role', default='L5', choices=sorted(ROLE_RANK))
    args = parser.parse_args()
    password = os.environ.get('USER_PASSWORD') or getpass.getpass('Passwort (mind. 10 Zeichen): ')
    if len(password) < 10:
        print('FEHLER: Passwort muss mindestens 10 Zeichen lang sein.', file=sys.stderr)
        return 1
    init_db()
    upsert_user(args.email, args.name, args.role, password)
    print(f'OK: Nutzer {args.email} ({args.role}) gespeichert.')
    return 0
if __name__ == '__main__':
    raise SystemExit(main())
