from sqlalchemy import Table,Column,String,MetaData,DateTime,Boolean,Index


metadata_obj = MetaData()


chats_table = Table(
    "chats_table",
    metadata_obj,
    Column("user_id",String),
    Column("chat_id",String,primary_key=True),
    Column("created_at",DateTime(timezone=True)),
    Column("pinned",Boolean),
    Column("folder_id",String),
    Column("name",String),
    Column("last_message_at",DateTime(timezone=True))
)

# Same indexes as scripts/add_indexes.sql (create_all makes them on a new database).
Index("ix_chats_user_last_message", chats_table.c.user_id, chats_table.c.last_message_at.desc())
