import React, { useEffect, useState, useRef } from 'react';
import { Send, Sparkles, Trash2, Copy, CheckCheck, RefreshCw, ArrowRight, BookOpen, Users, Globe, Settings2, ChevronDown, ChevronRight, Undo2, Wifi, WifiOff, Plus, Pencil, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import {
  getAiConversations, addAiMessage, clearAiConversations,
  getCharacters, getWorldSettings, getChapters,
  deleteChaptersByIds, deleteCharactersByIds, deleteWorldSettingsByIds,
} from '@/services/api';
import { supabase } from '@/db/supabase';
import type { AiMessage, WorkspacePanel } from '@/types/types';
import { cn } from '@/lib/utils';
import { PanelPresenceAvatars } from '@/components/collab/PanelPresenceAvatars';
import { sendStreamRequest } from '@/lib/sse';

const LS_KEY = 'ai_writer_custom_api';
const LS_PROFILES_KEY = 'ai_writer_api_profiles';

interface CustomApiConfig {
  useCustom: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  top_p: number;
  max_tokens: number;
  wordsPerChapter: number;
}

// ── 多套配置（命名 profile）──
interface ApiProfile {
  id: string;
  name: string;
  config: CustomApiConfig;
}

const DEFAULT_CONFIG: CustomApiConfig = {
  useCustom: false, baseUrl: '', apiKey: '', model: '',
  temperature: 0.8, top_p: 0.9, max_tokens: 4000, wordsPerChapter: 400,
};

// 参数预设
const PARAM_PRESETS: { label: string; desc: string; config: Partial<CustomApiConfig> }[] = [
  { label: '创意模式', desc: '高随机性，适合头脑风暴', config: { temperature: 1.4, top_p: 0.95, max_tokens: 4000 } },
  { label: '正式模式', desc: '低随机性，适合严谨写作', config: { temperature: 0.4, top_p: 0.8, max_tokens: 4000 } },
  { label: '快速模式', desc: '短输出，适合快速测试',   config: { temperature: 0.8, top_p: 0.9, max_tokens: 1000 } },
];

function loadConfig(): CustomApiConfig {
  try { return { ...DEFAULT_CONFIG, ...JSON.parse(localStorage.getItem(LS_KEY) ?? '{}') }; } catch { return DEFAULT_CONFIG; }
}
function saveConfigToStorage(cfg: CustomApiConfig) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(cfg)); } catch { toast.error('配置保存失败'); }
}

function loadProfiles(): ApiProfile[] {
  try { return JSON.parse(localStorage.getItem(LS_PROFILES_KEY) ?? '[]'); } catch { return []; }
}
function saveProfiles(profiles: ApiProfile[]) {
  try { localStorage.setItem(LS_PROFILES_KEY, JSON.stringify(profiles)); } catch { /* ignore */ }
}

interface GenerateResult {
  type: 'chapter' | 'character' | 'world';
  count: number;
  items: Record<string, string>[];
  savedIds?: string[];
}

interface AiPanelProps {
  projectId: string;
  onInsertToChapter?: (text: string) => void;
  onNavigate?: (panel: WorkspacePanel) => void;
}

