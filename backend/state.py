import asyncio
from typing import Any

from telethon import TelegramClient

accounts: list[dict[str, Any]] = []
messages: list[dict[str, Any]] = []
logs: list[dict[str, Any]] = []
pending_sessions: dict[str, dict[str, Any]] = {}
telegram_clients: dict[str, TelegramClient] = {}
scheduler_task: asyncio.Task[Any] | None = None
account_load_errors: dict[str, str] = {}


def get_account(account_id: str) -> dict[str, Any] | None:
    return next((account for account in accounts if account["id"] == account_id), None)


def get_message(message_id: str) -> dict[str, Any] | None:
    return next((message for message in messages if message["id"] == message_id), None)
