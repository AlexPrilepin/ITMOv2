"""Проверка и запуск без установки пакетов."""
import os
from pathlib import Path
import subprocess
import sys
import webbrowser
import zipfile
from server import ROOT, create
from evidence import capture, SCENES

PROOF = ROOT / 'proof'


def tests():
    env = dict(os.environ, PYTHONUTF8='1', PYTHON=sys.executable, NO_COLOR='1')
    env.pop('MUTATION', None)
    ok = True
    with (PROOF/'tests.txt').open('w',encoding='utf-8') as log:
        for cmd in (['node','--test','tests/client.test.mjs'],[sys.executable,'-m','unittest','-v','test_api']):
            title=' '.join([Path(cmd[0]).name]+cmd[1:])
            print(title,flush=True)
            result=subprocess.run(cmd,cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,encoding='utf-8',errors='replace',timeout=60)
            print(title,result.stdout,sep='\n',file=log)
            print(result.stdout,flush=True)
            ok &= result.returncode==0
    return ok


def pack():
    target=ROOT/'Lab8-submit.zip'
    files=['README.md','AI.md','CONTRIBUTING.md','.gitignore','server.py','test_api.py','evidence.py','run.py','START.cmd']
    with zipfile.ZipFile(target,'w',zipfile.ZIP_DEFLATED) as archive:
        for name in files:
            archive.write(ROOT/name,name)
        for directory in ['web','prototype','tests']:
            for item in sorted((ROOT/directory).rglob('*')):
                if item.is_file() and item.suffix in {'.js','.mjs','.html','.css','.txt','.png','.md'}:
                    archive.write(item,item.relative_to(ROOT))
        for rel in ['tests.txt','mutation.txt','screens.md',*(f'screens/{key}.png' for key in SCENES)]:
            archive.write(PROOF/rel,'proof/'+rel)
    return target


def main():
    os.chdir(ROOT)
    PROOF.mkdir(exist_ok=True)
    try:
        if not tests():
            raise RuntimeError('Один из тестов упал. Вывод в proof/tests.txt.')
        print('Пройдено 7 клиентских и 3 серверных теста.',flush=True)
        if '--tests' in sys.argv:
            return 0
        print('Собираю снимки в локальном браузере…',flush=True)
        capture(PROOF/'screens')
        with (PROOF/'screens.md').open('w',encoding='utf-8') as doc:
            print('# Семестр · проверка интерфейса\n',file=doc)
            for key,caption in SCENES.items():
                print(f'## {caption}\n\n![{caption}](screens/{key}.png)\n',file=doc)
        print('ГОТОВО. Архив для сдачи:',pack(),flush=True)
    except (OSError,RuntimeError,subprocess.SubprocessError) as err:
        print('Сборка не завершена. Не сдавайте старый архив. Причина:',err,flush=True)
        if '--tests' in sys.argv or '--check' in sys.argv:
            return 1
    if '--check' not in sys.argv:
        with create(ROOT/'demo.sqlite',0,True) as app:
            url=f'http://127.0.0.1:{app.server_port}/'
            print('Планер открыт. Оставьте это окно открытым. Для остановки нажмите Ctrl+C.\n'+url,flush=True)
            webbrowser.open(url)
            try:
                app.serve_forever()
            except KeyboardInterrupt:
                pass
    return 0


if __name__=='__main__':
    sys.exit(main())
