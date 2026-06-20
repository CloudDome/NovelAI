import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Plus, Pencil, Trash2, List, Clock, Users, GitBranch, ChevronUp, ChevronDown, Upload, Loader2, Sparkles, Check, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { getPlotNodes, createPlotNode, updatePlotNode, deletePlotNode, getCharacters, reorderPlotNodes } from '@/services/api';
import type { PlotNode, Character } from '@/types/types';
import { cn } from '@/lib/utils';
import { PanelPresenceAvatars } from '@/components/collab/PanelPresenceAvatars';
import { useAiFileParse } from '@/hooks/use-ai-file-parse';

interface PlotPanelProps {
  projectId: string;
}

type PlotForm = Pick<PlotNode, 'title' | 'description' | 'involved_characters' | 'timeline_position'>;
const EMPTY_FORM: PlotForm = { title: '', description: '', involved_characters: [], timeline_position: '' };
type ViewMode = 'list' | 'timeline';

type PlotEntry = {
  title: string;
  description: string;
  involved_characters: string[];
  timeline_position: string;
};

export const PlotPanel: React.FC<PlotPanelProps> = ({ projectId }) => {
  const [nodes, setNodes] = useState<PlotNode[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<PlotNode | null>(null);
  const [form, setForm] = useState<PlotForm>(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState<PlotNode | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('timeline');

  // 导入相关
  const [importPreview, setImportPreview] = useState<PlotEntry[] | null>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [savingImport, setSavingImport] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // AI 解析 hook
  const { parseFile, parsing, parseStep, steps } = useAiFileParse();

  const load = async () => {
    try {
      const [nodesData, charsData] = await Promise.all([
        getPlotNodes(projectId),
        getCharacters(projectId),
      ]);
      setNodes(nodesData);
      setCharacters(charsData);
    } catch {
      toast.error('加载情节数据失败');
    }
  };

  useEffect(() => { load(); }, [projectId]);

  const openCreate = () => { setEditTarget(null); setForm(EMPTY_FORM); setDialogOpen(true); };
  const openEdit = (n: PlotNode) => {
    setEditTarget(n);
    setForm({ title: n.title, description: n.description, involved_characters: n.involved_characters, timeline_position: n.timeline_position });
    setDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!form.title.trim()) { toast.error('请输入情节标题'); return; }
    setSubmitting(true);
    try {
      if (editTarget) { await updatePlotNode(editTarget.id, form); toast.success('情节节点已更新'); }
      else { await createPlotNode(projectId, form); toast.success('情节节点创建成功'); }
      setDialogOpen(false);
      await load();
    } catch { toast.error('操作失败'); }
    finally { setSubmitting(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deletePlotNode(deleteTarget.id);
      toast.success('情节节点已删除');
      setDeleteTarget(null);
      await load();
    } catch { toast.error('删除失败'); }
  };

  const handleMove = useCallback(async (id: string, dir: 'up' | 'down') => {
    const idx = nodes.findIndex(n => n.id === id);
    if (idx < 0) return;
    if (dir === 'up' && idx === 0) return;
    if (dir === 'down' && idx === nodes.length - 1) return;
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
    const next = [...nodes];
    [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
    setNodes(next);
    try { await reorderPlotNodes(next.map(n => n.id)); }
    catch { toast.error('排序保存失败'); await load(); }
  }, [nodes]);

  const toggleCharacter = (name: string) => {
    setForm(f => ({
      ...f,
      involved_characters: f.involved_characters.includes(name)
        ? f.involved_characters.filter(c => c !== name)
        : [...f.involved_characters, name],
    }));
  };

  // 文件导入处理
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const result = await parseFile<PlotEntry>(file, 'plot');
      if (result && result.items.length > 0) {
        setImportPreview(result.items);
        setImportDialogOpen(true);
      } else {
        toast.error('未能从文件中识别出情节节点');
      }
    } catch {
      toast.error('AI 解析失败，请重试');
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview || importPreview.length === 0) return;
    setSavingImport(true);
    try {
      await Promise.all(importPreview.map(item => createPlotNode(projectId, item)));
      toast.success(`成功导入 ${importPreview.length} 个情节节点`);
      setImportDialogOpen(false);
      setImportPreview(null);
      await load();
    } catch {
      toast.error('批量保存失败，请重试');
    } finally {
      setSavingImport(false);
    }
  };

  const updatePreviewEntry = (idx: number, patch: Partial<PlotEntry>) =>
    setImportPreview(prev => prev ? prev.map((e, i) => i === idx ? { ...e, ...patch } : e) : prev);

  const removePreviewEntry = (idx: number) =>
    setImportPreview(prev => prev ? prev.filter((_, i) => i !== idx) : prev);

  const NODE_COLORS = [
    'border-primary bg-primary/10 text-primary',
    'border-chart-2 bg-chart-2/10 text-chart-2',
    'border-chart-3 bg-chart-3/10 text-chart-3',
    'border-chart-4 bg-chart-4/10 text-chart-4',
    'border-chart-5 bg-chart-5/10 text-chart-5',
  ];

  return (
    <div className="flex flex-col h-full">
      <input ref={fileInputRef} type="file" accept=".txt,.md,.markdown,.docx,.pdf" className="hidden" onChange={handleFileSelect} />

      {/* 顶部工具栏 */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <List className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">情节规划</span>
          <span className="text-xs text-muted-foreground ml-1">({nodes.length} 个节点)</span>
          <PanelPresenceAvatars panelKey="plot" />
        </div>
        <div className="flex items-center gap-2">
          {/* 视图切换 */}
          <div className="flex items-center bg-muted rounded-md p-0.5 gap-0.5">
            <button
              onClick={() => setViewMode('timeline')}
              className={cn('flex items-center gap-1 text-xs px-2.5 py-1 rounded transition-all',
                viewMode === 'timeline' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <GitBranch className="w-3 h-3" />时间线
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={cn('flex items-center gap-1 text-xs px-2.5 py-1 rounded transition-all',
                viewMode === 'list' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <List className="w-3 h-3" />列表
            </button>
          </div>
          <Button size="sm" variant="outline" className="gap-1.5 h-7 text-xs"
            onClick={() => fileInputRef.current?.click()} disabled={parsing}>
            {parsing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
            {parsing ? '解析中...' : '导入文件'}
          </Button>
          <Button size="sm" className="gap-1.5 h-7 text-xs" onClick={openCreate}>
            <Plus className="w-3 h-3" />新增节点
          </Button>
        </div>
      </div>

      {/* AI 解析进度条 */}
      {parsing && (
        <div className="px-5 py-3 border-b border-border bg-primary/5 shrink-0 space-y-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-primary animate-pulse" />
            <span className="text-xs font-semibold text-primary">AI 正在解析文件</span>
          </div>
          <div className="flex items-center gap-1.5">
            {steps.map((step, i) => (
              <React.Fragment key={step}>
                <div className={cn('flex items-center gap-1 text-[10px] px-2 py-1 rounded-full border font-medium transition-all',
                  i < parseStep  ? 'border-chart-3/40 bg-chart-3/10 text-chart-3' :
                  i === parseStep ? 'border-primary/40 bg-primary/10 text-primary animate-pulse' :
                                    'border-border bg-muted text-muted-foreground/50'
                )}>
                  {i < parseStep ? <Check className="w-2.5 h-2.5" /> : i === parseStep ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <div className="w-2.5 h-2.5 rounded-full border border-current" />}
                  {step}
                </div>
                {i < steps.length - 1 && <ChevronRight className="w-3 h-3 text-muted-foreground/30 shrink-0" />}
              </React.Fragment>
            ))}
          </div>
          <div className="h-1 rounded-full bg-muted overflow-hidden">
            <div className="h-full bg-primary rounded-full transition-all duration-500"
              style={{ width: `${((parseStep + 1) / steps.length) * 100}%` }} />
          </div>
        </div>
      )}

      {/* 内容区 */}
      <div className="flex-1 overflow-y-auto px-5 py-6">
        {nodes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <List className="w-10 h-10 text-muted-foreground mb-3" />
            <p className="text-sm font-medium text-foreground mb-1">暂无情节节点</p>
            <p className="text-xs text-muted-foreground mb-4">用时间线规划你的故事情节发展</p>
            <Button size="sm" onClick={openCreate} className="gap-1.5">
              <Plus className="w-3.5 h-3.5" />添加第一个情节
            </Button>
          </div>
        ) : viewMode === 'timeline' ? (
          /* ── 时间线视图 ── */
          <div className="relative max-w-2xl mx-auto">
            {/* 主轴线 */}
            <div className="absolute left-[1.375rem] top-4 bottom-4 w-px bg-gradient-to-b from-primary/60 via-border to-primary/20" />

            <div className="space-y-5">
              {nodes.map((node, idx) => {
                const colorCls = NODE_COLORS[idx % NODE_COLORS.length];
                const isFirst = idx === 0;
                const isLast = idx === nodes.length - 1;
                return (
                  <div key={node.id} className="relative flex gap-4 group">
                    {/* 序号圆点 */}
                    <div className={cn(
                      'shrink-0 w-7 h-7 rounded-full border-2 flex items-center justify-center z-10 bg-background transition-all',
                      colorCls
                    )}>
                      <span className="text-xs font-bold font-mono-num">{idx + 1}</span>
                    </div>

                    {/* 内容卡片 */}
                    <div className="flex-1 min-w-0 rounded-lg border border-border bg-card p-4 mb-1 hover:border-primary/40 transition-colors">
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex-1 min-w-0">
                          <h3 className="text-sm font-semibold text-foreground">{node.title}</h3>
                          {node.timeline_position && (
                            <div className="flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5">
                              <Clock className="w-3 h-3 shrink-0" />{node.timeline_position}
                            </div>
                          )}
                        </div>
                        {/* 操作按钮（hover显示） */}
                        <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button onClick={() => handleMove(node.id, 'up')} disabled={isFirst}
                            className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors disabled:opacity-25">
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => handleMove(node.id, 'down')} disabled={isLast}
                            className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors disabled:opacity-25">
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => openEdit(node)}
                            className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => setDeleteTarget(node)}
                            className="p-1 rounded hover:bg-destructive/20 text-muted-foreground hover:text-destructive transition-colors">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {node.description && (
                        <p className="text-xs text-muted-foreground leading-relaxed mb-3">{node.description}</p>
                      )}
                      {node.involved_characters.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Users className="w-3 h-3 text-muted-foreground shrink-0" />
                          {node.involved_characters.map(c => (
                            <Badge key={c} variant="secondary" className="text-xs px-1.5 py-0 h-5">{c}</Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 结束标志 */}
            <div className="relative flex gap-4 mt-3">
              <div className="shrink-0 w-7 h-7 rounded-full border-2 border-dashed border-border flex items-center justify-center z-10 bg-background">
                <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40" />
              </div>
              <div className="flex items-center text-xs text-muted-foreground italic pt-1.5">— 故事未完，待续 —</div>
            </div>
          </div>
        ) : (
          /* ── 列表视图 ── */
          <div className="space-y-2 max-w-2xl mx-auto">
            {nodes.map((node, idx) => {
              const isFirst = idx === 0;
              const isLast = idx === nodes.length - 1;
              return (
                <div key={node.id} className="group flex items-start gap-3 p-3.5 rounded-lg border border-border bg-card hover:border-primary/30 transition-colors">
                  <div className="w-7 h-7 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                    <span className="text-xs font-bold text-primary font-mono-num">{idx + 1}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-foreground">{node.title}</span>
                      {node.timeline_position && (
                        <span className="flex items-center gap-0.5 text-[11px] text-muted-foreground">
                          <Clock className="w-3 h-3" />{node.timeline_position}
                        </span>
                      )}
                    </div>
                    {node.description && (
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed line-clamp-2">{node.description}</p>
                    )}
                    {node.involved_characters.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap mt-2">
                        <Users className="w-3 h-3 text-muted-foreground shrink-0" />
                        {node.involved_characters.map(c => (
                          <Badge key={c} variant="secondary" className="text-xs px-1.5 py-0 h-5">{c}</Badge>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity mt-0.5">
                    <button onClick={() => handleMove(node.id, 'up')} disabled={isFirst}
                      className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors disabled:opacity-25">
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => handleMove(node.id, 'down')} disabled={isLast}
                      className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors disabled:opacity-25">
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => openEdit(node)}
                      className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => setDeleteTarget(node)}
                      className="p-1 rounded hover:bg-destructive/20 text-muted-foreground hover:text-destructive transition-colors">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 情节节点表单弹窗 */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground">{editTarget ? '编辑情节节点' : '新增情节节点'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 max-h-[60vh] overflow-y-auto pr-1">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">情节标题 <span className="text-destructive">*</span></Label>
              <Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                placeholder="情节简称..." className="bg-muted border-border text-foreground placeholder:text-muted-foreground" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">时间点</Label>
              <Input value={form.timeline_position} onChange={e => setForm(f => ({ ...f, timeline_position: e.target.value }))}
                placeholder="如：第1年春、第三章前..." className="bg-muted border-border text-foreground placeholder:text-muted-foreground" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">情节描述</Label>
              <Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                placeholder="描述这段情节发生了什么..."
                className="bg-muted border-border text-foreground placeholder:text-muted-foreground resize-none" rows={4} />
            </div>
            {characters.length > 0 && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">涉及角色</Label>
                <div className="flex flex-wrap gap-1.5">
                  {characters.map(ch => (
                    <button key={ch.id} onClick={() => toggleCharacter(ch.name)}
                      className={cn('text-xs px-2.5 py-1 rounded-full border transition-all',
                        form.involved_characters.includes(ch.name)
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-border bg-muted text-muted-foreground hover:border-border/80'
                      )}>{ch.name}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>取消</Button>
            <Button onClick={handleSubmit} disabled={submitting}>{submitting ? '保存中...' : '保存'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除确认 */}
      <AlertDialog open={!!deleteTarget} onOpenChange={open => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">删除情节节点</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              确认删除「{deleteTarget?.title}」？
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-secondary border-border text-foreground">取消</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 导入预览对话框 */}
      <Dialog open={importDialogOpen} onOpenChange={open => { if (!open && !savingImport) { setImportDialogOpen(false); setImportPreview(null); } }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-2xl bg-card border-border flex flex-col max-h-[90dvh]">
          <DialogHeader>
            <DialogTitle className="text-foreground flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" />
              AI 解析结果 · 可编辑后导入
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground -mt-1">
            已识别出 <span className="text-primary font-semibold">{importPreview?.length ?? 0}</span> 个情节节点，可直接修改，确认后批量添加。
          </p>

          {/* 可滚动条目列表 */}
          <div className="overflow-y-auto flex-1 space-y-2.5 py-1 pr-1 min-h-0">
            {importPreview?.map((entry, idx) => (
              <div key={idx} className="rounded-lg border border-border bg-muted/30 p-3 space-y-2 group">
                <div className="flex items-start gap-2">
                  {/* 序号 */}
                  <div className="w-6 h-6 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                    <span className="text-[10px] font-bold text-primary">{idx + 1}</span>
                  </div>
                  {/* 标题编辑 */}
                  <Input
                    value={entry.title}
                    onChange={e => updatePreviewEntry(idx, { title: e.target.value })}
                    className="h-7 text-xs flex-1 bg-background min-w-0"
                    placeholder="情节标题..."
                  />
                  {/* 时间位置 */}
                  <Input
                    value={entry.timeline_position}
                    onChange={e => updatePreviewEntry(idx, { timeline_position: e.target.value })}
                    className="h-7 text-xs w-24 bg-background shrink-0"
                    placeholder="时间位置"
                  />
                  <button onClick={() => removePreviewEntry(idx)}
                    className="shrink-0 p-1 rounded text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {/* 描述编辑 */}
                <Textarea
                  value={entry.description}
                  onChange={e => updatePreviewEntry(idx, { description: e.target.value })}
                  className="text-xs bg-background resize-none"
                  rows={2}
                  placeholder="情节描述..."
                />
                {/* 涉及角色 */}
                {entry.involved_characters.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Users className="w-3 h-3 text-muted-foreground shrink-0" />
                    {entry.involved_characters.map((c, i) => (
                      <Badge key={i} variant="secondary" className="text-xs px-1.5 py-0 h-5">{c}</Badge>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <DialogFooter className="shrink-0 pt-2 border-t border-border mt-1">
            <div className="flex items-center gap-2 w-full">
              <Badge variant="outline" className="text-[11px] text-muted-foreground mr-auto">
                {importPreview?.length ?? 0} 个节点待导入
              </Badge>
              <Button variant="secondary" onClick={() => { setImportDialogOpen(false); setImportPreview(null); }} disabled={savingImport}>取消</Button>
              <Button onClick={handleConfirmImport} disabled={savingImport || !importPreview?.length} className="gap-1.5">
                {savingImport ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                {savingImport ? '保存中...' : `确认导入 ${importPreview?.length ?? 0} 个节点`}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
