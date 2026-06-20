
-- 删除旧的8阶段配置，重建3阶段
DELETE FROM pipeline_stage_configs;

-- 重建3个阶段配置（使用默认builtin llm_config）
INSERT INTO pipeline_stage_configs (stage_key, llm_config_id)
SELECT stage_key, (SELECT id FROM llm_configs WHERE is_default = true LIMIT 1)
FROM (VALUES ('outline'), ('writing'), ('review')) AS t(stage_key)
ON CONFLICT (stage_key) DO UPDATE
  SET llm_config_id = EXCLUDED.llm_config_id;

-- 删除本次不用的旧stage_logs（阶段key已变化）
DELETE FROM stage_logs;
