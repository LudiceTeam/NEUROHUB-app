from sqlalchemy import text,select,and_
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.dialects.postgresql import insert
from datetime import datetime,timedelta,timezone
from typing import List,Literal,Dict
from sqlalchemy.orm import sessionmaker
import os
from dotenv import load_dotenv
from backend.database.main_database.main_models import metadata_obj,main_table
import asyncio
import atexit
from sqlalchemy import func
import logging
import uuid
from backend.api.config import database_url,async_engine,SUBSCRIPTIONS,FREE_PLAN,FREE_PRO_REFILL_DAYS,FREE_TRIAL_VIDEO,MAX_REFERRALS
#backend.database.


logger = logging.getLogger(__name__)




# ---- INIT ---- 

async def drop_table():
    async with async_engine.begin() as conn:
        await conn.run_sync(metadata_obj.drop_all)

async def create_table():
    async with async_engine.begin() as conn:
        await conn.run_sync(metadata_obj.create_all)

# For the existing table: create_all doesn't add new columns.
async def migrate_table():
    async with async_engine.begin() as conn:
        await conn.execute(text("ALTER TABLE main_app_table ADD COLUMN IF NOT EXISTS video_credits INTEGER DEFAULT 0"))
        await conn.execute(text("ALTER TABLE main_app_table ADD COLUMN IF NOT EXISTS last_premium_refil VARCHAR DEFAULT ''"))
        await conn.execute(text("ALTER TABLE main_app_table ADD COLUMN IF NOT EXISTS bonus_premium INTEGER DEFAULT 0"))
        await conn.execute(text("ALTER TABLE main_app_table ADD COLUMN IF NOT EXISTS bonus_video INTEGER DEFAULT 0"))
        await conn.execute(text("ALTER TABLE main_app_table ADD COLUMN IF NOT EXISTS packs_bought INTEGER DEFAULT 0"))
        await conn.execute(text("ALTER TABLE main_app_table ADD COLUMN IF NOT EXISTS trial_video BOOLEAN DEFAULT FALSE"))
        await conn.execute(text("ALTER TABLE main_app_table ADD COLUMN IF NOT EXISTS referred_by VARCHAR"))
        await conn.execute(text("ALTER TABLE main_app_table ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ"))
        

async def get_user_id_by_provider(provider_id:str,provider:str) -> str:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(main_table.c.user_id).where(
                main_table.c.provider == provider,
                main_table.c.provider_id == provider_id
            )
            res = await conn.execute(stmt)
            data = res.scalar_one_or_none()
            return data if data is not None else ""
        except Exception:
            logger.exception("MAIN SQL ERROR")
            return "" 

async def get_user_id_by_email(email:str) -> str:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(main_table.c.user_id).where(main_table.c.email == email)
            res = await conn.execute(stmt)
            data = res.scalar_one_or_none()
            return data if data is not None else ""
        except Exception:
            logger.exception("MAIN SQL ERROR")
            return ""
        
async def create_user(user_id:str,name:str,email:str,provider_id:str = None, provider:str = None,avatar_url:str = None ) -> bool | str:
    
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = insert(main_table).values(
                    provider_id = provider_id,
                    provider = provider,
                    email = email,
                    user_id = user_id,
                    name = name,
                    profile_pict = avatar_url,
                    premium_sub = False,
                    basic_sub = False,
                    starter_sub = False,
                    plus_sub = False,
                    max_sub = False,
                    elite_sub = False,
                    date = "",
                    last_refil_date = str(datetime.now().date()),
                    requests = FREE_PLAN["requests"],
                    nano_req = FREE_PLAN["nano_req"],
                    video_credits = FREE_PLAN["video"],
                    last_premium_refil = str(datetime.now().date()),
                    created_at = datetime.now(timezone.utc)
                ).on_conflict_do_nothing(
                    index_elements=[main_table.c.provider_id]
                )
                result = await conn.execute(stmt)
                if result.rowcount == 0:
                    if provider_id is not None:
                        user_id = await get_user_id_by_provider(
                            provider = provider,
                            provider_id=provider_id
                        )
                        return user_id
                    elif provider == "email" and provider_id is None:
                        user_id = await get_user_id_by_email(email)
                        return user_id
                return True
            except Exception as e:
                logger.exception(f"MAIN SQL Error")
                return False
            

# ---- HELPERS ----

def transform_date_to_int(date:str) -> int:
        dt:str = ""
        for tm in str(date).split('-'):
            dt += tm
        return int(dt)

