from typing import Any, Literal, TypedDict

from langgraph.graph import END, START, StateGraph

from waste_listing_tool import suggest_waste_listings


class ListingRequest(TypedDict, total=False):
    near_me: bool
    filters: dict[str, Any]


class ListingResponse(TypedDict, total=False):
    status: Literal["needs_location", "success"]
    message: str
    options: list[dict[str, str]]
    listings: list[dict[str, Any]]


class ListingState(ListingRequest, ListingResponse):
    pass


def route_search(state: ListingState) -> Literal["ask_location", "search_listings"]:
    filters = state.get("filters", {})
    has_location = (
        filters.get("origin") is not None
        or bool(str(filters.get("district") or "").strip())
        or bool(str(filters.get("address") or "").strip())
    )
    if state.get("near_me", False) and not has_location:
        return "ask_location"
    return "search_listings"


def ask_location(_state: ListingState) -> ListingResponse:
    return {
        "status": "needs_location",
        "message": "Bạn muốn dùng vị trí hiện tại hay nhập khu vực để tìm bài gần bạn?",
        "options": [
            {"id": "use_current_location", "label": "Dùng vị trí hiện tại"},
            {"id": "enter_district", "label": "Nhập khu vực"},
        ],
    }


def search_listings(state: ListingState) -> ListingResponse:
    filters = {key: value for key, value in state.get("filters", {}).items() if value is not None}
    result = suggest_waste_listings.invoke(filters)
    return {"status": "success", "listings": result["listings"]}


builder = StateGraph(ListingState, input_schema=ListingRequest, output_schema=ListingResponse)
builder.add_node("ask_location", ask_location)
builder.add_node("search_listings", search_listings)
builder.add_conditional_edges(START, route_search)
builder.add_edge("ask_location", END)
builder.add_edge("search_listings", END)
listing_graph = builder.compile()
