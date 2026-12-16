"""Answer comparisons in Redis: each one for a day (so the user can still pick the best answer),
how often a user gets one, and the all-time votes behind the model leaderboard."""
import json
import logging
import random
from datetime import date

import redis.asyncio as redis

logger = logging.getLogger(__name__)

r = redis.Redis(host="localhost", port=6379, decode_responses=True)

BATTLE_TTL = 24 * 3600
GAMES_KEY = "battle:games"   # model -> battles it took part in with a vote
WINS_KEY = "battle:wins"     # model -> battles it won
VOTES_KEY = "battle:votes"   # all votes


async def save_battle(battle_id:str, data:dict) -> None:
    await r.set(f"battle:{battle_id}", json.dumps(data, ensure_ascii = False), ex = BATTLE_TTL)


async def load_battle(battle_id:str) -> dict | None:
    raw = await r.get(f"battle:{battle_id}")
    return json.loads(raw) if raw else None


async def claim_vote(battle_id:str) -> bool:
    """True only for the first vote of a battle (also when two votes race)."""
    return bool(await r.set(f"battle:voted:{battle_id}", "1", nx = True, ex = BATTLE_TTL))


async def record_vote(models:list, winner:str) -> None:
    pipe = r.pipeline()
    for model in models:
        pipe.hincrby(GAMES_KEY, model, 1)
    pipe.hincrby(WINS_KEY, winner, 1)
    pipe.incr(VOTES_KEY)
    await pipe.execute()


async def leaderboard() -> tuple[list, int]:
    """[{model, wins, games}] and the number of votes."""
    games = await r.hgetall(GAMES_KEY)
    wins = await r.hgetall(WINS_KEY)
    votes = int(await r.get(VOTES_KEY) or 0)
    rows = [{"model": m, "games": int(g), "wins": int(wins.get(m, 0))} for m, g in games.items()]
    return rows, votes


async def compare_due(user_id:str, chance:float, cooldown_minutes:int, daily:int) -> bool:
    """Whether this message gets three answers: by chance, at most once per cooldown and `daily` times a day.
    Any Redis trouble means no comparison (the chat answers as usual)."""
    if random.random() >= chance:
        return False
    try:
        day_key = f"compare:day:{user_id}:{date.today().isoformat()}"
        if int(await r.get(day_key) or 0) >= daily:
            return False
        if not await r.set(f"compare:cool:{user_id}", "1", nx = True, ex = cooldown_minutes * 60):
            return False
        await r.incr(day_key)
        await r.expire(day_key, 26 * 3600)
        return True
    except Exception:
        logger.warning("COMPARE: redis unavailable", exc_info = True)
        return False
