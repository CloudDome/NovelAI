import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  Bot, CheckCircle2, Loader2, Circle, Zap, Star,
  ChevronUp, ChevronDown, Cpu, FileText, Hash,
  BookOpen, PenLine, SearchCheck, RefreshCw, ArrowRight,
  ThumbsUp, AlertTriangle, Users, Settings2, SkipForward,
  XCircle, RotateCcw, Palette, Layers, Plus, Trash2,
  Globe, User, MapPin, GripVertical, ChevronRight, Pencil, Save, Download, TrendingUp
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import {
  createAgentSession, updateAgentSession, updateAgentSessionStage,
  getAgentSessions, getPipelineStageConfigs,
  getCharacters, getWorldSettings, getPlotNodes,
  createChapter, updateChapter,
  createStageLog, getStageLogsBySession,
} from '@/services/api';
import type {
  AgentSession, PipelineStage, OutlineChapter, ChapterDraft,
  PipelineStageConfig, StageLog,
  ThemeConfig, EvalCriterion,
  NovelGenre, WritingStyle, WritingTone,
} from '@/types/types';
import {
  PIPELINE_STAGES,
  DEFAULT_EVAL_CRITERIA,
} from '@/types/types';
import { cn } from '@/lib/utils';
import { PanelPresenceAvatars } from '@/components/collab/PanelPresenceAvatars';

interface AgentPanelProps { projectId: string; }

// ──────────────────────────────────────────────
// 工具
// ──────────────────────────────────────────────
const delay = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

const STAGE_ICONS: Record<PipelineStage, React.ReactNode> = {
  theme:     <Palette      className="w-4 h-4" />,
  materials: <Layers       className="w-4 h-4" />,
  outline:   <BookOpen     className="w-4 h-4" />,
  writing:   <PenLine      className="w-4 h-4" />,
  review:    <SearchCheck  className="w-4 h-4" />,
};

const GENRE_OPTIONS: NovelGenre[]       = ['玄幻','仙侠','科幻','言情','悬疑','历史','都市','奇幻','恐怖','其他'];
const STYLE_OPTIONS: WritingStyle[]     = ['正统叙事','意识流','快节奏爽文','细腻写实','诗意唯美'];
const TONE_OPTIONS:  WritingTone[]      = ['热血励志','轻松幽默','沉重压抑','悬疑紧张','温情治愈'];
const THRESHOLD_OPTIONS                 = [60, 65, 70, 75, 80, 85, 90, 95];
const MAX_RETRIES                       = 3;

interface GeneratedMaterial { worlds: string[]; characters: string[]; plots: string[]; }

// ──────────────────────────────────────────────
// 子组件：步骤进度条
// ──────────────────────────────────────────────
const StepBar: React.FC<{
  currentStage: number;
  completedStages: Set<number>;
  onStageClick: (i: number) => void;
}> = ({ currentStage, completedStages, onStageClick }) => (
  <div className="flex items-stretch border-b border-border bg-card shrink-0 overflow-x-auto">
    {PIPELINE_STAGES.map((s, i) => {
      const isDone   = completedStages.has(i);
      const isActive = currentStage === i;
      return (
        <React.Fragment key={s.key}>
          {i > 0 && <div className="flex items-center shrink-0"><ChevronRight className="w-3 h-3 text-border" /></div>}
          <button
            disabled={!isDone && !isActive}
            onClick={() => (isDone || isActive) && onStageClick(i)}
            className={cn(
              'flex-1 min-w-0 flex flex-col items-center gap-1 py-2.5 px-2 transition-all whitespace-nowrap',
              isActive ? 'text-primary bg-primary/5' :
              isDone   ? 'text-chart-3 hover:bg-muted/50 cursor-pointer' :
                         'text-muted-foreground/40 cursor-default'
            )}
          >
            <div className={cn(
              'w-6 h-6 rounded-full flex items-center justify-center shrink-0 border-2 transition-all',
              isActive ? 'border-primary bg-primary text-primary-foreground' :
              isDone   ? 'border-chart-3 bg-chart-3/10 text-chart-3' :
                         'border-muted bg-muted text-muted-foreground/40'
            )}>
              {isDone ? <CheckCircle2 size={12} /> : STAGE_ICONS[s.key]}
            </div>
            <span className="text-[10px] font-semibold tracking-wide">{s.label}</span>
            {isActive && <span className="text-[9px] text-primary animate-pulse">进行中</span>}
          </button>
        </React.Fragment>
      );
    })}
  </div>
);

