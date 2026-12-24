import os

import httpx
from langchain_core.tools import ToolException, tool
from pydantic import BaseModel, Field, model_validator


class Coordinates(BaseModel):
    lat: float = Field(ge=-90, le=90, description="Vĩ độ.")
    lng: float = Field(ge=-180, le=180, description="Kinh độ.")


class ListingSearch(BaseModel):
    material: str = Field("", max_length=120, description="Tên hoặc nhóm vật liệu.")
    district: str = Field("", max_length=120, description="Tên khu vực thu gom.")
    address: str = Field("", max_length=120, description="Một phần địa chỉ thu gom.")
    origin: Coordinates | None = Field(
        None, description="Tọa độ tìm kiếm được người dùng cung cấp hoặc chia sẻ."
    )
    radius_km: float = Field(5, gt=0, le=100, description="Bán kính khi có tọa độ, tính bằng km.")
    min_weight_kg: float = Field(0, ge=0, description="Khối lượng tối thiểu của loại rác cần tìm.")
    limit: int = Field(10, ge=1, le=50, description="Số bài đăng tối đa.")

    @model_validator(mode="after")
    def require_search_filter(self):
        if self.origin is None and not any(
            value.strip() for value in (self.material, self.district, self.address)
        ):
            raise ValueError("Cần cung cấp loại rác, khu vực, địa chỉ hoặc tọa độ.")
        return self


@tool(args_schema=ListingSearch)
def suggest_waste_listings(
    material: str = "",
    district: str = "",
    address: str = "",
    origin: Coordinates | dict | None = None,
    radius_km: float = 5,
    min_weight_kg: float = 0,
    limit: int = 10,
) -> dict:
    """Tìm bài bán rác còn khả dụng theo loại, địa chỉ, khối lượng và khoảng cách."""
    base_url = os.environ.get("WASTE_LISTINGS_API_BASE_URL", "http://localhost:5000")
    payload = {
        "material": material,
        "district": district,
        "address": address,
        "radiusKm": radius_km,
        "minWeightKg": min_weight_kg,
        "limit": limit,
    }
    if origin is not None:
        payload["origin"] = Coordinates.model_validate(origin).model_dump()

    try:
        response = httpx.post(
            f"{base_url.rstrip('/')}/api/listings/suggestions",
            json=payload,
            timeout=10.0,
        )
        response.raise_for_status()
    except httpx.RequestError as error:
        raise ToolException("Không thể kết nối API gợi ý bài đăng.") from error
    except httpx.HTTPStatusError as error:
        raise ToolException(f"API gợi ý trả HTTP {error.response.status_code}.") from error

    try:
        result = response.json()
    except ValueError as error:
        raise ToolException("API gợi ý trả dữ liệu không hợp lệ.") from error
    if not isinstance(result, dict) or not isinstance(result.get("listings"), list):
        raise ToolException("API gợi ý thiếu danh sách bài đăng hợp lệ.")
    return result


def get_waste_listing(listing_id: str) -> dict | None:
    base_url = os.environ.get("WASTE_LISTINGS_API_BASE_URL", "http://localhost:5000")
    try:
        response = httpx.get(
            f"{base_url.rstrip('/')}/api/listings/{listing_id}",
            timeout=10.0,
        )
        if response.status_code == 404:
            return None
        response.raise_for_status()
        listing = response.json().get("listing")
    except httpx.RequestError as error:
        raise ToolException("Không thể kết nối API chi tiết bài đăng.") from error
    except httpx.HTTPStatusError as error:
        raise ToolException(f"API chi tiết bài đăng trả HTTP {error.response.status_code}.") from error
    except (ValueError, AttributeError) as error:
        raise ToolException("API chi tiết bài đăng trả dữ liệu không hợp lệ.") from error
    if not isinstance(listing, dict):
        raise ToolException("API thiếu thông tin bài đăng.")
    return listing