// ── 生成结果卡片（含展开预览 + 撤销）────────────────────────
const GenerateResultCard: React.FC<{
  result: GenerateResult;
  onNavigate?: (panel: WorkspacePanel) => void;
  onUndone: () => void;
}> = ({ result, onNavigate, onUndone }) => {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [undoing, setUndoing] = useState(false);

  const panelMap: Record<string, WorkspacePanel> = { chapter: 'chapters', character: 'characters', world: 'world' };
  const labelMap: Record<string, string> = { chapter: '章节', character: '角色', world: '世界观条目' };
  const iconMap: Record<string, React.ElementType> = { chapter: BookOpen, character: Users, world: Globe };
  const Icon = iconMap[result.type];
  const panel = panelMap[result.type];

  const getTitle = (item: Record<string, string>) =>
    result.type === 'character' ? item.name : item.title;

  const getPreview = (item: Record<string, string>) => {
    if (result.type === 'chapter') return item.content ?? '';
    if (result.type === 'character') {
      return [
        item.personality && `性格：${item.personality}`,
        item.appearance && `外貌：${item.appearance}`,
        item.background && `背景：${item.background}`,
      ].filter(Boolean).join('\n');
    }
    return item.content ?? '';
  };

  const handleUndo = async () => {
    if (!result.savedIds?.length) { toast.error('无法撤销：缺少记录ID'); return; }
    setUndoing(true);
    try {
      if (result.type === 'chapter') await deleteChaptersByIds(result.savedIds);
      else if (result.type === 'character') await deleteCharactersByIds(result.savedIds);
      else await deleteWorldSettingsByIds(result.savedIds);
      toast.success('已撤销此次生成');
      onUndone();
    } catch {
      toast.error('撤销失败，请重试');
    } finally {
      setUndoing(false);
    }
  };

  return (
    <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="w-4 h-4 text-primary shrink-0" />
          <span className="text-sm font-semibold text-foreground truncate">
            已生成 {result.count} 个{labelMap[result.type]}并保存
          </span>
        </div>
        <button
          onClick={handleUndo}
          disabled={undoing}
          className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-destructive transition-colors shrink-0"
          title="撤销此次生成"
        >
          {undoing ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Undo2 className="w-3 h-3" />}
          撤销
        </button>
      </div>

      {/* 逐条可展开预览 */}
      <div className="space-y-1">
        {result.items.map((item, i) => (
          <div key={i}>
            <button
              onClick={() => setExpandedIdx(expandedIdx === i ? null : i)}
              className="w-full flex items-center gap-1.5 text-left group"
            >
              <ChevronRight className={cn('w-3 h-3 text-muted-foreground shrink-0 transition-transform', expandedIdx === i && 'rotate-90')} />
              <span className="text-xs text-muted-foreground group-hover:text-foreground transition-colors truncate">
                {getTitle(item) || `第${i + 1}项`}
              </span>
            </button>
            {expandedIdx === i && (
              <div className="ml-4.5 mt-1 p-2 rounded bg-background/60 border border-border">
                <pre className="text-[11px] text-foreground/80 whitespace-pre-wrap font-sans leading-relaxed max-h-40 overflow-y-auto">
                  {getPreview(item) || '（暂无内容）'}
                </pre>
              </div>
            )}
          </div>
        ))}
      </div>

      {onNavigate && (
        <button
          onClick={() => onNavigate(panel)}
          className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium transition-colors"
        >
          <ArrowRight className="w-3 h-3" />
          前往查看并编辑
        </button>
      )}
    </div>
  );
};

