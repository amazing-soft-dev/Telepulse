import asyncio
from typing import Any

from fastapi import Body, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import socketio

from ollama_service import rewrite_message_with_ollama
import state
from config import resolve_phone_number
from events import configure_socket_server, emit_log, emit_message_updated
from scheduler import build_scheduled_message, scheduler_loop
from storage import init_db, list_message_templates, save_message_template
from telegram_service import (
    disconnect_client,
    finish_sign_in,
    list_postable_groups,
    list_visible_accounts,
    load_accounts_from_sessions,
    send_login_code,
)

app = FastAPI()
sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")
socket_app = socketio.ASGIApp(sio, other_asgi_app=app)
configure_socket_server(sio)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup_event() -> None:
    init_db()
    await load_accounts_from_sessions()
    if state.scheduler_task is None:
        state.scheduler_task = asyncio.create_task(scheduler_loop())


@app.on_event("shutdown")
async def shutdown_event() -> None:
    if state.scheduler_task is not None:
        state.scheduler_task.cancel()
        try:
            await state.scheduler_task
        except asyncio.CancelledError:
            pass
        state.scheduler_task = None

    for client in state.telegram_clients.values():
        await disconnect_client(client)


@app.get("/api/accounts")
async def get_accounts() -> list[dict[str, Any]]:
    return list_visible_accounts()


@app.get("/api/logs")
async def get_logs() -> list[dict[str, Any]]:
    return state.logs


@app.get("/api/messages")
async def get_messages() -> list[dict[str, Any]]:
    return state.messages


@app.get("/api/message-templates")
async def get_message_templates() -> list[dict[str, Any]]:
    return list_message_templates()


@app.post("/api/message-templates")
async def create_message_template(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    name = str(payload.get("name") or "").strip()
    content = str(payload.get("content") or "").strip()

    if not name:
        raise HTTPException(status_code=400, detail="Template name is required")
    if not content:
        raise HTTPException(status_code=400, detail="Template content is required")

    return save_message_template(name, content)


@app.post("/api/messages/rewrite")
async def rewrite_message(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    original = str(payload.get("message") or "").strip()
    rewritten = await rewrite_message_with_ollama(original)
    return {"message": rewritten}


@app.post("/api/telegram/auth/send-code")
async def send_code(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    phone_number = resolve_phone_number(payload)
    if not phone_number:
        raise HTTPException(status_code=400, detail="Phone number is required (provide in UI or .env)")
    return await send_login_code(phone_number)


@app.post("/api/telegram/auth/sign-in")
async def sign_in(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    temp_id = str(payload.get("tempId") or "").strip()
    phone_code_hash = str(payload.get("phoneCodeHash") or "").strip()
    code = str(payload.get("code") or "").strip()
    phone_number = resolve_phone_number(payload)

    if not all([temp_id, phone_number, phone_code_hash, code]):
        raise HTTPException(status_code=400, detail="Missing login parameters")

    return await finish_sign_in(
        temp_id=temp_id,
        phone_number=phone_number,
        phone_code_hash=phone_code_hash,
        code=code,
    )


@app.get("/api/accounts/{account_id}/groups")
@app.get("/api/telegram/{account_id}/groups")
async def get_groups(account_id: str) -> list[dict[str, Any]]:
    return await list_postable_groups(account_id)


@app.post("/api/messages/schedule")
async def schedule_message(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    message = build_scheduled_message(payload)
    state.messages.append(message)
    await emit_log(message["accountId"], "info", "Campaign scheduled", f"starts {message['scheduledTime']}")
    return message


@app.put("/api/messages/{message_id}")
async def update_message(message_id: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    message = state.get_message(message_id)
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
    return state.messages


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(socket_app, host="0.0.0.0", port=3000)
