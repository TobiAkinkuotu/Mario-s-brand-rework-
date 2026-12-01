"""
Vercel Serverless Function entry point for Mario Collections API.
Reuses MarioAPIHandler from server.py with /tmp SQLite storage for Vercel's read-only filesystem.
"""

import os
import sys

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

os.environ.setdefault("MARIO_DB_PATH", "/tmp/mario_collections.db")

from server import MarioAPIHandler, init_db  # noqa: E402

init_db()


class handler(MarioAPIHandler):
    pass
