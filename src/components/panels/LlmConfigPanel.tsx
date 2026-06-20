import React, { useEffect, useState } from 'react';
import { Settings2, Plus, Trash2, Check, ChevronDown, ChevronUp, Loader2, Cpu, SlidersHorizontal, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { toast } from 'sonner';
import {
  getLlmConfigs, createLlmConfig, deleteLlmConfig, setDefaultLlmConfig,
  getPipelineStageConfigs, upsertPipelineStageConfig, updateLlmConfig,
} from '@/services/api';
import type { LlmConfig, LlmProvider, PipelineStageConfig } from '@/types/types';
import { LLM_PROVIDERS, PIPELINE_STAGES } from '@/types/types';
import { cn } from '@/lib/utils';
import { PanelPresenceAvatars } from '@/components/collab/PanelPresenceAvatars';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

export const LlmConfigPanel: React.FC = () => {
  const [configs, setConfigs] = useState<LlmConfig[]>([]);
  const [stageConfigs, setStageConfigs] = useState<PipelineStageConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingStage, setSavingStage] = useState<string | null>(null);
  const [expandedAdvanced, setExpandedAdvanced] = useState<string | null>(null);
  const [advancedDraft, setAdvancedDraft] = useState<Record<string, { temperature: number; top_p: number; max_tokens: number }>>({});
  const [savingAdvanced, setSavingAdvanced] = useState<string | null>(null);

  const [form, setForm] = useState<{
    name: string; provider: LlmProvider; model_name: string; api_key: string;
    temperature: number; top_p: number; max_tokens: number;
  }>({ name: '', provider: 'openai', model_name: '', api_key: '', temperature: 0.7, top_p: 0.9, max_tokens: 4096 });

  const load = async () => {
    try {
      const [cfgs, stageCfgs] = await Promise.all([getLlmConfigs(), getPipelineStageConfigs()]);
      setConfigs(cfgs);
      setStageConfigs(stageCfgs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleAdd = async () => {
    if (!form.name.trim()) { toast.error('请输入配置名称'); return; }
    if (form.provider !== 'builtin' && !form.api_key.trim()) { toast.error('请输入 API Key'); return; }
    if (!form.model_name.trim()) { toast.error('请输入模型名称'); return; }
    setSaving(true);
    try {
      await createLlmConfig({
        name: form.name.trim(), provider: form.provider,
        model_name: form.model_name.trim(), api_key: form.api_key.trim() || null,
        temperature: form.temperature, top_p: form.top_p, max_tokens: form.max_tokens,
      });
      toast.success('模型配置已添加');
      setShowAdd(false);
      setForm({ name: '', provider: 'openai', model_name: '', api_key: '', temperature: 0.7, top_p: 0.9, max_tokens: 4096 });
      await load();
    } catch { toast.error('添加失败，请重试'); }
    finally { setSaving(false); }
  };

  const handleSetDefault = async (id: string) => {
    try {
      await setDefaultLlmConfig(id);
      setConfigs(prev => prev.map(c => ({ ...c, is_default: c.id === id })));
      toast.success('已切换默认模型');
    } catch { toast.error('切换失败'); }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteLlmConfig(id);
      toast.success('配置已删除');
      await load();
    } catch { toast.error('删除失败'); }
  };

  const handleStageModelChange = async (stageKey: string, llmConfigId: string) => {
    setSavingStage(stageKey);
    try {
      const val = llmConfigId === '__builtin__' ? null : llmConfigId;
      await upsertPipelineStageConfig(stageKey, val);
      setStageConfigs(prev => prev.map(s =>
        s.stage_key === stageKey
          ? { ...s, llm_config_id: val, llm_config: val ? (configs.find(c => c.id === val) ?? null) : null }
          : s
      ));
      toast.success('阶段模型已更新');
    } catch { toast.error('更新失败，请重试'); }
    finally { setSavingStage(null); }
  };

  const toggleAdvanced = (id: string, cfg: LlmConfig) => {
    if (expandedAdvanced === id) { setExpandedAdvanced(null); return; }
    setExpandedAdvanced(id);
    setAdvancedDraft(prev => ({
      ...prev,
      [id]: { temperature: cfg.temperature ?? 0.7, top_p: cfg.top_p ?? 0.9, max_tokens: cfg.max_tokens ?? 4096 },
    }));
  };

  const handleSaveAdvanced = async (id: string) => {
    const draft = advancedDraft[id]; if (!draft) return;
    setSavingAdvanced(id);
    try {
      await updateLlmConfig(id, draft);
      setConfigs(prev => prev.map(c => c.id === id ? { ...c, ...draft } : c));
      toast.success('高级参数已保存');
      setExpandedAdvanced(null);
    } catch { toast.error('保存失败'); }
    finally { setSavingAdvanced(null); }
  };

  const providerLabel = (p: LlmProvider) => LLM_PROVIDERS.find(x => x.value === p)?.label ?? p;

  const getStageConfigId = (stageKey: string) => {
    const sc = stageConfigs.find(s => s.stage_key === stageKey);
    if (!sc || !sc.llm_config_id) return '__builtin__';
    return sc.llm_config_id;
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      {/* 标题栏 */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <Settings2 className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">大模型配置</span>
          <PanelPresenceAvatars panelKey="llm" />
        </div>
        <Button size="sm" variant="outline" className="gap-1.5 h-8" onClick={() => setShowAdd(v => !v)}>
          {showAdd ? <ChevronUp className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {showAdd ? '收起' : '添加配置'}
        </Button>
      </div>

      <div className="flex-1 px-5 py-4 space-y-5">
        {/* 添加表单 */}
        {showAdd && (
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-3">
            <p className="text-xs font-semibold text-primary mb-1">新增模型配置</p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">配置名称</label>
                <Input placeholder="例如：我的 GPT-4 配置" value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  className="h-8 text-sm bg-card" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">模型供应商</label>
                <select value={form.provider}
                  onChange={e => setForm(f => ({ ...f, provider: e.target.value as LlmProvider, api_key: '' }))}
                  className="w-full h-8 rounded-md border border-border bg-card text-sm text-foreground px-2 focus:outline-none focus:ring-1 focus:ring-primary">
                  {LLM_PROVIDERS.filter(p => p.value !== 'builtin').map(p => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">模型名称</label>
                <Input placeholder="例如：gpt-4o、qwen-max" value={form.model_name}
                  onChange={e => setForm(f => ({ ...f, model_name: e.target.value }))}
                  className="h-8 text-sm bg-card" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">API Key</label>
                <Input type="password"
                  placeholder={LLM_PROVIDERS.find(p => p.value === form.provider)?.placeholder ?? '请输入 API Key'}
                  value={form.api_key}
                  onChange={e => setForm(f => ({ ...f, api_key: e.target.value }))}
                  className="h-8 text-sm bg-card" />
              </div>
            </div>
            {/* 新增：高级参数折叠区 */}
            <details className="group">
              <summary className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none list-none hover:text-foreground transition-colors">
                <SlidersHorizontal className="w-3 h-3" />
                高级参数（可选）
                <ChevronDown className="w-3 h-3 group-open:rotate-180 transition-transform ml-auto" />
              </summary>
              <div className="mt-3 space-y-3 border-t border-border/40 pt-3">
                <AdvancedSlider label="温度 (temperature)" value={form.temperature} min={0} max={2} step={0.05}
                  onChange={v => setForm(f => ({ ...f, temperature: v }))} display={form.temperature.toFixed(2)} hint="越高越有创意，越低越精确" />
                <AdvancedSlider label="Top-P 核采样" value={form.top_p} min={0} max={1} step={0.05}
                  onChange={v => setForm(f => ({ ...f, top_p: v }))} display={form.top_p.toFixed(2)} hint="控制词汇多样性" />
                <AdvancedSlider label="最大 Token 数" value={form.max_tokens} min={512} max={16384} step={512}
                  onChange={v => setForm(f => ({ ...f, max_tokens: v }))} display={String(form.max_tokens)} hint="单次生成最大长度" />
              </div>
            </details>
            <div className="flex gap-2 pt-1">
              <Button size="sm" onClick={handleAdd} disabled={saving} className="gap-1.5 h-8">
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                保存配置
              </Button>
              <Button size="sm" variant="outline" className="h-8" onClick={() => setShowAdd(false)}>取消</Button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            {/* 模型配置列表 */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">已添加的模型</p>
              {configs.map(cfg => (
                <div key={cfg.id} className={cn(
                  'rounded-lg border transition-all',
                  cfg.is_default ? 'border-primary/40 bg-primary/5' : 'border-border bg-card hover:border-border/80'
                )}>
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className={cn('w-2 h-2 rounded-full shrink-0', cfg.is_default ? 'bg-primary' : 'bg-muted-foreground/30')} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-foreground truncate">{cfg.name}</span>
                        {cfg.is_default && <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/15 text-primary border border-primary/30 font-semibold shrink-0">当前使用</span>}
                        {cfg.is_builtin && <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border font-medium shrink-0">内置</span>}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {providerLabel(cfg.provider)}{cfg.model_name !== 'general' ? ` · ${cfg.model_name}` : ''}
                        {cfg.api_key ? ' · API Key 已配置' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!cfg.is_builtin && (
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground border border-border"
                          onClick={() => toggleAdvanced(cfg.id, cfg)}>
                          <SlidersHorizontal className="w-3 h-3" />
                          <span className="hidden md:inline">参数</span>
                        </Button>
                      )}
                      {!cfg.is_default && (
                        <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs gap-1" onClick={() => handleSetDefault(cfg.id)}>
                          <Check className="w-3 h-3" />切换
                        </Button>
                      )}
                      {!cfg.is_builtin && (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button size="sm" variant="outline" className="h-7 w-7 p-0 text-destructive hover:text-destructive hover:border-destructive/50">
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
                            <AlertDialogHeader>
                              <AlertDialogTitle>删除模型配置</AlertDialogTitle>
                              <AlertDialogDescription>确定要删除「{cfg.name}」配置吗？此操作不可撤销。</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>取消</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleDelete(cfg.id)}>删除</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      )}
                    </div>
                  </div>
                  {/* 高级参数展开区 */}
                  {expandedAdvanced === cfg.id && advancedDraft[cfg.id] && (
                    <div className="border-t border-border px-4 py-3 space-y-3 bg-muted/20">
                      <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                        <SlidersHorizontal className="w-3 h-3" />高级参数
                      </p>
                      <AdvancedSlider label="温度 (temperature)" value={advancedDraft[cfg.id].temperature} min={0} max={2} step={0.05}
                        onChange={v => setAdvancedDraft(d => ({ ...d, [cfg.id]: { ...d[cfg.id], temperature: v } }))}
                        display={advancedDraft[cfg.id].temperature.toFixed(2)} hint="越高越有创意，越低越精确" />
                      <AdvancedSlider label="Top-P 核采样" value={advancedDraft[cfg.id].top_p} min={0} max={1} step={0.05}
                        onChange={v => setAdvancedDraft(d => ({ ...d, [cfg.id]: { ...d[cfg.id], top_p: v } }))}
                        display={advancedDraft[cfg.id].top_p.toFixed(2)} hint="控制词汇多样性" />
                      <AdvancedSlider label="最大 Token 数" value={advancedDraft[cfg.id].max_tokens} min={512} max={16384} step={512}
                        onChange={v => setAdvancedDraft(d => ({ ...d, [cfg.id]: { ...d[cfg.id], max_tokens: v } }))}
                        display={String(advancedDraft[cfg.id].max_tokens)} hint="单次生成最大长度" />
                      <div className="flex gap-2 pt-1">
                        <Button size="sm" className="h-7 gap-1.5 text-xs" onClick={() => handleSaveAdvanced(cfg.id)} disabled={savingAdvanced === cfg.id}>
                          {savingAdvanced === cfg.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}保存
                        </Button>
                        <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={() => setExpandedAdvanced(null)}>取消</Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* 各阶段独立模型配置 */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Cpu className="w-3.5 h-3.5 text-primary" />
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Agent 各阶段模型配置</p>
              </div>
              <p className="text-xs text-muted-foreground -mt-1">为每个创作阶段单独指定执行模型，未指定时使用通用模型。</p>
              <div className="rounded-lg border border-border bg-card overflow-hidden">
                {PIPELINE_STAGES.map((stage, idx) => (
                  <div key={stage.key} className={cn('flex items-center gap-3 px-4 py-3', idx !== PIPELINE_STAGES.length - 1 && 'border-b border-border')}>
                    <div className="flex items-center gap-2 w-32 shrink-0">
                      <span className="text-[11px] font-mono text-muted-foreground/60 w-4 text-right shrink-0">{idx + 1}</span>
                      <span className="text-sm font-medium text-foreground">{stage.label}</span>
                    </div>
                    <p className="flex-1 min-w-0 text-xs text-muted-foreground truncate hidden md:block">{stage.agentLabel}</p>
                    <div className="flex items-center gap-2 shrink-0">
                      {savingStage === stage.key && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
                      <select value={getStageConfigId(stage.key)} onChange={e => handleStageModelChange(stage.key, e.target.value)}
                        disabled={savingStage === stage.key}
                        className="h-7 rounded-md border border-border bg-background text-xs text-foreground px-2 focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50 min-w-[120px]">
                        <option value="__builtin__">通用模型（默认）</option>
                        {configs.filter(c => !c.is_builtin).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 说明 */}
            <div className="rounded-lg border border-border bg-muted/30 px-4 py-3">
              <p className="text-xs text-muted-foreground leading-relaxed">
                💡 「通用模型」为内置免费模型，无需配置即可使用。为每个阶段配置专用模型（如创作用 MiniMax、审稿用 GLM），可获得更专业的生成效果。
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

// ── 高级参数滑块 ──────────────────────────────
const AdvancedSlider: React.FC<{
  label: string; value: number; min: number; max: number; step: number;
  onChange: (v: number) => void; display: string; hint: string;
}> = ({ label, value, min, max, step, onChange, display, hint }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between">
      <label className="text-xs text-foreground">{label}</label>
      <span className="text-xs font-mono text-primary">{display}</span>
    </div>
    <Slider min={min} max={max} step={step} value={[value]} onValueChange={([v]) => onChange(v)} className="w-full" />
    <p className="text-[10px] text-muted-foreground">{hint}</p>
  </div>
);
