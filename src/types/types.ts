// 项目
export interface Project {
  id: string;
  title: string;
  description: string;
  genre: string;
  word_count: number;
  created_at: string;
  updated_at: string;
}

// 章节
export interface Chapter {
  id: string;
  project_id: string;
  title: string;
  content: string;
  sort_order: number;
  word_count: number;
  created_at: string;
  updated_at: string;
}

// 角色
export interface Character {
  id: string;
  project_id: string;
  name: string;
  gender: string;
  age: string;
  personality: string;
  appearance: string;
  background: string;
  created_at: string;
  updated_at: string;
}

// 世界观设定
export interface WorldSetting {
  id: string;
  project_id: string;
  category: string;
  title: string;
  content: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

// 情节节点
export interface PlotNode {
  id: string;
  project_id: string;
  title: string;
  description: string;
  involved_characters: string[];
  timeline_position: string;
  sort_order: number;
  status?: string;
  created_at: string;
  updated_at: string;
}

// AI对话消息
export interface AiMessage {
  id: string;
  project_id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

// 工作台活跃面板
export type WorkspacePanel = 'ai' | 'chapters' | 'characters' | 'world' | 'plot' | 'agent' | 'llm' | 'stats';

export const WORLD_CATEGORIES = ['地理设定', '历史背景', '社会制度', '魔法体系', '科技水平', '文化习俗', '其他'];

// ========== Agent 协作 ==========
export type AgentSessionStatus = 'pending' | 'planning' | 'running' | 'reviewing' | 'done' | 'failed';
export type AgentTaskStatus = 'pending' | 'running' | 'done' | 'failed';
export type AgentType = 'outline' | 'character' | 'chapter' | 'polish' | 'review';

export interface WritingPlan {
  outline: string;
  chapters: string[];
  character_suggestions: string[];
}

export interface QualityFeedback {
  score: number;
  strengths: string[];
  improvements: string[];
}

export interface AgentSession {
  id: string;
  project_id: string;
  user_requirement: string;
  writing_plan: WritingPlan | null;
  quality_score: number | null;
  quality_feedback: QualityFeedback | null;
  status: AgentSessionStatus;
  current_stage: number;
  stage_results: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface AgentTask {
  id: string;
  session_id: string;
  project_id: string;
  agent_type: AgentType;
  task_name: string;
  task_description: string;
  status: AgentTaskStatus;
  result: string | null;
  sort_order: number;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

export const AGENT_META: Record<AgentType, { label: string; desc: string; color: string }> = {
  outline:   { label: '大纲 Agent',   desc: '分析需求，构建故事骨架与章节结构',     color: 'text-accent border-accent/40 bg-accent/10' },
  character: { label: '人物 Agent',   desc: '设计主要角色性格、背景与成长弧线',     color: 'text-chart-4 border-chart-4/40 bg-chart-4/10' },
  chapter:   { label: '章节 Agent',   desc: '根据大纲逐章生成高质量正文内容',       color: 'text-primary border-primary/40 bg-primary/10' },
  polish:    { label: '润色 Agent',   desc: '优化文笔表达、节奏与情感渲染',         color: 'text-chart-3 border-chart-3/40 bg-chart-3/10' },
  review:    { label: '质检 Agent',   desc: '全面审查内容质量，给出评分与改进建议', color: 'text-chart-5 border-chart-5/40 bg-chart-5/10' },
};

// ========== 5阶段流水线 ==========
export type PipelineStage = 'theme' | 'materials' | 'outline' | 'writing' | 'review';

export const PIPELINE_STAGES: { key: PipelineStage; label: string; agentLabel: string; desc: string }[] = [
  { key: 'theme',     label: '主题设置', agentLabel: '主题配置',   desc: '设定小说主题、类型、写作风格、评审标准等基础参数' },
  { key: 'materials', label: '素材生成', agentLabel: '素材 Agent', desc: 'AI 自动生成世界观设定、主要角色档案、情节节点等创作素材' },
  { key: 'outline',   label: '大纲生成', agentLabel: '大纲 Agent', desc: '基于主题与素材，生成带标题/概要/涉及角色的章节大纲' },
  { key: 'writing',   label: '逐章创作', agentLabel: '创作 Agent', desc: '逐章串行生成正文，评分未达阈值自动重试，每章附带预览' },
  { key: 'review',    label: '整体审稿', agentLabel: '审稿 Agent', desc: '依据自定义评审标准对全文进行综合质量评审与评分' },
];

// 评审标准条目
export interface EvalCriterion {
  id: string;
  label: string;    // 标准名称，如"人物性格一致性"
  weight: number;   // 权重 1-5
  enabled: boolean;
}

export const DEFAULT_EVAL_CRITERIA: EvalCriterion[] = [
  { id: 'char-consistency', label: '人物性格一致性',   weight: 5, enabled: true },
  { id: 'plot-logic',       label: '情节逻辑合理性',   weight: 5, enabled: true },
  { id: 'writing-fluency',  label: '文笔流畅度',       weight: 4, enabled: true },
  { id: 'world-consistency',label: '世界观内部一致性', weight: 4, enabled: true },
  { id: 'emotion-resonance',label: '情感共鸣与代入感', weight: 3, enabled: true },
  { id: 'pacing',           label: '节奏把控',         weight: 3, enabled: true },
  { id: 'originality',      label: '创意与独特性',     weight: 2, enabled: true },
];

// 主题配置
export type NovelGenre = '玄幻' | '仙侠' | '科幻' | '言情' | '悬疑' | '历史' | '都市' | '奇幻' | '恐怖' | '其他';
export type WritingStyle = '正统叙事' | '意识流' | '快节奏爽文' | '细腻写实' | '诗意唯美';
export type WritingTone = '热血励志' | '轻松幽默' | '沉重压抑' | '悬疑紧张' | '温情治愈';

export interface ThemeConfig {
  genre: NovelGenre;
  style: WritingStyle;
  tone: WritingTone;
  targetChapters: number;       // 目标章节数
  targetWordsPerChapter: number;// 每章目标字数
  synopsis: string;             // 故事简介/创作方向
  evalCriteria: EvalCriterion[];
  promptPrefix?: string;        // 自定义 Prompt 前缀
}

// 大纲中单章条目
export interface OutlineChapter {
  index: number;
  title: string;
  summary: string;
  characters: string[];
  keyEvent: string;
}

// 逐章创作结果中单章数据
export interface ChapterDraft {
  index: number;
  title: string;
  content: string;        // 正文（模拟前200字预览）
  score: number;          // 质量评分 1-100
  comment: string;        // 简短评价
  chapterId?: string;     // 保存到 chapters 表后的 id
  retryCount?: number;    // 重试次数（0表示首次通过）
  passed?: boolean;       // 是否达标（score >= 阈值）
}

// 兼容旧命名保留
export interface ChapterScore {
  chapterIndex: number;
  chapterTitle: string;
  score: number;
  comment: string;
}

// ========== 大模型配置 ==========
export type LlmProvider = 'builtin' | 'openai' | 'qianwen' | 'wenxin' | 'claude' | 'custom';

export const LLM_PROVIDERS: { value: LlmProvider; label: string; placeholder: string }[] = [
  { value: 'builtin', label: '通用模型（内置，免费）', placeholder: '无需配置' },
  { value: 'openai',  label: 'OpenAI (GPT-4)',         placeholder: 'sk-...' },
  { value: 'qianwen', label: '通义千问',               placeholder: 'sk-...' },
  { value: 'wenxin',  label: '文心一言',               placeholder: '请输入 API Key' },
  { value: 'claude',  label: 'Claude',                  placeholder: 'sk-ant-...' },
  { value: 'custom',  label: '自定义',                  placeholder: '请输入 API Key' },
];

export interface LlmConfig {
  id: string;
  name: string;
  provider: LlmProvider;
  model_name: string;
  api_key: string | null;
  is_default: boolean;
  is_builtin: boolean;
  temperature: number;   // 0.0–2.0，默认 0.7
  top_p: number;         // 0.0–1.0，默认 0.9
  max_tokens: number;    // 默认 4096
  created_at: string;
}

// ========== 章节版本 ==========
export interface ChapterVersion {
  id: string;
  chapter_id: string;
  project_id: string;
  title: string;
  content: string;
  word_count: number;
  version_number: number;
  created_at: string;
}

// ========== 阶段执行日志 ==========
export interface StageLog {
  id: string;
  session_id: string;
  stage_key: PipelineStage;
  request_summary: string;
  response_summary: string;
  tokens_input: number;
  tokens_output: number;
  tokens_total: number;
  elapsed_ms: number;
  created_at: string;
}

// ========== 各阶段大模型配置 ==========
export interface PipelineStageConfig {
  id: string;
  stage_key: PipelineStage;
  llm_config_id: string | null;
  created_at: string;
  updated_at: string;
  // 关联查询展开字段
  llm_config?: LlmConfig | null;
}
