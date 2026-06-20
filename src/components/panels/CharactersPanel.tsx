import React, { useEffect, useRef, useState } from 'react';
import { Plus, Pencil, Trash2, Users, Upload, Check, Loader2, Share2, Sparkles, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';
import { getCharacters, createCharacter, updateCharacter, deleteCharacter } from '@/services/api';
import type { Character } from '@/types/types';
import { cn } from '@/lib/utils';
import { RelationGraph3D } from './RelationGraph3D';
import { PanelPresenceAvatars } from '@/components/collab/PanelPresenceAvatars';
import { useAiFileParse } from '@/hooks/use-ai-file-parse';

interface CharactersPanelProps { projectId: string; }

type CharForm = Omit<Character, 'id' | 'project_id' | 'created_at' | 'updated_at'>;
const EMPTY_FORM: CharForm = { name: '', gender: '', age: '', personality: '', appearance: '', background: '' };
const GENDER_OPTS = ['男', '女', '未知'];

// ── 角色文档解析 ──
function parseCharactersFromText(text: string): CharForm[] {
  const results: CharForm[] = [];

  // ── 1. 尝试标题块分割（优先）──
  // 支持：## 角色名 / 【角色名】/ 一、角色名 / 1. 角色名 / 角色名：（冒号起头块）
  const headingRe = /^(?:#{1,3}\s+|【(.{1,12})】|[一二三四五六七八九十百\d]+[、．.]\s*|(.{2,10})[：:]\s*$)/m;
  const sections: { name: string; block: string }[] = [];

  if (headingRe.test(text)) {
    const parts = text.split(/(?=^(?:#{1,3}\s+|【[\s\S]{1,12}】|[一二三四五六七八九十百\d]+[、．.]\s*\S))/m);
    for (const part of parts) {
      const lines = part.trim().split('\n').filter(Boolean);
      if (lines.length < 2) continue;
      const raw = lines[0]
        .replace(/^#+\s*/, '')
        .replace(/^[【「『]|[】」』]$/g, '')
        .replace(/^[一二三四五六七八九十百\d]+[、．.]\s*/, '')
        .trim();
      const name = raw.replace(/[（(【\[「"'：:].*/g, '').trim();
      if (name.length >= 2 && name.length <= 10) {
        sections.push({ name, block: lines.slice(1).join('\n') });
      }
    }
  }

  // ── 2. 若无标题块，用关键字行扫描整段 ──
  if (sections.length === 0) {
    const namePatterns = [
      /(?:姓名|名字|角色名|人物名|称呼)[：:]\s*([^\n，,。（(]{2,12})/g,
      /(?:主角|主人公|男主|女主|配角|反派|导师|boss)[：:\s]+([^\n，,。（(]{2,10})/gi,
      /^([^\n，,。（(【\s]{2,8})\s*[，,]\s*(?:男|女|\d+岁)/gm,
    ];
    const nameSet = new Set<string>();
    for (const pat of namePatterns) {
      let m: RegExpExecArray | null;
      while ((m = pat.exec(text)) !== null) {
        const n = m[1].trim().replace(/[（(【\[「"'].*$/, '').trim();
        if (n.length >= 2 && n.length <= 10) nameSet.add(n);
      }
    }
    // 末尾兜底：独立汉字短行（2-6字，无标点）
    if (nameSet.size === 0) {
      const isolated = text.match(/^[\u4e00-\u9fa5·•]{2,6}$/gm) ?? [];
      isolated.slice(0, 6).forEach(n => nameSet.add(n.trim()));
    }
    const allLines = text.split('\n');
    nameSet.forEach(name => {
      const idx = allLines.findIndex(l => l.includes(name));
      if (idx === -1) return;
      const block = allLines.slice(idx, Math.min(allLines.length, idx + 30)).join('\n');
      sections.push({ name, block });
    });
  }

  // ── 3. 从每个块中提取字段 ──
  for (const { name, block } of sections) {
    const get = (patterns: RegExp[]) => {
      for (const re of patterns) {
        const m = block.match(re);
        const val = m?.[1]?.trim();
        if (val && val.length >= 3) return val.slice(0, 120);
      }
      return '';
    };

    const gender = (() => {
      const m = block.match(/(?:性别|gender)[：:]\s*(男|女|男性|女性)/i)
        ?? block.match(/\b(男性|女性)\b/)
        ?? block.match(/[^不非]\b(男|女)\b/);
      return (m?.[1] ?? '').replace(/性$/, '');
    })();

    const age = (() => {
      const m = block.match(/(?:年龄|age)[：:]\s*(\d+)/i)
        ?? block.match(/(\d+)\s*岁/)
        ?? block.match(/(?:二十|三十|四十|五十|十[五六七八九]|二十[一二三四五六七八九])(?:\s*岁)?/);
      if (!m) return '';
      // 转中文数字
      const cn: Record<string, string> = { '二十': '20', '三十': '30', '四十': '40', '五十': '50', '十五': '15', '十六': '16', '十七': '17', '十八': '18', '十九': '19', '二十一': '21', '二十二': '22', '二十三': '23', '二十四': '24', '二十五': '25', '二十六': '26', '二十七': '27', '二十八': '28', '二十九': '29' };
      return cn[m[0]] ?? m[1] ?? '';
    })();

    const personality = get([
      /(?:性格|人物性格|性情|性格特点|性格描述|个性|脾气|气质)[：:]\s*([^\n。]{4,120})/,
      /(?:性格|个性)[^\n：:]{0,4}[：:]\s*([^\n。]{4,120})/,
    ]);
    const appearance = get([
      /(?:外貌|外形|外表|长相|样貌|外观|肖像|体型|身材|发色|肤色|衣着|服装|穿着)[：:]\s*([^\n。]{4,120})/,
      /(?:外貌|外形)[^\n：:]{0,4}[：:]\s*([^\n。]{4,120})/,
    ]);
    const background = get([
      /(?:背景|人物背景|成长背景|经历|身世|出身|来历|故事|家庭|职业|身份|地位|过去|历史)[：:]\s*([^\n。]{4,200})/,
      /(?:简介|介绍|人物简介)[：:]\s*([^\n。]{4,200})/,
    ]);

    results.push({ name, gender, age, personality, appearance, background });
  }

  // 去重（同名角色只保留第一个）
  const seen = new Set<string>();
  return results.filter(r => { if (seen.has(r.name)) return false; seen.add(r.name); return true; });
}

export const CharactersPanel: React.FC<CharactersPanelProps> = ({ projectId }) => {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [selected, setSelected] = useState<Character | null>(null);
  const [activeView, setActiveView] = useState<'list' | 'graph'>('list');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Character | null>(null);
  const [form, setForm] = useState<CharForm>(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState<Character | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importPreview, setImportPreview] = useState<CharForm[] | null>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [savingImport, setSavingImport] = useState(false);
  const [useAiParse, setUseAiParse] = useState(true); // 默认使用 AI 解析
  const fileInputRef = useRef<HTMLInputElement>(null);

  // AI 解析 hook
  const { parseFile, parsing, parseStep, steps } = useAiFileParse();

  const load = async () => {
    try {
      const data = await getCharacters(projectId);
      setCharacters(data);
      if (data.length > 0 && !selected) setSelected(data[0]);
    } catch { toast.error('加载角色失败'); }
  };

  useEffect(() => { load(); }, [projectId]);

  const openCreate = () => { setEditTarget(null); setForm(EMPTY_FORM); setDialogOpen(true); };
  const openEdit = (ch: Character) => {
    setEditTarget(ch);
    setForm({ name: ch.name, gender: ch.gender, age: ch.age, personality: ch.personality, appearance: ch.appearance, background: ch.background });
    setDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!form.name.trim()) { toast.error('请输入角色名称'); return; }
    setSubmitting(true);
    try {
      if (editTarget) { await updateCharacter(editTarget.id, form); toast.success('角色信息已更新'); }
      else { await createCharacter(projectId, form); toast.success('角色创建成功'); }
      setDialogOpen(false);
      await load();
    } catch { toast.error('操作失败，请重试'); }
    finally { setSubmitting(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteCharacter(deleteTarget.id);
      toast.success('角色已删除');
      if (selected?.id === deleteTarget.id) setSelected(null);
      setDeleteTarget(null);
      await load();
    } catch { toast.error('删除失败'); }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const ext = ('.' + file.name.split('.').pop()?.toLowerCase()) as string;
    if (!['.txt', '.md', '.markdown', '.docx', '.pdf'].includes(ext)) { toast.error('仅支持 TXT、MD、DOCX、PDF 格式文件'); return; }
    if (file.size > 10 * 1024 * 1024) { toast.error('文件大小不超过 10MB'); return; }

    if (useAiParse) {
      // 使用 AI 解析
      setImporting(true);
      try {
        const result = await parseFile<CharForm>(file, 'character');
        if (result && result.items.length > 0) {
          setImportPreview(result.items);
          setImportDialogOpen(true);
        } else {
          toast.error('未能从文件中识别出角色信息');
        }
      } catch {
        toast.error('AI 解析失败，请重试');
      } finally {
        setImporting(false);
      }
    } else {
      // 使用本地解析（降级方案）
      setImporting(true);
      try {
        let text = '';
        if (ext === '.docx') {
          const mammoth = await import('mammoth');
          const arrayBuffer = await file.arrayBuffer();
          const result = await mammoth.extractRawText({ arrayBuffer });
          text = result.value;
        } else {
          text = await file.text();
        }
        await new Promise(r => setTimeout(r, 1800));
        const parsed = parseCharactersFromText(text);
        if (parsed.length === 0) { toast.error('未能从文件中识别出角色信息'); return; }
        setImportPreview(parsed);
        setImportDialogOpen(true);
      } catch { toast.error('文件读取失败，请重试'); }
      finally { setImporting(false); }
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    setSavingImport(true);
    try {
      await Promise.all(importPreview.map(ch => createCharacter(projectId, ch)));
      toast.success(`成功导入 ${importPreview.length} 个角色`);
      setImportDialogOpen(false);
      setImportPreview(null);
      await load();
    } catch { toast.error('批量保存失败，请重试'); }
    finally { setSavingImport(false); }
  };

  const displaySelected = selected && characters.find(c => c.id === selected.id);

  return (
    <div className="flex flex-col h-full">
      <input ref={fileInputRef} type="file" accept=".txt,.md,.markdown,.docx,.pdf" className="hidden" onChange={handleFileSelect} />

      {/* 顶部 Tab 切换 */}
      <div className="flex items-center gap-1 px-4 py-2 border-b border-border shrink-0">
        <button
          onClick={() => setActiveView('list')}
          className={cn(
            'flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md font-medium transition-all',
            activeView === 'list' ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
          )}
        >
          <Users className="w-3.5 h-3.5" />角色列表
        </button>
        <button
          onClick={() => setActiveView('graph')}
          className={cn(
            'flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md font-medium transition-all',
            activeView === 'graph' ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
          )}
        >
          <Share2 className="w-3.5 h-3.5" />关系网图
        </button>
        <PanelPresenceAvatars panelKey="characters" className="ml-1" />
        <span className="ml-auto text-[11px] text-muted-foreground">{characters.length} 个角色</span>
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

      {/* 关系网图视图 */}
      {activeView === 'graph' && (
        <div className="flex-1 min-h-0">
          <RelationGraph3D characters={characters} />
        </div>
      )}

      {/* 角色列表视图 */}
      {activeView === 'list' && (
        <div className="flex flex-1 min-h-0">
          {/* 角色列表 */}
          <div className="w-52 shrink-0 border-r border-border flex flex-col bg-card">
            <div className="flex items-center justify-between px-3 py-3 border-b border-border">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">角色列表</span>
              <button onClick={openCreate} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <ScrollArea className="flex-1">
              {characters.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 px-4 text-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                    <Users className="w-6 h-6 text-primary" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-foreground mb-1">还没有角色</p>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">手动创建，或在右侧 AI 面板输入"生成3个角色"由 AI 自动生成</p>
                  </div>
                  <div className="flex flex-col gap-1.5 w-full">
                    <Button size="sm" className="w-full gap-1.5 h-7 text-xs" onClick={openCreate}>
                      <Plus className="w-3 h-3" />手动创建角色
                    </Button>
                    <Button size="sm" variant="outline" className="w-full gap-1.5 h-7 text-xs"
                      onClick={() => fileInputRef.current?.click()} disabled={importing}>
                      {importing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                      {importing ? '解析中...' : '导入文件'}
                    </Button>
                    <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-primary/5 border border-primary/20 text-left">
                      <Sparkles className="w-3 h-3 text-primary shrink-0" />
                      <p className="text-[10px] text-primary/80 leading-relaxed">AI 面板 → 输入"生成N个角色"可批量生成并自动保存</p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="py-1">
                  {characters.map(ch => (
                    <div key={ch.id}
                      className={cn('group flex items-center gap-2.5 px-3 py-2.5 cursor-pointer border-l-2 transition-all',
                        selected?.id === ch.id ? 'border-l-primary bg-muted text-foreground' : 'border-l-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                      )}
                      onClick={() => setSelected(ch)}>
                      <div className="w-7 h-7 rounded-full bg-primary/15 flex items-center justify-center shrink-0 text-xs font-medium text-primary">
                        {ch.name.slice(0, 1)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium truncate">{ch.name}</p>
                        {ch.gender && <p className="text-xs text-muted-foreground">{ch.gender}{ch.age ? ` · ${ch.age}岁` : ''}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
            <div className="p-3 border-t border-border space-y-1.5">
              <Button size="sm" className="w-full gap-1.5 h-7 text-xs" onClick={openCreate}>
                <Plus className="w-3 h-3" />添加角色
              </Button>
              <Button size="sm" variant="outline" className="w-full gap-1.5 h-7 text-xs"
                onClick={() => fileInputRef.current?.click()} disabled={importing || parsing}>
                {importing || parsing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                {importing || parsing ? 'AI 解析中...' : '导入文件'}
              </Button>
              {/* AI/本地解析切换 */}
              <button
                onClick={() => setUseAiParse(!useAiParse)}
                className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-muted/50 text-[10px] text-muted-foreground hover:text-foreground transition-colors w-full"
              >
                <Sparkles className={cn('w-3 h-3', useAiParse ? 'text-primary' : 'text-muted-foreground/50')} />
                <span className="flex-1 text-left">{useAiParse ? 'AI 智能解析' : '本地解析'}</span>
                <span className="text-[9px] px-1 rounded bg-muted">{useAiParse ? '推荐' : '快速'}</span>
              </button>
            </div>
          </div>

          {/* 角色详情 */}
          <div className="flex-1 min-w-0 overflow-y-auto">
            {displaySelected ? (
              <div className="p-6 max-w-2xl">
                <div className="flex items-start justify-between mb-6">
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-full bg-primary/15 flex items-center justify-center text-2xl font-bold text-primary">
                      {displaySelected.name.slice(0, 1)}
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-foreground">{displaySelected.name}</h2>
                      <div className="flex gap-2 mt-1">
                        {displaySelected.gender && <Badge variant="secondary" className="text-xs">{displaySelected.gender}</Badge>}
                        {displaySelected.age && <Badge variant="secondary" className="text-xs">{displaySelected.age} 岁</Badge>}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <Button size="sm" variant="secondary" className="gap-1.5 h-8" onClick={() => openEdit(displaySelected)}>
                      <Pencil className="w-3.5 h-3.5" />编辑
                    </Button>
                    <Button size="sm" variant="ghost"
                      className="gap-1.5 h-8 border border-border text-muted-foreground hover:text-destructive hover:border-destructive"
                      onClick={() => setDeleteTarget(displaySelected)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
                <div className="space-y-4">
                  {[
                    { label: '性格特点', value: displaySelected.personality },
                    { label: '外貌描述', value: displaySelected.appearance },
                    { label: '人物背景', value: displaySelected.background },
                  ].map(({ label, value }) => (
                    <div key={label} className="rounded-lg border border-border p-4 bg-card">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{label}</p>
                      <p className="text-sm text-foreground leading-relaxed">{value || <span className="text-muted-foreground italic">暂未填写</span>}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-center p-8 gap-4">
                <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center">
                  <Users className="w-8 h-8 text-primary" />
                </div>
                <div>
                  <p className="text-base font-semibold text-foreground mb-1">
                    {characters.length === 0 ? '还没有角色' : '选择一个角色'}
                  </p>
                  <p className="text-sm text-muted-foreground max-w-xs">
                    {characters.length === 0
                      ? '为你的故事创建丰富的角色档案，或上传文件由 AI 自动解析'
                      : '在左侧列表中点击角色，查看或编辑详细档案'}
                  </p>
                </div>
                {characters.length === 0 && (
                  <div className="flex flex-col items-center gap-2 w-full max-w-xs">
                    <div className="flex gap-2 w-full">
                      <Button size="sm" className="flex-1 gap-1.5" onClick={openCreate}>
                        <Plus className="w-3.5 h-3.5" />创建角色
                      </Button>
                      <Button size="sm" variant="outline" className="flex-1 gap-1.5"
                        onClick={() => fileInputRef.current?.click()} disabled={importing}>
                        {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        {importing ? '解析中...' : '导入文件'}
                      </Button>
                    </div>
                    <div className="flex items-start gap-2 w-full px-3 py-2.5 rounded-lg bg-primary/5 border border-primary/20 text-left">
                      <Sparkles className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-medium text-primary mb-0.5">AI 批量生成</p>
                        <p className="text-[11px] text-muted-foreground leading-relaxed">在右侧 AI 面板输入「生成3个角色」，AI 将自动生成并保存角色档案</p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 角色表单对话框 */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground">{editTarget ? '编辑角色' : '新建角色'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 max-h-[60vh] overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5 col-span-2">
                <Label className="text-xs text-muted-foreground">姓名 <span className="text-destructive">*</span></Label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="角色名称" className="bg-muted border-border text-foreground placeholder:text-muted-foreground" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">性别</Label>
                <div className="flex gap-1.5">
                  {GENDER_OPTS.map(g => (
                    <button key={g} onClick={() => setForm(f => ({ ...f, gender: g }))}
                      className={cn('flex-1 py-1.5 text-xs rounded border transition-all',
                        form.gender === g ? 'border-primary bg-primary/15 text-primary' : 'border-border bg-muted text-muted-foreground hover:border-border/80'
                      )}>{g}</button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">年龄</Label>
                <Input value={form.age} onChange={e => setForm(f => ({ ...f, age: e.target.value }))}
                  placeholder="如：25" className="bg-muted border-border text-foreground placeholder:text-muted-foreground" />
              </div>
            </div>
            {([
              { key: 'personality', label: '性格特点', placeholder: '描述角色的性格、气质...' },
              { key: 'appearance',  label: '外貌描述', placeholder: '描述角色的外貌、着装...' },
              { key: 'background',  label: '人物背景', placeholder: '描述角色的成长经历、背景故事...' },
            ] as const).map(({ key, label, placeholder }) => (
              <div key={key} className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">{label}</Label>
                <Textarea value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
                  placeholder={placeholder}
                  className="bg-muted border-border text-foreground placeholder:text-muted-foreground resize-none" rows={2} />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>取消</Button>
            <Button onClick={handleSubmit} disabled={submitting}>{submitting ? '保存中...' : '保存'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 导入预览对话框（可手动编辑每个字段） */}
      <Dialog open={importDialogOpen} onOpenChange={open => { if (!open && !savingImport) { setImportDialogOpen(false); setImportPreview(null); } }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-2xl bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground flex items-center gap-2">
              <Check className="w-4 h-4 text-chart-3" />AI 解析结果 · 可编辑后导入
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground -mt-1">
            已识别出 <span className="text-primary font-semibold">{importPreview?.length ?? 0}</span> 个角色，可直接修改各字段，确认后批量添加。
          </p>
          <div className="max-h-[55vh] overflow-y-auto space-y-3 py-1 pr-1">
            {importPreview?.map((ch, i) => (
              <div key={i} className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
                {/* 名称 + 性别 + 年龄行 */}
                <div className="flex gap-2 items-center">
                  <div className="w-7 h-7 rounded-full bg-primary/15 flex items-center justify-center text-xs font-bold text-primary shrink-0">
                    {(ch.name || '?').slice(0, 1)}
                  </div>
                  <Input
                    value={ch.name}
                    onChange={e => setImportPreview(prev => prev ? prev.map((c, idx) => idx === i ? { ...c, name: e.target.value } : c) : prev)}
                    placeholder="角色姓名"
                    className="h-7 text-xs font-semibold flex-1 min-w-0"
                  />
                  <div className="flex gap-1 shrink-0">
                    {GENDER_OPTS.map(g => (
                      <button key={g} onClick={() => setImportPreview(prev => prev ? prev.map((c, idx) => idx === i ? { ...c, gender: g } : c) : prev)}
                        className={cn('text-[10px] px-1.5 py-0.5 rounded border transition-all',
                          ch.gender === g ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:border-border/80'
                        )}>{g}</button>
                    ))}
                  </div>
                  <Input
                    value={ch.age}
                    onChange={e => setImportPreview(prev => prev ? prev.map((c, idx) => idx === i ? { ...c, age: e.target.value } : c) : prev)}
                    placeholder="年龄"
                    className="h-7 text-xs w-14 shrink-0"
                  />
                  <button onClick={() => setImportPreview(prev => prev ? prev.filter((_, idx) => idx !== i) : prev)}
                    className="shrink-0 text-muted-foreground/50 hover:text-destructive transition-colors">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {/* 详细字段 */}
                {([
                  { key: 'personality' as const, label: '性格', placeholder: '性格特点...' },
                  { key: 'appearance'  as const, label: '外貌', placeholder: '外貌描述...' },
                  { key: 'background'  as const, label: '背景', placeholder: '人物背景...' },
                ] as const).map(({ key, label, placeholder }) => (
                  <div key={key} className="flex gap-2 items-start">
                    <span className="text-[10px] text-muted-foreground w-8 shrink-0 pt-1.5 font-medium">{label}</span>
                    <Textarea
                      value={ch[key]}
                      onChange={e => setImportPreview(prev => prev ? prev.map((c, idx) => idx === i ? { ...c, [key]: e.target.value } : c) : prev)}
                      placeholder={placeholder}
                      rows={1}
                      className="flex-1 text-xs resize-none min-h-[32px]"
                    />
                  </div>
                ))}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => { setImportDialogOpen(false); setImportPreview(null); }} disabled={savingImport}>取消</Button>
            <Button onClick={handleConfirmImport} disabled={savingImport || !importPreview?.length} className="gap-1.5">
              {savingImport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              {savingImport ? '保存中...' : `确认导入 ${importPreview?.length ?? 0} 个角色`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除确认 */}
      <AlertDialog open={!!deleteTarget} onOpenChange={open => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">删除角色</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">确认删除角色「{deleteTarget?.name}」？</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-secondary border-border text-foreground">取消</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
