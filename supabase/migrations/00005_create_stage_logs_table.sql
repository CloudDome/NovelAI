
-- 流水线阶段执行日志表
CREATE TABLE IF NOT EXISTS stage_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id  UUID NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
  stage_key   TEXT NOT NULL,
  request_summary   TEXT DEFAULT '',
  response_summary  TEXT DEFAULT '',
  tokens_input      INTEGER DEFAULT 0,
  tokens_output     INTEGER DEFAULT 0,
  tokens_total      INTEGER DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS stage_logs_session_idx ON stage_logs(session_id);
CREATE INDEX IF NOT EXISTS stage_logs_stage_key_idx ON stage_logs(session_id, stage_key);

ALTER TABLE stage_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "allow all stage_logs" ON stage_logs FOR ALL USING (true) WITH CHECK (true);
