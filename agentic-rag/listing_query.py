import argparse
import os
from pathlib import Path

from dotenv import load_dotenv
from groq import NotFoundError
from langchain_groq import ChatGroq
from pydantic import BaseModel, Field

from listing_graph import ListingRequest, ListingResponse, listing_graph
from waste_listing_tool import Coordinates

load_dotenv(Path(__file__).resolve().parent.parent / ".env", override=False)


class ListingQuery(BaseModel):
    near_me: bool = Field(False, description="Người dùng muốn tìm quanh vị trí của họ.")
    material: str | None = Field(None, max_length=120)
    district: str | None = Field(None, max_length=120)
    address: str | None = Field(None, max_length=120)
    radius_km: float | None = Field(None, gt=0, le=100)
    min_weight_kg: float | None = Field(None, ge=0)
    limit: int | None = Field(None, ge=1, le=50)


SYSTEM_PROMPT = """
Trích bộ lọc tìm bài bán rác từ câu tiếng Việt. Chỉ điền điều kiện người dùng nêu.
- near_me = true khi họ yêu cầu gần tôi, quanh đây hoặc quanh vị trí hiện tại.
- Ánh xạ tên nhóm chung: nhựa → plastic, giấy → paper, kim loại → metal,
  thủy tinh → glass, đồ điện tử → electronics. Với vật liệu cụ thể như lon nhôm,
  giữ tên cụ thể để tránh tìm rộng sang cả nhóm.
- district là tên khu vực, ví dụ Hải Châu. address là cụm địa chỉ thu gom
  cần khớp với bài đăng. Bỏ tiền tố hành chính như "quận" khỏi district.
- Đổi bán kính sang km và khối lượng tối thiểu sang kg.
- limit chỉ dùng khi người dùng yêu cầu số lượng kết quả.
- Bỏ trống trường chưa biết. Không suy đoán tọa độ hoặc tự thêm bộ lọc.
- Ví dụ: "Tìm ít nhất 2 kg nhựa quanh tôi trong 5 km" cho near_me=true,
  material=plastic, min_weight_kg=2, radius_km=5.
"""


def parse_listing_query(
    question: str, *, origin: Coordinates | None = None
) -> ListingRequest:
    question = question.strip()
    if not question:
        raise ValueError("Vui lòng nhập câu hỏi tìm bài bán rác.")
    model_name = os.getenv("GROQ_LISTING_MODEL") or "openai/gpt-oss-20b"
    model = ChatGroq(
        model=model_name,
        temperature=0,
        timeout=15,
        max_retries=1,
    )
    parser = model.with_structured_output(ListingQuery, method="function_calling")
    try:
        parsed = parser.invoke([("system", SYSTEM_PROMPT), ("human", question)])
    except NotFoundError as error:
        raise ValueError(
            f"Groq không cấp quyền truy cập model {model_name}. "
            "Hãy đặt GROQ_LISTING_MODEL thành model khả dụng trong .env."
        ) from error
    filters = parsed.model_dump(exclude={"near_me"}, exclude_none=True)
    if origin is not None:
        filters["origin"] = origin.model_dump()
    return {"near_me": parsed.near_me, "filters": filters}


def search_listings_by_question(
    question: str, *, origin: Coordinates | None = None
) -> ListingResponse:
    request = parse_listing_query(question, origin=origin)
    if not request["near_me"] and not any(
        request["filters"].get(key) for key in ("material", "district", "address", "origin")
    ):
        raise ValueError("Bạn muốn tìm loại rác nào hoặc tìm ở khu vực nào?")
    return listing_graph.invoke(request)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description="Tìm bài bán rác từ câu tiếng Việt.")
    cli.add_argument("question")
    cli.add_argument("--origin", type=float, nargs=2, metavar=("LAT", "LNG"))
    cli.add_argument("--parse-only", action="store_true")
    args = cli.parse_args()
    origin = Coordinates(lat=args.origin[0], lng=args.origin[1]) if args.origin else None
    if not os.getenv("GROQ_API_KEY"):
        cli.exit(1, "Thiếu GROQ_API_KEY trong môi trường chạy.\n")
    try:
        if args.parse_only:
            print(parse_listing_query(args.question, origin=origin))
        else:
            print(search_listings_by_question(args.question, origin=origin))
    except ValueError as error:
        cli.exit(1, f"{error}\n")
