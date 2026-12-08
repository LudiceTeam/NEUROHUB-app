-- Indexes for the queries every page load makes. Without them Postgres reads the whole table
-- (all users' chats / messages) for each lookup, which gets slower as the service grows.
--
-- Run in Supabase → SQL Editor, ONE statement at a time (CONCURRENTLY can't run inside a transaction).
-- CONCURRENTLY builds the index without blocking writes, so it is safe on the live database.
-- If the editor still says "cannot run inside a transaction block", remove the word CONCURRENTLY:
-- then the table is locked for writes while the index builds (seconds for small tables).
--
-- Every statement is IF NOT EXISTS, so running the file again changes nothing.

-- Chat list of a user, newest first (/get_user_chats, ownership checks everywhere).
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_chats_user_last_message ON chats_table (user_id, last_message_at DESC);

-- Messages of a chat in order (opening a chat, chat titles, model context).
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_messages_chat_created ON messages_table (chat_id, created_at);

-- Everything a user generated, newest first (gallery, usage counters).
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_messages_user_created ON messages_table (user_id, created_at DESC);

-- Folders and video studio of a user.
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_folders_user ON folders_table (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_videos_user ON videos_table (user_id);

-- Check afterwards: the list should show the new ix_* indexes.
-- SELECT tablename, indexname FROM pg_indexes WHERE indexname LIKE 'ix_%' ORDER BY tablename;
