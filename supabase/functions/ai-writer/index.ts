import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface CustomApiConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
}

interface ContextCharacter { name: string; personality: string; background: string; }
interface ContextWorldSetting { category: string; title: string; content: string; }
interface ContextChapter { title: string; summary: string; }

interface GenerateRequest {
  projectId: string;
  userMessage: string;
  stream?: boolean;
  customApi?: CustomApiConfig;
  contextCharacters?: ContextCharacter[];
  contextWorldSettings?: ContextWorldSetting[];
  contextChapters?: ContextChapter[];
}

// ── 意图识别 ────────────────────────────────────────────────
function detectIntent(msg: string): { type: 'chapter' | 'character' | 'world' | 'chat'; count: number } {
  const numMatch = msg.match(/(\d+)\s*[个章篇]/);
  const count = numMatch ? parseInt(numMatch[1], 10) : 1;
  if (/章节|章|写作|正文|内容|故事/.test(msg)) return { type: 'chapter', count: Math.min(count, 10) };
  if (/角色|人物|人设|角色档案/.test(msg)) return { type: 'character', count: Math.min(count, 10) };
  if (/世界观|设定|背景|地理|魔法|体系|文化/.test(msg)) return { type: 'world', count: Math.min(count, 8) };
  return { type: 'chat', count: 1 };
}

// ── 构建上下文字符串 ─────────────────────────────────────────
function buildContextBlock(chars?: ContextCharacter[], worlds?: ContextWorldSetting[], chapters?: ContextChapter[]): string {
  const lines: string[] = [];
  if (chars?.length) {
    lines.push('【已有角色设定】');
    chars.forEach(c => lines.push(`- ${c.name}：性格「${c.personality || '未知'}」，背景「${c.background || '未知'}」`));
  }
  if (worlds?.length) {
    lines.push('【已有世界观设定】');
    worlds.forEach(w => lines.push(`- [${w.category}] ${w.title}：${w.content}`));
  }
  if (chapters?.length) {
    lines.push('【已有章节摘要（请保持故事连贯）】');
    chapters.forEach(ch => lines.push(`- ${ch.title}：${ch.summary || '（暂无内容）'}`));
  }
  return lines.length > 0 ? '\n\n以下是本小说已有的设定信息，请在生成内容时保持与之一致：\n' + lines.join('\n') : '';
}

// ── 构建 Prompt ──────────────────────────────────────────────
function buildPrompt(type: string, count: number, userMsg: string, chars?: ContextCharacter[], worlds?: ContextWorldSetting[], chapters?: ContextChapter[]): string {
  const ctx = buildContextBlock(chars, worlds, chapters);
  if (type === 'chapter') return `你是专业小说创作助手。根据用户需求生成 ${count} 个章节内容，以 JSON 数组返回，格式：\n[{"title":"第X章 标题","content":"章节正文（不少于300字）"}]${ctx}\n\n用户需求：${userMsg}\n注意：新章节需衔接已有章节情节，保证故事连贯，避免与已有章节重复。只返回JSON数组，不要其他文字。`;
  if (type === 'character') return `你是专业小说角色设计师。根据用户需求生成 ${count} 个角色档案，以 JSON 数组返回，格式：\n[{"name":"姓名","gender":"性别","age":"年龄","personality":"性格特点（100字内）","appearance":"外貌描述（80字内）","background":"背景故事（150字内）"}]${ctx}\n\n用户需求：${userMsg}\n注意：新角色需与已有角色区分，避免重名，风格保持一致。只返回JSON数组，不要其他文字。`;
  if (type === 'world') return `你是专业世界观构建师。根据用户需求生成 ${count} 条世界观设定，以 JSON 数组返回，格式：\n[{"category":"地理设定|历史背景|社会制度|魔法体系|科技水平|文化习俗|其他","title":"设定名称","content":"详细描述（150字内）"}]${ctx}\n\n用户需求：${userMsg}\n注意：新设定需与已有世界观保持一致，补充尚未覆盖的维度。只返回JSON数组，不要其他文字。`;
  return userMsg;
}

// ── SSE 帧辅助 ──────────────────────────────────────────────
function sseFrame(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}
function sseDone(): string {
  return 'data: [DONE]\n\n';
}

