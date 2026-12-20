import argparse
import json
import re
import sqlite3
from contextlib import closing
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from mimetypes import guess_type

ROOT = Path(__file__).resolve().parent
WEB = ROOT / 'web'
STATES = ('todo', 'doing', 'done')


def validate(obj):
    if not isinstance(obj, dict):
        raise ValueError('Ожидался объект задачи.')
    out = {}
    for name, label, minimum, limit in [('title', 'Название', 3, 90), ('subject', 'Предмет', 2, 36)]:
        value = obj.get(name)
        if not isinstance(value, str) or not minimum <= len(value.strip()) <= limit:
            raise ValueError(f'{label} должно содержать от {minimum} до {limit} символов.')
        out[name] = value.strip()
    due = obj.get('due', '')
    if not isinstance(due, str) or due and not re.fullmatch(r'\d{4}-\d{2}-\d{2}', due):
        raise ValueError('Укажите дату в формате ГГГГ-ММ-ДД.')
    if due:
        try:
            date.fromisoformat(due)
        except ValueError:
            raise ValueError('Некорректная дата.') from None
    status = obj.get('status', 'todo')
    if status not in STATES:
        raise ValueError('Выберите статус из списка.')
    return (out['title'], out['subject'], due, status)


def connect(db):
    con = sqlite3.connect(db)
    con.row_factory = sqlite3.Row
    return con


def init(db, demo=False):
    first = not Path(db).exists()
    with closing(connect(db)) as con, con:
        con.execute('CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY AUTOINCREMENT, '
                    'title TEXT, subject TEXT, due TEXT, status TEXT)')
        if demo and first:
            for title, subject, days, state in [
                ('Собрать прототип в Figma', 'Дизайн', -3, 'done'),
                ('Прочитать главу про индексы', 'Базы данных', 6, 'todo'),
                ('Разобрать задания к коллоквиуму', 'Математика', 3, 'doing'),
                ('Подготовить слайды к семинару', 'Английский', 4, 'todo'),
                ('Сдать эссе о технологиях', 'Английский', -1, 'done'),
                ('Настроить ревью в n8n', 'ИИ-инструменты', 0, 'doing'),
                ('Решить задачи на производные', 'Математика', 1, 'todo')]:
                due = (date.today()+timedelta(days=days)).isoformat()
                con.execute('INSERT INTO tasks(title,subject,due,status) VALUES(?,?,?,?)',
                            (title, subject, due, state))


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, data):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_bytes(code, body, 'application/json; charset=utf-8')

    def send_bytes(self, code, body, mime):
        self.send_response(code)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/favicon.ico':
            return self.send_bytes(204, b'', 'image/x-icon')
        if path == '/api/tasks':
            with closing(connect(self.server.db)) as con:
                rows = con.execute('SELECT * FROM tasks ORDER BY id DESC')
                return self.reply(200, {'tasks': [dict(r) for r in rows]})
        asset = (WEB / ('index.html' if path == '/' else path.lstrip('/'))).resolve()
        if WEB in asset.parents and asset.is_file():
            return self.send_bytes(200, asset.read_bytes(), guess_type(str(asset))[0] or 'application/octet-stream')
        self.reply(404, {'error': 'Не найдено.'})

    def write_task(self):
        path = urlsplit(self.path).path
        match = re.fullmatch(r'/api/tasks/([1-9][0-9]{0,14})', path)
        if not (self.command == 'POST' and path == '/api/tasks' or self.command == 'PUT' and match):
            return self.reply(404, {'error': 'Не найдено.'})
        if self.headers.get_content_type() != 'application/json':
            return self.reply(415, {'error': 'Нужен JSON.'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 8192:
                raise ValueError('Проверьте размер запроса.')
            values = validate(json.loads(self.rfile.read(length)))
        except (json.JSONDecodeError, UnicodeError):
            return self.reply(400, {'error': 'Некорректный JSON.'})
        except ValueError as exc:
            return self.reply(400, {'error': str(exc)})
        with closing(connect(self.server.db)) as con, con:
            if match:
                key = int(match[1])
                res = con.execute('UPDATE tasks SET title=?,subject=?,due=?,status=? WHERE id=?', (*values,key))
                if not res.rowcount:
                    return self.reply(404, {'error': 'Задача не найдена.'})
            else:
                key = con.execute('INSERT INTO tasks(title,subject,due,status) VALUES(?,?,?,?)', values).lastrowid
            task = dict(con.execute('SELECT * FROM tasks WHERE id=?',(key,)).fetchone())
        self.reply(200 if match else 201, {'task': task})

    do_POST = do_PUT = write_task


def create(db, port=0, demo=False, host='127.0.0.1'):
    init(db, demo)
    server = ThreadingHTTPServer((host, port), Handler)
    server.db = db
    return server


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--demo', action='store_true', help='Отдельная база с примерами')
    mode.add_argument('--db', type=Path, help='Файл базы задач')
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8080)
    args = parser.parse_args()
    db = args.db or ROOT / ('demo.sqlite' if args.demo else 'tasks.sqlite')
    with create(db, args.port, args.demo, args.host) as app:
        print(f'http://{args.host}:{app.server_port}/', flush=True)
        try:
            app.serve_forever()
        except KeyboardInterrupt:
            pass
