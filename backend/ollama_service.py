import asyncio
import json
import re
import urllib.error
import urllib.request

from fastapi import HTTPException

from config import OLLAMA_BASE_URL, LLM_MODEL

REWRITE_PROMPT_TEMPLATE = """You are a professional rewriting assistant.

Your task is to rewrite the given message so it sounds natural, human-written, and clearly different in structure from the original.

STRICT RULES:
- Preserve the original meaning exactly
- Do NOT copy sentence structure
- Do NOT reuse phrases from the input unless absolutely necessary
- Change wording, grammar structure, and sentence flow
- You may shorten or slightly expand the message if it improves naturalness
- Make it sound like a real human texting, not formal or robotic
- Avoid repetitive patterns seen in typical AI paraphrasing
- Do NOT add extra facts or new claims
- Do NOT include explanations or commentary
- Do NOT use emojis unless the original message already contains them

STYLE GUIDELINE:
- Use varied human tones (casual, friendly, neutral, slightly conversational)
- Each rewrite should feel independently written, not derived from a template

OUTPUT:
Return ONLY the rewritten message text.
- Do NOT wrap the message in quotes
- Do NOT add labels, intros, outros, explanations, or notes
- Do NOT say things like "Here's my attempt" or "Let me know"

MESSAGE TO REWRITE:
\"\"\"
{message}
\"\"\""""

META_LINE_PATTERN = re.compile(
    r"^\s*(?:"
    r"here(?:'s| is)\b.*(?:rewrite|rewritten|attempt|version)"
    r"|let me know\b.*"
    r"|if this meets your requirements\b.*"
    r"|if you'd like\b.*"
    r"|original message\s*:?"
    r")\s*$",
    re.IGNORECASE,
)

WRAPPING_QUOTES = {
    '"': '"',
    "'": "'",
    "\u201c": "\u201d",
    "\u2018": "\u2019",
}

QUOTE_PATTERN = re.compile(r'["\u201c](.*?)["\u201d]', flags=re.DOTALL)
LEADING_LABEL_PATTERN = re.compile(
    r"^\s*(?:rewritten message|rewritten version|rewrite|message|output)\s*:\s*",
    re.IGNORECASE,
)


def _strip_wrapping_quotes(value: str) -> str:
    text = value.strip()
    while len(text) >= 2 and text[0] in WRAPPING_QUOTES and text[-1] == WRAPPING_QUOTES[text[0]]:
        text = text[1:-1].strip()
    return text


def _clean_candidate_text(value: str) -> str:
    text = value.strip().strip("`").strip()
    text = LEADING_LABEL_PATTERN.sub("", text)
    return _strip_wrapping_quotes(text)


def _sanitize_ollama_response(response_text: str) -> str:
    text = response_text.strip().strip("`").strip()
    if not text:
        return ""

    cleaned_lines = [line.strip() for line in text.splitlines() if line.strip()]
    filtered_lines = [line for line in cleaned_lines if not META_LINE_PATTERN.match(line)]
    candidate = "\n".join(filtered_lines).strip() if filtered_lines else text

    quoted_blocks = [
        _clean_candidate_text(block)
        for block in QUOTE_PATTERN.findall(candidate)
        if _clean_candidate_text(block)
    ]
    if quoted_blocks:
        return max(quoted_blocks, key=len)

    return _clean_candidate_text(candidate)


def _call_ollama_generate(message: str) -> str:
    if not LLM_MODEL:
        raise HTTPException(status_code=500, detail="LLM_MODEL is not configured in .env")

    payload = {
        "model": LLM_MODEL,
        "prompt": REWRITE_PROMPT_TEMPLATE.format(message=message),
        "stream": False,
        "options": {
            "temperature": 0.8,
            "top_p": 0.9,
            "repeat_penalty": 1.15,
        },
    }
    request = urllib.request.Request(
        f"{OLLAMA_BASE_URL}/api/generate",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            body = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore").strip()
        raise HTTPException(status_code=502, detail=detail or "Ollama request failed") from exc
    except urllib.error.URLError as exc:
        raise HTTPException(status_code=502, detail=f"Could not reach Ollama at {OLLAMA_BASE_URL}") from exc

    rewritten = _sanitize_ollama_response(str(body.get("response") or ""))
    if not rewritten:
        raise HTTPException(status_code=502, detail="Ollama returned an empty rewrite")
    return rewritten


async def rewrite_message_with_ollama(message: str) -> str:
    cleaned_message = message.strip()
    if not cleaned_message:
        raise HTTPException(status_code=400, detail="Message text is required")
    return await asyncio.to_thread(_call_ollama_generate, cleaned_message)