// ── 调用自定义 API（非流式） ────────────────────────────────
async function callCustomApi(cfg: CustomApiConfig, prompt: string): Promise<string> {
  const url = cfg.baseUrl.replace(/\/$/, '') + '/chat/completions';
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({ model: cfg.model, messages: [{ role: 'user', content: prompt }], stream: false, temperature: cfg.temperature ?? 0.8, top_p: cfg.top_p ?? 0.9, max_tokens: cfg.max_tokens ?? 4000 }),
  });
  if (!resp.ok) throw new Error(`自定义API错误 ${resp.status}: ${(await resp.text()).slice(0, 200)}`);
  const json = await resp.json();
  return json.choices?.[0]?.message?.content ?? '';
}

// ── 调用内置文心 LLM（收集完整输出，可选 onChunk 回调实时透传） ─
async function callBuiltinLLM(prompt: string, onChunk?: (chunk: string) => void): Promise<string> {
  const apiKey = Deno.env.get('INTEGRATIONS_API_KEY') ?? '';
  const resp = await fetch(
    'https://app-ceku5bdipiip-api-zYkZz8qovQ1L-gateway.appmiaoda.com/v2/chat/completions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Gateway-Authorization': `Bearer ${apiKey}` },
      body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], enable_thinking: false }),
    },
  );
  if (!resp.ok) throw new Error(`内置模型错误 ${resp.status}: ${await resp.text()}`);

  const reader = resp.body!.getReader();
  const decoder = new TextDecoder();
  let fullText = '';
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (jsonStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(jsonStr);
        const chunk = parsed.choices?.[0]?.delta?.content ?? '';
        if (chunk) { fullText += chunk; onChunk?.(chunk); }
      } catch { /* ignore */ }
    }
  }
  return fullText;
}

// ── 入库逻辑 ────────────────────────────────────────────────
async function saveItems(
  supabase: ReturnType<typeof createClient>,
  type: string,
  projectId: string,
  items: Record<string, string>[],
): Promise<string[]> {
  const savedIds: string[] = [];
  if (type === 'chapter') {
    const { data: existing } = await supabase.from('chapters').select('sort_order').eq('project_id', projectId).order('sort_order', { ascending: false }).limit(1);
    let nextOrder = existing?.length ? (existing[0].sort_order as number) + 1 : 0;
    for (const item of items) {
      const wc = (item.content ?? '').replace(/\s/g, '').length;
      const { data, error } = await supabase.from('chapters').insert({ project_id: projectId, title: item.title, content: item.content ?? '', sort_order: nextOrder, word_count: wc }).select('id').maybeSingle();
      if (!error && data) savedIds.push(data.id);
      nextOrder++;
    }
  } else if (type === 'character') {
    for (const item of items) {
      const { data, error } = await supabase.from('characters').insert({ project_id: projectId, name: item.name, gender: item.gender ?? '', age: item.age ?? '', personality: item.personality ?? '', appearance: item.appearance ?? '', background: item.background ?? '' }).select('id').maybeSingle();
      if (!error && data) savedIds.push(data.id);
    }
  } else if (type === 'world') {
    const { data: existing } = await supabase.from('world_settings').select('sort_order').eq('project_id', projectId).order('sort_order', { ascending: false }).limit(1);
    let nextOrder = existing?.length ? (existing[0].sort_order as number) + 1 : 0;
    for (const item of items) {
      const { data, error } = await supabase.from('world_settings').insert({ project_id: projectId, category: item.category ?? '其他', title: item.title, content: item.content ?? '', sort_order: nextOrder }).select('id').maybeSingle();
      if (!error && data) savedIds.push(data.id);
      nextOrder++;
    }
  }
  return savedIds;
}

