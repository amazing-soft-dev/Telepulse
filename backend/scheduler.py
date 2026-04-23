import asyncio
import datetime as dt
import random
import uuid
from typing import Any

from fastapi import HTTPException

from common import parse_non_negative_int, parse_scheduled_time, utc_now, utc_now_iso
from config import BETWEEN_GROUP_DELAY_RANGE_SECONDS, PRE_SEND_DELAY_RANGE_SECONDS
from events import emit_log, emit_message_updated
from ollama_service import rewrite_message_with_ollama
import state
from storage import get_message_template
from telegram_service import get_account_client


def normalize_message_variants(payload: dict[str, Any]) -> list[str]:
    template_id = str(payload.get("templateId") or "").strip()
    if template_id:
        template = get_message_template(template_id)
        if not template:
            raise HTTPException(status_code=404, detail="Saved message template not found")
        return [template["content"]]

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

    account = state.get_account(str(payload["accountId"]))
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
    account = state.get_account(message["accountId"])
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
            message["text"] = selected_text

            try:
                rewritten_text = await rewrite_message_with_ollama(selected_text)
                rendered_text = render_message_text(message, rewritten_text)
                await client.send_message(peer, rendered_text)
                success_count += 1
                await emit_log(
                    message["accountId"],
                    "success",
                    f"Posted message to group {group_id}",
                    f"rewritten length {len(rewritten_text)}",
                )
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
        for message in state.messages:
            if message["status"] != "pending":
                continue
            if now >= parse_scheduled_time(message.get("scheduledTime")):
                await process_message(message)
        await asyncio.sleep(10)