// ──────────────────────────────────────────────
// 子组件：阶段日志（含搜索 + 导出）
// ──────────────────────────────────────────────
const StageLogPanel: React.FC<{ logs: StageLog[]; isRunning: boolean }> = ({ logs, isRunning }) => {
  const [expanded, setExpanded] = useState(false);
  const [search, setSearch] = useState('');

  const filtered = search.trim()
    ? logs.filter(l => l.request_summary.includes(search) || l.response_summary.includes(search))
    : logs;

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `stage_logs_${Date.now()}.json`;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
    toast.success('日志已导出');
  };

  return (
    <div className="rounded-lg border border-border/60 bg-muted/20 overflow-hidden mt-4">
      <button onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between px-3 py-2 hover:bg-muted/40 transition-colors">
        <div className="flex items-center gap-2">
          <FileText className="w-3.5 h-3.5 text-muted-foreground" />
          <span className="text-xs font-semibold text-muted-foreground">模型调用日志</span>
          {isRunning && <span className="flex items-center gap-1 text-[10px] text-primary animate-pulse"><Loader2 className="w-3 h-3 animate-spin" />实时写入中</span>}
          {logs.length > 0 && <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted border border-border text-muted-foreground">{logs.reduce((s,l)=>s+l.tokens_total,0).toLocaleString()} tokens</span>}
        </div>
        {expanded ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
      </button>
      {expanded && (
        <div className="border-t border-border/60">
          {/* 搜索 + 导出 */}
          <div className="flex items-center gap-2 px-3 py-2 border-b border-border/40">
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="搜索日志内容..."
              className="h-7 text-xs flex-1"
            />
            {logs.length > 0 && (
              <button onClick={handleExportJson}
                className="text-[10px] px-2 py-1 rounded border border-border text-muted-foreground hover:text-primary hover:border-primary/40 transition-all flex items-center gap-1 shrink-0">
                <Download className="w-3 h-3" />导出 JSON
              </button>
            )}
          </div>
          <div className="divide-y divide-border/30">
            {filtered.length === 0 && !isRunning && <p className="text-xs text-muted-foreground text-center py-3">{search ? '无匹配结果' : '暂无日志记录'}</p>}
            {isRunning && filtered.length === 0 && <div className="flex items-center gap-2 px-3 py-3 text-xs text-primary animate-pulse"><Loader2 className="w-3 h-3 animate-spin" />等待模型响应...</div>}
            {filtered.map((log, idx) => (
              <div key={log.id ?? idx} className="px-3 py-2.5 space-y-2">
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="flex items-center gap-1"><Hash className="w-3 h-3 text-muted-foreground" /><span className="text-[10px] font-semibold text-muted-foreground">Token 消耗</span></div>
                  <div className="flex gap-2 flex-wrap">
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-accent/10 border border-accent/20 text-accent font-medium">输入 {log.tokens_input.toLocaleString()}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-chart-4/10 border border-chart-4/20 text-chart-4 font-medium">输出 {log.tokens_output.toLocaleString()}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 border border-primary/20 text-primary font-bold">合计 {log.tokens_total.toLocaleString()}</span>
                    {(log.elapsed_ms ?? 0) > 0 && <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted border border-border text-muted-foreground">耗时 {((log.elapsed_ms ?? 0) / 1000).toFixed(1)}s</span>}
                  </div>
                </div>
                <div><p className="text-[10px] font-semibold text-muted-foreground mb-0.5">请求摘要</p><p className="text-xs text-foreground leading-relaxed bg-muted/50 rounded px-2 py-1.5">{log.request_summary}</p></div>
                <div><p className="text-[10px] font-semibold text-muted-foreground mb-0.5">响应摘要</p><p className="text-xs text-foreground leading-relaxed bg-muted/50 rounded px-2 py-1.5">{log.response_summary}</p></div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ──────────────────────────────────────────────
// 子组件：主题配置（阶段0）
// ──────────────────────────────────────────────
const ThemeSetupView: React.FC<{
  theme: ThemeConfig;
  onChange: (t: ThemeConfig) => void;
  onStart: () => void;
  running: boolean;
}> = ({ theme, onChange, onStart, running }) => {
  const [newCriterion, setNewCriterion] = useState('');

  const set = <K extends keyof ThemeConfig>(k: K, v: ThemeConfig[K]) =>
    onChange({ ...theme, [k]: v });

  const toggleCriterion = (id: string) =>
    set('evalCriteria', theme.evalCriteria.map(c => c.id === id ? { ...c, enabled: !c.enabled } : c));

  const setWeight = (id: string, w: number) =>
    set('evalCriteria', theme.evalCriteria.map(c => c.id === id ? { ...c, weight: w } : c));

  const removeCriterion = (id: string) =>
    set('evalCriteria', theme.evalCriteria.filter(c => c.id !== id));

  const addCriterion = () => {
    const label = newCriterion.trim();
    if (!label) return;
    set('evalCriteria', [...theme.evalCriteria, { id: `custom-${Date.now()}`, label, weight: 3, enabled: true }]);
    setNewCriterion('');
  };

  return (
    <div className="space-y-5">
      {/* 基础参数 */}
      <div className="rounded-lg border border-border bg-card p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4 text-primary" />
          <h4 className="text-sm font-semibold text-foreground">基础创作参数</h4>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-foreground">小说类型</label>
            <Select value={theme.genre} onValueChange={v => set('genre', v as typeof theme.genre)}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>{GENRE_OPTIONS.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-foreground">写作风格</label>
            <Select value={theme.style} onValueChange={v => set('style', v as typeof theme.style)}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>{STYLE_OPTIONS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-foreground">故事基调</label>
            <Select value={theme.tone} onValueChange={v => set('tone', v as typeof theme.tone)}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>{TONE_OPTIONS.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-foreground">目标章节数</label>
            <Select value={String(theme.targetChapters)} onValueChange={v => set('targetChapters', Number(v))}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[5,8,10,12,15,20].map(n => <SelectItem key={n} value={String(n)}>{n} 章</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-foreground">每章目标字数</label>
            <Select value={String(theme.targetWordsPerChapter)} onValueChange={v => set('targetWordsPerChapter', Number(v))}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[1000,2000,3000,5000,8000,10000].map(n => <SelectItem key={n} value={String(n)}>{n.toLocaleString()} 字</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-foreground">故事简介 / 创作方向（可选）</label>
          <Textarea
            value={theme.synopsis}
            onChange={e => set('synopsis', e.target.value)}
            placeholder="简要描述主要人物、核心冲突或故事背景，AI 将据此生成更贴合的素材..."
            className="text-xs resize-none h-20"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-foreground flex items-center gap-1">
            <Pencil className="w-3 h-3 text-muted-foreground" />自定义 Prompt 前缀（可选）
          </label>
          <Textarea
            value={theme.promptPrefix ?? ''}
            onChange={e => set('promptPrefix' as keyof ThemeConfig, e.target.value as never)}
            placeholder="在每次模型调用前附加的自定义指令，如：请以第一人称视角写作，风格参考金庸..."
            className="text-xs resize-none h-16"
          />
          <p className="text-[10px] text-muted-foreground">此前缀将附加到所有阶段的模型调用中，可用于强制设定语气、视角或写作规范</p>
        </div>
      </div>

      {/* 自定义评审标准 */}
      <div className="rounded-lg border border-border bg-card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Star className="w-4 h-4 text-primary" />
          <h4 className="text-sm font-semibold text-foreground">自定义评审标准</h4>
          <span className="text-[10px] text-muted-foreground ml-auto">启用条数：{theme.evalCriteria.filter(c => c.enabled).length}</span>
        </div>
        <p className="text-xs text-muted-foreground">每章及整体审稿将依据以下标准进行评分，可增删并调整权重</p>
        <div className="space-y-2">
          {theme.evalCriteria.map(c => (
            <div key={c.id} className={cn(
              'flex items-center gap-2 rounded-md border px-3 py-2 transition-colors',
              c.enabled ? 'border-border bg-muted/30' : 'border-border/40 bg-muted/10 opacity-50'
            )}>
              <GripVertical className="w-3.5 h-3.5 text-muted-foreground/40 shrink-0 cursor-grab" />
              <button
                onClick={() => toggleCriterion(c.id)}
                className={cn('w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-all',
                  c.enabled ? 'border-primary bg-primary' : 'border-border bg-transparent'
                )}>
                {c.enabled && <CheckCircle2 className="w-2.5 h-2.5 text-primary-foreground" />}
              </button>
              <span className="flex-1 text-xs text-foreground min-w-0">{c.label}</span>
              {/* 权重选择 */}
              <div className="flex gap-0.5 shrink-0">
                {[1,2,3,4,5].map(w => (
                  <button key={w} onClick={() => setWeight(c.id, w)}
                    className={cn('w-4 h-4 rounded-sm text-[9px] font-bold transition-colors',
                      w <= c.weight ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                    )}>{w}</button>
                ))}
              </div>
              <button onClick={() => removeCriterion(c.id)} className="shrink-0 text-muted-foreground/40 hover:text-destructive transition-colors">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
        {/* 新增标准 */}
        <div className="flex gap-2">
          <Input
            value={newCriterion}
            onChange={e => setNewCriterion(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addCriterion()}
            placeholder="输入新评审标准，如「节奏与张力」..."
            className="h-8 text-xs flex-1"
          />
          <Button size="sm" variant="outline" onClick={addCriterion} disabled={!newCriterion.trim()} className="h-8 gap-1 shrink-0">
            <Plus className="w-3.5 h-3.5" />添加
          </Button>
        </div>
      </div>

      <Button onClick={onStart} disabled={running} className="gap-2 w-full">
        {running ? <><Loader2 className="w-4 h-4 animate-spin" />正在生成素材...</>
                 : <><Zap className="w-4 h-4" />确认并开始 AI 创作流水线</>}
      </Button>
    </div>
  );
};

// ──────────────────────────────────────────────
// 子组件：素材生成展示（阶段1）
// ──────────────────────────────────────────────
const MaterialsView: React.FC<{ materials: GeneratedMaterial | null; isRunning: boolean }> = ({ materials, isRunning }) => {
  if (!materials && isRunning) return (
    <div className="flex items-center gap-2 py-6 text-primary animate-pulse">
      <Loader2 className="w-4 h-4 animate-spin" />
      <span className="text-sm">素材 Agent 正在生成世界观、角色、情节节点...</span>
    </div>
  );
  if (!materials) return <p className="text-xs text-muted-foreground text-center py-4">素材尚未生成</p>;
  return (
    <div className="space-y-4">
      {/* 世界观 */}
      <div className="rounded-lg border border-border bg-muted/20 p-3">
        <div className="flex items-center gap-1.5 mb-2">
          <Globe className="w-3.5 h-3.5 text-primary" />
          <span className="text-xs font-semibold text-foreground">世界观设定</span>
          <span className="text-[10px] text-muted-foreground ml-auto">{materials.worlds.length} 条</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {materials.worlds.map((w, i) => (
            <span key={i} className="text-[11px] px-2 py-1 rounded-md bg-card border border-border text-foreground">{w}</span>
          ))}
        </div>
      </div>
      {/* 角色 */}
      <div className="rounded-lg border border-border bg-muted/20 p-3">
        <div className="flex items-center gap-1.5 mb-2">
          <User className="w-3.5 h-3.5 text-accent" />
          <span className="text-xs font-semibold text-foreground">主要角色</span>
          <span className="text-[10px] text-muted-foreground ml-auto">{materials.characters.length} 个</span>
        </div>
        <div className="space-y-1.5">
          {materials.characters.map((c, i) => (
            <div key={i} className="flex items-start gap-2">
              <div className="w-5 h-5 rounded-full bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0 mt-0.5">
                <span className="text-[9px] font-bold text-accent">{i+1}</span>
              </div>
              <span className="text-xs text-foreground">{c}</span>
            </div>
          ))}
        </div>
      </div>
      {/* 情节节点 */}
      <div className="rounded-lg border border-border bg-muted/20 p-3">
        <div className="flex items-center gap-1.5 mb-2">
          <MapPin className="w-3.5 h-3.5 text-chart-4" />
          <span className="text-xs font-semibold text-foreground">情节节点</span>
          <span className="text-[10px] text-muted-foreground ml-auto">{materials.plots.length} 个</span>
        </div>
        <div className="space-y-1.5">
          {materials.plots.map((p, i) => (
            <div key={i} className="flex items-start gap-2">
              <ArrowRight className="w-3 h-3 text-chart-4 mt-0.5 shrink-0" />
              <span className="text-xs text-foreground">{p}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2 text-xs text-chart-3">
        <CheckCircle2 className="w-4 h-4" />
        <span>素材已生成并将作为大纲生成的创作依据</span>
      </div>
    </div>
  );
};

// ──────────────────────────────────────────────
// 子组件：大纲展示（阶段2）
// ──────────────────────────────────────────────
const OutlineView: React.FC<{
  chapters: OutlineChapter[];
  onUpdate?: (updated: OutlineChapter[]) => void;
}> = ({ chapters, onUpdate }) => {
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState<Partial<OutlineChapter>>({});

  const startEdit = (ch: OutlineChapter) => {
    setEditing(ch.index);
    setDraft({ title: ch.title, summary: ch.summary, keyEvent: ch.keyEvent });
  };
  const saveEdit = (ch: OutlineChapter) => {
    const updated = chapters.map(c =>
      c.index === ch.index ? { ...c, ...draft } : c
    );
    onUpdate?.(updated);
    setEditing(null);
  };

  return (
    <div className="space-y-3">
      {chapters.map((ch) => (
        <div key={ch.index} className="rounded-lg border border-border bg-card p-4 hover:border-primary/30 transition-colors">
          {editing === ch.index ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-7 h-7 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                  <span className="text-xs font-bold text-primary">{ch.index + 1}</span>
                </div>
                <input
                  className="flex-1 text-sm font-semibold bg-muted border border-primary/30 rounded px-2 py-1 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  value={draft.title ?? ch.title}
                  onChange={e => setDraft(d => ({ ...d, title: e.target.value }))}
                  placeholder="章节标题"
                />
              </div>
              <textarea
                className="w-full text-xs bg-muted border border-border rounded px-2 py-1.5 text-foreground resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                rows={3}
                value={draft.summary ?? ch.summary}
                onChange={e => setDraft(d => ({ ...d, summary: e.target.value }))}
                placeholder="章节概要"
              />
              <input
                className="w-full text-xs bg-muted border border-border rounded px-2 py-1 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                value={draft.keyEvent ?? ch.keyEvent}
                onChange={e => setDraft(d => ({ ...d, keyEvent: e.target.value }))}
                placeholder="关键事件"
              />
              <div className="flex gap-2 pt-0.5">
                <button onClick={() => saveEdit(ch)}
                  className="text-xs px-3 py-1 rounded bg-primary text-primary-foreground hover:bg-primary/90 transition-colors font-medium">保存</button>
                <button onClick={() => setEditing(null)}
                  className="text-xs px-3 py-1 rounded bg-muted border border-border text-muted-foreground hover:text-foreground transition-colors">取消</button>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-3 group">
              <div className="w-8 h-8 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                <span className="text-xs font-bold text-primary">{ch.index + 1}</span>
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-semibold text-foreground mb-1">第{ch.index + 1}章 · {ch.title}</h4>
                <p className="text-xs text-muted-foreground leading-relaxed mb-2">{ch.summary}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1"><Users className="w-3 h-3 text-muted-foreground" /><span className="text-[10px] text-muted-foreground">涉及角色：</span></div>
                  {ch.characters.map((c, i) => <span key={i} className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted border border-border text-foreground">{c}</span>)}
                </div>
                <p className="text-[10px] text-primary mt-1.5 font-medium">⚡ {ch.keyEvent}</p>
              </div>
              {onUpdate && (
                <button onClick={() => startEdit(ch)}
                  className="shrink-0 p-1.5 rounded opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-foreground hover:bg-muted transition-all"
                  title="编辑此章大纲">
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

// ──────────────────────────────────────────────
// 子组件：逐章创作展示（阶段3）
// ──────────────────────────────────────────────
interface WritingViewProps {
  outline: OutlineChapter[];
  drafts: ChapterDraft[];
  currentIdx: number;
  currentRetry: number;
  isRunning: boolean;
  threshold: number;
  startFromChapter: number;
  onRetryChapter?: (chapterIndex: number) => void;
  onRescoreChapter?: (chapterIndex: number, chapterId: string, content: string, title: string, newScore: number, newComment: string, passed: boolean) => void;
  sessionId?: string;
  projectId?: string;
}

const WritingView: React.FC<WritingViewProps> = ({
  outline, drafts, currentIdx, currentRetry, isRunning, threshold,
  startFromChapter, onRetryChapter, onRescoreChapter, sessionId, projectId,
}) => {
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editContent, setEditContent] = useState('');
  const [rescoring, setRescoring] = useState<number | null>(null);

  const handleStartEdit = (ch: OutlineChapter, draft: ChapterDraft) => {
    setEditingIdx(ch.index);
    setEditContent(draft.content);
  };

  const handleSaveRescore = useCallback(async (ch: OutlineChapter, draft: ChapterDraft) => {
    if (!sessionId || !draft.chapterId) {
      toast.error('缺少章节ID或会话ID，无法重新评分');
      return;
    }
    setRescoring(ch.index);
    try {
      const { supabase } = await import('@/db/supabase');
      const { data, error } = await supabase.functions.invoke('chapter-rewrite', {
        body: {
          mode: 'rescore',
          chapterId: draft.chapterId,
          sessionId,
          chapterIndex: ch.index,
          content: editContent,
          title: ch.title,
          threshold,
        },
      });
      if (error) throw error;
      const { score, comment, passed } = data as { score: number; comment: string; passed: boolean };
      onRescoreChapter?.(ch.index, draft.chapterId, editContent, ch.title, score, comment, passed);
      setEditingIdx(null);
      toast.success(`重新评分完成：${score} 分`);
    } catch (err) {
      toast.error('重新评分失败，请重试');
      console.error(err);
    } finally {
      setRescoring(null);
    }
  }, [sessionId, editContent, threshold, onRescoreChapter]);

  return (
  <div className="space-y-3">
    {outline.map((ch) => {
      const draft    = drafts.find(d => d.index === ch.index);
      const isActive = currentIdx === ch.index && isRunning;
      const isDone   = !!draft;
      const isSkipped = ch.index < startFromChapter && !isDone && !isActive;
      const passed   = draft ? (draft.passed ?? draft.score >= threshold) : false;
      const isEditing = editingIdx === ch.index;
      return (
        <div key={ch.index} className={cn(
          'rounded-lg border p-4 transition-all',
          isActive    ? 'border-primary/60 bg-primary/5 shadow-sm' :
          isSkipped   ? 'border-dashed border-border/40 bg-muted/20 opacity-50' :
          isDone && passed  ? 'border-chart-3/40 bg-chart-3/5' :
          isDone && !passed ? 'border-yellow-500/40 bg-yellow-500/5' :
                              'border-border bg-card opacity-60'
        )}>
          <div className="flex items-start gap-3">
            <div className={cn(
              'w-8 h-8 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5',
              isActive    ? 'border-primary bg-primary/10' :
              isSkipped   ? 'border-border bg-muted' :
              isDone && passed  ? 'border-chart-3 bg-chart-3/10' :
              isDone && !passed ? 'border-yellow-500 bg-yellow-500/10' :
                                  'border-border bg-muted'
            )}>
              {isActive    ? <Loader2 className="w-4 h-4 text-primary animate-spin" />
              : isSkipped  ? <SkipForward className="w-4 h-4 text-muted-foreground" />
              : isDone && passed  ? <CheckCircle2 className="w-4 h-4 text-chart-3" />
              : isDone && !passed ? <XCircle className="w-4 h-4 text-yellow-500" />
              : <Circle className="w-4 h-4 text-muted-foreground" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <h4 className="text-sm font-semibold text-foreground">第{ch.index + 1}章 · {ch.title}</h4>
                {isDone && <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-medium border shrink-0', passed ? 'text-chart-3 bg-chart-3/10 border-chart-3/30' : 'text-yellow-600 bg-yellow-500/10 border-yellow-500/30')}>{passed ? '✓ 达标' : '⚠ 未达阈值（已接受）'}</span>}
                {isDone && (draft.retryCount ?? 0) > 0 && <span className="flex items-center gap-0.5 text-[10px] text-muted-foreground border border-border rounded-full px-1.5 py-0.5 shrink-0"><RotateCcw className="w-2.5 h-2.5" />重试 {draft.retryCount} 次</span>}
                {isDone && <div className="flex items-center gap-1 ml-auto shrink-0">
                  <Star className={cn('w-3.5 h-3.5', passed ? 'text-primary' : 'text-yellow-500')} />
                  <span className={cn('text-sm font-bold', passed ? 'text-primary' : 'text-yellow-600')}>{draft!.score}</span>
                  <span className="text-[10px] text-muted-foreground">/ {threshold}达标</span>
                  {onRetryChapter && !isRunning && !isEditing && (
                    <button
                      onClick={() => onRetryChapter(ch.index)}
                      title="重新生成本章"
                      className="ml-1 p-1 rounded text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  )}
                  {!isRunning && !isEditing && (
                    <button
                      onClick={() => handleStartEdit(ch, draft!)}
                      title="编辑内容"
                      className="p-1 rounded text-muted-foreground hover:text-accent hover:bg-accent/10 transition-all"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                </div>}
              </div>
              {isActive && <div className="space-y-1"><p className="text-xs text-primary animate-pulse">创作 Agent 正在生成本章正文...</p>{currentRetry > 0 && <p className="text-xs text-muted-foreground flex items-center gap-1"><RotateCcw className="w-3 h-3 text-yellow-500" />第 {currentRetry + 1} 次生成（前次未达阈值 {threshold} 分，自动重试）</p>}</div>}
              {isSkipped && <p className="text-xs text-muted-foreground">已跳过（从第{startFromChapter + 1}章开始写作）</p>}
              {isDone && !isEditing && <div className="space-y-2"><p className="text-xs text-muted-foreground italic">{draft!.comment}</p><div className="rounded-md bg-muted/50 border border-border/60 px-3 py-2"><p className="text-[10px] font-semibold text-muted-foreground mb-1">内容预览</p><p className="text-xs text-foreground leading-relaxed line-clamp-3">{draft!.content}</p></div></div>}
              {isDone && isEditing && (
                <div className="mt-2 space-y-2">
                  <Textarea
                    value={editContent}
                    onChange={e => setEditContent(e.target.value)}
                    className="w-full min-h-[160px] text-xs bg-background border-border text-foreground resize-y px-2"
                    placeholder="编辑章节内容..."
                  />
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      className="h-7 text-xs gap-1.5"
                      disabled={rescoring === ch.index || !editContent.trim()}
                      onClick={() => handleSaveRescore(ch, draft!)}
                    >
                      {rescoring === ch.index ? (
                        <><Loader2 className="w-3 h-3 animate-spin" />评分中...</>
                      ) : (
                        <><Save className="w-3 h-3" />保存并重新评分</>
                      )}
                    </Button>
                    <Button
                      size="sm" variant="secondary"
                      className="h-7 text-xs"
                      disabled={rescoring === ch.index}
                      onClick={() => setEditingIdx(null)}
                    >
                      取消
                    </Button>
                  </div>
                </div>
              )}
              {!isDone && !isActive && !isSkipped && <p className="text-xs text-muted-foreground">等待前序章节完成后自动开始...</p>}
            </div>
          </div>
        </div>
      );
    })}
  </div>
  );
};
// ──────────────────────────────────────────────
// 子组件：审稿展示（阶段4）含评分趋势图 + 一键应用建议
// ──────────────────────────────────────────────
interface ReviewResult { score: number; grade: string; coherence: string; characterArc: string; highlights: string[]; suggestions: string[]; criteriaScores?: { label: string; score: number }[]; }

const ScoreTrendChart: React.FC<{ drafts: ChapterDraft[] }> = ({ drafts }) => {
  const scored = drafts.filter(d => d.score != null);
  if (scored.length < 2) return null;
  const max = 100, min = 50;
  const w = 100 / (scored.length - 1);
  const pts = scored.map((d, i) => {
    const x = i * w;
    const y = 100 - ((d.score! - min) / (max - min)) * 80 - 10;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const avg = Math.round(scored.reduce((s, d) => s + d.score!, 0) / scored.length);
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
      <div className="flex items-center gap-1.5">
        <TrendingUp className="w-3.5 h-3.5 text-primary" />
        <span className="text-xs font-semibold text-foreground">各章节评分趋势</span>
        <span className="ml-auto text-[10px] text-muted-foreground">平均 {avg} 分</span>
      </div>
      <div className="relative w-full h-20">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
          <polyline points={pts} fill="none" stroke="hsl(var(--primary))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {scored.map((d, i) => {
            const x = i * w;
            const y = 100 - ((d.score! - min) / (max - min)) * 80 - 10;
            return <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r="1.5" fill="hsl(var(--primary))" vectorEffect="non-scaling-stroke" />;
          })}
        </svg>
        <div className="absolute bottom-0 left-0 right-0 flex justify-between text-[9px] text-muted-foreground px-0">
          {scored.map((_, i) => <span key={i}>{i + 1}</span>)}
        </div>
      </div>
    </div>
  );
};

const ReviewView: React.FC<{ result: ReviewResult; drafts?: ChapterDraft[] }> = ({ result: rv, drafts = [] }) => {
  const [applied, setApplied] = useState(false);
  const handleApply = () => {
    const text = rv.suggestions.map((s, i) => `${i + 1}. ${s}`).join('\n');
    navigator.clipboard.writeText(text).then(() => {
      setApplied(true);
      toast.success('已复制改进建议到剪贴板，可粘贴到章节编辑区参考修改');
      setTimeout(() => setApplied(false), 3000);
    });
  };
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-5">
        <div className="relative w-20 h-20 shrink-0">
          <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
            <circle cx="40" cy="40" r="32" fill="none" stroke="hsl(var(--muted))" strokeWidth="8" />
            <circle cx="40" cy="40" r="32" fill="none" stroke="hsl(var(--primary))" strokeWidth="8"
              strokeDasharray={`${2*Math.PI*32}`} strokeDashoffset={`${2*Math.PI*32*(1-rv.score/100)}`} strokeLinecap="round" />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xl font-bold text-primary">{rv.score}</span>
            <span className="text-[10px] text-muted-foreground">分</span>
          </div>
        </div>
        <div>
          <p className="text-lg font-bold text-foreground">{rv.grade}</p>
          <p className="text-xs text-muted-foreground mt-0.5">整体审稿综合评分</p>
          <p className="text-xs text-foreground mt-2 leading-relaxed">叙事连贯性：{rv.coherence}</p>
          <p className="text-xs text-foreground mt-1 leading-relaxed">人物弧线：{rv.characterArc}</p>
        </div>
      </div>

      {/* 评分趋势 */}
      <ScoreTrendChart drafts={drafts} />

      {/* 评审标准得分 */}
      {(rv.criteriaScores ?? []).length > 0 && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground mb-2 flex items-center gap-1"><Star className="w-3.5 h-3.5" />评审标准得分</p>
          <div className="space-y-2">
            {(rv.criteriaScores ?? []).map((cs, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="text-xs text-foreground flex-1 min-w-0 truncate">{cs.label}</span>
                <div className="w-24 h-1.5 rounded-full bg-muted overflow-hidden shrink-0">
                  <div className="h-full bg-primary rounded-full" style={{ width: `${cs.score}%` }} />
                </div>
                <span className="text-xs font-bold text-primary shrink-0 w-8 text-right">{cs.score}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div>
        <div className="flex items-center gap-1.5 mb-2"><ThumbsUp className="w-3.5 h-3.5 text-chart-3" /><p className="text-xs font-semibold text-chart-3">创作亮点</p></div>
        <div className="space-y-1.5">{(rv.highlights ?? []).map((s,i) => <div key={i} className="flex gap-2 text-xs text-foreground"><CheckCircle2 className="w-3.5 h-3.5 text-chart-3 mt-0.5 shrink-0" /><span>{s}</span></div>)}</div>
      </div>
      <div>
        <div className="flex items-center gap-1.5 mb-2">
          <AlertTriangle className="w-3.5 h-3.5 text-primary" />
          <p className="text-xs font-semibold text-primary">改进建议</p>
          {rv.suggestions?.length > 0 && (
            <button onClick={handleApply}
              className="ml-auto text-[10px] px-2 py-1 rounded border border-border text-muted-foreground hover:text-primary hover:border-primary/40 transition-all flex items-center gap-1">
              {applied ? <CheckCircle2 className="w-3 h-3 text-chart-3" /> : <ArrowRight className="w-3 h-3" />}
              {applied ? '已复制' : '一键复制建议'}
            </button>
          )}
        </div>
        <div className="space-y-1.5">{(rv.suggestions ?? []).map((s,i) => <div key={i} className="flex gap-2 text-xs text-foreground"><ArrowRight className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0" /><span>{s}</span></div>)}</div>
      </div>
    </div>
  );
};

// ──────────────────────────────────────────────
// 主组件
// ──────────────────────────────────────────────
const DEFAULT_THEME: ThemeConfig = {
  genre: '玄幻', style: '正统叙事', tone: '热血励志',
  targetChapters: 10, targetWordsPerChapter: 3000,
  synopsis: '',
  evalCriteria: DEFAULT_EVAL_CRITERIA,
};

export const AgentPanel: React.FC<AgentPanelProps> = ({ projectId }) => {
  const [sessions, setSessions]           = useState<AgentSession[]>([]);
  const [activeSession, setActiveSession] = useState<AgentSession | null>(null);
  const [running, setRunning]             = useState(false);
  const [viewStageIdx, setViewStageIdx]   = useState(0);
  const [stageConfigs, setStageConfigs]   = useState<PipelineStageConfig[]>([]);
  const [projectSummary, setProjectSummary] = useState('');

  // 主题配置
  const [themeConfig, setThemeConfig] = useState<ThemeConfig>({ ...DEFAULT_THEME, evalCriteria: [...DEFAULT_EVAL_CRITERIA] });

  // 流水线状态
  const [currentStageIdx, setCurrentStageIdx]     = useState(-1);
  const [completedStages, setCompletedStages]     = useState<Set<number>>(new Set());
  const [generatedMaterials, setGeneratedMaterials] = useState<GeneratedMaterial | null>(null);
  const [outlineChapters, setOutlineChapters]     = useState<OutlineChapter[]>([]);
  const [chapterDrafts, setChapterDrafts]         = useState<ChapterDraft[]>([]);
  const [currentChapterIdx, setCurrentChapterIdx] = useState(-1);
  const [currentRetry, setCurrentRetry]           = useState(0);
  const [reviewResult, setReviewResult]           = useState<ReviewResult | null>(null);
  const [stageLogs, setStageLogs]                 = useState<Record<string, StageLog[]>>({});
  const [activeLogStage, setActiveLogStage]       = useState<string | null>(null);

  // 写作质量门控
  const [qualityThreshold, setQualityThreshold] = useState(75);
  const [startFromChapter, setStartFromChapter] = useState(0);

  const runRef = useRef(false);

  const loadProjectSummary = async () => {
    try {
      const [chars, worlds, plots] = await Promise.all([getCharacters(projectId), getWorldSettings(projectId), getPlotNodes(projectId)]);
      const parts: string[] = [];
      if (worlds.length > 0) parts.push(`世界观：${worlds.slice(0,3).map(w=>w.title).join('、')}等 ${worlds.length} 条`);
      if (chars.length > 0)  parts.push(`角色：${chars.slice(0,4).map(c=>c.name).join('、')}等 ${chars.length} 个`);
      if (plots.length > 0)  parts.push(`情节：${plots.slice(0,2).map(p=>p.title).join('、')}等 ${plots.length} 个`);
      setProjectSummary(parts.length > 0 ? parts.join('；') : '（项目尚无素材，AI 将根据主题配置自动生成）');
      return { chars, worlds, plots };
    } catch {
      setProjectSummary('（读取项目数据失败）');
      return { chars: [], worlds: [], plots: [] };
    }
  };

  const loadSessions = async () => { const d = await getAgentSessions(projectId); setSessions(d); return d; };

  const restoreSession = async (s: AgentSession) => {
    setActiveSession(s);
    const results = (s.stage_results as Record<string, unknown>) ?? {};
    const completed = new Set<number>();
    PIPELINE_STAGES.forEach((st, i) => { if (results[st.key] !== undefined) completed.add(i); });
    setCompletedStages(completed);
    setCurrentStageIdx(s.current_stage ?? -1);
    if (results['theme'])     setThemeConfig(results['theme'] as ThemeConfig);
    if (results['materials']) setGeneratedMaterials(results['materials'] as GeneratedMaterial);
    if (results['outline'])   { const d = results['outline'] as { chapters: OutlineChapter[] }; setOutlineChapters(d.chapters ?? []); }
    if (results['writing'])   { const d = results['writing'] as { drafts: ChapterDraft[] }; setChapterDrafts(d.drafts ?? []); }
    if (results['review'])    setReviewResult(results['review'] as ReviewResult);
    const lastDone = Math.max(-1, ...Array.from(completed));
    setViewStageIdx(isFinite(lastDone) && lastDone >= 0 ? lastDone : 0);
    try {
      const logs = await getStageLogsBySession(s.id);
      const grouped: Record<string, StageLog[]> = {};
      logs.forEach(l => { if (!grouped[l.stage_key]) grouped[l.stage_key] = []; grouped[l.stage_key].push(l); });
      setStageLogs(grouped);
    } catch { /* ignore */ }
  };

  const getStageModelLabel = (stageKey: PipelineStage) => {
    const sc = stageConfigs.find(s => s.stage_key === stageKey);
    return sc?.llm_config?.name ?? '通用模型';
  };

  useEffect(() => {
    Promise.all([loadSessions(), getPipelineStageConfigs(), loadProjectSummary()])
      .then(([data, cfgs]) => { setStageConfigs(cfgs); if (data.length > 0) restoreSession(data[0]); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const appendLog = async (sessionId: string, stageKey: PipelineStage, extraRes?: string, elapsedMs?: number) => {
    if (stageKey === 'theme') return; // theme 阶段不写日志
    try {
      const saved = await createStageLog({
        session_id: sessionId, stage_key: stageKey,
        request_summary: '', response_summary: extraRes ?? '',
        tokens_input: 0, tokens_output: 0, tokens_total: 0,
        elapsed_ms: elapsedMs ?? 0,
      });
      if (saved) setStageLogs(prev => ({ ...prev, [stageKey]: [...(prev[stageKey] ?? []), saved] }));
    } catch { /* ignore */ }
  };

  const handleStart = async () => {
    if (runRef.current) return;
    toast.info('AI 管道功能正在接入中，敬请期待', { id: 'pipeline' });
    return;
  };

  const viewStage = PIPELINE_STAGES[viewStageIdx];

  return (
    <div className="flex h-full">
      {/* 历史任务列表 */}
      <div className="hidden md:flex w-44 shrink-0 flex-col border-r border-border bg-card">
        <div className="px-3 py-3 border-b border-border">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">历史任务</span>
        </div>
        <div className="flex-1 overflow-y-auto py-1">
          {sessions.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-8 px-3">暂无记录</p>
          ) : sessions.map(s => (
            <button key={s.id} onClick={() => restoreSession(s)} className={cn('w-full text-left px-3 py-2.5 border-l-2 transition-all', activeSession?.id === s.id ? 'border-l-primary bg-muted text-foreground' : 'border-l-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground')}>
              <p className="text-xs font-medium truncate">{new Date(s.created_at).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})} {new Date(s.created_at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className={cn('inline-block w-1.5 h-1.5 rounded-full shrink-0', { 'bg-chart-3': s.status==='done', 'bg-primary animate-pulse': s.status==='running'||s.status==='planning', 'bg-destructive': s.status==='failed', 'bg-muted-foreground': s.status==='pending' })} />
                <span className="text-[11px] text-muted-foreground">{s.status==='done'?'已完成':s.status==='failed'?'失败':'进行中'}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 右侧主区域 */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* 顶部标题 */}
        <div className="flex items-center gap-2 px-5 py-3 border-b border-border shrink-0">
          <Bot className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">Agent 协作工作台</span>
          <PanelPresenceAvatars panelKey="agent" />
          {activeSession && (
            <span className={cn('text-xs px-2 py-0.5 rounded-full border font-medium ml-1', { 'text-chart-3 border-chart-3/40 bg-chart-3/10': activeSession.status==='done', 'text-primary border-primary/40 bg-primary/10': activeSession.status==='running', 'text-destructive border-destructive/40 bg-destructive/10': activeSession.status==='failed', 'text-muted-foreground border-border bg-muted': activeSession.status==='pending' })}>
              {({pending:'就绪',planning:'规划中',running:'执行中',reviewing:'质检中',done:'已完成',failed:'失败'} as Record<string,string>)[activeSession.status] ?? ''}
            </span>
          )}
          {/* 素材摘要 */}
          {projectSummary && !running && (
            <span className="ml-auto text-[10px] text-muted-foreground hidden lg:block truncate max-w-xs">{projectSummary}</span>
          )}
        </div>

        {/* 进度条 */}
        {activeSession && <StepBar currentStage={currentStageIdx} completedStages={completedStages} onStageClick={setViewStageIdx} />}

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">

          {/* 启动引导（无会话时） */}
          {!activeSession && !running && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                <Bot className="w-7 h-7 text-primary" />
              </div>
              <p className="text-base font-semibold text-foreground mb-1">5 阶段 AI 创作流水线</p>
              <p className="text-sm text-muted-foreground max-w-xs mb-1">主题设置 → 素材生成 → 大纲生成 → 逐章创作 → 整体审稿</p>
              <p className="text-xs text-muted-foreground max-w-xs">请先完成下方主题配置，再启动流水线</p>
            </div>
          )}

          {/* 主题配置（阶段0，始终可见/可编辑） */}
          {(!activeSession || viewStageIdx === 0) && (
            <section>
              <div className="flex items-center gap-2 mb-3">
                <div className={cn('w-5 h-5 rounded-full flex items-center justify-center shrink-0', completedStages.has(0) ? 'bg-chart-3' : 'bg-primary')}>
                  <span className="text-xs font-bold text-white">1</span>
                </div>
                <h3 className="text-sm font-semibold text-foreground">主题设置</h3>
                {completedStages.has(0) && <CheckCircle2 className="w-4 h-4 text-chart-3" />}
                <Badge variant="outline" className="ml-auto gap-1 text-[11px] text-muted-foreground shrink-0">
                  <Settings2 className="w-3 h-3" />配置项
                </Badge>
              </div>
              <ThemeSetupView theme={themeConfig} onChange={setThemeConfig} onStart={handleStart} running={running} />
            </section>
          )}

          {/* 阶段内容区（阶段1-4） */}
          {activeSession && viewStage && viewStageIdx > 0 && (
            <section>
              <div className="flex items-center gap-2 mb-3">
                <div className={cn('w-5 h-5 rounded-full flex items-center justify-center shrink-0', completedStages.has(viewStageIdx) ? 'bg-chart-3' : 'bg-primary')}>
                  <span className="text-xs font-bold text-white">{viewStageIdx + 1}</span>
                </div>
                <h3 className="text-sm font-semibold text-foreground">{viewStage.label} · {viewStage.agentLabel}</h3>
                {completedStages.has(viewStageIdx) && <CheckCircle2 className="w-4 h-4 text-chart-3" />}
                {currentStageIdx === viewStageIdx && running && <Loader2 className="w-4 h-4 text-primary animate-spin" />}
                {/* 重新执行该阶段 */}
                {completedStages.has(viewStageIdx) && !running && viewStageIdx > 0 && (
                  <button
                    onClick={() => {
                      // 清除当前阶段及后续阶段数据，从该阶段重新执行
                      const newCompleted = new Set(Array.from(completedStages).filter(i => i < viewStageIdx));
                      setCompletedStages(newCompleted);
                      if (viewStage.key === 'materials') { setGeneratedMaterials(null); setOutlineChapters([]); setChapterDrafts([]); setReviewResult(null); }
                      if (viewStage.key === 'outline') { setOutlineChapters([]); setChapterDrafts([]); setReviewResult(null); }
                      if (viewStage.key === 'writing') { setChapterDrafts([]); setReviewResult(null); }
                      if (viewStage.key === 'review') { setReviewResult(null); }
                      handleStart();
                    }}
                    className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded border border-border text-muted-foreground hover:border-primary/40 hover:text-primary transition-all">
                    <RotateCcw className="w-3 h-3" />重新执行
                  </button>
                )}
                <Badge variant="outline" className="ml-auto gap-1 text-[11px] text-muted-foreground shrink-0">
                  <Cpu className="w-3 h-3" />{getStageModelLabel(viewStage.key)}
                </Badge>
              </div>

              <div className="rounded-lg border border-border bg-card p-4">
                <p className="text-xs text-muted-foreground mb-4">{viewStage.desc}</p>

                {/* 执行中占位（非writing/materials阶段） */}
                {currentStageIdx === viewStageIdx && running && !['writing','materials'].includes(viewStage.key) && (
                  <div className="flex items-center gap-2 py-4 text-primary">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span className="text-sm animate-pulse">{viewStage.agentLabel} 正在执行，请稍候...</span>
                  </div>
                )}

                {/* 阶段1：素材生成 */}
                {viewStage.key === 'materials' && (
                  <MaterialsView materials={generatedMaterials} isRunning={currentStageIdx === 1 && running} />
                )}

                {/* 阶段2：大纲 */}
                {viewStage.key === 'outline' && outlineChapters.length > 0 && (
                  <div className="space-y-4">
                    <OutlineView chapters={outlineChapters} onUpdate={!running ? setOutlineChapters : undefined} />
                    {completedStages.has(2) && (
                      <div className="space-y-3 pt-2 border-t border-border/60">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-chart-3 shrink-0" />
                          <span className="text-xs text-chart-3 font-medium">大纲已确认，请配置创作参数</span>
                          {!running && <Button variant="outline" size="sm" className="ml-auto gap-1 text-xs shrink-0" onClick={handleStart} disabled={running}><RefreshCw className="w-3 h-3" />重新运行</Button>}
                        </div>
                        {/* 写作配置 */}
                        {!running && (
                          <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-3">
                            <div className="flex items-center gap-1.5"><Settings2 className="w-3.5 h-3.5 text-muted-foreground" /><span className="text-xs font-semibold text-muted-foreground">逐章创作配置</span></div>
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                              <div className="space-y-1.5">
                                <label className="text-[11px] font-medium text-foreground flex items-center gap-1"><Star className="w-3 h-3 text-primary" />质量阈值</label>
                                <Select value={String(qualityThreshold)} onValueChange={v => setQualityThreshold(Number(v))}>
                                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                                  <SelectContent>{THRESHOLD_OPTIONS.map(t => <SelectItem key={t} value={String(t)}>{t} 分{t===75?'（推荐）':t>=90?'（严格）':t<=65?'（宽松）':''}</SelectItem>)}</SelectContent>
                                </Select>
                                <p className="text-[10px] text-muted-foreground">每章评分 &lt; {qualityThreshold} 分则自动重试，最多 {MAX_RETRIES} 次</p>
                              </div>
                              <div className="space-y-1.5">
                                <label className="text-[11px] font-medium text-foreground flex items-center gap-1"><SkipForward className="w-3 h-3 text-primary" />从第几章开始</label>
                                <Select value={String(startFromChapter)} onValueChange={v => setStartFromChapter(Number(v))}>
                                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                                  <SelectContent>{outlineChapters.map((_,i) => <SelectItem key={i} value={String(i)}>第 {i+1} 章{i===0?'（从头开始）':''}</SelectItem>)}</SelectContent>
                                </Select>
                                <p className="text-[10px] text-muted-foreground">{startFromChapter===0?'从第一章开始，生成全部章节':`跳过前 ${startFromChapter} 章，从第 ${startFromChapter+1} 章开始`}</p>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {viewStage.key === 'outline' && outlineChapters.length === 0 && !running && (
                  <p className="text-xs text-muted-foreground text-center py-4">等待素材生成完成后开始生成大纲...</p>
                )}

                {/* 阶段3：逐章创作 */}
                {viewStage.key === 'writing' && outlineChapters.length > 0 && (
                  <WritingView
                    outline={outlineChapters}
                    drafts={chapterDrafts}
                    currentIdx={currentChapterIdx}
                    currentRetry={currentRetry}
                    isRunning={currentStageIdx === 3 && running}
                    threshold={qualityThreshold}
                    startFromChapter={startFromChapter}
                    sessionId={activeSession?.id}
                    projectId={projectId}
                    onRetryChapter={!running ? (idx) => {
                      setChapterDrafts(prev => prev.filter(d => d.index !== idx));
                      setStartFromChapter(idx);
                      handleStart();
                    } : undefined}
                    onRescoreChapter={(idx, _chapterId, content, _title, newScore, newComment, newPassed) => {
                      setChapterDrafts(prev => prev.map(d =>
                        d.index === idx
                          ? { ...d, content, score: newScore, comment: newComment, passed: newPassed }
                          : d
                      ));
                    }}
                  />
                )}
                {viewStage.key === 'writing' && outlineChapters.length === 0 && (
                  <p className="text-xs text-muted-foreground text-center py-4">等待大纲生成完成后开始创作...</p>
                )}

                {/* 阶段4：审稿 */}
                {viewStage.key === 'review' && reviewResult && <ReviewView result={reviewResult} drafts={chapterDrafts} />}
                {viewStage.key === 'review' && !reviewResult && !running && (
                  <p className="text-xs text-muted-foreground text-center py-4">等待所有章节创作完成后开始审稿...</p>
                )}

                {/* 阶段日志 */}
                {(completedStages.has(viewStageIdx) || currentStageIdx === viewStageIdx) && viewStage.key !== 'theme' && (
                  <StageLogPanel logs={stageLogs[viewStage.key] ?? []} isRunning={activeLogStage === viewStage.key} />
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
