import argparse
import json
import os

import httpx
from dotenv import load_dotenv
from langchain_core.tools import ToolException, tool
from pydantic import BaseModel, Field, ValidationError

from ingest_waste_guides import BASE_DIR, embed_texts, supabase_headers


class WasteGuideSearch(BaseModel):
    query: str = Field(min_length=1, max_length=1000, description="Câu hỏi về cách xử lý rác.")
    material: str | None = Field(None, max_length=50, description="Nhóm vật liệu, ví dụ plastic.")
    limit: int = Field(3, ge=1, le=10, description="Số đoạn hướng dẫn tối đa.")


@tool(args_schema=WasteGuideSearch)
def search_waste_guides(query: str, material: str | None = None, limit: int = 3) -> dict:
    """Tìm đoạn hướng dẫn phân loại và xử lý rác có liên quan, kèm nguồn và điểm tương đồng."""
    query = query.strip()
    if not query:
        raise ToolException("Vui lòng nhập câu hỏi về xử lý rác.")

    load_dotenv(BASE_DIR.parent / ".env", override=False)
    url = os.getenv("SUPABASE_URL") or os.getenv("EXPO_PUBLIC_SUPABASE_URL")
    supabase_key = os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    jina_key = os.getenv("JINA_API_KEY")
    if not (url and supabase_key and jina_key):
        raise ToolException("Thiếu URL Supabase, khóa Supabase backend hoặc JINA_API_KEY.")

    try:
        with httpx.Client(timeout=30) as client:
            embedding, = embed_texts(client, jina_key, [query], task="retrieval.query")
            response = client.post(
                f"{url.rstrip('/')}/rest/v1/rpc/match_waste_guides",
                headers=supabase_headers(supabase_key),
                json={
                    "query_embedding": embedding,
                    "filter_material": (material or "").strip().lower() or None,
                    "match_count": limit,
                },
            )
            response.raise_for_status()
            guides = response.json()
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 404 and error.request.url.path.endswith("/match_waste_guides"):
            raise ToolException("Supabase chưa tìm thấy RPC match_waste_guides. Hãy chạy file SQL tạo hàm.") from None
        raise ToolException(f"{error.request.url.host} trả HTTP {error.response.status_code}.") from None
    except httpx.RequestError as error:
        raise ToolException(f"Không thể kết nối {error.request.url.host}.") from None
    except (ValueError, KeyError, TypeError):
        raise ToolException("Dữ liệu trả về từ Jina hoặc Supabase không hợp lệ.") from None
    if not isinstance(guides, list):
        raise ToolException("Supabase trả danh sách hướng dẫn không hợp lệ.")
    return {"guides": guides}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description="Tìm hướng dẫn xử lý rác bằng Supabase và Jina.")
    cli.add_argument("query")
    cli.add_argument("--material")
    cli.add_argument("--limit", type=int, default=3)
    args = cli.parse_args()
    try:
        print(json.dumps(search_waste_guides.invoke(vars(args)), ensure_ascii=False, indent=2))
    except (ToolException, ValidationError) as error:
        cli.exit(1, f"{error}\n")
