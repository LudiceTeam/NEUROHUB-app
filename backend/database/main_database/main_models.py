from sqlalchemy import Table,Column,MetaData,String,Integer,Boolean,Date,DateTime


metadata_obj = MetaData()

main_table = Table(
    "main_app_table",
    metadata_obj,
    Column("provider_id",String,primary_key = True,unique=True),
    Column("user_id",String,primary_key = True,unique=True),
    Column("provider",String),
    Column("email",String),
    Column("name",String),
    Column("profile_pict",String),

    Column("premium_sub",Boolean),
    Column("basic_sub",Boolean),
    Column("starter_sub",Boolean),
    Column("plus_sub",Boolean),
    Column("max_sub",Boolean),
    Column("elite_sub",Boolean),

    Column("date",String),
    Column("last_refil_date",String),
    Column("requests",Integer),
    Column("nano_req",Integer),
    Column("video_credits",Integer),         # monthly video generations
    Column("last_premium_refil",String),     # date premium requests + video credits were last refilled
    # Part of nano_req / video_credits that was bought or earned (packs, invites, streak, trial):
    # it survives the refills, which only reset the plan's own amount.
    Column("bonus_premium",Integer),
    Column("bonus_video",Integer),
    Column("packs_bought",Integer),          # one-off packs paid for (counts as a paying customer)
    Column("trial_video",Boolean),           # the free trial video was given
    Column("referred_by",String),            # user_id of the friend who invited this account
    Column("created_at",DateTime(timezone=True)),   # sign-up time (empty for accounts made before it was kept)
)