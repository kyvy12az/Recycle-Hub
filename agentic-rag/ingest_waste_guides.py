import json
import math
import os
from pathlib import Path

import httpx
from dotenv import load_dotenv


BASE_DIR = Path(__file__).resolve().parent
GUIDES_PATH = BASE_DIR / "data" / "waste_guides.json"
JINA_ENDPOINT = "https://api.jina.ai/v1/embeddings"
EMBEDDING_MODEL = "jina-embeddings-v3"
EMBEDDING_DIMENSIONS = 1024
BATCH_SIZE = 16
GUIDE_FIELDS = {
    "id", "title", "material", "content", "source_title", "source_url",
    "source_section", "source_scope",
}


def read_guides(path: Path = GUIDES_PATH) -> list[dict]:
    guides = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(guides, list) or not guides:
        raise ValueError("File dữ liệu phải chứa danh sách hướng dẫn.")
    ids = set()
    for index, guide in enumerate(guides, start=1):
        if not isinstance(guide, dict) or not all(
            isinstance(guide.get(field), str) and guide[field].strip()
            for field in GUIDE_FIELDS
        ):
            raise ValueError(f"Mục {index} thiếu trường bắt buộc hoặc có trường rỗng.")
        if guide["id"] in ids:
            raise ValueError(f"ID bị trùng: {guide['id']}")
        ids.add(guide["id"])
    return [{field: guide[field] for field in GUIDE_FIELDS} for guide in guides]


def embed_texts(client: httpx.Client, key: str, texts: list[str], *, task: str) -> list[list[float]]:
    response = client.post(
        JINA_ENDPOINT,
        headers={"Authorization": f"Bearer {key}"},
        json={
            "model": EMBEDDING_MODEL,
            "task": task,
            "dimensions": EMBEDDING_DIMENSIONS,
            "input": texts,
        },
    )
    response.raise_for_status()
    data = sorted(response.json()["data"], key=lambda item: item["index"])
    if [item["index"] for item in data] != list(range(len(texts))):
        raise ValueError("Jina trả thiếu embedding hoặc chỉ số kết quả không hợp lệ.")
    vectors = [item["embedding"] for item in data]
    if any(
        not isinstance(vector, list)
        or len(vector) != EMBEDDING_DIMENSIONS
        or not all(type(value) in (float, int) and math.isfinite(value) for value in vector)
        for vector in vectors
    ):
        raise ValueError("Jina trả vector không hợp lệ hoặc sai số chiều.")
    return vectors


def supabase_headers(service_key: str) -> dict[str, str]:
    headers = {"apikey": service_key}
    # Supabase's legacy service_role key is a JWT. New secret keys use apikey only.
    if not service_key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {service_key}"
    return headers


def ingest(client: httpx.Client, guides: list[dict], url: str, service_key: str, jina_key: str) -> int:
    endpoint = f"{url.rstrip('/')}/rest/v1/waste_guides"
    headers = supabase_headers(service_key)
    client.get(endpoint, headers=headers, params={"select": "id", "limit": 1}).raise_for_status()

    rows = []
    for offset in range(0, len(guides), BATCH_SIZE):
        batch = guides[offset:offset + BATCH_SIZE]
        texts = [f"{guide['title']}\n{guide['content']}" for guide in batch]
        vectors = embed_texts(client, jina_key, texts, task="retrieval.passage")
        rows.extend({**guide, "embedding": vector} for guide, vector in zip(batch, vectors, strict=True))

    response = client.post(
        endpoint,
        headers={**headers, "Prefer": "resolution=merge-duplicates,return=representation"},
        params={"on_conflict": "id", "select": "id"},
        json=rows,
    )
    response.raise_for_status()
    saved = response.json()
    if len(saved) != len(rows) or {row["id"] for row in saved} != {row["id"] for row in rows}:
        raise ValueError("Supabase chưa xác nhận đủ ID của các hướng dẫn đã gửi.")
    return len(saved)


def main() -> None:
    load_dotenv(BASE_DIR.parent / ".env", override=False)
    url = os.getenv("SUPABASE_URL") or os.getenv("EXPO_PUBLIC_SUPABASE_URL")
    service_key = os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    jina_key = os.getenv("JINA_API_KEY")
    missing = [
        name for name, value in [
            ("SUPABASE_URL (hoặc EXPO_PUBLIC_SUPABASE_URL)", url),
            ("SUPABASE_SECRET_KEY (hoặc SUPABASE_SERVICE_ROLE_KEY)", service_key),
            ("JINA_API_KEY", jina_key),
        ] if not value
    ]
    if missing:
        raise SystemExit("Thiếu cấu hình: " + ", ".join(missing))

    try:
        with httpx.Client(timeout=45) as client:
            count = ingest(client, read_guides(), url, service_key, jina_key)
    except httpx.HTTPStatusError as error:
        endpoint = error.request.url
        message = f"{endpoint.host}{endpoint.path} trả HTTP {error.response.status_code}."
        if error.response.status_code == 404 and endpoint.path.endswith("/waste_guides"):
            message += " Kiểm tra đã chạy supabase/waste_guides.sql trong SQL Editor."
        raise SystemExit(message) from None
    except httpx.RequestError as error:
        raise SystemExit(f"Không thể kết nối {error.request.url.host}.") from None
    except (ValueError, KeyError, TypeError, OSError) as error:
        raise SystemExit(f"Nạp dữ liệu thất bại ({type(error).__name__}).") from None
    print(f"Đã nạp {count} hướng dẫn vào Supabase.")


if __name__ == "__main__":
    main()
