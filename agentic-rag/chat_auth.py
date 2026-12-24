import os
from typing import Annotated

import jwt
from bson import ObjectId
from dotenv import load_dotenv
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ingest_waste_guides import BASE_DIR


bearer = HTTPBearer(auto_error=False)


def require_chat_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> str:
    if credentials is None:
        raise HTTPException(401, "Cần đăng nhập để sử dụng chat.", headers={"WWW-Authenticate": "Bearer"})

    load_dotenv(BASE_DIR.parent / ".env", override=False)
    secret = os.getenv("JWT_SECRET")
    if not secret:
        raise HTTPException(503, "Dịch vụ xác thực chat chưa được cấu hình.")

    try:
        payload = jwt.decode(credentials.credentials, secret, algorithms=["HS256"],
                             options={"require": ["id", "exp"]})
        user_id = payload["id"]
        if payload.get("type") is not None or not isinstance(user_id, str) or not ObjectId.is_valid(user_id):
            raise jwt.InvalidTokenError("Expected a mobile user token")
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, "Phiên đăng nhập đã hết hạn.", headers={"WWW-Authenticate": "Bearer"}) from None
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Token đăng nhập không hợp lệ.", headers={"WWW-Authenticate": "Bearer"}) from None
    return user_id