// ── 主处理函数 ───────────────────────────────────────────────
serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { projectId, userMessage, stream, customApi, contextCharacters, contextWorldSettings, contextChapters }: GenerateRequest = await req.json();
    if (!projectId || !userMessage) {
      return new Response(JSON.stringify({ error: '缺少必要参数' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const { type, count } = detectIntent(userMessage);

    // ── 普通聊天（不走 stream 模式，已由前端直连 wenxin） ──────────
    if (type === 'chat') {
      const prompt = `你是专业小说创作顾问，请根据用户的创作问题给出专业、具体的建议。${buildContextBlock(contextCharacters, contextWorldSettings, contextChapters)}\n\n用户消息：${userMessage}`;
      let reply = '';
      try {
        reply = customApi?.baseUrl && customApi?.apiKey && customApi?.model
          ? await callCustomApi(customApi, prompt)
          : await callBuiltinLLM(prompt);
      } catch { reply = '抱歉，AI服务暂时不可用，请稍后重试。'; }
      return new Response(JSON.stringify({ type: 'chat', reply }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // ── 内容生成：SSE 流式模式 ────────────────────────────────────
    if (stream) {
      const encoder = new TextEncoder();
      const prompt = buildPrompt(type, count, userMessage, contextCharacters, contextWorldSettings, contextChapters);

      const body = new ReadableStream({
        async start(controller) {
          const enqueue = (s: string) => controller.enqueue(encoder.encode(s));
          try {
            let rawText = '';
            if (customApi?.baseUrl && customApi?.apiKey && customApi?.model) {
              // 自定义 API 无流式，先获取全文再模拟逐块发送
              rawText = await callCustomApi(customApi, prompt);
              // 分块发送给前端（每 10 字一帧）
              for (let i = 0; i < rawText.length; i += 10) {
                enqueue(sseFrame({ type: 'progress', chunk: rawText.slice(i, i + 10) }));
              }
            } else {
              // 文心 SSE：实时透传每个 chunk
              rawText = await callBuiltinLLM(prompt, (chunk) => {
                enqueue(sseFrame({ type: 'progress', chunk }));
              });
            }

            // 解析 JSON、入库
            let items: Record<string, string>[] = [];
            const jsonMatch = rawText.match(/\[[\s\S]*\]/);
            if (jsonMatch) {
              try { items = JSON.parse(jsonMatch[0]); } catch { items = []; }
            }
            if (!items.length) {
              enqueue(sseFrame({ type: 'error', message: 'AI返回内容无法解析，请重试' }));
              enqueue(sseDone());
              controller.close();
              return;
            }
            const savedIds = await saveItems(supabase, type, projectId, items);
            enqueue(sseFrame({ type: 'result', data: { type, count: savedIds.length, items, savedIds } }));
            enqueue(sseDone());
          } catch (err) {
            enqueue(sseFrame({ type: 'error', message: String(err) }));
            enqueue(sseDone());
          }
          controller.close();
        },
      });

      return new Response(body, {
        headers: { ...corsHeaders, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' },
      });
    }

    // ── 内容生成：原有非流式模式（兜底） ─────────────────────────
    const prompt = buildPrompt(type, count, userMessage, contextCharacters, contextWorldSettings, contextChapters);
    const rawText = customApi?.baseUrl && customApi?.apiKey && customApi?.model
      ? await callCustomApi(customApi, prompt)
      : await callBuiltinLLM(prompt);

    let items: Record<string, string>[] = [];
    const jsonMatch = rawText.match(/\[[\s\S]*\]/);
    if (jsonMatch) { try { items = JSON.parse(jsonMatch[0]); } catch { items = []; } }
    if (!items.length) return new Response(JSON.stringify({ error: 'AI返回内容无法解析，请重试' }), { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

    const savedIds = await saveItems(supabase, type, projectId, items);
    return new Response(JSON.stringify({ type, count: savedIds.length, items, savedIds }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  } catch (err) {
    console.error('ai-writer error:', err);
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});


const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface CustomApiConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
}

interface ContextCharacter {
  name: string;
  personality: string;
  background: string;
}

interface ContextWorldSetting {
  category: string;
  title: string;
  content: string;
}

interface ContextChapter {
  title: string;
  summary: string;
}

interface GenerateRequest {
  projectId: string;
  userMessage: string;
  customApi?: CustomApiConfig;
  contextCharacters?: ContextCharacter[];
  contextWorldSettings?: ContextWorldSetting[];
  contextChapters?: ContextChapter[];
}

// ── 意图识别 ────────────────────────────────────────────────
function detectIntent(msg: string): { type: 'chapter' | 'character' | 'world' | 'chat'; count: number } {
  const numMatch = msg.match(/(\d+)\s*[个章篇]/);
  const count = numMatch ? parseInt(numMatch[1], 10) : 1;

  if (/章节|章|写作|正文|内容|故事/.test(msg)) return { type: 'chapter', count: Math.min(count, 10) };
  if (/角色|人物|人设|角色档案/.test(msg)) return { type: 'character', count: Math.min(count, 10) };
  if (/世界观|设定|背景|地理|魔法|体系|文化/.test(msg)) return { type: 'world', count: Math.min(count, 8) };
  return { type: 'chat', count: 1 };
}

// ── 构建上下文字符串 ─────────────────────────────────────────
function buildContextBlock(chars?: ContextCharacter[], worlds?: ContextWorldSetting[], chapters?: ContextChapter[]): string {
  const lines: string[] = [];
  if (chars && chars.length > 0) {
    lines.push('【已有角色设定】');
    chars.forEach(c => {
      lines.push(`- ${c.name}：性格「${c.personality || '未知'}」，背景「${c.background || '未知'}」`);
    });
  }
  if (worlds && worlds.length > 0) {
    lines.push('【已有世界观设定】');
    worlds.forEach(w => {
      lines.push(`- [${w.category}] ${w.title}：${w.content}`);
    });
  }
  if (chapters && chapters.length > 0) {
    lines.push('【已有章节摘要（请保持故事连贯）】');
    chapters.forEach(ch => {
      lines.push(`- ${ch.title}：${ch.summary || '（暂无内容）'}`);
    });
  }
  return lines.length > 0 ? '\n\n以下是本小说已有的设定信息，请在生成内容时保持与之一致：\n' + lines.join('\n') : '';
}

// ── 构建 Prompt ──────────────────────────────────────────────
function buildPrompt(type: string, count: number, userMsg: string, chars?: ContextCharacter[], worlds?: ContextWorldSetting[], chapters?: ContextChapter[]): string {
  const ctx = buildContextBlock(chars, worlds, chapters);
  if (type === 'chapter') {
    return `你是专业小说创作助手。根据用户需求生成 ${count} 个章节内容，以 JSON 数组返回，格式：
[{"title":"第X章 标题","content":"章节正文（不少于300字）"}]${ctx}

用户需求：${userMsg}
注意：新章节需衔接已有章节情节，保证故事连贯，避免与已有章节重复。只返回JSON数组，不要其他文字。`;
  }
  if (type === 'character') {
    return `你是专业小说角色设计师。根据用户需求生成 ${count} 个角色档案，以 JSON 数组返回，格式：
[{"name":"姓名","gender":"性别","age":"年龄","personality":"性格特点（100字内）","appearance":"外貌描述（80字内）","background":"背景故事（150字内）"}]${ctx}

用户需求：${userMsg}
注意：新角色需与已有角色区分，避免重名，风格保持一致。只返回JSON数组，不要其他文字。`;
  }
  if (type === 'world') {
    return `你是专业世界观构建师。根据用户需求生成 ${count} 条世界观设定，以 JSON 数组返回，格式：
[{"category":"地理设定|历史背景|社会制度|魔法体系|科技水平|文化习俗|其他","title":"设定名称","content":"详细描述（150字内）"}]${ctx}

用户需求：${userMsg}
注意：新设定需与已有世界观保持一致，补充尚未覆盖的维度。只返回JSON数组，不要其他文字。`;
  }
  return userMsg;
}

// ── 调用自定义 API（OpenAI 兼容格式，非流式）──────────────
async function callCustomApi(cfg: CustomApiConfig, prompt: string): Promise<string> {
  const url = cfg.baseUrl.replace(/\/$/, '') + '/chat/completions';
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      messages: [{ role: 'user', content: prompt }],
      stream: false,
      temperature: cfg.temperature ?? 0.8,
      top_p: cfg.top_p ?? 0.9,
      max_tokens: cfg.max_tokens ?? 4000,
    }),
  });
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`自定义API错误 ${resp.status}: ${txt.slice(0, 200)}`);
  }
  const json = await resp.json();
  return json.choices?.[0]?.message?.content ?? '';
}

// ── 调用内置模型（文心，SSE流式收集）────────────────────────
async function callBuiltinLLM(prompt: string): Promise<string> {
  const apiKey = Deno.env.get('INTEGRATIONS_API_KEY') ?? '';
  const endpoint = 'https://app-ceku5bdipiip-api-zYkZz8qovQ1L-gateway.appmiaoda.com/v2/chat/completions';

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Gateway-Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], stream: true, temperature: 0.8 }),
  });

  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`内置模型错误 ${resp.status}: ${txt}`);
  }

  const reader = resp.body!.getReader();
  const decoder = new TextDecoder();
  let fullText = '';
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (jsonStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(jsonStr);
        fullText += parsed.choices?.[0]?.delta?.content ?? '';
      } catch { /* ignore */ }
    }
  }
  return fullText;
}

