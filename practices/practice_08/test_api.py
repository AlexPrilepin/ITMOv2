import json
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from server import create


class TaskAPI(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db = Path(self.tmp.name)/'tasks.sqlite'
        app = create(self.db)
        self.addCleanup(app.server_close)
        self.addCleanup(app.shutdown)
        threading.Thread(target=app.serve_forever, daemon=True).start()
        self.url = f'http://127.0.0.1:{app.server_port}/api/tasks'

    def call(self, data=None, key=''):
        req = Request(self.url+key, None if data is None else json.dumps(data).encode(),
                      {'Content-Type':'application/json'}, method='PUT' if key else 'POST' if data else 'GET')
        with urlopen(req, timeout=4) as r:
            return json.load(r)

    def test_create_and_edit(self):
        self.assertEqual(self.call(), {'tasks':[]})
        task = self.call({'title':'  Лаба 7 ', 'subject':'ИИ'})['task']
        self.assertEqual(task, dict(id=1,title='Лаба 7',subject='ИИ',due='',status='todo'))
        task['status'] = 'done'
        self.call(task,'/1')
        self.assertEqual(self.call()['tasks'],[task])

    def test_reject(self):
        for bad in [dict(subject=''),dict(title=' x '),dict(due='2026-02-30'),dict(status='x')]:
            with self.assertRaises(HTTPError) as err:
                self.call({'title':'Лаба 7', 'subject':'ИИ', **bad})
            self.assertEqual(err.exception.code,400)
        self.assertEqual(self.call()['tasks'],[])

    def test_missing(self):
        with self.assertRaises(HTTPError) as err:
            self.call(dict(title='Лаба 7',subject='ИИ'),'/55')
        self.assertEqual(err.exception.code,404)
