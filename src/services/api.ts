import { supabase } from '@/db/supabase';
import type { Project, Chapter, ChapterVersion, Character, WorldSetting, PlotNode, AiMessage, AgentSession, AgentTask, LlmConfig, PipelineStageConfig, StageLog, PipelineStage } from '@/types/types';

// ========== 项目 ==========
export async function getProjects(): Promise<Project[]> {
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function createProject(payload: { title: string; description: string; genre: string }): Promise<void> {
  const { error } = await supabase.from('projects').insert(payload);
  if (error) throw error;
}

export async function updateProject(id: string, payload: Partial<Pick<Project, 'title' | 'description' | 'genre'>>): Promise<void> {
  const { error } = await supabase.from('projects').update(payload).eq('id', id);
  if (error) throw error;
}

export async function deleteProject(id: string): Promise<void> {
  const { error } = await supabase.from('projects').delete().eq('id', id);
  if (error) throw error;
}

export async function getProject(id: string): Promise<Project | null> {
  const { data, error } = await supabase.from('projects').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

// ========== 章节 ==========
export async function getChapters(projectId: string): Promise<Chapter[]> {
  const { data, error } = await supabase
    .from('chapters')
    .select('*')
    .eq('project_id', projectId)
    .order('sort_order', { ascending: true })
    .limit(500);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function createChapter(
  projectId: string,
  payload: string | { title: string; content?: string; sort_order?: number },
): Promise<Chapter | null> {
  const title   = typeof payload === 'string' ? payload : payload.title;
  const content = typeof payload === 'string' ? '' : (payload.content ?? '');
  // 若调用方已给出 sort_order 则直接用，否则取最大值+1
  let sortOrder = typeof payload === 'string' ? undefined : payload.sort_order;
  if (sortOrder === undefined) {
    const { data: existing } = await supabase
      .from('chapters')
      .select('sort_order')
      .eq('project_id', projectId)
      .order('sort_order', { ascending: false })
      .limit(1);
    sortOrder = existing && existing.length > 0 ? (existing[0].sort_order as number) + 1 : 0;
  }
  const { data, error } = await supabase
    .from('chapters')
    .insert({ project_id: projectId, title, content, sort_order: sortOrder })
    .select()
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateChapter(id: string, payload: Partial<Pick<Chapter, 'title' | 'content' | 'word_count'>>): Promise<void> {
  const { error } = await supabase.from('chapters').update(payload).eq('id', id);
  if (error) throw error;
}

/** 批量更新章节 sort_order（传入按新顺序排列的 id 数组） */
export async function reorderChapters(ids: string[]): Promise<void> {
  await Promise.all(
    ids.map((id, idx) => supabase.from('chapters').update({ sort_order: idx }).eq('id', id))
  );
}

export async function deleteChapter(id: string): Promise<void> {
  const { error } = await supabase.from('chapters').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteChaptersByIds(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await supabase.from('chapters').delete().in('id', ids);
  if (error) throw error;
}

// ========== 角色 ==========
export async function getCharacters(projectId: string): Promise<Character[]> {
  const { data, error } = await supabase
    .from('characters')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function createCharacter(projectId: string, payload: Omit<Character, 'id' | 'project_id' | 'created_at' | 'updated_at'>): Promise<void> {
  const { error } = await supabase.from('characters').insert({ ...payload, project_id: projectId });
  if (error) throw error;
}

export async function updateCharacter(id: string, payload: Partial<Omit<Character, 'id' | 'project_id' | 'created_at' | 'updated_at'>>): Promise<void> {
  const { error } = await supabase.from('characters').update(payload).eq('id', id);
  if (error) throw error;
}

export async function deleteCharacter(id: string): Promise<void> {
  const { error } = await supabase.from('characters').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteCharactersByIds(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await supabase.from('characters').delete().in('id', ids);
  if (error) throw error;
}

// ========== 世界观 ==========
export async function getWorldSettings(projectId: string): Promise<WorldSetting[]> {
  const { data, error } = await supabase
    .from('world_settings')
    .select('*')
    .eq('project_id', projectId)
    .order('sort_order', { ascending: true })
    .limit(200);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function createWorldSetting(projectId: string, payload: Pick<WorldSetting, 'category' | 'title' | 'content'>): Promise<void> {
  const { data: existing } = await supabase
    .from('world_settings')
    .select('sort_order')
    .eq('project_id', projectId)
    .order('sort_order', { ascending: false })
    .limit(1);
  const maxOrder = existing && existing.length > 0 ? existing[0].sort_order + 1 : 0;
  const { error } = await supabase.from('world_settings').insert({ ...payload, project_id: projectId, sort_order: maxOrder });
  if (error) throw error;
}

export async function updateWorldSetting(id: string, payload: Partial<Pick<WorldSetting, 'category' | 'title' | 'content'>>): Promise<void> {
  const { error } = await supabase.from('world_settings').update(payload).eq('id', id);
  if (error) throw error;
}

export async function deleteWorldSetting(id: string): Promise<void> {
  const { error } = await supabase.from('world_settings').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteWorldSettingsByIds(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await supabase.from('world_settings').delete().in('id', ids);
  if (error) throw error;
}

// ========== 情节节点 ==========
export async function getPlotNodes(projectId: string): Promise<PlotNode[]> {
  const { data, error } = await supabase
    .from('plot_nodes')
    .select('*')
    .eq('project_id', projectId)
    .order('sort_order', { ascending: true })
    .limit(200);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function createPlotNode(projectId: string, payload: Pick<PlotNode, 'title' | 'description' | 'involved_characters' | 'timeline_position'>): Promise<void> {
  const { data: existing } = await supabase
    .from('plot_nodes')
    .select('sort_order')
    .eq('project_id', projectId)
    .order('sort_order', { ascending: false })
    .limit(1);
  const maxOrder = existing && existing.length > 0 ? existing[0].sort_order + 1 : 0;
  const { error } = await supabase.from('plot_nodes').insert({ ...payload, project_id: projectId, sort_order: maxOrder });
  if (error) throw error;
}

export async function updatePlotNode(id: string, payload: Partial<Pick<PlotNode, 'title' | 'description' | 'involved_characters' | 'timeline_position'>>): Promise<void> {
  const { error } = await supabase.from('plot_nodes').update(payload).eq('id', id);
  if (error) throw error;
}

/** 批量更新情节节点 sort_order（传入按新顺序排列的 id 数组） */
export async function reorderPlotNodes(ids: string[]): Promise<void> {
  await Promise.all(
    ids.map((id, idx) => supabase.from('plot_nodes').update({ sort_order: idx }).eq('id', id))
  );
}

export async function deletePlotNode(id: string): Promise<void> {
  const { error } = await supabase.from('plot_nodes').delete().eq('id', id);
  if (error) throw error;
}

// ========== AI 对话 ==========
export async function getAiConversations(projectId: string): Promise<AiMessage[]> {
  const { data, error } = await supabase
    .from('ai_conversations')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function addAiMessage(projectId: string, role: 'user' | 'assistant', content: string): Promise<void> {
  const { error } = await supabase.from('ai_conversations').insert({ project_id: projectId, role, content });
  if (error) throw error;
}

export async function clearAiConversations(projectId: string): Promise<void> {
  const { error } = await supabase.from('ai_conversations').delete().eq('project_id', projectId);
  if (error) throw error;
}

// ========== Agent 协作会话 ==========
export async function getAgentSessions(projectId: string): Promise<AgentSession[]> {
  const { data, error } = await supabase
    .from('agent_sessions')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function createAgentSession(projectId: string, userRequirement: string): Promise<AgentSession | null> {
  const { data, error } = await supabase
    .from('agent_sessions')
    .insert({ project_id: projectId, user_requirement: userRequirement, status: 'pending' })
    .select()
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateAgentSession(id: string, payload: Partial<Pick<AgentSession, 'writing_plan' | 'quality_score' | 'quality_feedback' | 'status'>>): Promise<void> {
  const { error } = await supabase.from('agent_sessions').update(payload).eq('id', id);
  if (error) throw error;
}

export async function getAgentSession(id: string): Promise<AgentSession | null> {
  const { data, error } = await supabase.from('agent_sessions').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

// ========== Agent 任务 ==========
export async function getAgentTasks(sessionId: string): Promise<AgentTask[]> {
  const { data, error } = await supabase
    .from('agent_tasks')
    .select('*')
    .eq('session_id', sessionId)
    .order('sort_order', { ascending: true })
    .limit(50);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function createAgentTasks(tasks: Omit<AgentTask, 'id' | 'created_at' | 'started_at' | 'finished_at' | 'result'>[]): Promise<void> {
  const { error } = await supabase.from('agent_tasks').insert(tasks);
  if (error) throw error;
}

export async function updateAgentTask(id: string, payload: Partial<Pick<AgentTask, 'status' | 'result' | 'started_at' | 'finished_at'>>): Promise<void> {
  const { error } = await supabase.from('agent_tasks').update(payload).eq('id', id);
  if (error) throw error;
}

// ========== 大模型配置 ==========
export async function getLlmConfigs(): Promise<LlmConfig[]> {
  const { data, error } = await supabase.from('llm_configs').select('*').order('created_at', { ascending: true });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function createLlmConfig(payload: Pick<LlmConfig, 'name' | 'provider' | 'model_name' | 'api_key'> & {
  temperature?: number; top_p?: number; max_tokens?: number;
}): Promise<void> {
  const { error } = await supabase.from('llm_configs').insert({
    ...payload,
    temperature: payload.temperature ?? 0.7,
    top_p: payload.top_p ?? 0.9,
    max_tokens: payload.max_tokens ?? 4096,
    is_builtin: false,
    is_default: false,
  });
  if (error) throw error;
}

export async function updateLlmConfig(id: string, payload: Partial<Pick<LlmConfig, 'temperature' | 'top_p' | 'max_tokens'>>): Promise<void> {
  const { error } = await supabase.from('llm_configs').update(payload).eq('id', id);
  if (error) throw error;
}

export async function deleteLlmConfig(id: string): Promise<void> {
  const { error } = await supabase.from('llm_configs').delete().eq('id', id);
  if (error) throw error;
}

export async function setDefaultLlmConfig(id: string): Promise<void> {
  // 先全部取消默认，再设置目标为默认
  await supabase.from('llm_configs').update({ is_default: false }).neq('id', id);
  const { error } = await supabase.from('llm_configs').update({ is_default: true }).eq('id', id);
  if (error) throw error;
}

// ========== 章节版本历史 ==========
export async function saveChapterVersion(
  chapterId: string, projectId: string,
  title: string, content: string, wordCount: number
): Promise<void> {
  // 查本章最大版本号
  const { data: existing } = await supabase
    .from('chapter_versions')
    .select('version_number')
    .eq('chapter_id', chapterId)
    .order('version_number', { ascending: false })
    .limit(1);
  const nextVer = existing && existing.length > 0 ? existing[0].version_number + 1 : 1;
  const { error } = await supabase.from('chapter_versions').insert({
    chapter_id: chapterId, project_id: projectId,
    title, content, word_count: wordCount, version_number: nextVer,
  });
  if (error) throw error;
  // 只保留最近10个版本
  const { data: all } = await supabase
    .from('chapter_versions')
    .select('id, version_number')
    .eq('chapter_id', chapterId)
    .order('version_number', { ascending: false });
  if (all && all.length > 10) {
    const toDelete = all.slice(10).map(v => v.id);
    await supabase.from('chapter_versions').delete().in('id', toDelete);
  }
}

export async function getChapterVersions(chapterId: string): Promise<ChapterVersion[]> {
  const { data, error } = await supabase
    .from('chapter_versions')
    .select('*')
    .eq('chapter_id', chapterId)
    .order('version_number', { ascending: false })
    .limit(20);
  if (error) throw error;
  return Array.isArray(data) ? (data as ChapterVersion[]) : [];
}

export async function deleteChapterVersionsByIds(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await supabase.from('chapter_versions').delete().in('id', ids);
  if (error) throw error;
}
export async function getPipelineStageConfigs(): Promise<PipelineStageConfig[]> {
  const { data, error } = await supabase
    .from('pipeline_stage_configs')
    .select('*, llm_config:llm_configs(*)')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return Array.isArray(data) ? (data as PipelineStageConfig[]) : [];
}

export async function upsertPipelineStageConfig(
  stageKey: string,
  llmConfigId: string | null
): Promise<void> {
  const { error } = await supabase
    .from('pipeline_stage_configs')
    .upsert({ stage_key: stageKey, llm_config_id: llmConfigId, updated_at: new Date().toISOString() }, { onConflict: 'stage_key' });
  if (error) throw error;
}

// ========== 阶段执行日志 ==========
export async function createStageLog(
  payload: Omit<StageLog, 'id' | 'created_at'>
): Promise<StageLog | null> {
  const { data, error } = await supabase
    .from('stage_logs')
    .insert(payload)
    .select()
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getStageLogsBySession(sessionId: string): Promise<StageLog[]> {
  const { data, error } = await supabase
    .from('stage_logs')
    .select('*')
    .eq('session_id', sessionId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return Array.isArray(data) ? (data as StageLog[]) : [];
}

export async function getStageLogsByStage(sessionId: string, stageKey: PipelineStage): Promise<StageLog[]> {
  const { data, error } = await supabase
    .from('stage_logs')
    .select('*')
    .eq('session_id', sessionId)
    .eq('stage_key', stageKey)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return Array.isArray(data) ? (data as StageLog[]) : [];
}

export async function updateAgentSessionStage(
  id: string,
  currentStage: number,
  stageKey: string,
  stageResult: unknown
): Promise<void> {
  // 先取当前 stage_results
  const { data } = await supabase.from('agent_sessions').select('stage_results').eq('id', id).maybeSingle();
  const prev = (data?.stage_results as Record<string, unknown>) ?? {};
  const merged = { ...prev, [stageKey]: stageResult };
  const { error } = await supabase.from('agent_sessions').update({ current_stage: currentStage, stage_results: merged }).eq('id', id);
  if (error) throw error;
}
