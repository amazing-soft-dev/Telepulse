import asyncio
import datetime as dt
import os
import random
import uuid
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import Body, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import socketio
from telethon import TelegramClient
from telethon.sessions import StringSession

BACKEND_DIR = Path(__file__).resolve().parent
ROOT_DIR = BACKEND_DIR.parent

load_dotenv(ROOT_DIR / ".env")

TELEGRAM_API_ID = int(os.getenv("TELEGRAM_API_ID") or 0)
TELEGRAM_API_HASH = os.getenv("TELEGRAM_API_HASH", "")
TELEGRAM_PHONE_NUMBER = os.getenv("TELEGRAM_PHONE_NUMBER", "")
PRE_SEND_DELAY_RANGE_SECONDS = (4.0, 11.0)
BETWEEN_GROUP_DELAY_RANGE_SECONDS = (8.0, 22.0)

accounts: list[dict[str, Any]] = []
messages: list[dict[str, Any]] = []
logs: list[dict[str, Any]] = []
pending_sessions: dict[str, dict[str, Any]] = {}
telegram_clients: dict[str, TelegramClient] = {}
scheduler_task: asyncio.Task | None = None

app = FastAPI()
sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")
socket_app = socketio.ASGIApp(sio, other_asgi_app=app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def utc_now_iso() -> str:
    return utc_now().isoformat().replace("+00:00", "Z")


def resolve_phone_number(payload: dict[str, Any]) -> str:
    return str(payload.get("phoneNumber") or TELEGRAM_PHONE_NUMBER).strip()


def get_account(account_id: str) -> dict[str, Any] | None:
    return next((account for account in accounts if account["id"] == account_id), None)


def get_message(message_id: str) -> dict[str, Any] | None:
    return next((message for message in messages if message["id"] == message_id), None)


def parse_scheduled_time(value: str | None) -> dt.datetime:
    if not value:
        return utc_now()
    try:
        return dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return utc_now()


async def emit_log(account_id: str, type_str: str, message: str, details: str = "") -> None:
    log_event = {
        "id": str(uuid.uuid4()),
        "accountId": account_id,
        "type": type_str,
        "message": message,
        "details": details,
        "timestamp": utc_now_iso(),
    }
    logs.insert(0, log_event)
    del logs[500:]
    await sio.emit("new_log", log_event)


async def emit_message_updated(message: dict[str, Any]) -> None:
    await sio.emit("message_updated", message)


async def get_account_client(account: dict[str, Any]) -> TelegramClient:
    account_id = account["id"]
    if account_id in telegram_clients:
        return telegram_clients[account_id]

    client = TelegramClient(StringSession(account["session"]), TELEGRAM_API_ID, TELEGRAM_API_HASH)
    await client.connect()
    telegram_clients[account_id] = client
    return client


def parse_non_negative_int(value: Any, default: int = 0) -> int:
    try:
        return max(int(value), 0)
    except (TypeError, ValueError):
        return default


def normalize_message_variants(payload: dict[str, Any]) -> list[str]:
    raw_variants = payload.get("messageVariants")
    if isinstance(raw_variants, list):
        variants = [str(item).strip() for item in raw_variants if str(item).strip()]
        if variants:
            return variants

    fallback_text = str(payload.get("text") or "").strip()
    return [fallback_text] if fallback_text else []


def compute_end_time(scheduled_time: str, duration_minutes: int) -> str | None:
    if duration_minutes <= 0:
        return None
    start_time = parse_scheduled_time(scheduled_time)
    return (start_time + dt.timedelta(minutes=duration_minutes)).isoformat().replace("+00:00", "Z")


def build_scheduled_message(payload: dict[str, Any], existing: dict[str, Any] | None = None) -> dict[str, Any]:
    group_ids = [str(group_id) for group_id in payload.get("groupIds", []) if str(group_id).strip()]
    if not payload.get("accountId"):
        raise HTTPException(status_code=400, detail="accountId is required")
    if not group_ids:
        raise HTTPException(status_code=400, detail="At least one group is required")

    message_variants = normalize_message_variants(payload)
    if not message_variants:
        raise HTTPException(status_code=400, detail="Provide at least one message variant")

    account = get_account(str(payload["accountId"]))
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    scheduled_time = str(payload.get("scheduledTime") or utc_now_iso())
    interval_minutes = parse_non_negative_int(payload.get("intervalMinutes"))
    jitter_minutes = parse_non_negative_int(payload.get("jitterMinutes"))
    duration_minutes = parse_non_negative_int(payload.get("durationMinutes"))
    end_time = compute_end_time(scheduled_time, duration_minutes)

    return {
        "id": existing["id"] if existing else str(uuid.uuid4()),
        "accountId": str(payload["accountId"]),
        "groupIds": group_ids,
        "templateId": payload.get("templateId"),
        "text": message_variants[0],
        "messageVariants": message_variants,
        "prefix": payload.get("prefix", ""),
        "suffix": payload.get("suffix", ""),
        "scheduledTime": scheduled_time,
        "intervalMinutes": interval_minutes,
        "jitterMinutes": jitter_minutes,
        "durationMinutes": duration_minutes,
        "endTime": end_time,
        "status": "pending",
        "lastRun": existing.get("lastRun") if existing else payload.get("lastRun"),
        "updatedAt": utc_now_iso(),
    }


def choose_message_variant(message: dict[str, Any]) -> str:
    variants = [str(item).strip() for item in message.get("messageVariants", []) if str(item).strip()]
    if variants:
        return random.choice(variants)
    return str(message.get("text") or "").strip()


def render_message_text(message: dict[str, Any], base_text: str) -> str:
    return "\n".join(part for part in [message.get("prefix", ""), base_text, message.get("suffix", "")] if part).strip()


def schedule_next_run(message: dict[str, Any], now: dt.datetime) -> bool:
    interval = max(int(message.get("intervalMinutes", 0) or 0), 0)
    if interval <= 0:
        message["status"] = "completed"
        return False

    jitter_minutes = max(int(message.get("jitterMinutes", 0) or 0), 0)
    max_negative_jitter = max(interval - 1, 0)
    safe_jitter_window = min(jitter_minutes, max_negative_jitter)
    jitter = (random.random() * 2 - 1) * safe_jitter_window
    minutes_until_next_run = max(1, interval + jitter)
    next_time = now + dt.timedelta(minutes=minutes_until_next_run)
    end_time_value = str(message.get("endTime") or "").strip()
    if end_time_value and next_time > parse_scheduled_time(end_time_value):
        message["status"] = "completed"
        return False

    message["scheduledTime"] = next_time.isoformat().replace("+00:00", "Z")
    message["status"] = "pending"
    return True


async def simulate_human_delay(account_id: str, label: str, seconds_range: tuple[float, float]) -> float:
    wait_seconds = random.uniform(*seconds_range)
    await emit_log(account_id, "info", f"Humanized delay: {label}", f"{wait_seconds:.1f}s")
    await asyncio.sleep(wait_seconds)
    return wait_seconds


def resolve_peer(group_id: str) -> int | str:
    try:
        return int(group_id)
    except ValueError:
        return group_id


async def process_message(message: dict[str, Any]) -> None:
    account = get_account(message["accountId"])
    if not account:
        message["status"] = "failed"
        await emit_log(message["accountId"], "error", f"Scheduler failed: Account not found for message {message['id']}")
        await emit_message_updated(message)
        return

    try:
        client = await get_account_client(account)
        message["status"] = "running"
        await emit_message_updated(message)
        await emit_log(message["accountId"], "info", "Campaign run started", f"{len(message['groupIds'])} groups queued")

        group_ids = list(message["groupIds"])
        random.shuffle(group_ids)
        success_count = 0
        failure_count = 0

        for index, group_id in enumerate(group_ids):
            await simulate_human_delay(message["accountId"], f"before posting to {group_id}", PRE_SEND_DELAY_RANGE_SECONDS)

            peer = resolve_peer(group_id)
            selected_text = choose_message_variant(message)
            rendered_text = render_message_text(message, selected_text)
            message["text"] = selected_text

            try:
                await client.send_message(peer, rendered_text)
                success_count += 1
                await emit_log(message["accountId"], "success", f"Posted message to group {group_id}", f"variant length {len(selected_text)}")
            except Exception as exc:
                failure_count += 1
                await emit_log(message["accountId"], "error", f"Failed posting to group {group_id}", str(exc))

            if index < len(group_ids) - 1:
                await simulate_human_delay(message["accountId"], "between group posts", BETWEEN_GROUP_DELAY_RANGE_SECONDS)

        now = utc_now()
        message["lastRun"] = now.isoformat().replace("+00:00", "Z")
        if success_count == 0 and failure_count > 0 and message["intervalMinutes"] <= 0:
            message["status"] = "failed"
            await emit_log(message["accountId"], "error", "Campaign run failed", f"{failure_count} destinations failed")
        elif schedule_next_run(message, now):
            await emit_log(
                message["accountId"],
                "info",
                "Campaign rescheduled",
                f"next {message['scheduledTime']} | ok {success_count} | failed {failure_count}",
            )
        else:
            if failure_count > 0 and success_count == 0:
                message["status"] = "failed"
                await emit_log(message["accountId"], "error", "Campaign finished with failures only", f"{failure_count} destinations failed")
            else:
                message["status"] = "completed"
                await emit_log(message["accountId"], "success", "Campaign completed", f"ok {success_count} | failed {failure_count}")
    except Exception as exc:
        message["status"] = "failed"
        await emit_log(message["accountId"], "error", "Failed to send message", str(exc))

    await emit_message_updated(message)


async def scheduler_loop() -> None:
    while True:
        now = utc_now()
        for message in messages:
            if message["status"] != "pending":
                continue
            if now >= parse_scheduled_time(message.get("scheduledTime")):
                await process_message(message)
        await asyncio.sleep(10)


@app.on_event("startup")
async def startup_event() -> None:
    global scheduler_task
    if scheduler_task is None:
        scheduler_task = asyncio.create_task(scheduler_loop())


@app.on_event("shutdown")
async def shutdown_event() -> None:
    global scheduler_task
    if scheduler_task is not None:
        scheduler_task.cancel()
        try:
            await scheduler_task
        except asyncio.CancelledError:
            pass
        scheduler_task = None

    for client in telegram_clients.values():
        await client.disconnect()


@app.get("/api/accounts")
async def get_accounts() -> list[dict[str, Any]]:
    return accounts


@app.get("/api/logs")
async def get_logs() -> list[dict[str, Any]]:
    return logs


@app.get("/api/messages")
async def get_messages() -> list[dict[str, Any]]:
    return messages


@app.post("/api/telegram/auth/send-code")
async def send_code(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    if not TELEGRAM_API_ID or not TELEGRAM_API_HASH:
        raise HTTPException(status_code=500, detail="Missing TELEGRAM_API_ID or TELEGRAM_API_HASH in .env")

    phone_number = resolve_phone_number(payload)
    if not phone_number:
        raise HTTPException(status_code=400, detail="Phone number is required (provide in UI or .env)")

    client = TelegramClient(StringSession(), TELEGRAM_API_ID, TELEGRAM_API_HASH)
    await client.connect()

    try:
        sent = await client.send_code_request(phone_number)
        temp_id = uuid.uuid4().hex
        pending_sessions[temp_id] = {
            "client": client,
            "phoneNumber": phone_number,
            "phoneCodeHash": sent.phone_code_hash,
        }
        return {"tempId": temp_id, "phoneCodeHash": sent.phone_code_hash}
    except Exception as exc:
        await client.disconnect()
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/telegram/auth/sign-in")
async def sign_in(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    temp_id = str(payload.get("tempId") or "").strip()
    phone_number = resolve_phone_number(payload)
    phone_code_hash = str(payload.get("phoneCodeHash") or "").strip()
    code = str(payload.get("code") or "").strip()

    if not all([temp_id, phone_number, phone_code_hash, code]):
        raise HTTPException(status_code=400, detail="Missing login parameters")

    session_data = pending_sessions.get(temp_id)
    if not session_data:
        raise HTTPException(status_code=400, detail="Session expired or not found. Send code again.")

    if session_data["phoneCodeHash"] != phone_code_hash:
        raise HTTPException(status_code=400, detail="Invalid phone code hash")

    client = session_data["client"]
    try:
        await client.sign_in(phone=phone_number, code=code, phone_code_hash=phone_code_hash)
        me = await client.get_me()
        account_id = str(getattr(me, "id", uuid.uuid4()))
        account = {
            "id": account_id,
            "phoneNumber": phone_number,
            "name": " ".join(part for part in [getattr(me, "first_name", ""), getattr(me, "last_name", "")] if part).strip() or getattr(me, "username", "Unknown"),
            "session": client.session.save(),
        }

        accounts[:] = [existing for existing in accounts if existing["id"] != account_id]
        accounts.append(account)
        telegram_clients[account_id] = client
        pending_sessions.pop(temp_id, None)
        await emit_log(account_id, "success", f"Account added: {account['name']}")
        return account
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/accounts/{account_id}/groups")
@app.get("/api/telegram/{account_id}/groups")
async def get_groups(account_id: str) -> list[dict[str, Any]]:
    account = get_account(account_id)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    client = await get_account_client(account)
    dialogs = await client.get_dialogs()
    return [
        {"id": str(dialog.id), "title": dialog.title, "username": getattr(dialog.entity, "username", None)}
        for dialog in dialogs
        if dialog.is_group or dialog.is_channel
    ]


@app.post("/api/messages/schedule")
async def schedule_message(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    message = build_scheduled_message(payload)
    messages.append(message)
    await emit_log(message["accountId"], "info", "Campaign scheduled", f"starts {message['scheduledTime']}")
    return message


@app.put("/api/messages/{message_id}")
async def update_message(message_id: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    message = get_message(message_id)
    if not message:
        raise HTTPException(status_code=404, detail="Campaign not found")

    updated = build_scheduled_message({**message, **payload}, existing=message)
    message.clear()
    message.update(updated)
    await emit_message_updated(message)
    await emit_log(message["accountId"], "warning", "Campaign updated", f"next {message['scheduledTime']}")
    return message


@app.post("/api/telegram/{account_id}/campaigns")
async def create_campaign(account_id: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    next_payload = dict(payload)
    next_payload["accountId"] = account_id
    return await schedule_message(next_payload)


@app.get("/api/telegram/campaigns")
async def get_campaigns() -> list[dict[str, Any]]:
    return messages


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(socket_app, host="0.0.0.0", port=3000)