// ── 模型配置面板（多套 profile + 参数预设 + 测试连接）────────────────────
const ApiConfigPanel: React.FC<{ onSaved: () => void }> = ({ onSaved }) => {
  const [draft, setDraft] = useState<CustomApiConfig>(loadConfig);
  const [advOpen, setAdvOpen] = useState(false);
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'ok' | 'fail'>('idle');
  const [testMsg, setTestMsg] = useState('');
  const [profiles, setProfiles] = useState<ApiProfile[]>(loadProfiles);
  const [profileName, setProfileName] = useState('');
  const [showProfiles, setShowProfiles] = useState(false);

  const handleSave = () => {
    if (draft.useCustom && (!draft.baseUrl.trim() || !draft.apiKey.trim() || !draft.model.trim())) {
      toast.error('请完整填写 API Base URL、API Key 和模型名称'); return;
    }
    saveConfigToStorage(draft);
    toast.success('模型配置已保存');
    onSaved();
  };

  const handleSaveProfile = () => {
    const name = profileName.trim();
    if (!name) { toast.error('请输入配置名称'); return; }
    const newProfiles = [...profiles, { id: `p-${Date.now()}`, name, config: draft }];
    setProfiles(newProfiles); saveProfiles(newProfiles); setProfileName('');
    toast.success(`配置"${name}"已保存`);
  };

  const handleLoadProfile = (p: ApiProfile) => {
    setDraft({ ...p.config }); toast.success(`已加载配置"${p.name}"`);
  };

  const handleDeleteProfile = (id: string) => {
    const newProfiles = profiles.filter(p => p.id !== id);
    setProfiles(newProfiles); saveProfiles(newProfiles);
  };

  const handleTest = async () => {
    if (!draft.baseUrl.trim() || !draft.apiKey.trim() || !draft.model.trim()) {
      toast.error('请先填写 API Base URL、API Key 和模型名称'); return;
    }
    setTestStatus('testing'); setTestMsg('');
    const t0 = Date.now();
    try {
      const url = draft.baseUrl.replace(/\/$/, '') + '/chat/completions';
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${draft.apiKey}` },
        body: JSON.stringify({ model: draft.model, messages: [{ role: 'user', content: '你好' }], stream: false, max_tokens: 10 }),
        signal: AbortSignal.timeout(15000),
      });
      if (!resp.ok) { const txt = await resp.text(); throw new Error(`HTTP ${resp.status}: ${txt.slice(0, 100)}`); }
      setTestStatus('ok'); setTestMsg(`响应耗时 ${Date.now() - t0}ms`);
    } catch (err) { setTestStatus('fail'); setTestMsg(String(err).slice(0, 80)); }
  };

  const apiPresets = [
    { label: 'OpenAI GPT-4o', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o' },
    { label: 'Claude 3.5',    baseUrl: 'https://api.anthropic.com/v1', model: 'claude-3-5-sonnet-20241022' },
    { label: '通义千问',       baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
    { label: 'DeepSeek',      baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  ];

  const savedCfg = loadConfig();

  return (
    <div className="px-4 py-3 border-b border-border bg-muted/30 space-y-3 max-h-[60vh] overflow-y-auto">
      {/* 模式切换 */}
      <div className="flex items-center gap-3">
        {(['built', 'custom'] as const).map(mode => (
          <button key={mode} onClick={() => setDraft(d => ({ ...d, useCustom: mode === 'custom' }))}
            className={cn('px-3 py-1.5 rounded-full text-xs font-medium border transition-all',
              (mode === 'custom') === draft.useCustom
                ? 'bg-primary text-primary-foreground border-primary'
                : 'border-border text-muted-foreground hover:border-primary/50')}>
            {mode === 'built' ? '内置模型（免费）' : '自定义 API'}
          </button>
        ))}
      </div>

      {draft.useCustom && (
        <div className="space-y-2.5">
          {/* 快速填入预设 */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] text-muted-foreground shrink-0">快速填入：</span>
            {apiPresets.map(p => (
              <button key={p.label} onClick={() => setDraft(d => ({ ...d, baseUrl: p.baseUrl, model: p.model }))}
                className="text-[10px] px-2 py-0.5 rounded border border-border hover:border-primary/60 hover:text-primary text-muted-foreground transition-all">
                {p.label}
              </button>
            ))}
          </div>

          {/* 参数预设 */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] text-muted-foreground shrink-0">参数预设：</span>
            {PARAM_PRESETS.map(p => (
              <button key={p.label} onClick={() => setDraft(d => ({ ...d, ...p.config }))} title={p.desc}
                className="text-[10px] px-2 py-0.5 rounded border border-border hover:border-primary/60 hover:text-primary text-muted-foreground transition-all">
                {p.label}
              </button>
            ))}
          </div>

          {/* 基础字段 */}
          <div className="space-y-2">
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">API Base URL</Label>
              <Input value={draft.baseUrl} onChange={e => setDraft(d => ({ ...d, baseUrl: e.target.value }))}
                placeholder="https://api.openai.com/v1" className="h-8 text-xs" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">API Key</Label>
              <Input type="password" value={draft.apiKey} onChange={e => setDraft(d => ({ ...d, apiKey: e.target.value }))}
                placeholder="sk-..." className="h-8 text-xs" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">模型名称</Label>
              <Input value={draft.model} onChange={e => setDraft(d => ({ ...d, model: e.target.value }))}
                placeholder="gpt-4o / claude-3-5-sonnet / deepseek-chat" className="h-8 text-xs" />
            </div>
          </div>

          {/* 高级参数 */}
          <div>
            <button onClick={() => setAdvOpen(o => !o)}
              className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors">
              <ChevronRight className={cn('w-3 h-3 transition-transform', advOpen && 'rotate-90')} />高级参数
            </button>
            {advOpen && (
              <div className="mt-2 space-y-2 pl-1">
                {[
                  { key: 'temperature' as const, label: '温度 (temperature)', min: 0, max: 2, step: 0.1, fmt: (v: number) => v.toFixed(1) },
                  { key: 'top_p' as const,       label: '多样性 (top_p)',      min: 0, max: 1, step: 0.05, fmt: (v: number) => v.toFixed(2) },
                ].map(({ key, label, min, max, step, fmt }) => (
                  <div key={key} className="flex items-center gap-3">
                    <Label className="text-[10px] text-muted-foreground w-20 shrink-0">{label}</Label>
                    <input type="range" min={min} max={max} step={step} value={draft[key] as number}
                      onChange={e => setDraft(d => ({ ...d, [key]: parseFloat(e.target.value) }))}
                      className="flex-1 h-1.5 accent-primary" />
                    <span className="text-[10px] text-foreground w-8 text-right">{fmt(draft[key] as number)}</span>
                  </div>
                ))}
                <div className="flex items-center gap-3">
                  <Label className="text-[10px] text-muted-foreground w-20 shrink-0">最大长度 (tokens)</Label>
                  <input type="number" min={100} max={8000} step={100} value={draft.max_tokens}
                    onChange={e => setDraft(d => ({ ...d, max_tokens: Math.max(100, Math.min(8000, parseInt(e.target.value) || 4000)) }))}
                    className="flex-1 h-7 px-2 text-xs rounded border border-border bg-background text-foreground" />
                </div>
              </div>
            )}
          </div>

          {/* 多套配置管理 */}
          <div>
            <button onClick={() => setShowProfiles(v => !v)}
              className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors">
              <ChevronRight className={cn('w-3 h-3 transition-transform', showProfiles && 'rotate-90')} />
              配置管理{profiles.length > 0 && ` (${profiles.length} 套)`}
            </button>
            {showProfiles && (
              <div className="mt-2 space-y-2 pl-1">
                {profiles.length > 0 && (
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {profiles.map(p => (
                      <div key={p.id} className="flex items-center gap-2 px-2 py-1.5 rounded border border-border bg-muted/30">
                        <span className="flex-1 text-[10px] text-foreground truncate">{p.name}</span>
                        <span className="text-[10px] text-muted-foreground truncate max-w-[6rem]">{p.config.model || '内置'}</span>
                        <button onClick={() => handleLoadProfile(p)} className="text-[10px] text-primary hover:text-primary/80 shrink-0">加载</button>
                        <button onClick={() => handleDeleteProfile(p.id)} className="text-[10px] text-muted-foreground hover:text-destructive shrink-0">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <Input value={profileName} onChange={e => setProfileName(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleSaveProfile()}
                    placeholder="为当前配置命名后保存..." className="h-7 text-xs flex-1" />
                  <button onClick={handleSaveProfile}
                    className="text-[10px] px-2.5 py-1 rounded border border-border hover:border-primary/60 hover:text-primary text-muted-foreground transition-all shrink-0 flex items-center gap-1">
                    <Plus className="w-3 h-3" />保存
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 测试连接 */}
          {testStatus !== 'idle' && (
            <div className={cn('flex items-center gap-1.5 text-[10px]',
              testStatus === 'ok' ? 'text-green-600 dark:text-green-400' : testStatus === 'fail' ? 'text-destructive' : 'text-muted-foreground')}>
              {testStatus === 'testing' && <RefreshCw className="w-3 h-3 animate-spin" />}
              {testStatus === 'ok'      && <Wifi className="w-3 h-3" />}
              {testStatus === 'fail'    && <WifiOff className="w-3 h-3" />}
              {testStatus === 'testing' ? '测试中...' : testStatus === 'ok' ? `✓ 连接成功 · ${testMsg}` : `✗ 连接失败 · ${testMsg}`}
            </div>
          )}
        </div>
      )}

      {/* 每章字数目标（始终可见） */}
      <div className="pt-1 space-y-1.5">
        <div className="flex items-center justify-between">
          <Label className="text-[10px] text-muted-foreground">每章字数目标（影响进度条）</Label>
          <span className="text-[10px] text-foreground font-medium">{draft.wordsPerChapter.toLocaleString()} 字</span>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="range" min={200} max={3000} step={100}
            value={draft.wordsPerChapter}
            onChange={e => setDraft(d => ({ ...d, wordsPerChapter: parseInt(e.target.value) }))}
            className="flex-1 h-1.5 accent-primary"
          />
        </div>
        <div className="flex justify-between text-[10px] text-muted-foreground px-0.5">
          {[200, 500, 1000, 2000, 3000].map(v => (
            <button key={v} onClick={() => setDraft(d => ({ ...d, wordsPerChapter: v }))}
              className={cn('hover:text-primary transition-colors', draft.wordsPerChapter === v && 'text-primary font-medium')}>
              {v >= 1000 ? `${v / 1000}k` : v}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] text-muted-foreground truncate">
          {savedCfg.useCustom && savedCfg.model ? `当前：${savedCfg.model}` : '当前：内置文心大模型'}
        </p>
        <div className="flex items-center gap-2 shrink-0">
          {draft.useCustom && (
            <button onClick={handleTest} disabled={testStatus === 'testing'}
              className="text-[10px] px-2 py-1 rounded border border-border text-muted-foreground hover:border-primary/60 hover:text-primary transition-all disabled:opacity-50">
              测试连接
            </button>
          )}
          <Button size="sm" className="h-7 text-xs px-3" onClick={handleSave}>保存</Button>
        </div>
      </div>
    </div>
  );
};

// ── 主面板 ───────────────────────────────────────────────────
export const AiPanel: React.FC<AiPanelProps> = ({ projectId, onInsertToChapter, onNavigate }) => {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [generateResults, setGenerateResults] = useState<Record<string, GenerateResult>>({});
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  // 章节生成进度：{ msgId, chars, estimated }
  const [chapterProgress, setChapterProgress] = useState<{ msgId: string; chars: number; estimated: number } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const load = async () => {
    try { setMessages(await getAiConversations(projectId)); } catch { toast.error('加载对话失败'); }
  };

  useEffect(() => { load(); }, [projectId]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  /** 判断是否为内容生成意图（生成章节/角色/世界观） */
  const isGenerateIntent = (msg: string) =>
    /章节|章|写作|正文|内容|故事|角色|人物|人设|角色档案|世界观|设定|背景|地理|魔法|体系|文化/.test(msg);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending) return;
    setInput('');
    setSending(true);

    const tempUserId = 'tmp-user-' + Date.now();
    const tempAiId   = 'tmp-ai-'   + Date.now();
    setMessages(prev => [...prev,
      { id: tempUserId, project_id: projectId, role: 'user',      content: text,       created_at: new Date().toISOString() },
      { id: tempAiId,   project_id: projectId, role: 'assistant', content: '思考中...', created_at: new Date().toISOString() },
    ]);

    try {
      await addAiMessage(projectId, 'user', text);

      const apiCfg = loadConfig();
      const useCustom = apiCfg.useCustom && apiCfg.baseUrl && apiCfg.apiKey && apiCfg.model;

      // 静默读取上下文
      let contextCharacters: unknown[] = [];
      let contextWorldSettings: unknown[] = [];
      let contextChapters: unknown[] = [];
      try {
        const [chars, worlds, chapters] = await Promise.all([
          getCharacters(projectId), getWorldSettings(projectId), getChapters(projectId),
        ]);
        const LIMIT = 200;
        const trunc = (s: string) => s.length > LIMIT ? s.slice(0, LIMIT) + '…' : s;
        if (chars.length)    contextCharacters    = chars.slice(0, 10).map(c => ({ name: c.name, personality: trunc(c.personality ?? ''), background: trunc(c.background ?? '') }));
        if (worlds.length)   contextWorldSettings = worlds.slice(0, 10).map(w => ({ category: w.category, title: w.title, content: trunc(w.content ?? '') }));
        if (chapters.length) contextChapters      = chapters.slice(-8).map(ch => ({ title: ch.title, summary: trunc((ch.content ?? '').slice(0, 100)) }));
      } catch { /* 忽略 */ }

      // ── 内容生成（章节/角色/世界观）：SSE 流式预览 + 自动存库 ──────────
      if (isGenerateIntent(text)) {
        const body: Record<string, unknown> = { projectId, userMessage: text, stream: true };
        if (useCustom) {
          body.customApi = {
            baseUrl: apiCfg.baseUrl, apiKey: apiCfg.apiKey, model: apiCfg.model,
            temperature: apiCfg.temperature, top_p: apiCfg.top_p, max_tokens: apiCfg.max_tokens,
          };
        }
        if (contextCharacters.length)    body.contextCharacters    = contextCharacters;
        if (contextWorldSettings.length) body.contextWorldSettings = contextWorldSettings;
        if (contextChapters.length)      body.contextChapters      = contextChapters;

        abortRef.current = new AbortController();
        // 清空占位，准备流式填充
        setMessages(prev => prev.map(m => m.id === tempAiId ? { ...m, content: '' } : m));

        // 若为章节生成，初始化进度条
        const isChapter = /章节|章|写作|正文|内容|故事/.test(text);
        if (isChapter) {
          const numMatch = text.match(/(\d+)\s*[个章篇]/);
          const chCount = numMatch ? Math.min(parseInt(numMatch[1], 10), 10) : 1;
          const wordsPerChapter = loadConfig().wordsPerChapter ?? 400;
          setChapterProgress({ msgId: tempAiId, chars: 0, estimated: chCount * wordsPerChapter });
        }

        const supabaseUrl  = import.meta.env.VITE_SUPABASE_URL as string;
        const supabaseAnon = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
        let streamedPreview = '';
        let finalSummary = '';

        await sendStreamRequest({
          functionUrl: `${supabaseUrl}/functions/v1/ai-writer`,
          requestBody: body,
          supabaseAnonKey: supabaseAnon,
          signal: abortRef.current.signal,
          onData: (data) => {
            if (data === '[DONE]') return;
            try {
              const parsed = JSON.parse(data);
              if (parsed.type === 'progress') {
                streamedPreview += parsed.chunk ?? '';
                setMessages(prev => prev.map(m =>
                  m.id === tempAiId ? { ...m, content: streamedPreview } : m,
                ));
                // 实时更新字数（去除空白）
                if (isChapter) {
                  const chars = streamedPreview.replace(/\s/g, '').length;
                  setChapterProgress(prev => prev ? { ...prev, chars } : null);
                }
              } else if (parsed.type === 'result') {
                const d = parsed.data;
                const typeLabel: Record<string, string> = { chapter: '章节', character: '角色', world: '世界观条目' };
                finalSummary = `已为您生成并保存了 ${d.count} 个${typeLabel[d.type]}，可预览各条目内容或点击跳转按钮查看完整列表。`;
                setMessages(prev => prev.map(m =>
                  m.id === tempAiId ? { ...m, content: finalSummary } : m,
                ));
                const gr: GenerateResult = { type: d.type, count: d.count, items: d.items ?? [], savedIds: d.savedIds ?? [] };
                setGenerateResults(prev => ({ ...prev, [tempAiId]: gr }));
                setChapterProgress(null);
              } else if (parsed.type === 'error') {
                toast.error('生成失败：' + (parsed.message ?? '未知错误'));
                setMessages(prev => prev.filter(m => m.id !== tempUserId && m.id !== tempAiId));
                setChapterProgress(null);
              }
            } catch { /* 跳过无法解析的帧 */ }
          },
          onComplete: async () => {
            setChapterProgress(null);
            await addAiMessage(projectId, 'assistant', finalSummary || streamedPreview);
            await load();
            setSending(false);
          },
          onError: async (err) => {
            setChapterProgress(null);
            if (!abortRef.current?.signal.aborted) {
              toast.error('生成失败：' + err.message);
              setMessages(prev => prev.filter(m => m.id !== tempUserId && m.id !== tempAiId));
            }
            setSending(false);
          },
        });
        return;
      }

      // ── 自定义 API 纯对话回退（非生成意图）────────────────────────────
      if (useCustom) {
        const body: Record<string, unknown> = { projectId, userMessage: text };
        body.customApi = {
          baseUrl: apiCfg.baseUrl, apiKey: apiCfg.apiKey, model: apiCfg.model,
          temperature: apiCfg.temperature, top_p: apiCfg.top_p, max_tokens: apiCfg.max_tokens,
        };
        if (contextCharacters.length)    body.contextCharacters    = contextCharacters;
        if (contextWorldSettings.length) body.contextWorldSettings = contextWorldSettings;
        if (contextChapters.length)      body.contextChapters      = contextChapters;
        const { data, error } = await supabase.functions.invoke('ai-writer', { body });
        if (error) { const msg = await error?.context?.text?.(); throw new Error(msg || error.message); }
        const aiReply = data?.type === 'chat' ? (data.reply ?? '感谢您的问题！') : 'AI返回内容异常，请重试。';
        await addAiMessage(projectId, 'assistant', aiReply);
        await load();
        return;
      }

      // ── 普通对话：使用文心 SSE 流式输出 ────────────────────────────────
      abortRef.current = new AbortController();

      // 构建对话上下文系统提示
      let systemPrompt = '你是专业小说创作顾问，请根据用户的创作问题给出专业、具体的建议。';
      if (contextCharacters.length || contextWorldSettings.length || contextChapters.length) {
        const parts: string[] = [];
        if (contextCharacters.length)    parts.push(`已有角色：${(contextCharacters as {name:string}[]).map(c => c.name).join('、')}`);
        if (contextWorldSettings.length) parts.push(`世界观条目：${(contextWorldSettings as {title:string}[]).map(w => w.title).join('、')}`);
        if (contextChapters.length)      parts.push(`近期章节：${(contextChapters as {title:string}[]).map(c => c.title).join('、')}`);
        systemPrompt += '\n当前项目信息：' + parts.join('；');
      }

      const wenxinMessages = [
        { role: 'system', content: systemPrompt },
        { role: 'user',   content: text },
      ];

      let streamedContent = '';
      // 立即更新 AI 占位消息为空，准备流式填充
      setMessages(prev => prev.map(m => m.id === tempAiId ? { ...m, content: '' } : m));

      const supabaseUrl  = import.meta.env.VITE_SUPABASE_URL as string;
      const supabaseAnon = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

      await sendStreamRequest({
        functionUrl: `${supabaseUrl}/functions/v1/wenxin-text-generation`,
        requestBody: { messages: wenxinMessages },
        supabaseAnonKey: supabaseAnon,
        signal: abortRef.current.signal,
        onData: (data) => {
          if (data === '[DONE]') return;
          try {
            const parsed = JSON.parse(data);
            const chunk  = parsed.choices?.[0]?.delta?.content ?? '';
            if (!chunk) return;
            streamedContent += chunk;
            setMessages(prev => prev.map(m =>
              m.id === tempAiId ? { ...m, content: streamedContent } : m,
            ));
          } catch { /* 跳过无法解析的帧 */ }
        },
        onComplete: async () => {
          const finalReply = streamedContent || '抱歉，未能获取到回复，请重试。';
          await addAiMessage(projectId, 'assistant', finalReply);
          await load();
          setSending(false);
        },
        onError: async (err) => {
          if (!abortRef.current?.signal.aborted) {
            toast.error('AI 回复失败：' + err.message);
            setMessages(prev => prev.filter(m => m.id !== tempUserId && m.id !== tempAiId));
          }
          setSending(false);
        },
      });
      // 注意：setSending(false) 已在 onComplete/onError 中调用，此处不再调用
      return;
    } catch (err) {
      toast.error('发送失败：' + String(err));
      setMessages(prev => prev.filter(m => m.id !== tempUserId && m.id !== tempAiId));
      setSending(false);
    }
    setSending(false);
  };

  const handleAbort = () => {
    abortRef.current?.abort();
    setSending(false);
  };

  const handleClear = async () => {
    try { await clearAiConversations(projectId); setMessages([]); setGenerateResults({}); toast.success('对话已清空'); }
    catch { toast.error('清空失败'); }
  };

  const handleCopy = (id: string, content: string) => {
    navigator.clipboard.writeText(content);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
    toast.success('已复制');
  };

  const activeCfg = loadConfig();
  const modelLabel = activeCfg.useCustom && activeCfg.model ? activeCfg.model : '内置模型';

  const QUICK_HINTS = [
    { label: '生成3个角色', desc: '自动创建并填充到角色面板' },
    { label: '生成5个章节', desc: '自动写入章节编辑面板' },
    { label: '生成世界观设定', desc: '自动填充到世界观面板' },
    { label: '帮我写一段打斗场景', desc: '获取创作灵感与建议' },
  ];

  return (
    <div className="flex flex-col h-full">
      {/* 顶部标题栏 */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-border shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-primary shrink-0" />
          <span className="text-sm font-semibold text-foreground">AI 写作助手</span>
          <span className="text-[10px] text-muted-foreground border border-border rounded-full px-2 py-0.5 truncate max-w-24">{modelLabel}</span>
          <PanelPresenceAvatars panelKey="ai" />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setConfigOpen(o => !o)}
            title="模型配置"
            className={cn('flex items-center gap-1 text-xs px-2 py-1 rounded border transition-all',
              configOpen ? 'border-primary text-primary bg-primary/5' : 'border-border text-muted-foreground hover:border-primary/50 hover:text-foreground')}
          >
            <Settings2 className="w-3.5 h-3.5" />
            <ChevronDown className={cn('w-3 h-3 transition-transform', configOpen && 'rotate-180')} />
          </button>
          {messages.length > 0 && (
            <>
              <button onClick={() => {
                const text = messages.map(m => `[${m.role === 'user' ? '我' : 'AI'}] ${m.content}`).join('\n\n');
                const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a'); a.href = url; a.download = `ai_chat_${Date.now()}.txt`;
                document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
                toast.success('对话已导出');
              }} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors" title="导出对话">
                <Download className="w-3.5 h-3.5" />
              </button>
              <button onClick={handleClear} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
                <Trash2 className="w-3.5 h-3.5" />清空
              </button>
            </>
          )}
        </div>
      </div>

      {/* 模型配置面板 */}
      {configOpen && <ApiConfigPanel onSaved={() => setConfigOpen(false)} />}

      {/* 消息区 */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center py-12">
            <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mb-4">
              <Sparkles className="w-6 h-6 text-primary" />
            </div>
            <p className="text-sm font-medium text-foreground mb-1">AI 写作助手</p>
            <p className="text-xs text-muted-foreground max-w-xs mb-6">
              发出指令，AI 自动生成章节、角色、世界观内容并填充到对应页签，也可获取创作灵感与建议
            </p>
            <div className="grid grid-cols-1 gap-2 w-full max-w-xs">
              {QUICK_HINTS.map(({ label, desc }) => (
                <button key={label} onClick={() => setInput(label)}
                  className="text-left px-3 py-2.5 rounded-lg border border-border hover:border-primary/50 hover:bg-primary/5 transition-all group">
                  <p className="text-xs font-medium text-foreground group-hover:text-primary transition-colors">{label}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">{desc}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={cn('flex gap-3', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
            {msg.role === 'assistant' && (
              <div className="w-7 h-7 rounded-full bg-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
              </div>
            )}
            <div className={cn(
              'max-w-[82%] rounded-lg px-3 py-2.5 text-sm space-y-2',
              msg.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-card border border-border text-foreground'
            )}>
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
                {msg.content === '思考中...'
                  ? <span className="flex items-center gap-1.5"><RefreshCw className="w-3 h-3 animate-spin text-muted-foreground" /><span className="text-muted-foreground text-xs">思考中...</span></span>
                  : msg.content}
              </pre>

              {/* 章节生成进度条：仅在流式生成中显示 */}
              {msg.role === 'assistant' && chapterProgress?.msgId === msg.id && (() => {
                const { chars, estimated } = chapterProgress;
                const pct = Math.min(Math.round((chars / estimated) * 100), 99);
                return (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        章节生成中…
                      </span>
                      <span>{chars.toLocaleString()} / 约 {estimated.toLocaleString()} 字</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })()}

              {msg.role === 'assistant' && generateResults[msg.id] && (
                <GenerateResultCard
                  result={generateResults[msg.id]}
                  onNavigate={onNavigate}
                  onUndone={() => setGenerateResults(prev => { const n = { ...prev }; delete n[msg.id]; return n; })}
                />
              )}

              {msg.role === 'assistant' && msg.content !== '思考中...' && (
                <div className="flex items-center gap-2 pt-1.5 border-t border-border">
                  <button onClick={() => handleCopy(msg.id, msg.content)}
                    className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
                    {copiedId === msg.id ? <CheckCheck className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    复制
                  </button>
                  {onInsertToChapter && (
                    <button onClick={() => { onInsertToChapter(msg.content); toast.success('已插入到章节编辑区'); }}
                      className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors">
                      插入章节
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* 输入区 */}
      <div className="shrink-0 px-4 py-3 border-t border-border">
        <div className="flex gap-2 items-end">
          <Textarea
            placeholder="输入指令（如：生成3个角色、生成5个章节、生成世界观设定）..."
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
            className="flex-1 min-h-[72px] max-h-36 resize-none bg-muted border-border text-foreground placeholder:text-muted-foreground text-sm"
            rows={3}
          />
          <Button
            onClick={sending ? handleAbort : handleSend}
            disabled={!sending && !input.trim()}
            size="sm"
            className={cn('shrink-0 h-9 w-9 p-0', sending && 'bg-destructive hover:bg-destructive/90 text-destructive-foreground')}
            title={sending ? '停止生成' : '发送'}
          >
            {sending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mt-1.5">
          {sending ? '生成中…点击红色按钮可停止' : 'Enter 发送 · Shift+Enter 换行'}
        </p>
      </div>
    </div>
  );
};