async def get_user_state(user_id: str) -> dict:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(
                main_table.c.email,
                main_table.c.premium_sub,
                main_table.c.starter_sub,
                main_table.c.plus_sub,
                main_table.c.max_sub,
                main_table.c.elite_sub,
                main_table.c.basic_sub,
                main_table.c.date,
                main_table.c.last_refil_date,
                main_table.c.requests,
                main_table.c.nano_req,
                main_table.c.video_credits,
                main_table.c.last_premium_refil,
                main_table.c.bonus_premium,
                main_table.c.bonus_video,
                main_table.c.packs_bought,
                main_table.c.trial_video,
                main_table.c.created_at,
            ).where(main_table.c.user_id == user_id)

            res = await conn.execute(stmt)
            row = res.fetchone()

            if row is None:
                return {}

            return dict(row._mapping)
        except Exception:
            logger.exception("MAIN SQL ERROR")
            return {}

async def get_all_user_state(user_id:str) -> dict | None:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(main_table).where(
                main_table.c.user_id == user_id
            )
            res = await conn.execute(stmt)
            row = res.fetchone()

            if row is None:
                return {}
            
            return dict(row._mapping)
    
        except Exception:
            logger.exception("MAIN SQL ERROR")
            return None


async def get_all_table() -> List | None:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(main_table)
            res = await conn.execute(stmt)
            data = [dict(row) for row in res.mappings().all()]
            return data
        except Exception:
            logger.exception("MAIN SQL ERROR")
            return None

async def count_users() -> int | None:
    async with  AsyncSession(async_engine) as conn:
        try:
            stmt = select(func.count()).select_from(main_table)
            res = await conn.execute(stmt)
            return res.scalar_one()
        except Exception:
            logger.exception("MAIN SQL ERROR")
            return None

        
async def get_user_data_for_jwt(user_id:str) -> dict:
    
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(main_table.c.name,main_table.c.provider).where(main_table.c.user_id == user_id)
            res = await conn.execute(stmt)
            data = res.fetchone()

            if not data:
                return {}
            
            name,provider = data

            return {
                "user_id":user_id,
                "name":name,
                "provider":provider
            }


        except Exception:
            logger.exception("MAIN SQL ERROR")
            return {}


# function to check user sub date end to unsub
def check_date_for_sub(datetime_now_str:str,user_end_data:str) -> bool:
    datetime_now_int = transform_date_to_int(datetime_now_str)


    user_end_data_int = transform_date_to_int(user_end_data)

    if datetime_now_int < user_end_data_int:
        return False
    
    return True

#function to check user last refil day to refil today
def check_date_for_refil(datetime_now_str:str,user_last_refil_data:str) -> bool:
    datetime_now_int =  transform_date_to_int(datetime_now_str)

    user_last_data_int = transform_date_to_int(user_last_refil_data)

    if datetime_now_int <= user_last_data_int:
        return False

    return True




# ---- SUBSCRIBTIONS ----
async def subscribe(user_id:str,sub_type:str) -> bool:
    user = await get_user_state(user_id)

    sub_data = SUBSCRIPTIONS.get(sub_type)

    if not sub_data:
        return False

    if (not user or any([
            user["premium_sub"],
            user["basic_sub"],
            user["starter_sub"],
            user["plus_sub"],
            user["max_sub"],
            user["elite_sub"]
        ])
    ):
        return False

    
    date = datetime.now().date() + timedelta(days = 30)
    
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                values = {
                    "date": str(date),
                    "last_refil_date" : str(datetime.now().date()),
                    **with_bonus(sub_data["nano_req"], sub_data.get("video", 0)),
                    "requests" : sub_data["requests"],
                    "last_premium_refil" : str(datetime.now().date()),
                    sub_data["column"] : True
                }

                stmt = (
                    main_table.update().where(
                        main_table.c.user_id == user_id
                    ).values(
                        **values
                    )
                )
                result = await conn.execute(stmt)
                return result.rowcount > 0
            except Exception as e:
                logger.exception(f"MAIN SQL Error")
                return False



async def unsubscribe(user_id:str,sub_type:str,force:bool = False) -> bool:
    """force=True ends the plan right away (e.g. Stripe canceled it) instead of only after its end date."""
    user = await get_user_state(user_id)

    sub_data = SUBSCRIPTIONS.get(sub_type)

    if not sub_data:
        return False
    
    sub_column = sub_data["column"]

    if not user or not user[sub_column]:
        return False

    datetime_now = datetime.now().date()

    datetime_now_str = str(datetime_now)

    date_check_result:bool = check_date_for_sub(datetime_now_str,user["date"])


    if not date_check_result and not force:
        return False


    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                values = {
                    "date": "",
                    "last_refil_date" : str(datetime.now().date()),
                    **with_bonus(FREE_PLAN["nano_req"], FREE_PLAN["video"]),
                    "requests" : FREE_PLAN["requests"],
                    "last_premium_refil" : str(datetime.now().date()),
                    sub_data["column"] : False
                }

                stmt = (
                    main_table.update().where(
                        main_table.c.user_id == user_id
                    ).values(
                        **values
                    )
                )
                result = await conn.execute(stmt)
                return result.rowcount > 0
            except Exception as e:
                logger.exception(f"MAIN SQL Error")
                return False


