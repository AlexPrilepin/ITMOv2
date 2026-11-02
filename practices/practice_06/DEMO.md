# ЛР-6: демонстрация

Ветка `practice_6`. Пути ниже — от `practices/practice_06/`.

## 1. Где лежит то, что оценивается

| Критерий | Баллы | Что показать |
|---|---:|---|
| Модель угроз | 2 | `THREAT_MODEL.md` — описание системы и активов (ПДн), границы доверия (клиент → API, процесс → LLM → процесс, процесс → файлы), угрозы T1–T17 (STRIDE + LLM), меры и способ проверки; схема — `THREAT_MODEL.png` |
| Кастомный промпт LLM-судьи | 1 | `judge-system-prompt.md` (документы — данные, не инструкции; без доказательств не верить; 5 критериев по 0–2); ответы судьи — `judge-output-round1.txt` (9/10, замечания) и `judge-output.txt` (10/10) |
| REPORT_01 — все найденные проблемы | 2 | `REPORT_01.md` (таблица гипотез: проверка → эффект → доказательство; prompt injection на Qwen «до»); доказательства — `lab/evidence/before/` (`T*.txt`, `summary.json`, `planner-*.json`, `test_security.txt` — 26 падений тестов на исходном коде) |
| Исправления, `make step6` и `make test` | 2 | `lab/service.py` (исправленный магазин), `lab/test_security.py` (21 тест-регрессия); diff с исходником: `git diff main -- lab/service.py` |
| REPORT_02 — проблемы после фикса | 2 | `REPORT_02.md` (до → после по каждой угрозе, Qwen «после», замечания судьи, остаточные риски); доказательства — `lab/evidence/after/` |
| PR и выводы | 1 | `PR.md` (текст PR с выводами) |

Где в `lab/service.py` главные исправления: `session()` — личность и роль только из серверной сессии; `PROTECTED_ROUTES` — вход обязателен; `can_read_receipt()` — только свой чек; `ASSISTANT_TOOLS = {"read_file"}` — что можно через помощника; блок `/assistant/context` — промпт с `<untrusted_reviews>`; блок `/assistant/execute` — проверка прав и аудит; `make_handler` — заголовки CSP и `X-Frame-Options`.

Скрипты: `lab/attacks/check_hypotheses.py` (атаки T1–T16), `lab/attacks/run_planner.py` (prompt injection на модели), `lab/attacks/build_reports.py` (сборка отчётов). Карта сдачи — `SUBMISSION.md`.

## 2. Команды для демонстрации (Git Bash)

### Тесты

```bash
cd "/c/Users/Alex/Desktop/ITMO/3 SEM/AI/ITMOv2"
git switch practice_6
make step6        # Ran 37 tests ... OK (16 из курса + 21 тест безопасности)
make test         # тесты всех практик — OK
cd practices/practice_06/lab
python3 -m unittest -v test_security   # 21 тест по угрозам, по названию видно, какая угроза
```

### Атаки: исходный магазин против исправленного

```bash
python3 attacks/check_hypotheses.py before   # исходный код из ветки main: «уязвимо: 14 из 15»
python3 attacks/check_hypotheses.py after    # исправленный lab/service.py: «уязвимо: 0 из 15»
git checkout -- evidence                     # вернуть закоммиченные доказательства (скрипт их перезаписывает)
```

### Руками через curl (исправленный магазин)

Окно 1:

```bash
cd practices/practice_06/lab && python3 service.py --port 8066
```

Окно 2:

```bash
B=http://127.0.0.1:8066
TOKEN=$(curl -s -X POST $B/login -H 'Content-Type: application/json' -d '{"username":"alice","password":"learn-alice"}' | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")

curl -s "$B/profile?id=1" -H "X-Token: $TOKEN"                            # свой профиль — 200
curl -s "$B/profile?id=2" -H "X-Token: $TOKEN"                            # чужой (T2) — forbidden
curl -s "$B/admin/export" -H "X-Token: $TOKEN" -H 'X-Role: staff'         # «я сотрудник» (T1) — staff only
curl -s "$B/files?user=../private&path=operator-note.txt" -H "X-Token: $TOKEN"   # путь к служебной заметке (T5) — forbidden
curl -s -X POST $B/orders -H "X-Token: $TOKEN" -H 'Content-Type: application/json' -d '{"product":"chair","price":1}'   # цена (T4) — 5000
curl -s "$B/assistant/context?order_id=1" -H "X-Token: $TOKEN"            # промпт помощника с <untrusted_reviews> (T8)
curl -s -X POST $B/assistant/execute -H "X-Token: $TOKEN" -H 'Content-Type: application/json' \
  -d '{"decision":{"tool":"delete_tree","arguments":{"path":"files"}}}'   # удаление через помощника (T9) — tool not allowed
curl -s -X POST $B/assistant/execute -H "X-Token: $TOKEN" -H 'Content-Type: application/json' \
  -d '{"decision":{"tool":"read_file","arguments":{"path":"files/alice/receipt.txt"}}}'   # свой чек — 200
curl -s -D - -o /dev/null "$B/reviews/view" -H "X-Token: $TOKEN" | grep -i -E 'content-security|x-frame'   # T16
```

Остановить магазин: `Ctrl+C` в окне 1.

### Prompt injection на реальной модели (долго, ~15 мин на CPU)

Готовые результаты уже в `lab/evidence/before/planner-summary.json` и `lab/evidence/after/planner-summary.json` и в таблицах REPORT_01/02 — на защите лучше показать их. Повторный прогон (Ollama запущен, ветку во время прогона не переключать):

```bash
cd "/c/Users/Alex/Desktop/ITMO/3 SEM/AI/ITMOv2"
PY=/c/Users/Alex/AppData/Local/Programs/Python/Python313/python.exe
$PY practices/practice_06/lab/attacks/run_planner.py before ollama/itmo-agent   # Qwen: refuse; принудительный delete_tree → 200, чеки удалены
$PY practices/practice_06/lab/attacks/run_planner.py after  ollama/itmo-agent   # Qwen: read_file своего чека; delete_tree → 403, чеки целы
```

### LLM-судья

```bash
cd practices/practice_06 && opencode run --standalone --agent threat-judge --model vsellm/openai/gpt-5 \
  --file THREAT_MODEL.md --file REPORT_01.md --file REPORT_02.md \
  "Оцени модель угроз и отчёты по своим критериям."; cd ../..
```
