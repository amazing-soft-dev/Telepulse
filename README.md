# TelePulse - Telegram Management Suite

A powerful, full-stack multi-account Telegram management dashboard designed for scheduling, group posting, and automated messaging with human-like simulation.

## Features
- **Multi-Account Management:** Authorize and manage multiple Telegram accounts from a centralized dashboard.
- **Human Simulation (Jittering):** Posts include randomized delays between groups (2-5 seconds) and a jittering scheduler (+/- 30 mins) to mimic organic, human-like activity and avoid bot triggers.
- **Anti-Duplication:** Add dynamic prefixes and suffixes to your messages to bypass spam replication checks.
- **Live Terminal Logs:** Real-time WebSocket-powered monitoring of terminal events across all connected accounts.
- **Session Persistence:** Persistent login strings are safely derived via `gramjs` for continued connectivity.

---

## 🛠️ Tech Stack Architecture Note
**AI Studio Runtime:** The Google AI Studio preview environment natively runs a **Node.js / TypeScript** full-stack runtime. 
To ensure this application is immediately playable and previewable for you in the browser, a fallback backend is written in **TypeScript utilizing `gramjs`** (the ultimate Node.js equivalent to Python's `Telethon` or `Pyrogram`). 

**Python Native Implementation:** As requested, the exact **Python Backend** implementation has been written for you and resides in the `/backend/` directory! It contains `main.py` (FastAPI + Telethon + python-socketio) and `requirements.txt`. You can export this project as a ZIP and run the Python backend seamlessly on your local machine.

---

## ⚙️ Environment Configuration

You must set up your credentials using the AI Studio **Secrets** menu (or a `.env` file if exported).

Create a `.env` file based on `.env.example`:

```env
TELEGRAM_API_ID=your_api_id
TELEGRAM_API_HASH=your_api_hash
TELEGRAM_PHONE_NUMBER=+1234567890  # Optional: Automatically populates during UI linking
```

### How to get Telegram API Credentials:
1. Go to [https://my.telegram.org/](https://my.telegram.org/)
2. Log in with your phone number.
3. Click on **API development tools**.
4. Create a new application (the names don't matter much).
5. Copy the **App api_id** and **App api_hash**.

---

## 🚀 Running the Application

### Option A: Running in AI Studio (or locally with Node)
1. Install Dependencies:
```bash
npm install
```
2. Start the Full-Stack Dev Server:
```bash
npm run dev
```

### Option B: Running the Python Backend (Local Machine Only)
If you export this application to a zip file and want to use the native Python backend instead of the Node TypeScript backend:
1. Ensure your `.env` contains `TELEGRAM_API_ID`, `TELEGRAM_API_HASH`, and `TELEGRAM_PHONE_NUMBER`.
2. Start the Frontend (Vite proxy must be updated to point to port 3000 if not doing so already):
```bash
npm install
npm run build 
```
3. Start the Python Backend:
```bash
cd backend
pip install -r requirements.txt
python main.py
```

### 3. Usage Guide
1. **Link your Account:** Click on "Add Telegram Account" in the dashboard. If you've placed your number in `.env`, just leave the phone field blank and hit "Send Authentication Code".
2. **Retrieve Code:** Check your Telegram app for the official service message containing your login code.
3. **Create Campaign:** Navigate to "Scheduler", click "Create Campaign", choose your connected account, fill in your anti-duplicate Prefix/Suffix, and start!
4. **Monitor:** Go to the "Live Logs" tab to watch real-time console streaming of the backend processing your tasks.

---

## 📝 Disclaimers
- Always respect the [Telegram Terms of Service](https://telegram.org/tos). 
- Using automated posting aggressively may lead to account bans. The included "Jitter" variable and interval delays significantly help mitigate this but do not completely eliminate the risk if the content is heavily flagged by users.
