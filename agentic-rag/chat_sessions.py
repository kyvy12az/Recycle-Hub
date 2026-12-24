import os
from datetime import datetime, timezone
from functools import lru_cache

from dotenv import load_dotenv
from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError

from ingest_waste_guides import BASE_DIR


@lru_cache
def get_chat_sessions():
    load_dotenv(BASE_DIR.parent / ".env", override=False)
    uri = os.getenv("MONGO_URI") or "mongodb://localhost:27017/recycleDB"
    client = MongoClient(uri, serverSelectionTimeoutMS=5000, timeoutMS=8000)
    database = os.getenv("CHAT_MONGO_DB")
    return (client[database] if database else client.get_default_database("recycleDB")).chat_sessions


def save_chat_memory(collection, user_id: str, session, memory: dict) -> bool:
    now = datetime.now(timezone.utc)
    if session is None:
        try:
            collection.insert_one({
                "_id": f"memory:{user_id}",
                "userId": user_id,
                "updatedAt": now,
                "version": 1,
                **memory,
            })
        except DuplicateKeyError:
            return False
        return True

    update = collection.update_one(
        {"_id": f"memory:{user_id}", "userId": user_id, "version": session["version"]},
        {
            "$set": {"updatedAt": now, **memory},
            "$inc": {"version": 1},
        },
    )
    return bool(update.matched_count)
