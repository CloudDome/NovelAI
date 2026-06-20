
-- Agent 协作会话表（每次用户发起协作请求对应一条记录）
CREATE TABLE agent_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_requirement text NOT NULL,
  writing_plan jsonb,         -- 写作计划 JSON
  quality_score integer,      -- 质检评分 0-100
  quality_feedback jsonb,     -- 质检反馈 JSON
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','planning','running','reviewing','done','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Agent 任务表（每条对应一个 Agent 子任务）
CREATE TABLE agent_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  agent_type text NOT NULL CHECK (agent_type IN ('outline','character','chapter','polish','review')),
  task_name text NOT NULL,
  task_description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','done','failed')),
  result text,                -- Agent 输出结果
  sort_order integer NOT NULL DEFAULT 0,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER agent_sessions_updated_at BEFORE UPDATE ON agent_sessions FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- RLS
ALTER TABLE agent_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "agent_sessions_all" ON agent_sessions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "agent_tasks_all" ON agent_tasks FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
