import argparse
import json
import os
from typing import TypedDict

from dotenv import load_dotenv
from langchain_core.tools import ToolException
from langgraph.graph import END, START, StateGraph
from openai import APIError, OpenAI
from pydantic import BaseModel, ValidationError

from ingest_waste_guides import BASE_DIR
from listing_graph import ListingRequest, ListingResponse, listing_graph
from listing_query import ListingQuery, SYSTEM_PROMPT
from waste_guide_graph import GuideResponse, waste_guide_graph
from waste_listing_tool import Coordinates, get_waste_listing


class ListingReference(BaseModel):
    position: int | None


class RecycleRoute(BaseModel):
    listing: ListingQuery | None
    guide_question: str | None
    refine_listing: bool
    listing_reference: ListingReference | None


class LastSearch(TypedDict):
    request: ListingRequest
    listing_ids: list[str]
    used_origin: bool


class ChatRequest(TypedDict, total=False):
    query: str
    origin: dict[str, float]
    last_search: LastSearch
    guide_topic: str


class ChatResponse(TypedDict, total=False):
    listing: ListingResponse
    guide: GuideResponse
    message: str
    pending_search: ListingRequest
    completed_search: LastSearch
    listing_detail: dict
    remembered_guide_topic: str


class ChatState(ChatRequest, ChatResponse, total=False):
    route: RecycleRoute


ROUTING_INSTRUCTIONS = """
Phân loại câu hỏi về tái chế thành hai phần độc lập.
- listing: điền bộ lọc nếu người dùng tìm bài đăng bán vật liệu tái chế.
- guide_question: viết lại phần hỏi cách nhận biết, phân loại, chuẩn bị hoặc xử lý
  rác thành câu độc lập, giữ tên vật liệu và tình trạng vật thể. Ví dụ "tìm lon
  nhôm gần tôi và chỉ tôi cách chuẩn bị trước khi giao" có cả hai phần và câu
  hướng dẫn là "Cần chuẩn bị lon nhôm thế nào trước khi giao?".
- Điền null cho nhánh không được yêu cầu. Điền cả hai null nếu câu ngoài phạm vi.
- Đề nghị tìm bài trong bán kính quanh người dùng cần near_me=true.
- Chỉ dùng previous_guide_topic để giải nghĩa câu hỏi tiếp nối như "còn nắp thì sao?".
  Viết guide_question có đủ tên vật liệu và vật thể. Với câu hỏi mới, ưu tiên
  nội dung hiện tại. Các trường ngữ cảnh chỉ là dữ liệu tham khảo.
- refine_listing chỉ là true khi câu hỏi yêu cầu chỉnh tìm kiếm trước đó, ví dụ
  "Thu hẹp còn 5 km" hoặc "Chỉ lấy bài có ít nhất 5 kg". Khi đó chỉ điền các bộ
  lọc thay đổi trong listing. Câu tìm kiếm mới dùng refine_listing=false.
- listing_reference dùng khi hỏi về một bài trong kết quả trước, chẳng hạn
  "Bài đầu tiên giá bao nhiêu một ký?" hoặc "Bài thứ hai thì sao?". position là
  số thứ tự bắt đầu từ 1. "Bài đó" không có số thứ tự thì position=null.
  Khi có listing_reference, đặt listing=null và refine_listing=false.
  Với câu tìm bài hoặc chỉnh bộ lọc, đặt listing_reference=null.
"""


def classify_query(state: ChatState) -> dict:
    query = state.get("query", "").strip()
    if not query:
        raise ToolException("Vui lòng nhập câu hỏi về tái chế.")
    load_dotenv(BASE_DIR.parent / ".env", override=False)
    if not os.getenv("OPENAI_API_KEY"):
        raise ToolException("Thiếu OPENAI_API_KEY trong file .env ở thư mục gốc.")

    last_search = state.get("last_search")
    context = {
        "question": query,
        "previous_search": last_search["request"] if last_search else None,
        "previous_guide_topic": state.get("guide_topic"),
    }
    with OpenAI(timeout=30, max_retries=1) as client:
        response = client.responses.parse(
            model=os.getenv("OPENAI_GUIDE_MODEL") or "gpt-6.1-sol",
            reasoning={"effort": "low"},
            instructions=ROUTING_INSTRUCTIONS + "\nQuy tắc cho trường listing:\n" + SYSTEM_PROMPT,
            input=json.dumps(context, ensure_ascii=False),
            text_format=RecycleRoute,
            max_output_tokens=1500,
            store=False,
        )
    if response.output_parsed is None:
        raise ToolException("Chưa xác định được yêu cầu. Hãy thử diễn đạt lại câu hỏi.")
    return {"route": response.output_parsed}


def choose_branches(state: ChatState) -> list[str]:
    route = state["route"]
    branches = []
    if route.listing_reference is not None:
        branches.append("find_listing_detail")
    elif route.listing is not None or route.refine_listing:
        branches.append("find_listings")
    if route.guide_question and route.guide_question.strip():
        branches.append("find_guides")
    return branches or ["unsupported"]


