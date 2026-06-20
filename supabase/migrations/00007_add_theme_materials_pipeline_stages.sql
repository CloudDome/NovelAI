
-- 新增 theme 和 materials 两个阶段到 pipeline_stage_configs
INSERT INTO pipeline_stage_configs (stage_key)
SELECT stage_key FROM (VALUES ('theme'), ('materials')) AS t(stage_key)
WHERE NOT EXISTS (
  SELECT 1 FROM pipeline_stage_configs psc WHERE psc.stage_key = t.stage_key
);
