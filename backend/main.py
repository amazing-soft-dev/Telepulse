import os
import asyncio
import random
import uuid
import datetime
from fastapi import FastAPI, HTTPException, Body
from fastapi.middleware.cors import CORSMiddleware
import socketio
from telethon import TelegramClient, errors, functions
from telethon.sessions import StringSession
from dotenv import load_dotenv

load_dotenv()

# Environment configurations
TELEGRAM_API_ID = int(os.getenv("TELEGRAM_API_ID", 0))
TELEGRAM_API_HASH = os.getenv("TELEGRAM_API_HASH", "")
TELEGRAM_PHONE_NUMBER = os.getenv("TELEGRAM_PHONE_NUMBER", "")

# In-memory storage for the state (in a production environment, use a real database)
accounts = []
campaigns = []
sessions = {}  # In-memory session tracking during auth: { phone: { client, hash } }
telegram_clients = {}  # { accountId: TelegramClient }

app = FastAPI()

# Socket.io integration
sio = socketio.AsyncServer(async_mode='asgi', cors_allowed_origins='*')
socket_app = socketio.ASGIApp(sio, other_asgi_app=app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

async def emit_log(account_id: str, type_str: str, message: str, details: str = ""):
    log_event = {
        "id": str(uuid.uuid4()),
        "accountId": account_id,
        "type": type_str,
        "message": message,
        "details": details,
        "timestamp": datetime.datetime.utcnow().isoformat() + "Z"
    }
    await sio.emit('log', log_event)

@app.get("/api/accounts")
async def get_accounts():
    return accounts

@app.post("/api/telegram/auth/send-code")
async def send_code(payload: dict = Body(...)):
    if not TELEGRAM_API_ID or not TELEGRAM_API_HASH:
        raise HTTPException(status_code=500, detail="Missing TELEGRAM_API_ID or TELEGRAM_API_HASH in .env")

    phone_number = payload.get("phoneNumber") or TELEGRAM_PHONE_NUMBER
    if not phone_number:
        raise HTTPException(status_code=400, detail="Phone number is required")

    client = TelegramClient(StringSession(), TELEGRAM_API_ID, TELEGRAM_API_HASH)
    await client.connect()
    
    try:
        if not await client.is_user_authorized():
            sent = await client.send_code_request(phone_number)
            sessions[phone_number] = {"client": client, "phone_code_hash": sent.phone_code_hash}
            return {"phoneNumber": phone_number, "phoneCodeHash": sent.phone_code_hash}
        else:
            raise HTTPException(status_code=400, detail="Account already authorized")
    except Exception as e:
        await client.disconnect()
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/telegram/auth/sign-in")
async def sign_in(payload: dict = Body(...)):
    phone_number = payload.get("phoneNumber")
    code = payload.get("code")
    phone_code_hash = payload.get("phoneCodeHash")
    
    if not all([phone_number, code, phone_code_hash]):
        raise HTTPException(status_code=400, detail="Missing login parameters")
        
    session_data = sessions.get(phone_number)
    if not session_data:
        raise HTTPException(status_code=400, detail="Session expired or not found. Send code again.")
        
    client = session_data["client"]
    try:
        await client.sign_in(phone=phone_number, code=code, phone_code_hash=phone_code_hash)
        me = await client.get_me()
        
        account_id = str(uuid.uuid4())
        session_string = client.session.save()
        
        account = {
            "id": account_id,
            "phoneNumber": phone_number,
            "name": getattr(me, 'first_name', '') + " " + getattr(me, 'last_name', ''),
            "session": session_string
        }
        accounts.append(account)
        telegram_clients[account_id] = client
        
        return account
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.get("/api/telegram/{account_id}/groups")
async def get_groups(account_id: str):
    account = next((a for a in accounts if a["id"] == account_id), None)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")
        
    if account_id not in telegram_clients:
        client = TelegramClient(StringSession(account["session"]), TELEGRAM_API_ID, TELEGRAM_API_HASH)
        await client.connect()
        telegram_clients[account_id] = client
        
    client = telegram_clients[account_id]
    dialogs = await client.get_dialogs()
    groups = []
    
    for dialog in dialogs:
        if dialog.is_group or dialog.is_channel:
            # Basic capability filtering
            groups.append({
                "id": str(dialog.id),
                "title": dialog.title,
            })
            
    return groups

@app.post("/api/telegram/{account_id}/campaigns")
async def create_campaign(account_id: str, payload: dict = Body(...)):
    account = next((a for a in accounts if a["id"] == account_id), None)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")
        
    campaign = {
        "id": str(uuid.uuid4()),
        "accountId": account_id,
        "groupIds": payload.get("groupIds", []),
        "text": payload.get("text", ""),
        "prefix": payload.get("prefix", ""),
        "suffix": payload.get("suffix", ""),
        "intervalMinutes": payload.get("intervalMinutes", 0),
        "scheduledTime": datetime.datetime.utcnow().isoformat() + "Z",
        "status": "running"
    }
    
    campaigns.append(campaign)
    
    # Run the campaign processor in the background
    asyncio.create_task(run_campaignTask(campaign, account))
    return campaign

@app.get("/api/telegram/campaigns")
async def get_campaigns():
    return campaigns

async def run_campaignTask(campaign, account):
    account_id = account["id"]
    await emit_log(account_id, "info", f"Started campaign task '{campaign['text'][:15]}...'")
    
    if account_id not in telegram_clients:
        client = TelegramClient(StringSession(account["session"]), TELEGRAM_API_ID, TELEGRAM_API_HASH)
        await client.connect()
        telegram_clients[account_id] = client
    
    client = telegram_clients[account_id]
    
    # 1. Base human jitter before start (1 - 5 mins)
    base_jitter = random.randint(60, 300)
    await emit_log(account_id, "warning", f"Jittering start: sleeping for {base_jitter}s to appear human.")
    await asyncio.sleep(base_jitter)
    
    # 2. Iterate groups
    for idx, group_id_str in enumerate(campaign["groupIds"]):
        group_id = int(group_id_str)
        try:
            # Build message mapping
            final_text = campaign["text"].replace("{rand_emoji}", random.choice(["🚀", "⭐", "🔥", "✨"]))
            final_message = f"{campaign['prefix']}{final_text}{campaign['suffix']}"
            
            await client.send_message(group_id, final_message)
            await emit_log(account_id, "success", f"Successfully posted to group {group_id}")
            
            # Anti-spam delay between sends
            if idx < len(campaign["groupIds"]) - 1:
                delay = random.randint(2, 6)
                await asyncio.sleep(delay)
                
        except Exception as e:
            await emit_log(account_id, "error", f"Failed to post to {group_id}", str(e))
            
    campaign["status"] = "completed"
    await emit_log(account_id, "info", "Campaign completed successfully.")

if __name__ == "__main__":
    import uvicorn
    # Use the socket_app which wraps FastAPI
    uvicorn.run(socket_app, host="0.0.0.0", port=3000)
