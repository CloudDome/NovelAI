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

interface RescoreRequest {
  chapterId: string;     // chapters表记录ID
  sessionId: string;     // agent_sessions ID，用于更新stage_results
  chapterIndex: number;  // 在outline中的序号
  content: string;       // 需要评分的章节内容
  title: string;
  evalCriteria?: { label: string; weight: number }[];
  threshold?: number;
  customApi?: CustomApiConfig;
}

interface RewriteRequest extends RescoreRequest {
  mode: 'rescore';       // 只支持rescore模式（手动编辑后重新评分）
  worldSettings?: string;
  characters?: string;
  outline?: string;
  otherChaptersSummary?: string;
}

// ── 调用LLM ─────────────────────────────────────────────────
async function callLLM(
  messages: { role: string; content: string }[],
  cfg?: CustomApiConfig,
): Promise<{ content: string; tokensIn: number; tokensOut: number }> {
  const INTEGRATIONS_API_KEY = Deno.env.get('INTEGRATIONS_API_KEY') ?? '';
  const baseUrl = cfg?.baseUrl ?? 'https://aip.baidubce.com/rpc/2.0/ai_custom/v1/wenxinworkshop/chat/completions_pro';
  const apiKey  = cfg?.apiKey  ?? INTEGRATIONS_API_KEY;
  const model   = cfg?.model   ?? 'ernie-4.5-8k';

  const payload: Record<string, unknown> = {
    model,
    messages,
    temperature: cfg?.temperature ?? 0.3,
    top_p: cfg?.top_p ?? 0.9,
    max_tokens: cfg?.max_tokens ?? 1500,
  };

  const resp = await fetch(`${baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`LLM调用失败: ${resp.status} ${errText}`);
  }

  const json = await resp.json();
  const content = json.choices?.[0]?.message?.content ?? '';
  const tokensIn  = json.usage?.prompt_tokens  ?? Math.floor(content.length * 0.6);
  const tokensOut = json.usage?.completion_tokens ?? Math.floor(content.length * 0.4);
  return { content, tokensIn, tokensOut };
}

// ── 评分章节 ─────────────────────────────────────────────────
async function scoreChapter(
  title: string,
  content: string,
  evalCriteria: { label: string; weight: number }[],
  customApi?: CustomApiConfig,
): Promise<{ score: number; comment: string; tokensIn: number; tokensOut: number }> {
  const criteriaText = evalCriteria.length > 0
    ? evalCriteria.map(c => `- ${c.label}（权重${c.weight}）`).join('\n')
    : '- 情节合理性\n- 人物刻画\n- 文笔流畅度\n- 读者吸引力';

  const prompt = `请对以下小说章节进行质量评分。

【章节标题】${title}

【章节内容】
${content.slice(0, 3000)}${content.length > 3000 ? '...(内容已截断)' : ''}

【评分标准】
${criteriaText}

请综合以上标准给出1-100的整数评分，并附一句简短评语（30字以内）。
严格按照JSON格式返回，不要包含任何其他内容：
{"score": 85, "comment": "情节流畅，人物刻画生动"}`;

  const { content: raw, tokensIn, tokensOut } = await callLLM(
    [{ role: 'user', content: prompt }],
    customApi,
  );

  let score = 70;
  let comment = '内容质量良好';
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (typeof parsed.score === 'number') score = Math.max(1, Math.min(100, Math.round(parsed.score)));
      if (typeof parsed.comment === 'string') comment = parsed.comment;
    }
  } catch { /* 使用默认值 */ }

  return { score, comment, tokensIn, tokensOut };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const body: RewriteRequest = await req.json();
    const {
      chapterId, sessionId, chapterIndex,
      content, title,
      evalCriteria = [],
      threshold = 70,
      customApi,
    } = body;

    if (!chapterId || !sessionId || !content) {
      return new Response(
        JSON.stringify({ error: '缺少必要参数: chapterId, sessionId, content' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );

    const t0 = Date.now();

    // 对内容进行重新评分
    const { score, comment, tokensIn, tokensOut } = await scoreChapter(title, content, evalCriteria, customApi);

    const elapsed = Date.now() - t0;
    const passed  = score >= threshold;

    // 1. 更新chapters表的内容
    await supabase.from('chapters').update({ content, title }).eq('id', chapterId);

    // 2. 更新agent_sessions的stage_results中的writing评分
    const { data: sessionData } = await supabase
      .from('agent_sessions')
      .select('stage_results')
      .eq('id', sessionId)
      .maybeSingle();

    if (sessionData?.stage_results) {
      const sr = sessionData.stage_results as Record<string, unknown>;
      const writing = (sr.writing as { chapters?: unknown[] })?.chapters ?? [];
      const updatedChapters = (writing as { index: number }[]).map((ch) =>
        ch.index === chapterIndex
          ? { ...ch, content, score, comment, passed, retryCount: ch.retryCount ?? 0 }
          : ch,
      );
      await supabase
        .from('agent_sessions')
        .update({ stage_results: { ...sr, writing: { chapters: updatedChapters } } })
        .eq('id', sessionId);
    }

    return new Response(
      JSON.stringify({ score, comment, passed, elapsed_ms: elapsed, tokens_input: tokensIn, tokens_output: tokensOut }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return new Response(
      JSON.stringify({ error: msg }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
