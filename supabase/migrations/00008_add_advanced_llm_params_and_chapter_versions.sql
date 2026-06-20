
-- 1. llm_configs 增加高级参数字段
ALTER TABLE llm_configs
  ADD COLUMN IF NOT EXISTS temperature float DEFAULT 0.7,
  ADD COLUMN IF NOT EXISTS top_p float DEFAULT 0.9,
  ADD COLUMN IF NOT EXISTS max_tokens integer DEFAULT 4096;

-- 2. 章节版本历史表
CREATE TABLE IF NOT EXISTS chapter_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chapter_id uuid NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  content text NOT NULL DEFAULT '',
  word_count integer NOT NULL DEFAULT 0,
  version_number integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chapter_versions_chapter_id_idx ON chapter_versions(chapter_id);
CREATE INDEX IF NOT EXISTS chapter_versions_project_id_idx ON chapter_versions(project_id);
