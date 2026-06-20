
-- 流水线各阶段大模型配置表
CREATE TABLE IF NOT EXISTS pipeline_stage_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_key text NOT NULL UNIQUE,
  llm_config_id uuid REFERENCES llm_configs(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 为8个阶段插入默认配置行（使用通用模型）
INSERT INTO pipeline_stage_configs (stage_key, llm_config_id)
SELECT stage_key, (SELECT id FROM llm_configs WHERE is_builtin = true LIMIT 1)
FROM (VALUES
  ('requirement'), ('world'), ('character'), ('plot'),
  ('writing'), ('review'), ('memory'), ('evaluation')
) AS s(stage_key)
ON CONFLICT (stage_key) DO NOTHING;
