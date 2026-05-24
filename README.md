# ReviewAgent

A Django 5.x single-page AI review writer that keeps the Gemma API URL on the server, streams generated text to the browser, and logs completed generations in SQLite.

## Quick Start

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 127.0.0.1:8000
```

Open `http://127.0.0.1:8000/`.

The app is currently configured for LM Studio:

```python
AI_CHAT_COMPLETIONS_URL = "http://192.168.1.2:1234/v1/chat/completions"
AI_MODEL = "google/gemma-4-e2b"
AI_AUTHORIZATION_TOKEN = ""
```

If you later enable an API key or proxy token, set `AI_AUTHORIZATION_TOKEN` to a bearer value. It stays backend-only and is never exposed to the browser.
