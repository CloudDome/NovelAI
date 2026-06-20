import React, { useEffect, useRef, useState } from 'react';
import {
  Plus, Pencil, Trash2, Globe, ChevronDown, Upload, Check, Loader2,
  FileText, FileType2, FileCode2, Sparkles, ChevronRight, X
} from 'lucide-react';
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
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '@/components/ui/select';
import { toast } from 'sonner';
import { getWorldSettings, createWorldSetting, updateWorldSetting, deleteWorldSetting } from '@/services/api';
import type { WorldSetting } from '@/types/types';
import { WORLD_CATEGORIES } from '@/types/types';
import { cn } from '@/lib/utils';
import { PanelPresenceAvatars } from '@/components/collab/PanelPresenceAvatars';
import { useAiFileParse } from '@/hooks/use-ai-file-parse';

interface WorldPanelProps { projectId: string; }

const CATEGORY_COLORS: Record<string, string> = {
  '地理设定': 'bg-accent/15 text-accent border-accent/30',
  '历史背景': 'bg-chart-4/15 text-chart-4 border-chart-4/30',
  '社会制度': 'bg-chart-3/15 text-chart-3 border-chart-3/30',
  '魔法体系': 'bg-primary/15 text-primary border-primary/30',
  '科技水平': 'bg-chart-2/15 text-chart-2 border-chart-2/30',
  '文化习俗': 'bg-chart-5/15 text-chart-5 border-chart-5/30',
  '其他':     'bg-muted text-muted-foreground border-border',
};

// 文件类型图标
const FILE_ICONS: Record<string, React.ReactNode> = {
  docx: <FileType2 className="w-4 h-4 text-primary" />,
  txt:  <FileText  className="w-4 h-4 text-chart-4" />,
  md:   <FileCode2 className="w-4 h-4 text-chart-3" />,
  pdf:  <FileText  className="w-4 h-4 text-destructive" />,
};

// 解析阶段
const PARSE_STEPS = ['读取文件内容', '分段与标题识别', 'AI智能分类', '整理结果'] as const;

type WorldEntry = { category: string; title: string; content: string };

// ── 分类关键词匹配 ──
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  '地理设定': ['地理','地图','地形','大陆','山脉','河流','城市','地域','区域','版图','地貌','地势','海洋','岛屿','气候','自然'],
  '历史背景': ['历史','纪年','朝代','战争','年代','古代','传说','起源','往事','年前','上古','远古','年后','世纪','时代','纪元'],
  '社会制度': ['制度','社会','阶级','等级','政治','国家','王国','帝国','法律','规则','政府','官员','贵族','平民','奴隶','税收','军队'],
  '魔法体系': ['魔法','功法','修炼','境界','武道','元气','法术','异能','体系','修行','灵力','斗气','炼丹','炼器','阵法','符文','道法'],
  '科技水平': ['科技','技术','机械','工业','发展','文明','器械','能源','蒸汽','飞船','武器','装备','发明','电力','网络'],
  '文化习俗': ['文化','习俗','风俗','节日','信仰','宗教','祭祀','礼仪','民俗','传统','艺术','音乐','语言','文字','婚俗','饮食'],
};

