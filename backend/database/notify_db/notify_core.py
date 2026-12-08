from backend.database.notify_db.notify_models import metadata_obj,notify_settings_table,notify_log_table
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy import select
from datetime import datetime,timezone
from backend.api.config import async_engine
import logging

logger = logging.getLogger(__name__)


async def migrate_notify_tables():
    async with async_engine.begin() as conn:
        await conn.run_sync(metadata_obj.create_all)


# ---- settings ----

async def get_notify_settings(user_id:str) -> dict:
    async with AsyncSession(async_engine) as conn:
        res = await conn.execute(select(notify_settings_table).where(notify_settings_table.c.user_id == user_id))
        row = res.mappings().first()
        return dict(row) if row else {}


async def update_notify_settings(user_id:str, **values):
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            await conn.execute(insert(notify_settings_table).values(user_id = user_id, **values).on_conflict_do_update(
                index_elements = [notify_settings_table.c.user_id], set_ = values))


# ---- reminders ----

async def mark_sent(user_id:str, kind:str) -> bool:
    """True only the first time this reminder is marked for this user."""
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            res = await conn.execute(insert(notify_log_table).values(
                user_id = user_id, kind = kind, sent_at = datetime.now(timezone.utc)
            ).on_conflict_do_nothing())
            return res.rowcount > 0
