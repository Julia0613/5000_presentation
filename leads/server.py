"""Form handler for the NEGRONI landing page. Run behind the company's HTTPS proxy."""
import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import logging
import os
import re
import sqlite3
import threading
import time
from urllib.parse import urlparse
from urllib.request import Request, urlopen

PATH = '/api/negroni/lead'
DB_PATH = os.environ.get('NEGRONI_LEADS_DB', 'leads.sqlite3')
SHEET_URL = os.environ.get('NEGRONI_SHEETS_URL', '')
SHEET_KEY = os.environ.get('NEGRONI_SHEETS_KEY', '').encode()
ORIGINS = set(filter(None, os.environ.get(
    'NEGRONI_ORIGINS', 'https://julia0613.github.io,https://demiand.ru'
).split(',')))
EMAIL = re.compile(r'^[A-Za-z0-9][A-Za-z0-9.!#$%&\x27*+/=?^_`{|}~-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$')
PHONE = re.compile(r'^\+7[0-9]{10}$')
MAX_BODY = 2048


def sync_sheets(connection):
    rows = connection.execute(
        'SELECT id, email, phone FROM leads WHERE exported_at IS NULL ORDER BY id LIMIT 20'
    ).fetchall()
    for lead_id, email, phone in rows:
        payload = json.dumps({'ts': int(time.time()), 'email': email, 'phone': phone})
        signature = hmac.new(SHEET_KEY, payload.encode(), hashlib.sha256).hexdigest()
        body = json.dumps({'payload': payload, 'signature': signature}).encode()
        request = Request(SHEET_URL, body, {'Content-Type': 'application/json'})
        with urlopen(request, timeout=15) as response:
            result = json.load(response)
        if result.get('ok') is not True:
            raise RuntimeError('Sheets rejected the export')
        with connection:
            connection.execute('UPDATE leads SET exported_at=CURRENT_TIMESTAMP WHERE id=?', (lead_id,))


def export_worker():
    with sqlite3.connect(DB_PATH) as connection:
        while True:
            try:
                sync_sheets(connection)
            except Exception:
                logging.warning('Sheets export failed. Pending leads will be retried.')
            time.sleep(20)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        # Don't write submitted data or query strings to log files.
        pass

    def send_json(self, status, data=None):
        body = b'' if data is None else json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Vary', 'Origin')
        origin = self.headers.get('Origin')
        if origin in ORIGINS:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
        if body:
            self.wfile.write(body)

    def check_origin_and_path(self):
        if self.path != PATH:
            self.send_json(404, {'ok': False})
            return False
        if self.headers.get('Origin') not in ORIGINS:
            self.send_json(403, {'ok': False})
            return False
        return True

    def do_OPTIONS(self):
        if self.check_origin_and_path():
            self.send_json(204)

    def do_POST(self):
        if not self.check_origin_and_path():
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= MAX_BODY or self.headers.get_content_type() != 'application/json':
                raise ValueError()
            values = json.loads(self.rfile.read(length))
            email = values['email'].strip()
            phone = values['phone']
            if (values.get('consent') is not True or not 0 < len(email) <= 254
                    or not EMAIL.fullmatch(email) or not PHONE.fullmatch(phone)):
                raise ValueError()
        except (ValueError, KeyError, TypeError, AttributeError):
            self.send_json(400, {'ok': False})
            return
        try:
            with sqlite3.connect(DB_PATH) as connection:
                connection.execute(
                    'INSERT INTO leads (email, phone) VALUES (?, ?) '
                    'ON CONFLICT(email, phone) DO NOTHING', (email, phone)
                )
        except sqlite3.Error:
            logging.error('Primary storage failed to accept a NEGRONI lead.')
            self.send_json(503, {'ok': False})
            return
        self.send_json(200, {'ok': True})


if __name__ == '__main__':
    os.umask(0o077)
    if SHEET_URL or SHEET_KEY:
        url = urlparse(SHEET_URL)
        if url.scheme != 'https' or url.hostname != 'script.google.com' or len(SHEET_KEY) < 32:
            raise SystemExit('Set a published Apps Script HTTPS URL and a shared key of at least 32 bytes.')
    with sqlite3.connect(DB_PATH) as connection:
        connection.execute('PRAGMA journal_mode=WAL')
        connection.execute('''CREATE TABLE IF NOT EXISTS leads (
            id INTEGER PRIMARY KEY,
            email TEXT COLLATE NOCASE NOT NULL,
            phone TEXT NOT NULL,
            accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            exported_at TEXT,
            UNIQUE (email, phone)
        )''')
    if SHEET_URL:
        threading.Thread(target=export_worker, daemon=True).start()
    port = int(os.environ.get('NEGRONI_LEADS_PORT', '8791'))
    ThreadingHTTPServer(('127.0.0.1', port), Handler).serve_forever()
