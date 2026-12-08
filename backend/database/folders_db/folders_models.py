from sqlalchemy import MetaData,Table,Column,String,ARRAY,Index


metadata_obj = MetaData()

folders_table = Table(
    "folders_table",
    metadata_obj,
    Column("folder_id",String,primary_key=True,unique=True),
    Column("user_id",String),
    Column("folder_name",String),
    Column("tags",ARRAY(String))
)

# Same indexes as scripts/add_indexes.sql (create_all makes them on a new database).
Index("ix_folders_user", folders_table.c.user_id)
