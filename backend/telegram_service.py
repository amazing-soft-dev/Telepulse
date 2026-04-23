import asyncio
import inspect
import logging
import time
import uuid
from pathlib import Path
from typing import Any

from fastapi import HTTPException
from telethon import TelegramClient
from telethon.sessions import StringSession

from config import (
    ACCOUNT_CONFIGS,
    SESSIONS_DIR,
    build_session_file_path,
    find_account_config,
    resolve_api_credentials,
)
from events import emit_log
import state

logger = logging.getLogger("TelegramService")
GROUP_CACHE_TTL_SECONDS = 300

group_cache: dict[str, dict[str, Any]] = {}
group_cache_tasks: dict[str, asyncio.Task[list[dict[str, Any]]]] = {}


async def disconnect_client(client: TelegramClient) -> None:
    maybe_awaitable = client.disconnect()
    if inspect.isawaitable(maybe_awaitable):
        await maybe_awaitable


def build_account_record(me: Any, session_file: Path) -> dict[str, Any]:
    account_id = str(getattr(me, "id", uuid.uuid4()))
    name = (
        " ".join(
            part
            for part in [getattr(me, "first_name", ""), getattr(me, "last_name", "")]
            if part
        ).strip()
        or getattr(me, "username", "Unknown")
    )
    phone_number = str(getattr(me, "phone", "") or "")
    account_config = find_account_config(phone_number=phone_number, session_name=session_file.stem)
    api_id, api_hash = resolve_api_credentials(phone_number=phone_number, session_name=session_file.stem)

    return {
        "id": account_id,
        "phoneNumber": phone_number,
        "name": name,
        "session": "",
        "sessionFile": str(session_file),
        "sessionName": session_file.stem,
        "apiId": api_id,
        "apiHash": api_hash,
        "configuredPhoneNumber": str(account_config["phone"]) if account_config else phone_number,
        "hasSessionFile": session_file.exists(),
        "isConnected": True,
        "status": "connected",
        "connectionError": "",
    }


def build_configured_account_record(account_config: dict[str, Any]) -> dict[str, Any]:
    session_name = str(account_config["session_name"])
    session_file = SESSIONS_DIR / f"{session_name}.session"
    error_message = state.account_load_errors.get(session_name, "")
    has_session_file = session_file.exists()

    if error_message:
        status = "connection_failed"
    elif has_session_file:
        status = "session_available"
    else:
        status = "missing_session"

    return {
        "id": f"config:{session_name}",
        "phoneNumber": str(account_config["phone"]),
        "name": session_name,
        "session": "",
        "sessionFile": str(session_file),
        "sessionName": session_name,
        "apiId": int(account_config["api_id"]),
        "apiHash": str(account_config["api_hash"]),
        "configuredPhoneNumber": str(account_config["phone"]),
        "hasSessionFile": has_session_file,
        "isConnected": False,
        "status": status,
        "connectionError": error_message,
    }


def list_visible_accounts() -> list[dict[str, Any]]:
    visible_accounts = list(state.accounts)
    connected_keys = {
        (str(account.get("sessionName") or ""), str(account.get("configuredPhoneNumber") or account.get("phoneNumber") or ""))
        for account in state.accounts
    }

    for account_config in ACCOUNT_CONFIGS:
        config_key = (str(account_config["session_name"]), str(account_config["phone"]))
        if config_key in connected_keys:
            continue
        visible_accounts.append(build_configured_account_record(account_config))

    return visible_accounts


async def get_account_client(account: dict[str, Any]) -> TelegramClient:
    account_id = account["id"]
    if account_id in state.telegram_clients:
        return state.telegram_clients[account_id]

    api_id, api_hash = resolve_api_credentials(
        account=account,
        phone_number=str(account.get("phoneNumber") or ""),
        session_name=str(account.get("sessionName") or ""),
    )
    if not api_id or not api_hash:
        raise HTTPException(status_code=500, detail=f"Missing API credentials for account {account_id}")

    session_file = str(account.get("sessionFile") or "").strip()
    if session_file:
        client = TelegramClient(session_file, api_id, api_hash)
    else:
        client = TelegramClient(StringSession(account["session"]), api_id, api_hash)
    await client.connect()
    state.telegram_clients[account_id] = client
    return client


async def can_post_to_dialog(client: TelegramClient, dialog: Any) -> bool:
    entity = dialog.entity
    if getattr(entity, "left", False) or getattr(entity, "kicked", False):
        return False

    creator = bool(getattr(entity, "creator", False))
    admin_rights = getattr(entity, "admin_rights", None)

    if getattr(entity, "broadcast", False):
        if creator:
            return True
        if admin_rights is not None:
            return bool(getattr(admin_rights, "post_messages", False))
        return False

    default_banned_rights = getattr(entity, "default_banned_rights", None)
    if default_banned_rights and getattr(default_banned_rights, "send_messages", False):
        if creator:
            return True
        if admin_rights is not None:
            return bool(getattr(admin_rights, "send_messages", False))
        return False

    if not getattr(entity, "restricted", False):
        return True

    try:
        permissions = await client.get_permissions(entity, "me")
    except Exception:
        permissions = None

    if permissions is None:
        return True

    if getattr(permissions, "has_left", False) or getattr(permissions, "is_banned", False):
        return False

    participant = getattr(permissions, "participant", None)
    banned_rights = getattr(participant, "banned_rights", None)
    if banned_rights and getattr(banned_rights, "send_messages", False):
        return False

    default_banned_rights = getattr(entity, "default_banned_rights", None)
    if default_banned_rights and getattr(default_banned_rights, "send_messages", False):
        return bool(getattr(permissions, "is_admin", False) or getattr(permissions, "is_creator", False))

    return True


