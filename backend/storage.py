import sqlite3
import uuid
from typing import Any

from common import utc_now_iso
from config import DB_PATH


def get_db_connection() -> sqlite3.Connection:
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def init_db() -> None:
    with get_db_connection() as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS message_templates (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )


def row_to_template(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "content": row["content"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def list_message_templates() -> list[dict[str, Any]]:
    with get_db_connection() as connection:
        rows = connection.execute(
            "SELECT id, name, content, created_at, updated_at FROM message_templates ORDER BY updated_at DESC"
        ).fetchall()
    return [row_to_template(row) for row in rows]


def get_message_template(template_id: str) -> dict[str, Any] | None:
    with get_db_connection() as connection:
        row = connection.execute(
            "SELECT id, name, content, created_at, updated_at FROM message_templates WHERE id = ?",
            (template_id,),
        ).fetchone()
    return row_to_template(row) if row else None


def save_message_template(name: str, content: str) -> dict[str, Any]:
    now = utc_now_iso()
    template_id = str(uuid.uuid4())
    with get_db_connection() as connection:
        connection.execute(
            """
            INSERT INTO message_templates (id, name, content, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (template_id, name, content, now, now),
        )

    template = get_message_template(template_id)
    if not template:
        raise RuntimeError("Failed to save template")
    return template
