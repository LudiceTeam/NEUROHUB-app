"""Numbers for the bot's "Health" screen: activity by day and how often generations fail (no message text)."""
from collections import Counter
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.config import async_engine
from backend.database.images_db.images_models import images_table
from backend.database.main_database.main_models import main_table
from backend.database.messages_database.messages_models import messages_table
from backend.database.music_db.music_models import music_table
from backend.database.videos_handle_db.videos_models import videos_table

JOB_TABLES = {"🖼 Картинки": images_table, "🎬 Видео": videos_table, "🎵 Музыка": music_table}


async def activity(days:int) -> list:
    """[(date, users, messages)] for the last `days` days, oldest first."""
    since = datetime.now(timezone.utc) - timedelta(days = days)
    day = func.date(messages_table.c.created_at)
    async with AsyncSession(async_engine) as conn:
        rows = await conn.execute(
            select(day, func.count(func.distinct(messages_table.c.user_id)), func.count())
            .where(messages_table.c.created_at >= since)
            .group_by(day).order_by(day)
        )
        return [tuple(r) for r in rows]


async def jobs(days:int) -> dict:
    """{kind: (Counter of statuses, Counter of error texts)} for images, videos and music."""
    since = datetime.now(timezone.utc) - timedelta(days = days)
    result = {}
    async with AsyncSession(async_engine) as conn:
        for kind, table in JOB_TABLES.items():
            rows = await conn.execute(
                select(table.c.status, table.c.error, func.count())
                .where(table.c.created_at >= since)
                .group_by(table.c.status, table.c.error)
            )
            statuses, errors = Counter(), Counter()
            for status, error, count in rows:
                statuses[status or "pending"] += count
                if status == "failed":
                    errors[error or "без текста"] += count
            result[kind] = (statuses, errors)
    return result


async def retention() -> dict:
    """Do people come back? Activity = a message or a generation; a user's days are the dates they were active.
        users      accounts in total
        active     accounts that did anything at all
        returned   active on at least two different days
        d1         came back the day after their first day (of those whose first day is at least a day ago)
        d7         active 7+ days after their first day (of those whose first day is at least a week ago)
        failed_out one active day only, and a generation failed on it (left after an error)
        paying     a plan or a bought pack"""
    sources = [(messages_table.c.user_id, messages_table.c.created_at)] + [
        (t.c.user_id, t.c.created_at) for t in JOB_TABLES.values()]
    days_by_user = {}
    failed_days = {}
    async with AsyncSession(async_engine) as conn:
        for user_col, time_col in sources:
            rows = await conn.execute(select(user_col, func.date(time_col)).where(time_col.is_not(None)).distinct())
            for user_id, day in rows:
                days_by_user.setdefault(user_id, set()).add(day)
        for table in JOB_TABLES.values():
            rows = await conn.execute(select(table.c.user_id, func.date(table.c.created_at)).where(table.c.status == "failed").distinct())
            for user_id, day in rows:
                failed_days.setdefault(user_id, set()).add(day)
        plan_cols = [main_table.c[c] for c in ("starter_sub", "basic_sub", "plus_sub", "premium_sub", "max_sub", "elite_sub")]
        users = (await conn.execute(select(func.count()).select_from(main_table))).scalar() or 0
        paying = (await conn.execute(select(func.count()).where(
            or_(*[c.is_(True) for c in plan_cols], func.coalesce(main_table.c.packs_bought, 0) > 0)))).scalar() or 0

    today = datetime.now(timezone.utc).date()
    d1_base = d1 = d7_base = d7 = returned = failed_out = 0
    for user_id, days in days_by_user.items():
        first = min(days)
        if len(days) > 1:
            returned += 1
        elif first in failed_days.get(user_id, ()):
            failed_out += 1
        if (today - first).days >= 1:
            d1_base += 1
            d1 += (first + timedelta(days = 1)) in days
        if (today - first).days >= 7:
            d7_base += 1
            d7 += any((d - first).days >= 7 for d in days)
    return {
        "users": users, "active": len(days_by_user), "returned": returned,
        "d1": (d1, d1_base), "d7": (d7, d7_base), "failed_out": failed_out,
        "paying": paying,
    }