async def renew_sub(user_id:str, until = None):
    """Moves the plan's end date: to `until` (a date) or 30 days from today."""
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = main_table.update().where(main_table.c.user_id == user_id).values(
                    date = str(until or datetime.now().date() + timedelta(days = 30))
                )   
                await conn.execute(stmt)
            except Exception as e:
                logger.exception(f"MAIN SQL Error")
                return




# ---- REQUESTS ----


def with_bonus(premium:int, video:int) -> dict:
    """UPDATE values that reset the balance to a plan's amount and keep what's left of the bonus.
    Bonus is spent last, so whatever is left of it is at most the current balance."""
    bonus_premium = func.least(func.coalesce(main_table.c.bonus_premium, 0), func.greatest(main_table.c.nano_req, 0))
    bonus_video = func.least(func.coalesce(main_table.c.bonus_video, 0), func.greatest(main_table.c.video_credits, 0))
    return {
        "bonus_premium": bonus_premium, "nano_req": premium + bonus_premium,
        "bonus_video": bonus_video, "video_credits": video + bonus_video,
    }


async def refil_all_requests(user_id:str) -> bool:
    """Every day: regular requests back to the plan's daily amount.
    Every 30 days (every FREE_PRO_REFILL_DAYS on the free plan): premium requests and video credits
    back to the plan's amount, plus the bonus that's left. A free account also gets its trial video once."""
    user = await get_user_state(user_id)

    if not user:
        return False

    plan = FREE_PLAN
    for sub_data in SUBSCRIPTIONS.values():
        if user.get(sub_data["column"]):
            plan = sub_data
            break
    free = plan is FREE_PLAN

    today = datetime.now().date()
    values = {}

    if check_date_for_refil(str(today), user["last_refil_date"]):
        values["requests"] = plan["requests"]
        values["last_refil_date"] = str(today)

    last_premium = user.get("last_premium_refil") or ""
    try:
        period = FREE_PRO_REFILL_DAYS if free else 30
        premium_due = not last_premium or (today - datetime.strptime(last_premium, "%Y-%m-%d").date()).days >= period
    except ValueError:
        premium_due = True
    if premium_due:
        values.update(with_bonus(plan["nano_req"], plan.get("video", 0)))
        values["last_premium_refil"] = str(today)

    if not values and (not free or user.get("trial_video")):
        return False

    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                result = 0
                if values:
                    stmt = main_table.update().where(main_table.c.user_id == user_id).values(**values)
                    result = (await conn.execute(stmt)).rowcount
                if free and not user.get("trial_video") and FREE_TRIAL_VIDEO:
                    # Runs after the refill above so the trial isn't cut off by it.
                    await conn.execute(main_table.update().where(
                        main_table.c.user_id == user_id,
                        main_table.c.trial_video.is_not(True),
                    ).values(trial_video = True, **bonus_values(0, FREE_TRIAL_VIDEO)))
                return result > 0
            except Exception:
                logger.exception("MAIN SQL Error")
                return False


def bonus_values(premium:int, video:int) -> dict:
    """UPDATE values that add bought or earned requests on top of the balance."""
    values = {}
    if premium:
        values.update(
            bonus_premium = func.least(func.coalesce(main_table.c.bonus_premium, 0), func.greatest(main_table.c.nano_req, 0)) + premium,
            nano_req = func.greatest(main_table.c.nano_req, 0) + premium,
        )
    if video:
        values.update(
            bonus_video = func.least(func.coalesce(main_table.c.bonus_video, 0), func.greatest(main_table.c.video_credits, 0)) + video,
            video_credits = func.greatest(main_table.c.video_credits, 0) + video,
        )
    return values


async def add_bonus(user_id:str, premium:int = 0, video:int = 0, bought:bool = False) -> bool:
    """Adds Pro requests / video credits that are kept until spent (packs, invites, streak rewards)."""
    values = bonus_values(premium, video)
    if bought:
        values["packs_bought"] = func.coalesce(main_table.c.packs_bought, 0) + 1
    if not values:
        return False
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                res = await conn.execute(main_table.update().where(main_table.c.user_id == user_id).values(**values))
                return res.rowcount > 0
            except Exception:
                logger.exception("MAIN SQL Error")
                return False


