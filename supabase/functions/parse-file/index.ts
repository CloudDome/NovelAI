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

interface ParseRequest {
  text: string;
  parseType: 'character' | 'world' | 'plot';
  customApi?: CustomApiConfig;
}

// ── 构建解析 Prompt ──────────────────────────────────────────
function buildParsePrompt(parseType: string, text: string): string {
  if (parseType === 'character') {
    return `你是一个专业的小说角色分析师。请从以下文本中提取所有角色信息，以 JSON 数组返回。

要求：
1. 识别所有提到的角色，包括主角、配角、反派等
2. 提取每个角色的：姓名、性别、年龄、性格特点、外貌描述、背景故事
3. 如果某些信息文本中未提及，根据上下文合理推断或留空
4. 角色姓名至少2个字，不超过10个字
5. 性格、外貌、背景描述各不超过150字

返回格式（只返回JSON数组，不要其他文字）：
[{"name":"姓名","gender":"男/女/未知","age":"年龄","personality":"性格特点","appearance":"外貌描述","background":"背景故事"}]

待分析文本：
${text.slice(0, 8000)}`;
  }

  if (parseType === 'world') {
    return `你是一个专业的世界观构建师。请从以下文本中提取所有世界观设定信息，以 JSON 数组返回。

要求：
1. 将内容分类为：地理设定、历史背景、社会制度、魔法体系、科技水平、文化习俗、其他
2. 每个设定需要：分类(category)、标题(title)、详细内容(content)
3. 标题简洁明了，不超过30字
4. 内容详细描述，不超过200字
5. 提取所有有价值的世界观信息，不要遗漏

返回格式（只返回JSON数组，不要其他文字）：
[{"category":"地理设定|历史背景|社会制度|魔法体系|科技水平|文化习俗|其他","title":"设定名称","content":"详细描述"}]

待分析文本：
${text.slice(0, 8000)}`;
  }

  if (parseType === 'plot') {
    return `你是一个专业的情节分析师。请从以下文本中提取所有情节点，以 JSON 数组返回。

要求：
1. 识别故事中的关键事件、转折点、冲突等
2. 每个情节点需要：标题(title)、描述(description)、涉及角色(involved_characters)、时间位置(timeline_position)
3. 标题简洁概括事件，不超过20字
4. 描述详细说明情节，不超过200字
5. involved_characters 是角色名数组
6. timeline_position 如"第X章"、"故事开头"、"中期"等

返回格式（只返回JSON数组，不要其他文字）：
[{"title":"情节标题","description":"情节描述","involved_characters":["角色1","角色2"],"timeline_position":"时间位置"}]

待分析文本：
${text.slice(0, 8000)}`;
  }

  return text;
}

// ── 调用自定义 API ──────────────────────────────────────────
async function callCustomApi(cfg: CustomApiConfig, prompt: string): Promise<string> {
  const url = cfg.baseUrl.replace(/\/$/, '') + '/chat/completions';
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      messages: [{ role: 'user', content: prompt }],
      stream: false,
      temperature: cfg.temperature ?? 0.3,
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

// ── 调用内置模型 ──────────────────────────────────────────
async function callBuiltinLLM(prompt: string): Promise<string> {
  const apiKey = Deno.env.get('INTEGRATIONS_API_KEY') ?? '';
  const endpoint = 'https://app-ceku5bdipiip-api-zYkZz8qovQ1L-gateway.appmiaoda.com/v2/chat/completions';

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Gateway-Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], stream: true, temperature: 0.3 }),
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
    const { text, parseType, customApi }: ParseRequest = await req.json();

    if (!text || !parseType) {
      return new Response(JSON.stringify({ error: '缺少必要参数 text 或 parseType' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!['character', 'world', 'plot'].includes(parseType)) {
      return new Response(JSON.stringify({ error: 'parseType 必须是 character、world 或 plot' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const prompt = buildParsePrompt(parseType, text);
    let rawText = '';

    if (customApi?.baseUrl && customApi?.apiKey && customApi?.model) {
      rawText = await callCustomApi(customApi, prompt);
    } else {
      rawText = await callBuiltinLLM(prompt);
    }

    // 解析 JSON
    let items: Record<string, string>[] = [];
    const jsonMatch = rawText.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      try { items = JSON.parse(jsonMatch[0]); } catch { items = []; }
    }

    if (!items.length) {
      return new Response(JSON.stringify({
        error: 'AI返回内容无法解析，请重试',
        rawResponse: rawText.slice(0, 500),
      }), {
        status: 422,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 后处理：清理数据
    if (parseType === 'character') {
      items = items.filter(item => item.name && item.name.length >= 2 && item.name.length <= 10);
    } else if (parseType === 'world') {
      const validCategories = ['地理设定', '历史背景', '社会制度', '魔法体系', '科技水平', '文化习俗', '其他'];
      items = items.filter(item => item.title && item.title.length >= 2).map(item => ({
        ...item,
        category: validCategories.includes(item.category) ? item.category : '其他',
      }));
    } else if (parseType === 'plot') {
      items = items.filter(item => item.title && item.title.length >= 2).map(item => ({
        ...item,
        involved_characters: Array.isArray(item.involved_characters)
          ? item.involved_characters
          : typeof item.involved_characters === 'string'
            ? item.involved_characters.split(/[,，、]/).map((s: string) => s.trim()).filter(Boolean)
            : [],
      }));
    }

    return new Response(JSON.stringify({
      type: parseType,
      count: items.length,
      items,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (err) {
    console.error('parse-file error:', err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
