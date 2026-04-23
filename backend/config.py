import logging
import os
import re
import uuid
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
ROOT_DIR = BACKEND_DIR.parent
SESSIONS_DIR = BACKEND_DIR / "sessions"
DB_PATH = BACKEND_DIR / "telepulse.db"

load_dotenv(ROOT_DIR / ".env")

logger = logging.getLogger("AppConfig")
logging.basicConfig(level=logging.INFO)

account_index_pattern = re.compile(r"^ACC(\d+)_SESSION_NAME$")
account_indexes = sorted(
    {
        int(match.group(1))
        for env_name in os.environ
        if (match := account_index_pattern.match(env_name))
    }
)

ACCOUNT_CONFIGS: list[dict[str, Any]] = []
for index in account_indexes:
    session_name = str(os.getenv(f"ACC{index}_SESSION_NAME") or "").strip()
    api_id_value = str(os.getenv(f"ACC{index}_API_ID") or "").strip()
    api_hash = str(os.getenv(f"ACC{index}_API_HASH") or "").strip()
    phone = str(os.getenv(f"ACC{index}_PHONE") or "").strip()

    if not (session_name and api_id_value and api_hash and phone):
        continue

    try:
        api_id = int(api_id_value)
    except ValueError:
        logger.warning("Skipping ACC%s because ACC%s_API_ID is not a valid integer.", index, index)
        continue

    ACCOUNT_CONFIGS.append(
        {
            "session_name": session_name,
            "session_path": str(SESSIONS_DIR / f"{session_name}.session"),
            "api_id": api_id,
            "api_hash": api_hash,
            "phone": phone,
        }
    )

logger.info("Loaded %s Telegram account configuration(s).", len(ACCOUNT_CONFIGS))

DEFAULT_ACCOUNT_CONFIG = ACCOUNT_CONFIGS[0] if ACCOUNT_CONFIGS else None
TELEGRAM_API_ID = int(
    os.getenv("TELEGRAM_API_ID")
    or (DEFAULT_ACCOUNT_CONFIG["api_id"] if DEFAULT_ACCOUNT_CONFIG else 0)
    or 0
)
TELEGRAM_API_HASH = str(
    os.getenv("TELEGRAM_API_HASH")
    or (DEFAULT_ACCOUNT_CONFIG["api_hash"] if DEFAULT_ACCOUNT_CONFIG else "")
)
TELEGRAM_PHONE_NUMBER = str(
    os.getenv("TELEGRAM_PHONE_NUMBER")
    or (DEFAULT_ACCOUNT_CONFIG["phone"] if DEFAULT_ACCOUNT_CONFIG else "")
)
OLLAMA_BASE_URL = str(os.getenv("OLLAMA_BASE_URL") or "http://127.0.0.1:11434").rstrip("/")
LLM_MODEL = str(os.getenv("LLM_MODEL") or "").strip()

PRE_SEND_DELAY_RANGE_SECONDS = (4.0, 11.0)
BETWEEN_GROUP_DELAY_RANGE_SECONDS = (8.0, 22.0)


def resolve_phone_number(payload: dict[str, Any]) -> str:
    return str(payload.get("phoneNumber") or TELEGRAM_PHONE_NUMBER).strip()


def normalize_phone_number(value: str) -> str:
    return "".join(char for char in value if char.isdigit())


def find_account_config(
    *,
    phone_number: str | None = None,
    session_name: str | None = None,
) -> dict[str, Any] | None:
    normalized_phone = normalize_phone_number(phone_number or "")
    for account_config in ACCOUNT_CONFIGS:
        if session_name and account_config["session_name"] == session_name:
            return account_config
        if normalized_phone and normalize_phone_number(str(account_config["phone"])) == normalized_phone:
            return account_config
    return None


def resolve_api_credentials(
    *,
    phone_number: str | None = None,
    account: dict[str, Any] | None = None,
    session_name: str | None = None,
) -> tuple[int, str]:
    if account:
        api_id_value = account.get("apiId")
        api_hash_value = account.get("apiHash")
        if api_id_value and api_hash_value:
            return int(api_id_value), str(api_hash_value)

    account_config = find_account_config(phone_number=phone_number, session_name=session_name)
    if account_config:
        return int(account_config["api_id"]), str(account_config["api_hash"])

    return int(TELEGRAM_API_ID), str(TELEGRAM_API_HASH)


def sanitize_session_name(value: str) -> str:
    cleaned = "".join(char if char.isalnum() or char in {"-", "_"} else "_" for char in value.strip())
    return cleaned.strip("_") or f"session_{uuid.uuid4().hex[:8]}"


def build_session_file_path(identifier: str) -> Path:
    account_config = find_account_config(phone_number=identifier, session_name=identifier)
    session_name = account_config["session_name"] if account_config else sanitize_session_name(identifier)
    return SESSIONS_DIR / f"{session_name}.session"
