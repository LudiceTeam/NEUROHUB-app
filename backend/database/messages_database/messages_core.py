from backend.database.messages_database.messages_models import metadata_obj,messages_table
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker
from dotenv import load_dotenv
import os
import asyncio
import logging
import uuid
from typing import List,Optional,Dict
from sqlalchemy import select,func,case
from backend.database.chats_database.chats_models import chats_table
from datetime import datetime,timezone,timedelta
from backend.api.psw_hash import decrypt,encrypt
from backend.api.config import database_url,async_engine,MAX_HISTORY_CHARS


logger = logging.getLogger(__name__)




async def drop_table():
    async with async_engine.begin() as conn:
        await conn.run_sync(metadata_obj.drop_all)

async def create_table():
    async with async_engine.begin() as conn:
        await conn.run_sync(metadata_obj.create_all)


def encode_images_base64(images:List[str]) -> List[str]:
    new_coded_list = []

    for image in images:
        coded_image = encrypt(image,os.getenv("HASH_MESSAGES_KEY"))
        new_coded_list.append(coded_image)

    return new_coded_list


def decode_images_list_base64(images:List[str]) -> List[str]:

    new_decoded_list = []

    for image in images:
        decoded_image = decrypt(image,os.getenv("HASH_MESSAGES_KEY"))
        new_decoded_list.append(decoded_image)

    return new_decoded_list



async def create_message(user_id:str,chat_id:str,message:str | None,response:str | None,image:Optional[List[str]] = None,image_response: Optional[str] = None,model_name:Optional[str] = None) -> str: 
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                message_id = str(uuid.uuid4())
                stmt = messages_table.insert().values(
                    user_id = user_id,
                    chat_id = chat_id,
                    message_id = message_id,
                    message_text = message,
                    response = response,
                    image_message = encode_images_base64(image) if image is not None else None,
                    image_response = encrypt(image_response,os.getenv("HASH_MESSAGES_KEY")) if image_response is not None else None,
                    created_at = datetime.now(timezone.utc),
                    model_name = model_name
                )
                await conn.execute(stmt)
                return message_id
            except Exception:
                logger.exception("MESSAGES SQL ERROR")
                return

async def get_chat_messages(chat_id:str) -> List[str]:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(messages_table.c.message_text).where(messages_table.c.chat_id == chat_id).order_by(messages_table.c.created_at.asc())
            res = await conn.execute(stmt)
            data = res.fetchall()

            result:List[str] = []

            for dt in data:
                result.append(dt[0])

            if len(result) > 20:
                return result[-20:]

            return result
        except Exception:
            logger.exception("MESSAGES SQL ERROR")
            return []

async def get_chat_messages_2(chat_id:str) -> List[dict]:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(
                messages_table.c.message_text,
                messages_table.c.response
            ).where(
                messages_table.c.chat_id == chat_id
            ).order_by(messages_table.c.created_at.asc())

            res = await conn.execute(stmt)
            data = res.mappings().all()

            data = data[-20:]

            result = []
            for message_block in data:

                result.append({
                    "message_text" : decrypt(message_block["message_text"],os.getenv("HASH_MESSAGES_KEY")),
                    "response" : decrypt(message_block["response"],os.getenv("HASH_MESSAGES_KEY"))
                })

            # Keep the prompt bounded (~6k tokens): drop the oldest messages until the history fits.
            def size(block):
                return len(str(block["message_text"] or "")) + len(str(block["response"] or ""))
            while len(result) > 1 and sum(size(b) for b in result) > MAX_HISTORY_CHARS:
                result.pop(0)
            return result
        except Exception:
            logger.exception("MESSAGES SQL ERROR")
            return []


async def delete_chat_messages(chat_id:str):
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = messages_table.delete().where(messages_table.c.chat_id == chat_id)
                await conn.execute(stmt)
            except Exception:
                logger.exception("MESSAGE SQL ERROR")
                return

def first_message_preview(encrypted:str | None) -> str:
    """Chat title made from its first message: 14 characters, capitalized."""
    if encrypted is None:
        return ""
    decoded_message = decrypt(encrypted,os.getenv("HASH_MESSAGES_KEY"))
    if len(decoded_message) > 14:
        return (decoded_message[:14] + "...").capitalize()
    return decoded_message.capitalize()


async def get_chat_first_message(chat_id:str) -> str:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(messages_table.c.message_text).where(messages_table.c.chat_id == chat_id).order_by(messages_table.c.created_at.asc()).limit(1)
            res = await conn.execute(stmt)
            return first_message_preview(res.scalar_one_or_none())
        except Exception:
            logger.exception("MESSAGES SQL ERROR")
            return ""


async def get_user_chat_list(user_id:str) -> List[tuple] | None:
    """[(chat_id, title)] of the user's chats in one query: pinned first, then the latest active.
    The title is the chat's name, or a preview of its first message when it has none.
    None on a database error (the caller can fall back to the per-chat queries)."""
    first_message = (
        select(messages_table.c.message_text)
        .where(messages_table.c.chat_id == chats_table.c.chat_id)
        .order_by(messages_table.c.created_at.asc())
        .limit(1)
        .correlate(chats_table)
        .scalar_subquery()
    )
    stmt = select(
        chats_table.c.chat_id,
        chats_table.c.name,
        # Only chats without a name need their first message.
        case((func.coalesce(chats_table.c.name, "") == "", first_message), else_ = None).label("first_message"),
    ).where(
        chats_table.c.user_id == user_id
    ).order_by(
        chats_table.c.pinned.is_(True).desc(),
        chats_table.c.last_message_at.desc(),
    )
    async with AsyncSession(async_engine) as conn:
        try:
            rows = (await conn.execute(stmt)).fetchall()
        except Exception:
            logger.exception("MESSAGES SQL ERROR")
            return None
    result:List[tuple] = []
    for chat_id, name, encrypted in rows:
        if name:
            result.append((chat_id, name))
            continue
        try:
            result.append((chat_id, first_message_preview(encrypted)))
        except Exception:
            logger.exception("CHAT TITLE DECRYPT ERROR")
            result.append((chat_id, ""))
    return result

