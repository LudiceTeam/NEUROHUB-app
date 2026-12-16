"""Model battles in Redis: each battle for a day (so the user can vote and carry the winner into a chat)
and the all-time votes behind the public leaderboard."""
import json
import redis.asyncio as redis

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
