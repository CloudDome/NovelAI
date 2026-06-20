
-- 小说项目表
CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text DEFAULT '',
  genre text DEFAULT '',
  word_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 章节表
CREATE TABLE chapters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  word_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 角色表
CREATE TABLE characters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  gender text DEFAULT '',
  age text DEFAULT '',
  personality text DEFAULT '',
  appearance text DEFAULT '',
  background text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 世界观设定表
CREATE TABLE world_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT '地理设定',
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 情节规划表
CREATE TABLE plot_nodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  involved_characters text[] NOT NULL DEFAULT '{}',
  timeline_position text DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- AI对话历史表
CREATE TABLE ai_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 自动更新updated_at函数
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER projects_updated_at BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER chapters_updated_at BEFORE UPDATE ON chapters FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER characters_updated_at BEFORE UPDATE ON characters FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER world_settings_updated_at BEFORE UPDATE ON world_settings FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER plot_nodes_updated_at BEFORE UPDATE ON plot_nodes FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- 自动更新项目字数（章节保存时触发）
CREATE OR REPLACE FUNCTION update_project_word_count()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  UPDATE projects
    SET word_count = (
      SELECT COALESCE(SUM(word_count), 0) FROM chapters WHERE project_id = COALESCE(NEW.project_id, OLD.project_id)
    )
  WHERE id = COALESCE(NEW.project_id, OLD.project_id);
  RETURN NEW;
END;
$$;

CREATE TRIGGER chapters_word_count AFTER INSERT OR UPDATE OR DELETE ON chapters FOR EACH ROW EXECUTE FUNCTION update_project_word_count();

-- RLS
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE world_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE plot_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_conversations ENABLE ROW LEVEL SECURITY;

-- 所有人可读写（无需登录的工具应用）
CREATE POLICY "projects_all" ON projects FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "chapters_all" ON chapters FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "characters_all" ON characters FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "world_settings_all" ON world_settings FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "plot_nodes_all" ON plot_nodes FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "ai_conversations_all" ON ai_conversations FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 示例项目数据
INSERT INTO projects (id, title, description, genre) VALUES
  ('a1b2c3d4-0000-0000-0000-000000000001', '星际流浪者', '一个关于星际探险者在宇宙边缘寻找人类文明踪迹的科幻故事', '科幻'),
  ('a1b2c3d4-0000-0000-0000-000000000002', '江湖梦', '武侠世界中一个普通少年成长为一代宗师的热血传奇', '武侠');

INSERT INTO characters (project_id, name, gender, age, personality, appearance, background) VALUES
  ('a1b2c3d4-0000-0000-0000-000000000001', '林浩', '男', '28', '冷静、睿智、有担当', '身材高挑，短发，眼神深邃', '前联合星际特工，因一次任务失败流亡星际边缘'),
  ('a1b2c3d4-0000-0000-0000-000000000001', '艾拉', '女', '24', '活泼、好奇、善良', '金色头发，蓝色眼睛，总是笑着', '星际机械师，技术天才，对未知充满渴望');

INSERT INTO chapters (project_id, title, content, sort_order, word_count) VALUES
  ('a1b2c3d4-0000-0000-0000-000000000001', '第一章 星际漂流', '宇宙的深处，繁星点点。林浩独自驾驶着那艘破旧的星际飞船，穿越无尽的黑暗。飞船的导航系统发出低沉的蜂鸣声，提示他已经偏离了预定航线三千光年。

"该死，"他低声说道，手指在控制台上飞速划过，"又是这片星云干扰了信号。"

舷窗外，一片绚丽的星云在虚空中舒展，紫色和金色交织成令人窒息的绝美画卷。但林浩知道，美丽的背后往往是危险。星云中隐藏着未知的引力波动，足以将一艘飞船撕碎成宇宙尘埃。', 0, 248),
  ('a1b2c3d4-0000-0000-0000-000000000001', '第二章 陌生的相遇', '飞船的警报声突然响彻整个舱室。林浩猛地站起身，快速扫视着各仪表盘。不远处，一艘小型救生舱正在快速坠落。

"生命体征探测到！"飞船AI的声音清晰地传来。

林浩没有犹豫，立刻启动拦截程序。几分钟后，救生舱被牵引进了他的飞船。当舱门缓缓开启，一个金色头发的年轻女孩跌倒在甲板上，抬起头，用那双蓝色眼睛茫然地看着他。', 1, 187);

INSERT INTO world_settings (project_id, category, title, content, sort_order) VALUES
  ('a1b2c3d4-0000-0000-0000-000000000001', '地理设定', '人类联邦核心区', '以太阳系为中心，半径500光年内的区域，包含23个已殖民星系，是人类文明的政治经济中心。', 0),
  ('a1b2c3d4-0000-0000-0000-000000000001', '社会制度', '星际联合政府', '由各星系代表组成的联合议会制政府，负责协调星际间的贸易、安全和外交事务。', 1),
  ('a1b2c3d4-0000-0000-0000-000000000001', '科技水平', '曲速引擎', '第四代曲速引擎允许飞船以最高光速的1000倍航行，是星际旅行的核心技术。', 2);

INSERT INTO plot_nodes (project_id, title, description, involved_characters, timeline_position, sort_order) VALUES
  ('a1b2c3d4-0000-0000-0000-000000000001', '流亡的开始', '林浩因联邦政府的追杀，不得不逃离核心区域，开始了星际流亡生涯', ARRAY['林浩'], '第0年', 0),
  ('a1b2c3d4-0000-0000-0000-000000000001', '偶遇艾拉', '在边缘星云，林浩救下了遭遇事故的艾拉，两人开始了并肩同行的旅程', ARRAY['林浩', '艾拉'], '第1年', 1),
  ('a1b2c3d4-0000-0000-0000-000000000001', '古老信号', '飞船接收到一段来自更深处宇宙的神秘信号，引发了二人的好奇心', ARRAY['林浩', '艾拉'], '第1年', 2);