async def get_chat_messages_for_front_end(chat_id:str) -> List:

    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(messages_table.c.message_text,messages_table.c.response,messages_table.c.image_message,messages_table.c.image_response,messages_table.c.model_name).where(messages_table.c.chat_id == chat_id).order_by(messages_table.c.created_at.asc())
            res = await conn.execute(stmt)
            data = res.fetchall()
            result:List = []
            for msg,resp,image_mes,image_resp,model in data:
                result.append(
                    {
                        "message" : decrypt(msg,os.getenv("HASH_MESSAGES_KEY")) if msg is not None else None,
                        "response": decrypt(resp,os.getenv("HASH_MESSAGES_KEY")) if resp is not None else None,
                        "image_message" : decode_images_list_base64(image_mes) if image_mes is not None else None,
                        "image_response" : decrypt(image_resp,os.getenv("HASH_MESSAGES_KEY")) if image_resp is not None else None,
                        "model" : model
                    }
                )
            return result
        except Exception:
            logger.exception("MESSAGES SQL ERROR")
            return []

async def get_all_generated_images(user_id:str, limit:int = 200, offset:int = 0) -> List[Dict] | None:
    """Every generated image, video and audio of the user, newest first, with the prompt that made it."""
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(
                messages_table.c.message_id,
                messages_table.c.image_response,
                messages_table.c.message_text,
                messages_table.c.chat_id,
                messages_table.c.model_name,
                messages_table.c.created_at
            ).where(
                messages_table.c.user_id == user_id,
                messages_table.c.image_response.isnot(None)
            ).order_by(messages_table.c.created_at.desc()).limit(limit).offset(offset)
            res = await conn.execute(stmt)
            key = os.getenv("HASH_MESSAGES_KEY")
            data = []
            for row in res.mappings().all():
                # One unreadable row shouldn't empty the whole gallery.
                try:
                    url = decrypt(row["image_response"], key)
                    prompt = decrypt(row["message_text"], key) if row["message_text"] else ""
                except Exception:
                    logger.exception("MESSAGES DECRYPT ERROR")
                    continue
                if not url:
                    continue
                data.append({
                    "id": row["message_id"],
                    "url": url,
                    "prompt": "" if prompt == "None" else prompt[:500],
                    "chat_id": row["chat_id"],
                    "model": row["model_name"],
                    "created_at": row["created_at"].isoformat() if row["created_at"] else None,
                })
            return data
        except Exception:
            logger.exception("MESSAGES SQL ERROR")
            return None


async def count_model_messages(model_name:str) -> int:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(func.count()).where(messages_table.c.model_name == model_name)
            res = await conn.execute(stmt)
            return res.scalar_one()
        except Exception:
            logger.exception("MESSAGES SQL ERROR")
            return 0

async def get_total_models_usage(user_id:str,model_name:str) -> int:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(func.count()).where(messages_table.c.model_name == model_name,messages_table.c.user_id == user_id)
            res = await conn.execute(stmt)
            return res.scalar_one()
        except Exception as e:
            logger.exception("MESSAGES SQL ERROR")
            return 0

async def get_today_models_usage(user_id: str, model_name: str) -> int:
    async with AsyncSession(async_engine) as conn:
        try:
            now = datetime.now(timezone.utc)

            start_of_day = datetime(
                year=now.year,
                month=now.month,
                day=now.day,
                tzinfo=timezone.utc
            )

            end_of_day = start_of_day + timedelta(days=1)

            stmt = select(func.count()).where(
                messages_table.c.user_id == user_id,
                messages_table.c.model_name == model_name,
                messages_table.c.created_at >= start_of_day,
                messages_table.c.created_at < end_of_day
            )

            res = await conn.execute(stmt)

            return res.scalar_one()

        except Exception:
            logger.exception("MESSAGES SQL ERROR")
            return 0


async def update_image_response_url(message_id:str,new_url:str):
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = messages_table.update().where(
                    messages_table.c.message_id == message_id
                ).values(
                    # encrypted like every other image_response (the history endpoint decrypts it)
                    image_response = encrypt(new_url,os.getenv("HASH_MESSAGES_KEY"))
                )
                await conn.execute(stmt)
            except Exception:
                logger.exception("MESSAGES SQL ERROR")
                return 0
#


async def set_message_response(message_id:str,text:str):
    """Sets the (encrypted) text answer of a message, e.g. when a video job fails."""
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = messages_table.update().where(
                    messages_table.c.message_id == message_id
                ).values(
                    response = encrypt(text,os.getenv("HASH_MESSAGES_KEY"))
                )
                await conn.execute(stmt)
            except Exception:
                logger.exception("MESSAGES SQL ERROR")


async def set_message_model(message_id:str, model_name:str):
    """Which model a stored answer came from (a compared answer the user picked instead of the first one)."""
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = messages_table.update().where(
                    messages_table.c.message_id == message_id
                ).values(model_name = model_name)
                await conn.execute(stmt)
            except Exception:
                logger.exception("MESSAGES SQL ERROR")