def referral_code(user_id:str) -> str:
    """The code in a user's invite link: the start of their id (enough to find them, reveals nothing)."""
    return user_id.replace("-", "")[:10]


async def set_referrer(user_id:str, code:str) -> str | None:
    """Links a new account to the friend whose invite code it signed up with and returns the friend's
    user_id; None if it can't count (bad or own code, already invited, friend reached MAX_REFERRALS)."""
    code = (code or "").lower()
    if len(code) != 10 or not all(c in "0123456789abcdef" for c in code):
        return None
    # The id is a uuid with dashes: the first 8 characters, a dash, then 2 more.
    prefix = f"{code[:8]}-{code[8:]}"
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                found = (await conn.execute(select(main_table.c.user_id).where(main_table.c.user_id.like(f"{prefix}%")).limit(2))).scalars().all()
                if len(found) != 1 or found[0] == user_id:
                    return None
                referrer_id = found[0]
                invited = (await conn.execute(select(func.count()).where(main_table.c.referred_by == referrer_id))).scalar()
                if invited >= MAX_REFERRALS:
                    return None
                res = await conn.execute(main_table.update().where(
                    main_table.c.user_id == user_id, main_table.c.referred_by.is_(None)
                ).values(referred_by = referrer_id))
                return referrer_id if res.rowcount > 0 else None
            except Exception:
                logger.exception("MAIN SQL Error")
                return None


async def count_referrals(user_id:str) -> int:
    async with AsyncSession(async_engine) as conn:
        try:
            return (await conn.execute(select(func.count()).where(main_table.c.referred_by == user_id))).scalar() or 0
        except Exception:
            logger.exception("MAIN SQL Error")
            return 0


async def minus_requests(user_id:str, amount:int):
    """Spends `amount` daily credits (a model's credit cost)."""
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = main_table.update().where(main_table.c.user_id == user_id).values(
                    requests = main_table.c.requests - amount
                )
                await conn.execute(stmt)
            except Exception:
                logger.exception("MAIN SQL Error")


async def minus_one_req(user_id:str):
    user = await get_user_state(user_id)

    if not user:
        return

    
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = main_table.update().where(main_table.c.user_id == user_id).values(
                    requests = main_table.c.requests -1
                )
                await conn.execute(stmt)
            except Exception as e:
                logger.exception(f"MAIN SQL Error")
                return


async def take_premium_requests(user_id: str, amount: int) -> bool:
    """Takes `amount` premium requests in one step; False when the user doesn't have enough."""
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                res = await conn.execute(main_table.update().where(
                    main_table.c.user_id == user_id,
                    main_table.c.nano_req >= amount
                ).values(nano_req = main_table.c.nano_req - amount))
                return res.rowcount > 0
            except Exception:
                logger.exception("MAIN SQL Error")
                return False


async def refund_premium_requests(user_id: str, amount: int):
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                await conn.execute(main_table.update().where(main_table.c.user_id == user_id).values(
                    nano_req = main_table.c.nano_req + amount
                ))
            except Exception:
                logger.exception("MAIN SQL Error")


async def minus_one_req_nano(user_id: str):

    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = main_table.update().where(main_table.c.user_id == user_id).values(
                    nano_req = main_table.c.nano_req - 1
                )
                await conn.execute(stmt)
            except Exception as e:
                logger.exception(f"MAIN SQL Error")
                return


    


async def minus_one_video(user_id: str):
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = main_table.update().where(main_table.c.user_id == user_id).values(
                    video_credits = main_table.c.video_credits - 1
                )
                await conn.execute(stmt)
            except Exception:
                logger.exception("MAIN SQL Error")


async def take_video_credits(user_id: str, amount: int) -> bool:
    """Takes `amount` video credits in one step; False when the user doesn't have enough."""
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = main_table.update().where(
                    main_table.c.user_id == user_id,
                    main_table.c.video_credits >= amount
                ).values(
                    video_credits = main_table.c.video_credits - amount
                )
                res = await conn.execute(stmt)
                return res.rowcount > 0
            except Exception:
                logger.exception("MAIN SQL Error")
                return False


async def refund_video_credits(user_id: str, amount: int):
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = main_table.update().where(main_table.c.user_id == user_id).values(
                    video_credits = main_table.c.video_credits + amount
                )
                await conn.execute(stmt)
            except Exception:
                logger.exception("MAIN SQL Error")


async def plus_one_video(user_id: str):
    """Refund: gives back the video credit of a failed generation."""
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = main_table.update().where(main_table.c.user_id == user_id).values(
                    video_credits = main_table.c.video_credits + 1
                )
                await conn.execute(stmt)
            except Exception:
                logger.exception("MAIN SQL Error")


