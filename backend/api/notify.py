"""Bringing users back: a reminder email when someone hasn't opened Veora for a while.
Uses the same Resend account as the login codes (EMAIL_API_KEY, EMAIL_FROM). Every email has an
unsubscribe link; the setting is also in the account dialog.
"""
import asyncio
import hashlib
import hmac
import logging
import os
from datetime import datetime, timedelta, timezone

import aiohttp
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.config import async_engine
from backend.database.devices_db.devices_models import devices_table
from backend.database.main_database.main_models import main_table
from backend.database.notify_db.notify_core import get_notify_settings, mark_sent

logger = logging.getLogger(__name__)

SITE_URL = os.getenv("SITE_URL", "https://web.nexi.center")
API_PUBLIC_URL = os.getenv("API_PUBLIC_URL", "https://api.nexi.center")

# Days without opening Veora -> reminder (each sent once per absence).
REMINDER_DAYS = (2, 5, 14)


# ---- email ----

async def send_email(email:str, subject:str, html:str) -> bool:
    if not os.getenv("EMAIL_API_KEY"):
        return False
    payload = {"from": os.getenv("EMAIL_FROM"), "to": [email], "subject": subject, "html": html}
    headers = {"Authorization": f"Bearer {os.getenv('EMAIL_API_KEY')}", "Content-Type": "application/json"}
    try:
        async with aiohttp.ClientSession(timeout = aiohttp.ClientTimeout(total = 20)) as session:
            async with session.post("https://api.resend.com/emails", json = payload, headers = headers) as resp:
                if resp.status >= 400:
                    logger.warning("EMAIL ERROR %s: %s", resp.status, await resp.text())
                    return False
                return True
    except Exception:
        logger.exception("EMAIL ERROR")
        return False


# ---- email unsubscribe ----

def unsubscribe_token(user_id:str) -> str:
    key = (os.getenv("SECRET_KEY") or "veora").encode()
    return hmac.new(key, f"unsub:{user_id}".encode(), hashlib.sha256).hexdigest()[:32]


def unsubscribe_url(user_id:str) -> str:
    return f"{API_PUBLIC_URL}/notify/unsubscribe?u={user_id}&t={unsubscribe_token(user_id)}"


# ---- reminders ----

def reminder_text(days:int, user:dict) -> tuple:
    """(title, body) for someone who hasn't opened Veora for `days` days."""
    free = not any(user.get(c) for c in ("starter_sub", "basic_sub", "plus_sub", "premium_sub", "max_sub", "elite_sub"))
    trial_video_left = free and (user.get("video_credits") or 0) > 0
    if days == 2:
        if free:
            return ("Бесплатная картинка ждёт 🎨", "Каждый день у тебя есть Pro-запрос: картинка, песня или ответ топ-модели. Сегодняшний ещё не потрачен.")
        return ("Твои Pro-запросы ждут", f"Осталось {user.get('nano_req') or 0} Pro-запросов: картинки, видео, топ-модели.")
    if days == 5 and trial_video_left:
        return ("Твоё бесплатное видео 🎬", "Опиши сцену — и нейросеть снимет короткое видео. Одно видео у тебя бесплатно.")
    if days == 5:
        return ("Что нового в Veora", "Новые модели и шаблоны: оживи фото, сделай песню другу или вставь себя в видео.")
    return ("Мы скучаем 💜", "Все нейросети в одном месте: ChatGPT, Claude, Gemini, картинки, видео и музыка. Заходи — бесплатные запросы уже обновились.")


def reminder_email(user_id:str, title:str, body:str) -> str:
    return f"""
    <div style="font-family:Arial,sans-serif;background:#f7f7f4;padding:32px;color:#1b1c1a">
      <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;padding:28px;border:1px solid #e7e5df">
        <p style="color:#5b4fc4;font-weight:bold;letter-spacing:1px;margin:0 0 16px">VEORA</p>
        <h2 style="margin:0 0 12px">{title}</h2>
        <p style="color:#4b4b47;font-size:16px;line-height:1.6">{body}</p>
        <p style="margin:24px 0"><a href="{SITE_URL}" style="background:#5b4fc4;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Открыть Veora</a></p>
        <p style="color:#9a9a94;font-size:12px">Не хотите получать такие письма? <a href="{unsubscribe_url(user_id)}" style="color:#9a9a94">Отписаться</a></p>
      </div>
    </div>"""


async def reminder_tick():
    now = datetime.now(timezone.utc)
    async with AsyncSession(async_engine) as conn:
        rows = (await conn.execute(
            select(devices_table.c.user_id, func.max(devices_table.c.last_online))
            .where(devices_table.c.last_online < now - timedelta(days = min(REMINDER_DAYS)))
            .group_by(devices_table.c.user_id)
        )).all()
    for user_id, last_online in rows:
        away = (now - last_online).days
        days = max((d for d in REMINDER_DAYS if away >= d), default = None)
        # A reminder for this absence only (the key changes once the user comes back), and only
        # the one that fits now: someone away for 20 days gets the 14-day one, not all three.
        # Accounts gone for over two months are left alone.
        if days is None or away > 60:
            continue
        if not await mark_sent(user_id, f"away{days}-{last_online.date()}"):
            continue
        async with AsyncSession(async_engine) as conn:
            user = (await conn.execute(select(main_table).where(main_table.c.user_id == user_id))).mappings().first()
        if not user:
            continue
        title, body = reminder_text(days, dict(user))
        settings = await get_notify_settings(user_id)
        if user.get("email") and not settings.get("emails_off"):
            await send_email(user["email"], title, reminder_email(user_id, title, body))


async def reminder_loop():
    while True:
        try:
            await reminder_tick()
        except Exception:
            logger.exception("REMINDER LOOP ERROR")
        await asyncio.sleep(60 * 60)
