from sqlalchemy import Table,Column,MetaData,String,DateTime,ARRAY,Index


metadata_obj = MetaData()

messages_table = Table(
    "messages_table",
    metadata_obj,
    Column("user_id",String),
    Column("chat_id",String),
    Column("message_id",String,primary_key=True),
    Column("message_text",String),
    Column("response",String),
    Column("image_message",ARRAY(String)),
    Column("image_response",String),
    Column("created_at",DateTime(timezone=True)),
    Column("model_name",String)
)

# Same indexes as scripts/add_indexes.sql (create_all makes them on a new database).
Index("ix_messages_chat_created", messages_table.c.chat_id, messages_table.c.created_at)
Index("ix_messages_user_created", messages_table.c.user_id, messages_table.c.created_at.desc())