// ── 智能解析主函数 ──
function parseWorldFromText(raw: string): WorldEntry[] {
  const results: WorldEntry[] = [];

  const sections: { title: string; body: string }[] = [];

  // ── 1. Markdown 标题模式 ──
  const mdHeadingRe = /^(#{1,4})\s+(.+)$/gm;
  if (mdHeadingRe.test(raw)) {
    const headingMatches = Array.from(raw.matchAll(/^#{1,4}\s+(.+)$/gm));
    for (let i = 0; i < headingMatches.length; i++) {
      const title = headingMatches[i][1].trim().slice(0, 50);
      const startIdx = (headingMatches[i].index ?? 0) + headingMatches[i][0].length;
      const endIdx   = headingMatches[i + 1]?.index ?? raw.length;
      const body = raw.slice(startIdx, endIdx).replace(/^#+\s+.+$/gm, '').trim().slice(0, 600);
      if (title.length >= 2 && body.length >= 4) sections.push({ title, body });
    }
  }

  // ── 2. 数字/汉字编号标题模式（一、/ 1. / 第一节 / 【xxx】 / ===xxx===）──
  if (sections.length === 0) {
    const numberedRe = /^(?:第?[一二三四五六七八九十百\d]+[章节、．.]\s*|【(.{1,20})】\s*$|={2,}\s*(.{1,20})\s*={2,})\s*(.{0,30})/m;
    if (numberedRe.test(raw)) {
      const splitRe = /(?=^(?:第?[一二三四五六七八九十百\d]+[章节、．.]\s*\S|【[\s\S]{1,20}】\s*$|={2,}.+=+))/m;
      const parts = raw.split(splitRe);
      for (const part of parts) {
        const lines = part.trim().split('\n').filter(Boolean);
        if (lines.length < 1) continue;
        const rawTitle = lines[0]
          .replace(/^第?[一二三四五六七八九十百\d]+[章节、．.]\s*/, '')
          .replace(/^[【「]|[】」]$/g, '')
          .replace(/^=+|=+$/g, '')
          .trim();
        const title = rawTitle.slice(0, 50);
        const body  = lines.slice(1).join('\n').trim().slice(0, 600);
        if (title.length >= 2) sections.push({ title, body: body || lines[0] });
      }
    }
  }

  // ── 3. 段落模式（双换行分割）──
  if (sections.length === 0) {
    const paras = raw
      .split(/\n{2,}/)
      .map(p => p.trim())
      .filter(p => p.length >= 8);
    for (const para of paras.slice(0, 40)) {
      const lines = para.split('\n').filter(Boolean);
      // 短标题行 + 正文行
      const firstLine = lines[0].replace(/^[【\[「『\s*•·-]+/, '').replace(/[】\]」』]+$/, '').trim();
      const isTitleLine = firstLine.length <= 30 && lines.length > 1;
      const title = (isTitleLine ? firstLine : firstLine.slice(0, 30)).slice(0, 50);
      const body  = isTitleLine ? lines.slice(1).join('\n').trim() : para;
      if (title.length >= 2) sections.push({ title, body: body.slice(0, 600) });
    }
  }

  // ── 4. 行内标签模式（地理设定：xxx / 【历史背景】xxx）──
  if (sections.length === 0) {
    const inlineRe = /^(?:【([^】]{1,20})】|([^：:\n]{2,20})[：:])(.+)/gm;
    let m: RegExpExecArray | null;
    while ((m = inlineRe.exec(raw)) !== null) {
      const title = (m[1] ?? m[2] ?? '').trim().slice(0, 50);
      const body  = m[3].trim().slice(0, 600);
      if (title.length >= 2 && body.length >= 4) sections.push({ title, body });
    }
  }

  // ── 5. 分类打分（关键词频率，多命中取最高分）──
  for (const sec of sections) {
    if (!sec.title || sec.title.length < 2) continue;
    const probe = sec.title + ' ' + sec.body;
    let bestCat   = '其他';
    let bestScore = 0;
    for (const [cat, kws] of Object.entries(CATEGORY_KEYWORDS)) {
      const score = kws.reduce((acc, kw) => acc + (probe.includes(kw) ? 1 : 0), 0);
      if (score > bestScore) { bestScore = score; bestCat = cat; }
    }
    results.push({ category: bestCat, title: sec.title, content: sec.body });
  }

  // 去重（同标题只保留第一条）
  const seen = new Set<string>();
  return results.filter(r => {
    if (seen.has(r.title)) return false;
    seen.add(r.title);
    return true;
  });
}

// ── PDF 文字提取（pdfjs-dist） ──
async function extractPdfText(file: File): Promise<string> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;
  const ab = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(ab) }).promise;
  let text = '';
  for (let i = 1; i <= Math.min(doc.numPages, 30); i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    text += tc.items.map((it) => ('str' in it ? (it as { str: string }).str : '')).join(' ') + '\n\n';
  }
  return text;
}

export const WorldPanel: React.FC<WorldPanelProps> = ({ projectId }) => {
  const [settings, setSettings]           = useState<WorldSetting[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('全部');
  const [dialogOpen, setDialogOpen]       = useState(false);
  const [editTarget, setEditTarget]       = useState<WorldSetting | null>(null);
  const [form, setForm]                   = useState({ category: '地理设定', title: '', content: '' });
  const [deleteTarget, setDeleteTarget]   = useState<WorldSetting | null>(null);
  const [submitting, setSubmitting]       = useState(false);
  const [expandedId, setExpandedId]       = useState<string | null>(null);

  // 导入相关
  const [parseStep, setParseStep]         = useState(-1);   // -1=idle, 0-3=步骤
  const [importPreview, setImportPreview] = useState<WorldEntry[]>([]);
  const [previewCategory, setPreviewCategory] = useState<string>('全部');
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [savingImport, setSavingImport]   = useState(false);
  const [fileName, setFileName]           = useState('');
  const [useAiParse, setUseAiParse]       = useState(true); // 默认使用 AI 解析
  const fileInputRef = useRef<HTMLInputElement>(null);

  // AI 解析 hook
  const { parseFile, parsing, parseStep: aiParseStep, steps: aiSteps } = useAiFileParse();

  const load = async () => {
    try { setSettings(await getWorldSettings(projectId)); }
    catch { toast.error('加载世界观设定失败'); }
  };

  useEffect(() => { load(); }, [projectId]);

  const openCreate = () => {
    setEditTarget(null);
    setForm({ category: activeCategory === '全部' ? '地理设定' : activeCategory, title: '', content: '' });
    setDialogOpen(true);
  };
  const openEdit = (s: WorldSetting) => {
    setEditTarget(s);
    setForm({ category: s.category, title: s.title, content: s.content });
    setDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!form.title.trim()) { toast.error('请输入标题'); return; }
    setSubmitting(true);
    try {
      if (editTarget) { await updateWorldSetting(editTarget.id, form); toast.success('设定已更新'); }
      else            { await createWorldSetting(projectId, form); toast.success('设定创建成功'); }
      setDialogOpen(false); await load();
    } catch { toast.error('操作失败'); }
    finally   { setSubmitting(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteWorldSetting(deleteTarget.id);
      toast.success('设定已删除'); setDeleteTarget(null); await load();
    } catch { toast.error('删除失败'); }
  };

  // ── 文件选择 & 解析 ──
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['txt','md','markdown','docx','pdf'].includes(ext)) {
      toast.error('仅支持 TXT、MD、DOCX、PDF 格式文件'); return;
    }
    if (file.size > 10 * 1024 * 1024) { toast.error('文件大小不超过 10MB'); return; }
    setFileName(file.name);

    if (useAiParse) {
      // 使用 AI 解析
      setParseStep(0);
      try {
        const result = await parseFile<WorldEntry>(file, 'world');
        if (result && result.items.length > 0) {
          setImportPreview(result.items);
          setPreviewCategory('全部');
          setImportDialogOpen(true);
        } else {
          toast.error('未识别出世界观信息');
        }
      } catch {
        toast.error('AI 解析失败，请重试');
      } finally {
        setParseStep(-1);
      }
    } else {
      // 使用本地解析（降级方案）
      setParseStep(0);   // 开始：读取文件

      try {
        let text = '';

        if (ext === 'docx') {
          const mammoth = await import('mammoth');
          const ab = await file.arrayBuffer();
          const r  = await mammoth.extractRawText({ arrayBuffer: ab });
          text = r.value;
        } else if (ext === 'pdf') {
          text = await extractPdfText(file);
        } else {
          text = await file.text();
        }

        setParseStep(1);    // 分段识别
        await new Promise(r => setTimeout(r, 600));
        setParseStep(2);    // AI分类
        await new Promise(r => setTimeout(r, 800));
        const parsed = parseWorldFromText(text);
        setParseStep(3);    // 整理结果
        await new Promise(r => setTimeout(r, 400));

        if (parsed.length === 0) { toast.error('未识别出世界观信息'); setParseStep(-1); return; }
        setImportPreview(parsed);
        setPreviewCategory('全部');
        setImportDialogOpen(true);
        setParseStep(-1);
      } catch (err) {
        console.error(err);
        toast.error('文件读取失败，请重试');
        setParseStep(-1);
      }
    }
  };

  const updatePreviewEntry = (idx: number, patch: Partial<WorldEntry>) =>
    setImportPreview(prev => prev.map((e, i) => i === idx ? { ...e, ...patch } : e));

  const removePreviewEntry = (idx: number) =>
    setImportPreview(prev => prev.filter((_, i) => i !== idx));

  const handleConfirmImport = async () => {
    if (!importPreview.length) return;
    setSavingImport(true);
    try {
      await Promise.all(importPreview.map(e => createWorldSetting(projectId, e)));
      toast.success(`成功导入 ${importPreview.length} 条世界观设定`);
      setImportDialogOpen(false);
      setImportPreview([]);
      // 导入后自动切换到第一条所属分类 tab
      const firstCat = importPreview[0]?.category;
      if (firstCat && WORLD_CATEGORIES.includes(firstCat as typeof WORLD_CATEGORIES[number])) {
        setActiveCategory(firstCat);
      }
      await load();
    } catch { toast.error('批量保存失败，请重试'); }
    finally   { setSavingImport(false); }
  };

  // 预览分类过滤
  const previewCategories = ['全部', ...Array.from(new Set(importPreview.map(e => e.category)))];
  const filteredPreview   = previewCategory === '全部' ? importPreview : importPreview.filter(e => e.category === previewCategory);
  // 各分类计数
  const previewCounts     = importPreview.reduce<Record<string, number>>((acc, e) => { acc[e.category] = (acc[e.category] ?? 0) + 1; return acc; }, {});

  const categories = ['全部', ...WORLD_CATEGORIES];
  const filtered   = activeCategory === '全部' ? settings : settings.filter(s => s.category === activeCategory);
  const isImporting = parseStep >= 0 || parsing;

  return (
    <div className="flex flex-col h-full">
      <input ref={fileInputRef} type="file" accept=".txt,.md,.markdown,.docx,.pdf" className="hidden" onChange={handleFileSelect} />

      {/* 顶部 */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">世界观设定</span>
          <span className="text-xs text-muted-foreground ml-1">({settings.length} 条)</span>
          <PanelPresenceAvatars panelKey="world" />
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="gap-1.5 h-7 text-xs"
            onClick={() => fileInputRef.current?.click()} disabled={isImporting}>
            {isImporting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
            {isImporting ? '解析中...' : '导入文件'}
          </Button>
          {/* AI/本地解析切换 */}
          <button
            onClick={() => setUseAiParse(!useAiParse)}
            className={cn(
              'flex items-center gap-1 text-[10px] px-2 py-1 rounded-md border transition-all',
              useAiParse ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border bg-muted text-muted-foreground hover:text-foreground'
            )}
            title={useAiParse ? '当前：AI 智能解析（更准确）' : '当前：本地解析（更快）'}
          >
            <Sparkles className="w-3 h-3" />
            {useAiParse ? 'AI' : '本地'}
          </button>
          <Button size="sm" className="gap-1.5 h-7 text-xs" onClick={openCreate}>
            <Plus className="w-3 h-3" />新增设定
          </Button>
        </div>
      </div>

      {/* 解析进度条 */}
      {isImporting && (
        <div className="px-5 py-3 border-b border-border bg-primary/5 shrink-0 space-y-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-primary animate-pulse" />
            <span className="text-xs font-semibold text-primary">
              {useAiParse ? 'AI 正在智能解析文件' : '正在解析文件'}：{fileName}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {(useAiParse ? aiSteps : PARSE_STEPS).map((step, i) => {
              const currentStep = useAiParse ? aiParseStep : parseStep;
              return (
                <React.Fragment key={step}>
                  <div className={cn('flex items-center gap-1 text-[10px] px-2 py-1 rounded-full border font-medium transition-all',
                    i < currentStep  ? 'border-chart-3/40 bg-chart-3/10 text-chart-3' :
                    i === currentStep ? 'border-primary/40 bg-primary/10 text-primary animate-pulse' :
                                        'border-border bg-muted text-muted-foreground/50'
                  )}>
                    {i < currentStep ? <Check className="w-2.5 h-2.5" /> : i === currentStep ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <div className="w-2.5 h-2.5 rounded-full border border-current" />}
                    {step}
                  </div>
                  {i < (useAiParse ? aiSteps : PARSE_STEPS).length - 1 && <ChevronRight className="w-3 h-3 text-muted-foreground/30 shrink-0" />}
                </React.Fragment>
              );
            })}
          </div>
          {/* 进度条 */}
          <div className="h-1 rounded-full bg-muted overflow-hidden">
            <div className="h-full bg-primary rounded-full transition-all duration-500"
              style={{ width: `${(((useAiParse ? aiParseStep : parseStep) + 1) / (useAiParse ? aiSteps : PARSE_STEPS).length) * 100}%` }} />
          </div>
        </div>
      )}

      {/* 分类 tab 过滤器 */}
      <div className="flex gap-1.5 px-5 py-2.5 border-b border-border overflow-x-auto shrink-0">
        {categories.map(cat => {
          const count = cat === '全部' ? settings.length : settings.filter(s => s.category === cat).length;
          return (
            <button key={cat} onClick={() => setActiveCategory(cat)}
              className={cn('flex items-center gap-1.5 text-xs px-3 py-1 rounded-full border whitespace-nowrap transition-all',
                activeCategory === cat
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border bg-muted text-muted-foreground hover:border-border/80 hover:text-foreground'
              )}>
              {cat}
              {count > 0 && <span className={cn('text-[10px] font-medium px-1 rounded-full', activeCategory === cat ? 'bg-primary/20 text-primary' : 'bg-muted-foreground/10 text-muted-foreground')}>{count}</span>}
            </button>
          );
        })}
      </div>

      {/* 设定列表 */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
        {filtered.length === 0 ? (
          settings.length === 0 ? (
            // ── 完全为空：引导页 ──
            <div className="flex flex-col items-center justify-center py-16 text-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center">
                <Globe className="w-8 h-8 text-primary" />
              </div>
              <div>
                <p className="text-base font-semibold text-foreground mb-1">世界观设定为空</p>
                <p className="text-sm text-muted-foreground max-w-xs">构建独特的世界观，让故事更有深度。可手动添加、上传文档解析，或让 AI 一键生成。</p>
              </div>
              <div className="flex flex-col items-center gap-2 w-full max-w-xs">
                <div className="flex gap-2 w-full">
                  <Button size="sm" className="flex-1 gap-1.5" onClick={openCreate}>
                    <Plus className="w-3.5 h-3.5" />手动新增
                  </Button>
                  <Button size="sm" variant="outline" className="flex-1 gap-1.5"
                    onClick={() => fileInputRef.current?.click()} disabled={isImporting}>
                    {isImporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {isImporting ? '解析中...' : '上传文件'}
                  </Button>
                </div>
                <div className="flex items-start gap-2 w-full px-3 py-2.5 rounded-lg bg-primary/5 border border-primary/20 text-left">
                  <Sparkles className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-medium text-primary mb-0.5">AI 批量生成</p>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">在右侧 AI 面板输入「生成世界观设定」，AI 将自动生成并保存多条设定条目</p>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">上传文件支持 TXT / MD / DOCX / PDF，自动识别分类</p>
              </div>
            </div>
          ) : (
            // ── 分类筛选为空 ──
            <div className="flex flex-col items-center justify-center py-12 text-center gap-3">
              <Globe className="w-9 h-9 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium text-foreground mb-1">「{activeCategory}」分类暂无内容</p>
                <p className="text-xs text-muted-foreground">为该分类添加第一条设定</p>
              </div>
              <Button size="sm" onClick={openCreate} className="gap-1.5">
                <Plus className="w-3.5 h-3.5" />新增{activeCategory}设定
              </Button>
            </div>
          )
        ) : (
          filtered.map(s => (
            <div key={s.id} className="rounded-lg border border-border bg-card overflow-hidden">
              <div className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30 transition-colors"
                onClick={() => setExpandedId(expandedId === s.id ? null : s.id)}>
                <span className={cn('text-xs px-2 py-0.5 rounded border font-medium shrink-0', CATEGORY_COLORS[s.category] || CATEGORY_COLORS['其他'])}>
                  {s.category}
                </span>
                <span className="flex-1 min-w-0 text-sm font-medium text-foreground truncate">{s.title}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <button onClick={e => { e.stopPropagation(); openEdit(s); }}
                    className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={e => { e.stopPropagation(); setDeleteTarget(s); }}
                    className="p-1.5 rounded hover:bg-destructive/20 text-muted-foreground hover:text-destructive transition-colors">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <ChevronDown className={cn('w-3.5 h-3.5 text-muted-foreground transition-transform', expandedId === s.id ? 'rotate-180' : '')} />
                </div>
              </div>
              {expandedId === s.id && (
                <div className="px-4 pb-4 border-t border-border pt-3">
                  <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{s.content || <span className="text-muted-foreground italic">暂无内容</span>}</p>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* 编辑对话框 */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground">{editTarget ? '编辑设定' : '新增世界观设定'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">分类</Label>
              <Select value={form.category} onValueChange={v => setForm(f => ({ ...f, category: v }))}>
                <SelectTrigger className="bg-muted border-border text-foreground"><SelectValue /></SelectTrigger>
                <SelectContent className="bg-card border-border">
                  {WORLD_CATEGORIES.map(c => <SelectItem key={c} value={c} className="text-foreground">{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">标题 <span className="text-destructive">*</span></Label>
              <Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                placeholder="设定名称..." className="bg-muted border-border text-foreground placeholder:text-muted-foreground" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">详细内容</Label>
              <Textarea value={form.content} onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
                placeholder="详细描述这个设定..." className="bg-muted border-border text-foreground placeholder:text-muted-foreground resize-none" rows={5} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>取消</Button>
            <Button onClick={handleSubmit} disabled={submitting}>{submitting ? '保存中...' : '保存'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 导入预览对话框（分类 tab 视图 + 可编辑） */}
      <Dialog open={importDialogOpen} onOpenChange={open => { if (!open && !savingImport) { setImportDialogOpen(false); setImportPreview([]); } }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-2xl bg-card border-border flex flex-col max-h-[90dvh]">
          <DialogHeader>
            <DialogTitle className="text-foreground flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" />
              AI 解析结果 · 按分类预览
            </DialogTitle>
          </DialogHeader>
          <div className="flex items-center gap-3 -mt-1 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {FILE_ICONS[fileName.split('.').pop() ?? 'txt'] ?? <FileText className="w-4 h-4" />}
              <span className="truncate max-w-[180px]">{fileName}</span>
            </div>
            <span className="text-xs text-muted-foreground">共识别</span>
            <span className="text-xs font-semibold text-primary">{importPreview.length} 条</span>
            <span className="text-xs text-muted-foreground">设定，可在确认前调整分类或删除</span>
          </div>

          {/* 分类 tab 导航 */}
          <div className="flex gap-1.5 flex-wrap border-b border-border pb-2 shrink-0">
            {previewCategories.map(cat => (
              <button key={cat} onClick={() => setPreviewCategory(cat)}
                className={cn('flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full border transition-all font-medium',
                  previewCategory === cat
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-muted text-muted-foreground hover:text-foreground'
                )}>
                {cat}
                {cat !== '全部' && previewCounts[cat] > 0 && (
                  <span className={cn('text-[10px] px-1 rounded-full', previewCategory === cat ? 'bg-primary/20 text-primary' : 'bg-muted-foreground/15 text-muted-foreground')}>
                    {previewCounts[cat]}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* 可滚动条目列表 */}
          <div className="overflow-y-auto flex-1 space-y-2.5 py-1 pr-1 min-h-0">
            {filteredPreview.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-6">该分类暂无条目</p>
            )}
            {filteredPreview.map((entry, visIdx) => {
              // 找到在全量数组中的真实下标（以便更新/删除）
              const realIdx = importPreview.findIndex(
                (e, i) => e === entry || (e.title === entry.title && e.category === entry.category && importPreview.indexOf(e) === i && filteredPreview.indexOf(entry) === visIdx)
              );
              // 更安全的方式：用 visIdx 在 filteredPreview 里找标题, 再在 importPreview 里找 index
              const actualIdx = importPreview.findIndex(e => e === entry);
              return (
                <div key={actualIdx} className="rounded-lg border border-border bg-muted/30 p-3 space-y-2 group">
                  <div className="flex items-start gap-2">
                    {/* 分类选择 */}
                    <Select value={entry.category}
                      onValueChange={v => updatePreviewEntry(actualIdx, { category: v })}>
                      <SelectTrigger className={cn('h-7 w-28 text-[11px] border font-medium shrink-0', CATEGORY_COLORS[entry.category] || CATEGORY_COLORS['其他'])}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border">
                        {WORLD_CATEGORIES.map(c => <SelectItem key={c} value={c} className="text-foreground text-xs">{c}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {/* 标题编辑 */}
                    <Input
                      value={entry.title}
                      onChange={e => updatePreviewEntry(actualIdx, { title: e.target.value })}
                      className="h-7 text-xs flex-1 bg-background min-w-0"
                      placeholder="标题..."
                    />
                    <button onClick={() => removePreviewEntry(actualIdx)}
                      className="shrink-0 p-1 rounded text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {/* 内容编辑 */}
                  <Textarea
                    value={entry.content}
                    onChange={e => updatePreviewEntry(actualIdx, { content: e.target.value })}
                    className="text-xs bg-background resize-none"
                    rows={2}
                    placeholder="设定内容..."
                  />
                </div>
              );
              void realIdx;
            })}
          </div>

          <DialogFooter className="shrink-0 pt-2 border-t border-border mt-1">
            <div className="flex items-center gap-2 w-full">
              <Badge variant="outline" className="text-[11px] text-muted-foreground mr-auto">
                {importPreview.length} 条待导入
              </Badge>
              <Button variant="secondary" onClick={() => { setImportDialogOpen(false); setImportPreview([]); }} disabled={savingImport}>取消</Button>
              <Button onClick={handleConfirmImport} disabled={savingImport || importPreview.length === 0} className="gap-1.5">
                {savingImport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                {savingImport ? '保存中...' : `确认导入 ${importPreview.length} 条`}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除确认 */}
      <AlertDialog open={!!deleteTarget} onOpenChange={open => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">删除设定</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">确认删除「{deleteTarget?.title}」？此操作不可撤销。</AlertDialogDescription>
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

