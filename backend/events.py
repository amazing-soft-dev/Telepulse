import uuid
from typing import Any

from common import utc_now_iso
import state

_sio: Any | None = None


def configure_socket_server(server: Any) -> None:
    global _sio
    _sio = server


async def emit_log(account_id: str, type_str: str, message: str, details: str = "") -> None:
    log_event = {
        "id": str(uuid.uuid4()),
        "accountId": account_id,
        "type": type_str,
        "message": message,
        "details": details,
        "timestamp": utc_now_iso(),
    }
    state.logs.insert(0, log_event)
    del state.logs[500:]
    if _sio is not None:
        await _sio.emit("new_log", log_event)


async def emit_message_updated(message: dict[str, Any]) -> None:
    if _sio is not None:
        await _sio.emit("message_updated", message)
