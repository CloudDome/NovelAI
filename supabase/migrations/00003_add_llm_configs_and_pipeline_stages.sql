
-- 大模型配置表
CREATE TABLE llm_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  provider text NOT NULL DEFAULT 'builtin',
  model_name text NOT NULL DEFAULT 'general',
  api_key text,
  is_default boolean NOT NULL DEFAULT false,
  is_builtin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 插入默认"通用模型"
INSERT INTO llm_configs (name, provider, model_name, api_key, is_default, is_builtin)
VALUES ('通用模型', 'builtin', 'general', null, true, true);

ALTER TABLE llm_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "llm_configs_all" ON llm_configs FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- agent_sessions 扩展：当前阶段 + 各阶段结果
ALTER TABLE agent_sessions
  ADD COLUMN IF NOT EXISTS current_stage integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS stage_results jsonb NOT NULL DEFAULT '{}';
