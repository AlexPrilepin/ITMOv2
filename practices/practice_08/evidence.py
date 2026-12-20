"""Снимки в установленном Edge или Chrome. Данные принадлежат только временному серверу."""
import os
import shutil
import subprocess
import tempfile
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from server import Handler, ROOT, WEB, init

SCENES = {
    '01-empty': 'Пустая доска',
    '02-input': 'Ввод данных',
    '03-loading': 'Ожидание ответа, задержка в тесте',
    '04-error': 'Повторная попытка после тестового HTTP 503',
    '05-saved': 'Создание записи с проверкой в SQLite',
    '06-mobile': 'Форма на узком экране',
    '07-board': 'Доска с демонстрационными данными',
}


class Capture(Handler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if path[1:] in SCENES:
            html = (WEB / 'index.html').read_text(encoding='utf-8')
            html = html.replace('</head>', '<script defer src="/screens.js"></script></head>')
            return self.send_bytes(200, html.encode(), 'text/html; charset=utf-8')
        if path == '/screens.js':
            return self.send_bytes(200, (ROOT/'tests/screens.js').read_bytes(), 'application/javascript; charset=utf-8')
        super().do_GET()

    def do_POST(self):
        if self.path == '/capture-result':
            n = int(self.headers.get('Content-Length',0))
            if not 0 < n <= 1000:
                return self.reply(400, {})
            self.server.result = self.rfile.read(n).decode('utf-8')
            return self.reply(200, {})
        super().do_POST()


def installed_browser():
    for key in ('ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'):
        if key not in os.environ:
            continue
        for rel in ('Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe'):
            path=Path(os.environ[key])/rel
            if path.is_file():
                return str(path)
    for cmd in ['msedge','chrome','google-chrome','chromium']:
        if shutil.which(cmd):
            return shutil.which(cmd)
    raise RuntimeError('Не найден Edge или Chrome. Приложение и тесты доступны без автоснимков.')


def capture(folder):
    browser=installed_browser()
    folder.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp, ThreadingHTTPServer(('127.0.0.1',0),Capture) as app:
        threading.Thread(target=app.serve_forever,daemon=True).start()
        try:
            for scene in SCENES:
                app.result=''
                app.db=Path(tmp)/(scene+'.sqlite')
                init(app.db,scene=='07-board')
                size='390,860' if scene=='06-mobile' else '1320,970'
                output=Path(tmp)/(scene+'.png')
                args=[browser,'--headless','--disable-background-networking','--no-first-run','--no-default-browser-check',
                      '--user-data-dir='+str(Path(tmp)/'profile'),'--hide-scrollbars','--force-device-scale-factor=1',
                      '--window-size='+size,'--virtual-time-budget=3000','--screenshot='+str(output),
                      f'http://127.0.0.1:{app.server_port}/'+scene]
                result=subprocess.run(args,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=35)
                if result.returncode or app.result != 'PASS '+scene or not output.exists() or output.read_bytes()[:8] != b'\x89PNG\r\n\x1a\n':
                    raise RuntimeError(app.result if app.result.startswith('FAIL') else 'Нет подтверждённого снимка '+scene+' в '+Path(browser).name)
                shutil.copyfile(output,folder/output.name)
                print(app.result,flush=True)
        finally:
            app.shutdown()
