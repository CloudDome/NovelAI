
-- 为核心业务表启用 Supabase Realtime 发布
-- Presence 频道不依赖此配置（基于 WebSocket），但 postgres_changes 订阅需要
alter publication supabase_realtime add table projects;
alter publication supabase_realtime add table chapters;
alter publication supabase_realtime add table characters;
alter publication supabase_realtime add table world_settings;
alter publication supabase_realtime add table plot_nodes;
alter publication supabase_realtime add table ai_conversations;