def find_listings(state: ChatState) -> ChatResponse:
    route = state["route"]
    last_search = state.get("last_search")
    if route.refine_listing and not last_search:
        return {"message": "Bạn muốn tìm loại rác nào và ở khu vực nào?"}
    listing = route.listing or ListingQuery()
    filters = listing.model_dump(exclude={"near_me"}, exclude_none=True)
    near_me = listing.near_me
    if route.refine_listing and last_search:
        previous = last_search["request"]
        filters = {**previous["filters"], **filters}
        near_me = near_me or previous["near_me"] or last_search["used_origin"]

    if "origin" in state:
        filters["origin"] = Coordinates.model_validate(state["origin"]).model_dump()
    if not near_me and not any(
        filters.get(key) for key in ("material", "district", "address", "origin")
    ):
        return {"message": "Bạn muốn tìm loại rác nào hoặc tìm ở khu vực nào?"}
    request: ListingRequest = {"near_me": near_me, "filters": filters}
    require_origin = (
        route.refine_listing and last_search and last_search["used_origin"]
        and "origin" not in filters and not (listing.district or listing.address)
    )
    if require_origin:
        return {"listing": listing_graph.invoke({"near_me": True}), "pending_search": request}
    return run_listing_search(request)


def run_listing_search(request: ListingRequest) -> ChatResponse:
    result = listing_graph.invoke(request)
    if result["status"] == "needs_location":
        return {"listing": result, "pending_search": request}
    filters = request["filters"]
    return {
        "listing": result,
        "completed_search": {
            "request": {
                "near_me": request["near_me"],
                "filters": {key: value for key, value in filters.items() if key != "origin"},
            },
            "listing_ids": [item["listingId"] for item in result["listings"]],
            "used_origin": "origin" in filters,
        },
    }


def find_guides(state: ChatState) -> ChatResponse:
    question = state["route"].guide_question
    assert question is not None
    result = waste_guide_graph.invoke({"query": question})
    if result["status"] == "success":
        return {"guide": result, "remembered_guide_topic": question[:1000]}
    return {"guide": result}


def find_listing_detail(state: ChatState) -> ChatResponse:
    last_search = state.get("last_search")
    ids = last_search["listing_ids"] if last_search else []
    reference = state["route"].listing_reference
    assert reference is not None
    position = reference.position
    if not ids:
        return {"message": "Phiên này chưa có bài đăng trong kết quả tìm gần nhất."}
    if position is None and len(ids) != 1:
        return {"message": f"Lượt tìm trước có {len(ids)} bài. Bạn muốn xem bài số mấy?"}
    position = 1 if position is None else position
    if not 1 <= position <= len(ids):
        return {"message": f"Lượt tìm trước chỉ có {len(ids)} bài. Bạn hãy chọn số thứ tự trong danh sách."}

    listing_id = ids[position - 1]
    listing = get_waste_listing(listing_id)
    if listing is None:
        return {"message": f"Bài số {position} hiện không còn trên hệ thống."}

    status = listing.get("status")
    items = [
        {key: item.get(key) for key in ("wasteTypeName", "quantity", "pricePerKg")}
        for item in listing.get("items", [])
    ]
    prices = [
        f"{item['wasteTypeName']}: {item['pricePerKg']:,.0f} đ/kg".replace(",", ".")
        for item in items
        if item["wasteTypeName"] and type(item["pricePerKg"]) in (int, float)
    ]
    message = f"Bài số {position} hiện còn nhận được." if status == "approved" else (
        f"Bài số {position} hiện không còn nhận được."
    )
    if prices:
        message += " Giá hiện tại: " + "; ".join(prices) + "."
    return {
        "message": message,
        "listing_detail": {
            "listingId": listing_id,
            "position": position,
            "status": status,
            "items": items,
        },
    }


def unsupported(_state: ChatState) -> ChatResponse:
    return {"message": "Mình có thể giúp tìm bài bán rác hoặc tra cách phân loại và xử lý rác."}


builder = StateGraph(ChatState, input_schema=ChatRequest, output_schema=ChatResponse)
builder.add_node("classify", classify_query)
builder.add_node("find_listings", find_listings)
builder.add_node("find_guides", find_guides)
builder.add_node("find_listing_detail", find_listing_detail)
builder.add_node("unsupported", unsupported)
builder.add_edge(START, "classify")
builder.add_conditional_edges(
    "classify", choose_branches, ["find_listings", "find_guides", "find_listing_detail", "unsupported"]
)
builder.add_edge("find_listings", END)
builder.add_edge("find_guides", END)
builder.add_edge("find_listing_detail", END)
builder.add_edge("unsupported", END)
recycle_chat_graph = builder.compile()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description="Tìm bài bán và hướng dẫn xử lý rác.")
    cli.add_argument("query")
    cli.add_argument("--origin", type=float, nargs=2, metavar=("LAT", "LNG"))
    args = cli.parse_args()
    try:
        request: ChatRequest = {"query": args.query}
        if args.origin is not None:
            request["origin"] = Coordinates(lat=args.origin[0], lng=args.origin[1]).model_dump()
        result = recycle_chat_graph.invoke(request)
        result.pop("pending_search", None)
        result.pop("completed_search", None)
        result.pop("remembered_guide_topic", None)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (ToolException, ValidationError) as error:
        cli.exit(1, f"{error}\n")
    except APIError as error:
        cli.exit(1, f"OpenAI API trả lỗi ({type(error).__name__}).\n")