async def profile(user_id:str) -> dict:
    
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(main_table.c.profile_pict,
                          main_table.c.name,
                          main_table.c.premium_sub,
                          main_table.c.basic_sub,
                          main_table.c.starter_sub,
                          main_table.c.plus_sub,
                          main_table.c.max_sub,
                          main_table.c.elite_sub,
                          main_table.c.date,
                          main_table.c.requests,
                          main_table.c.nano_req,
                          main_table.c.email,
                          main_table.c.video_credits,
                          main_table.c.bonus_premium,
                          main_table.c.bonus_video,
                          main_table.c.packs_bought).where(main_table.c.user_id == user_id)

            res = await conn.execute(stmt)

            data = res.fetchone()

            if data is None:
                return {}

            avatar,name,premium_sub,basic_sub,starter_sub,plus_sub,max_sub,elite_sub,date,requests,nano_req,email,video_credits,bonus_premium,bonus_video,packs_bought = data


            return {
                "Name":name,
                "Profile Picture":avatar,
                "Email":email,
                "Premium":premium_sub,
                "Starter": starter_sub,
                "Plus" : plus_sub,
                "Max" : max_sub,
                "Elite" : elite_sub,
                "Basic":basic_sub,
                "Date End": date,
                "Requests":requests,
                "Nano Requests":nano_req,
                "Video Credits":video_credits or 0,
                # What's left of the bought/earned part (kept through refills).
                "Bonus Requests":min(bonus_premium or 0, max(nano_req or 0, 0)),
                "Bonus Video":min(bonus_video or 0, max(video_credits or 0, 0)),
                "Packs Bought":packs_bought or 0,
            }

        except Exception:
            logger.exception("MAIN SQL ERROR")
            return {}

async def get_user_avatar_and_name(user_id:str) -> dict:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(main_table.c.name,main_table.c.profile_pict).where(main_table.c.user_id == user_id)
            res = await conn.execute(stmt)
            data = res.fetchone()
            if not data:
                return {}
            
            name,avatar = data
            return {
                "name":name,
                "avatar":avatar
            }
        except Exception:
            logger.exception("MAIN SQL ERROR")
            return {}

async def get_user_email_by_user_id(user_id:str) -> str:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(main_table.c.email).where(main_table.c.user_id == user_id)
            res = await conn.execute(stmt)
            data = res.scalar_one_or_none()
            return data if data is not None else ""
        except Exception:
            logger.exception("MAIN SQL ERROR")
            return ""


async def update_user_avatar(user_id:str,avatar_url:str):
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = main_table.update().where(
                    main_table.c.user_id == user_id
                ).values(
                    profile_pict = avatar_url
                )
                
                await conn.execute(stmt)

            except Exception:
                logger.exception("MAIN SQL ERROR")
                return

async def get_user_profile_pict_url(user_id:str) -> str:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(main_table.c.profile_pict).where(
                main_table.c.user_id == user_id
            )
            res = await conn.execute(stmt)
            data = res.scalar_one_or_none()
            
            return data if data is not None else ""
        except Exception:
            logger.exception("MAIN SQL ERROR")
            return ""

async def change_name(user_id:str,new_name:str):
    async with AsyncSession(async_engine) as conn:
        async with conn.begin():
            try:
                stmt = main_table.update().where(
                    main_table.c.user_id == user_id
                ).values(
                    name = new_name
                )
                await conn.execute(stmt)
            except Exception:
                logger.exception("MAIN SQL ERROR")
                return


async def get_user_plan(user_id:str) -> Dict | None:
    async with AsyncSession(async_engine) as conn:
        try:
            stmt = select(
                main_table.c.premium_sub,
                main_table.c.starter_sub,
                main_table.c.plus_sub,
                main_table.c.max_sub,
                main_table.c.elite_sub,
                main_table.c.basic_sub,
            ).where(
                main_table.c.user_id == user_id
            )
            res = await conn.execute(stmt)
            row = res.fetchone()
            if row is None:
                return {}
            
            return dict(row._mapping)
            
        except Exception:
            logger.exception("MAIN SQL ERORR")
            return None

async def get_user_sub_end(user_id:str) -> str | None:
    async with AsyncSession(async_engine) as conn:
        async with conn.begin(0):
            try:
                stmt = select(main_table.c.date).where(
                    main_table.c.user_id == user_id
                )
                res = await conn.execute(stmt)
                return res.scalar_one_or_none()
            except Exception:
                logger.exception("MAIN SQL ERROR")
                return None