// ── 主处理函数 ───────────────────────────────────────────────
serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { projectId, userMessage, customApi, contextCharacters, contextWorldSettings, contextChapters }: GenerateRequest = await req.json();
    if (!projectId || !userMessage) {
      return new Response(JSON.stringify({ error: '缺少必要参数' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );

    const { type, count } = detectIntent(userMessage);

    // 普通聊天
    if (type === 'chat') {
      const prompt = `你是专业小说创作顾问，请根据用户的创作问题给出专业、具体的建议。${buildContextBlock(contextCharacters, contextWorldSettings, contextChapters)}

用户消息：${userMessage}`;
      let reply = '';
      try {
        reply = customApi?.baseUrl && customApi?.apiKey && customApi?.model
          ? await callCustomApi(customApi, prompt)
          : await callBuiltinLLM(prompt);
      } catch {
        reply = '抱歉，AI服务暂时不可用，请稍后重试。';
      }
      return new Response(JSON.stringify({ type: 'chat', reply }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 生成内容
    const prompt = buildPrompt(type, count, userMessage, contextCharacters, contextWorldSettings, contextChapters);
    let rawText = '';

    if (customApi?.baseUrl && customApi?.apiKey && customApi?.model) {
      rawText = await callCustomApi(customApi, prompt);
    } else {
      rawText = await callBuiltinLLM(prompt);
    }

    // 解析JSON
    let items: Record<string, string>[] = [];
    const jsonMatch = rawText.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      try { items = JSON.parse(jsonMatch[0]); } catch { items = []; }
    }

    if (!items.length) {
      return new Response(JSON.stringify({ error: 'AI返回内容无法解析，请重试' }), {
        status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 入库
    const savedIds: string[] = [];

    if (type === 'chapter') {
      const { data: existing } = await supabase.from('chapters').select('sort_order').eq('project_id', projectId).order('sort_order', { ascending: false }).limit(1);
      let nextOrder = existing && existing.length > 0 ? (existing[0].sort_order as number) + 1 : 0;
      for (const item of items) {
        const wordCount = (item.content ?? '').replace(/\s/g, '').length;
        const { data, error } = await supabase.from('chapters')
          .insert({ project_id: projectId, title: item.title, content: item.content ?? '', sort_order: nextOrder, word_count: wordCount })
          .select('id').maybeSingle();
        if (!error && data) savedIds.push(data.id);
        nextOrder++;
      }
    } else if (type === 'character') {
      for (const item of items) {
        const { data, error } = await supabase.from('characters')
          .insert({ project_id: projectId, name: item.name, gender: item.gender ?? '', age: item.age ?? '', personality: item.personality ?? '', appearance: item.appearance ?? '', background: item.background ?? '' })
          .select('id').maybeSingle();
        if (!error && data) savedIds.push(data.id);
      }
    } else if (type === 'world') {
      const { data: existing } = await supabase.from('world_settings').select('sort_order').eq('project_id', projectId).order('sort_order', { ascending: false }).limit(1);
      let nextOrder = existing && existing.length > 0 ? (existing[0].sort_order as number) + 1 : 0;
      for (const item of items) {
        const { data, error } = await supabase.from('world_settings')
          .insert({ project_id: projectId, category: item.category ?? '其他', title: item.title, content: item.content ?? '', sort_order: nextOrder })
          .select('id').maybeSingle();
        if (!error && data) savedIds.push(data.id);
        nextOrder++;
      }
    }

    return new Response(
      JSON.stringify({ type, count: savedIds.length, items, savedIds }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    console.error('ai-writer error:', err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
