import os
import subprocess
import sys
import webbrowser
from argparse import ArgumentParser

from evidence import SCENES, capture
from server import ROOT, create

PROOF = ROOT / 'proof'


def tests():
    env = dict(os.environ, PYTHONUTF8='1', PYTHON=sys.executable, NO_COLOR='1')
    commands = [
        ['node', '--test', 'tests/client.test.mjs'],
        [sys.executable, '-m', 'unittest', '-v', 'test_api'],
    ]
    PROOF.mkdir(exist_ok=True)
    with (PROOF / 'tests.txt').open('w', encoding='utf-8') as log:
        for cmd in commands:
            title = ' '.join([os.path.basename(cmd[0]), *cmd[1:]])
            result = subprocess.run(cmd, cwd=ROOT, env=env, timeout=60, stdout=subprocess.PIPE,
                                    stderr=subprocess.STDOUT, encoding='utf-8', errors='replace')
            for stream in (log, sys.stdout):
                print(title, result.stdout, sep='\n', file=stream, flush=True)
            result.check_returncode()


def screenshots():
    capture(PROOF / 'screens')
    with (PROOF / 'screens.md').open('w', encoding='utf-8') as doc:
        print('# Семестр · интерфейс', file=doc)
        for key, caption in SCENES.items():
            print(f'\n## {caption}\n\n![{caption}](screens/{key}.png)', file=doc)


def main():
    parser = ArgumentParser()
    flags = parser.add_mutually_exclusive_group()
    flags.add_argument('--tests', action='store_true')
    flags.add_argument('--check', action='store_true')
    opts = parser.parse_args()
    if opts.tests or opts.check:
        tests()
        if opts.check:
            screenshots()
        return
    with create(ROOT / 'demo.sqlite', demo=True) as app:
        url = f'http://127.0.0.1:{app.server_port}/'
        print(url, flush=True)
        webbrowser.open(url)
        try:
            app.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