def get_cached_groups(account_id: str) -> list[dict[str, Any]] | None:
    cache_entry = group_cache.get(account_id)
    if not cache_entry:
        return None
    if time.monotonic() - float(cache_entry["stored_at"]) > GROUP_CACHE_TTL_SECONDS:
        group_cache.pop(account_id, None)
        return None
    return list(cache_entry["groups"])


def store_cached_groups(account_id: str, groups: list[dict[str, Any]]) -> list[dict[str, Any]]:
    group_cache[account_id] = {
        "stored_at": time.monotonic(),
        "groups": list(groups),
    }
    return list(groups)


def invalidate_group_cache(account_id: str) -> None:
    group_cache.pop(account_id, None)


async def fetch_postable_groups(account: dict[str, Any]) -> list[dict[str, Any]]:
    client = await get_account_client(account)
    dialogs = await client.get_dialogs()
    available_groups: list[dict[str, Any]] = []

    for dialog in dialogs:
        # Only return actual groups/supergroups, never broadcast channels.
        if not dialog.is_group:
            continue
        if not await can_post_to_dialog(client, dialog):
            continue

        available_groups.append(
            {
                "id": str(dialog.id),
                "title": dialog.title,
                "username": getattr(dialog.entity, "username", None),
                "canPost": True,
            }
        )

    available_groups.sort(key=lambda group: group["title"].lower())
    return available_groups


async def load_accounts_from_sessions() -> None:
    SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
    state.account_load_errors.clear()

    for session_file in SESSIONS_DIR.glob("*.session"):
        try:
            api_id, api_hash = resolve_api_credentials(session_name=session_file.stem)
            if not api_id or not api_hash:
                message = "No API credentials were found in .env"
                state.account_load_errors[session_file.stem] = message
                logger.warning("Skipping session %s because %s", session_file.name, message)
                continue

            client = TelegramClient(str(session_file), api_id, api_hash)
            await client.connect()
            if not await client.is_user_authorized():
                await disconnect_client(client)
                state.account_load_errors[session_file.stem] = "Session is not authorized"
                logger.warning("Session %s is not authorized.", session_file.name)
                continue

            me = await client.get_me()
            account = build_account_record(me, session_file)
            state.accounts[:] = [existing for existing in state.accounts if existing["id"] != account["id"]]
            state.accounts.append(account)
            state.telegram_clients[account["id"]] = client
            state.account_load_errors.pop(session_file.stem, None)
            logger.info("Loaded Telegram account %s from %s.", account["name"], session_file.name)
        except Exception as exc:
            state.account_load_errors[session_file.stem] = str(exc)
            logger.warning("Failed to load session %s: %s", session_file.name, exc)
            continue

    logger.info(
        "Telegram session scan finished: %s connected, %s configured-only.",
        len(state.accounts),
        max(len(ACCOUNT_CONFIGS) - len(state.accounts), 0),
    )


async def send_login_code(phone_number: str) -> dict[str, Any]:
    api_id, api_hash = resolve_api_credentials(phone_number=phone_number)
    if not api_id or not api_hash:
        raise HTTPException(status_code=500, detail="Missing API credentials for this phone number in .env")

    SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
    session_file = build_session_file_path(phone_number)
    client = TelegramClient(str(session_file), api_id, api_hash)
    await client.connect()

    try:
        sent = await client.send_code_request(phone_number)
        temp_id = uuid.uuid4().hex
        state.pending_sessions[temp_id] = {
            "client": client,
            "phoneNumber": phone_number,
            "phoneCodeHash": sent.phone_code_hash,
            "sessionFile": str(session_file),
        }
        return {"tempId": temp_id, "phoneCodeHash": sent.phone_code_hash}
    except Exception as exc:
        await disconnect_client(client)
        raise HTTPException(status_code=400, detail=str(exc)) from exc


async def finish_sign_in(
    *,
    temp_id: str,
    phone_number: str,
    phone_code_hash: str,
    code: str,
) -> dict[str, Any]:
    session_data = state.pending_sessions.get(temp_id)
    if not session_data:
        raise HTTPException(status_code=400, detail="Session expired or not found. Send code again.")

    if session_data["phoneCodeHash"] != phone_code_hash:
        raise HTTPException(status_code=400, detail="Invalid phone code hash")

    client = session_data["client"]
    try:
        await client.sign_in(phone=phone_number, code=code, phone_code_hash=phone_code_hash)
        me = await client.get_me()
        session_file = Path(session_data["sessionFile"])
        account = build_account_record(me, session_file)
        account_id = account["id"]

        state.accounts[:] = [existing for existing in state.accounts if existing["id"] != account_id]
        state.accounts.append(account)
        state.telegram_clients[account_id] = client
        invalidate_group_cache(account_id)
        state.pending_sessions.pop(temp_id, None)
        await emit_log(account_id, "success", f"Account added: {account['name']}")
        return account
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


async def list_postable_groups(account_id: str) -> list[dict[str, Any]]:
    account = state.get_account(account_id)
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    cached_groups = get_cached_groups(account_id)
    if cached_groups is not None:
        return cached_groups

    in_flight_task = group_cache_tasks.get(account_id)
    if in_flight_task is not None:
        return list(await in_flight_task)

    task = group_cache_tasks[account_id] = asyncio.create_task(fetch_postable_groups(account))
    try:
        groups = await task
        return store_cached_groups(account_id, groups)
    finally:
        group_cache_tasks.pop(account_id, None)
