from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException
from langchain_core.tools import ToolException
from openai import APIError
from pydantic import BaseModel, Field, ValidationError
from pymongo.errors import PyMongoError

from chat_auth import require_chat_user
from chat_sessions import get_chat_sessions, save_chat_memory
from pickup_schedule_graph import PickupDraftRequest, pickup_schedule_graph
from recycle_chat_graph import recycle_chat_graph, run_listing_search
from waste_listing_tool import Coordinates


class ChatRequest(BaseModel):
    query: str | None = Field(None, min_length=1, max_length=1000)
    origin: Coordinates | None = None
    district: str | None = Field(None, min_length=1, max_length=120)


app = FastAPI(title="DaNang Recycle Hub Chat API")
ChatUser = Annotated[str, Depends(require_chat_user)]


@app.post("/api/pickup-schedule/draft")
def pickup_draft(request: PickupDraftRequest, _user_id: ChatUser):
    try:
        return pickup_schedule_graph.invoke(request.model_dump())
    except (ToolException, APIError, ValidationError) as error:
        raise HTTPException(502, "Chưa tạo được lịch nháp từ tin nhắn.") from error


@app.post("/api/chat")
def chat(request: ChatRequest, user_id: ChatUser):
    query = (request.query or "").strip()
    district = (request.district or "").strip()
    try:
        collection = get_chat_sessions()
        session = collection.find_one({"_id": f"memory:{user_id}", "userId": user_id})
        previous = session or {}
        pending = previous.get("pending_search")
        last_search = previous.get("last_search")
        guide_topic = previous.get("guide_topic")
        if query:
            graph_input = {"query": query}
            if last_search is not None:
                graph_input["last_search"] = last_search
            if guide_topic:
                graph_input["guide_topic"] = guide_topic
            if request.origin is not None:
                graph_input["origin"] = request.origin.model_dump()
            if district:
                raise HTTPException(status_code=422, detail="Hãy ghi khu vực trong câu hỏi hoặc gửi riêng ở lượt bổ sung vị trí.")
            result = recycle_chat_graph.invoke(graph_input)
        elif pending and (request.origin is not None or district):
            filters = dict(pending["filters"])
            if request.origin is not None:
                filters["origin"] = request.origin.model_dump()
            if district:
                filters["district"] = district
            result = run_listing_search({"near_me": pending["near_me"], "filters": filters})
        else:
            raise HTTPException(status_code=422, detail="Hãy nhập câu hỏi hoặc bổ sung vị trí cho yêu cầu đang chờ.")

        next_pending = result.pop("pending_search", None)
        if "listing" in result:
            pending = next_pending
        last_search = result.pop("completed_search", None) or last_search
        guide_topic = result.pop("remembered_guide_topic", None) or guide_topic
        memory = {"pending_search": pending, "last_search": last_search, "guide_topic": guide_topic}
        if not save_chat_memory(collection, user_id, session, memory):
            raise HTTPException(status_code=409, detail="Cuộc trò chuyện vừa thay đổi. Vui lòng thử lại.")
        return {**result, "needs_location": pending is not None}
    except PyMongoError as error:
        raise HTTPException(status_code=503, detail="Bộ nhớ trợ lý đang không khả dụng.") from error
    except ValidationError as error:
        raise HTTPException(status_code=422, detail="Bộ lọc tìm kiếm không hợp lệ.") from error
    except (ToolException, APIError) as error:
        raise HTTPException(
            status_code=502,
            detail="Không thể xử lý câu hỏi. Kiểm tra cấu hình và các dịch vụ backend.",
        ) from error


@app.get("/api/chat/state")
def get_chat_state(user_id: ChatUser):
    try:
        session = get_chat_sessions().find_one(
            {"_id": f"memory:{user_id}", "userId": user_id},
            {"pending_search": 1},
        )
    except PyMongoError as error:
        raise HTTPException(503, "Bộ nhớ trợ lý đang không khả dụng.") from error
    return {"needs_location": bool(session and session.get("pending_search"))}
