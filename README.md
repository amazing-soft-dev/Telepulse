# TelePulse

TelePulse is a split frontend/backend Telegram campaign dashboard.

The repository now follows a cleaner structure:

```text
TelePulse/
├─ backend/
│  ├─ main.py
│  └─ requirements.txt
├─ frontend/
│  ├─ index.html
│  ├─ package.json
│  ├─ tsconfig.json
│  ├─ vite.config.ts
│  └─ src/
├─ .env.example
├─ package.json
└─ server.ts
```

`server.ts` is kept as a legacy Node prototype from the original scaffold. The default workflow is now:

- Frontend: Vite + React in `frontend/`
- Backend: FastAPI + Socket.IO + Telethon in `backend/`
- Root `package.json`: convenience scripts that run the frontend only

## Prerequisites

- Node.js 20+ and npm
- Python 3.10+
- Telegram API credentials from [my.telegram.org](https://my.telegram.org/)

## Environment Setup

Copy `.env.example` to `.env` in the repository root and set:

```env
TELEGRAM_API_ID=your_api_id
TELEGRAM_API_HASH=your_api_hash
TELEGRAM_PHONE_NUMBER=+1234567890
```

The Python backend loads the root `.env` file automatically.

## Development

### Frontend development

Install frontend dependencies:

```bash
cd frontend
npm install
```

Start the Vite dev server:

```bash
npm run dev
```

Or, from the repository root:

```bash
npm run dev
```

By default, the frontend expects the backend at `http://localhost:3000`. The Vite dev server proxies:

- `/api`
- `/socket.io`

If you need a different backend URL during development, set `VITE_API_PROXY_TARGET` before starting the frontend.

### Backend development

Create and activate a virtual environment:

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
```

Install backend dependencies:

```bash
pip install -r requirements.txt
```

Run the backend:

```bash
python main.py
```

The backend serves the API and Socket.IO server on `http://localhost:3000`.

### Recommended local workflow

Run the backend in one terminal:

```bash
cd backend
.venv\Scripts\activate
python main.py
```

Run the frontend in another terminal:

```bash
cd frontend
npm run dev
```

Open the frontend URL printed by Vite, usually `http://localhost:5173`.

## Production

### Frontend production build

Build the frontend bundle:

```bash
cd frontend
npm install
npm run build
```

The production assets will be generated in:

```text
frontend/dist/
```

You can preview the production build locally with:

```bash
cd frontend
npm run preview
```

### Backend production run

Install backend dependencies in a production environment:

```bash
cd backend
pip install -r requirements.txt
```

Run the ASGI app with Uvicorn:

```bash
cd backend
uvicorn main:socket_app --host 0.0.0.0 --port 3000
```

### Production deployment guidance

- Serve `frontend/dist` from a static host, CDN, or reverse proxy.
- Route `/api` and `/socket.io` traffic to the Python backend.
- Keep the frontend and backend on the same public origin when possible to simplify cookies, CORS, and websocket behavior.
- Store Telegram credentials only on the backend host.

## Root Scripts

The root `package.json` is intentionally frontend-only. These commands delegate into `frontend/`:

```bash
npm run dev
npm run build
npm run preview
npm run lint
```

## Notes

- The frontend no longer depends on the root package for its toolchain.
- The backend remains independent and Python-based.
- If you no longer need the legacy `server.ts` prototype, it can be archived or removed in a later cleanup pass.
