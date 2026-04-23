# TelePulse

TelePulse is a split frontend/backend Telegram scheduling dashboard.

Current stack:

- Frontend: React + Vite in `frontend/`
- Backend: FastAPI + Socket.IO + Telethon in `backend/`
- Saved Telegram sessions: `backend/sessions/`
- Saved message templates: `backend/telepulse.db`

## Project Layout

```text
TelePulse/
  .env
  .env.example
  README.md
  backend/
    main.py
    requirements.txt
    sessions/
    telepulse.db
  frontend/
    package.json
    vite.config.ts
    src/
```

## What The App Does

- Shows Telegram accounts that the backend can access
- Loads only groups/channels where that account can post
- Lets you type a message or choose a saved message template
- Automatically rewrites the message with a local Ollama model right before each Telegram post
- Lets you save reusable message templates in SQLite
- Schedules posting by first run time, repeat interval, jitter, and duration window

## Requirements

- Node.js 20+
- npm
- Python 3.10+
- Telegram API credentials from [my.telegram.org](https://my.telegram.org/)

## Environment Setup

Create a root `.env` file from `.env.example`:

```env
TELEGRAM_API_ID=your_api_id
TELEGRAM_API_HASH=your_api_hash
TELEGRAM_PHONE_NUMBER=+1234567890
```

Notes:

- The backend reads `.env` from the repository root, not from `backend/`.
- `TELEGRAM_PHONE_NUMBER` is optional if you always type the phone number in the UI.
- `LLM_MODEL` is required if you want scheduled Telegram posts to be auto-rewritten by Ollama before sending.
- Do not commit the real `.env`.

Optional Ollama settings:

```env
OLLAMA_BASE_URL=http://127.0.0.1:11434
LLM_MODEL=your_local_model_name
```

When configured, the scheduler rewrites the selected message through your local Ollama server immediately before each Telegram post is sent.

## Backend Setup

Open a terminal in `backend/`:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

Start the backend:

```powershell
uvicorn main:socket_app --host 0.0.0.0 --port 3000
```

The backend will:

- Load Telegram API credentials from the root `.env`
- Load configured Telegram account entries from `.env`
- Create `backend/telepulse.db` if it does not exist
- Scan `backend/sessions/*.session`
- Auto-connect authorized Telegram accounts from those session files

Important:

- "Loaded X Telegram account configuration(s)" means the backend found `ACC1_*`, `ACC2_*`, and similar entries in `.env`.
- It does not guarantee those accounts are actively connected to Telegram yet.
- The frontend now shows both:
  - connected accounts
  - configured accounts that still need a valid session or a successful Telegram connection

If you already have valid Telethon session files in `backend/sessions/`, those accounts should show as connected after backend startup.

## Frontend Setup

Open another terminal in `frontend/`:

```powershell
cd frontend
npm install
npm run dev
```

The Vite dev server runs on:

```text
http://localhost:5174
```

By default, the frontend proxies:

- `/api`
- `/socket.io`

to:

```text
http://localhost:3000
```

## Recommended Local Workflow

Terminal 1:

```powershell
cd backend
.venv\Scripts\activate
uvicorn main:socket_app --host 0.0.0.0 --port 3000
```

Terminal 2:

```powershell
cd frontend
npm install
npm run dev
```

Then open:

```text
http://localhost:5174
```

## If Accounts Do Not Show Up

Use this checklist in order.

### 1. Confirm the backend is really running

You should see something like:

```text
Uvicorn running on http://0.0.0.0:3000
```

### 2. Confirm session files exist

Look inside:

```text
backend/sessions/
```

Valid saved Telethon sessions usually look like:

```text
some_account.session
some_account.session-journal
```

### 3. Confirm the session files match the same API credentials

If the `.session` files were created with a different `TELEGRAM_API_ID` or `TELEGRAM_API_HASH`, the backend may fail to use them correctly.

The Accounts tab now helps here:

- `Connected to Telegram` means the session loaded successfully.
- `Session file found, waiting for successful Telegram connection` means the backend found the `.session` file but could not finish a live Telegram connection.
- `Configured in .env, no session file yet` means the account exists in `.env`, but there is no saved Telethon session file for it yet.

### 4. Confirm the frontend is opened from the Vite dev server

Use:

```text
http://localhost:5174
```

Do not open `frontend/index.html` directly from disk.

### 5. Watch backend logs for API calls

When the frontend loads correctly, you should see not only `/socket.io` traffic, but also API requests such as:

```text
GET /api/accounts
GET /api/logs
GET /api/messages
```

If you only see `/socket.io` and no `/api/*` requests:

- you may be opening the frontend from the wrong origin
- or the frontend may not be using the expected backend URL

### 6. Use an explicit backend URL if needed

If you are not using the Vite dev proxy, set one of these before starting the frontend:

```powershell
$env:VITE_API_BASE_URL="http://localhost:3000"
npm run dev
```

or:

```powershell
$env:VITE_API_PROXY_TARGET="http://localhost:3000"
npm run dev
```

You can also put `VITE_API_BASE_URL` in a frontend `.env` file, or in the repo root `.env`.

### 7. Re-authorize an account from the UI if needed

If old session files are invalid or expired, connect the account again through the UI. The backend will create/update the session file in `backend/sessions/`.

## Message Templates

Saved message templates are stored in:

```text
backend/telepulse.db
```

The frontend lets you:

- type a new message
- save it as a reusable template
- choose an existing saved template later

## Group Filtering

The backend does not return every joined group anymore.

It tries to return only groups/channels where the selected account can actually post. This means the UI should avoid showing chats where the account is present but cannot send messages.

## Development Notes

- Frontend build:

```powershell
cd frontend
npm run build
```

- Frontend type-check:

```powershell
cd frontend
npm run lint
```

- Backend syntax check:

```powershell
cd ..
backend\.venv\Scripts\python.exe -m py_compile backend\main.py
```

## Current Behavior To Know

- Accounts are loaded from saved session files on backend startup
- Message templates persist in SQLite
- Scheduled campaigns are still stored in backend memory for now

That last point means scheduled messages do not survive a backend restart yet, even though accounts and saved templates do.
