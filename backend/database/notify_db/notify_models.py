from sqlalchemy import Column,Table,MetaData,String,Boolean,DateTime


metadata_obj = MetaData()

# Whether a user wants reminder emails.
notify_settings_table = Table(
    "notify_settings_table",
    metadata_obj,
    Column("user_id",String,primary_key=True,unique=True),
    Column("emails_off",Boolean),       # unsubscribed from reminder emails
)

# Reminders already sent (kind = "day2", "day5", ...), so each goes out once.
notify_log_table = Table(
    "notify_log_table",
    metadata_obj,
    Column("user_id",String,primary_key=True),
    Column("kind",String,primary_key=True),
    Column("sent_at",DateTime(timezone=True))
)
