import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { Plus, Trash2, FileText, Save, Download, History, RotateCcw, X, Clock, GitCompare, ChevronLeft, ChevronRight, ChevronUp, ChevronDown, CheckSquare, Square, Sparkles, Settings, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from '@/components/ui/alert-dialog';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import {
  getChapters, createChapter, updateChapter, deleteChapter,
  saveChapterVersion, getChapterVersions, deleteChapterVersionsByIds, reorderChapters
} from '@/services/api';
import { getProject } from '@/services/api';
import type { Chapter, ChapterVersion } from '@/types/types';
import { cn } from '@/lib/utils';
import { ExportDialog } from './ExportDialog';
import { computeLineDiff } from '@/lib/textDiff';
import type { DiffLine, DiffSegment } from '@/lib/textDiff';
import { PanelPresenceAvatars } from '@/components/collab/PanelPresenceAvatars';

// ──────────────────────────────────────────────
// Diff 渲染辅助
// ──────────────────────────────────────────────
function renderSegs(segs: DiffSegment[], side: 'old' | 'new') {
  return segs.map((seg, i) => {
    if (seg.type === 'eq') return <span key={i}>{seg.text}</span>;
    if (seg.type === 'del' && side === 'old')
      return <span key={i} className="bg-red-500/25 text-red-300 rounded-sm">{seg.text}</span>;
    if (seg.type === 'ins' && side === 'new')
      return <span key={i} className="bg-green-500/25 text-green-300 rounded-sm">{seg.text}</span>;
    return null;
  });
}

// ──────────────────────────────────────────────
// DiffDialog — 双栏对比弹窗
// ──────────────────────────────────────────────
const DiffDialog: React.FC<{
  open: boolean;
  onOpenChange: (v: boolean) => void;
  versionA: ChapterVersion;
  versionB: ChapterVersion;
}> = ({ open, onOpenChange, versionA, versionB }) => {
  // 确保 A 是旧版本（版本号更小）
  const [older, newer] = versionA.version_number <= versionB.version_number
    ? [versionA, versionB] : [versionB, versionA];

  const lines = useMemo(() => computeLineDiff(older.content, newer.content), [older.content, newer.content]);

  const stats = useMemo(() => ({
    del: lines.filter(l => l.type === 'del' || l.type === 'mod').length,
    ins: lines.filter(l => l.type === 'ins' || l.type === 'mod').length,
  }), [lines]);

  const getRowBg = (line: DiffLine) => {
    if (line.type === 'del') return 'bg-red-500/10';
    if (line.type === 'ins') return 'bg-green-500/10';
    if (line.type === 'mod') return 'bg-yellow-500/8';
    return '';
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-5xl bg-card border-border p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-5 py-3 border-b border-border shrink-0">
          <DialogTitle className="text-foreground flex items-center gap-2 flex-wrap text-sm">
            <GitCompare className="w-4 h-4 text-primary shrink-0" />
            <span>版本对比</span>
            <span className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
              <span className="px-1.5 py-0.5 rounded bg-red-500/15 border border-red-500/25 text-red-400 font-medium">
                v{older.version_number} · {fmtDate(older.created_at)}
              </span>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="px-1.5 py-0.5 rounded bg-green-500/15 border border-green-500/25 text-green-400 font-medium">
                v{newer.version_number} · {fmtDate(newer.created_at)}
              </span>
            </span>
            <span className="ml-auto flex items-center gap-2 text-xs font-normal">
              <span className="text-red-400">-{stats.del} 行</span>
              <span className="text-green-400">+{stats.ins} 行</span>
            </span>
          </DialogTitle>
        </DialogHeader>

        {/* 双栏表头 */}
        <div className="grid grid-cols-2 border-b border-border shrink-0">
          <div className="px-3 py-2 border-r border-border flex items-center gap-2">
            <span className="text-[11px] font-semibold text-red-400">旧版本 v{older.version_number}</span>
            <span className="text-[10px] text-muted-foreground ml-auto">{older.word_count} 字</span>
          </div>
          <div className="px-3 py-2 flex items-center gap-2">
            <span className="text-[11px] font-semibold text-green-400">新版本 v{newer.version_number}</span>
            <span className="text-[10px] text-muted-foreground ml-auto">{newer.word_count} 字</span>
          </div>
        </div>

        {/* Diff 内容 */}
        <div className="overflow-y-auto max-h-[60vh] min-h-0">
          {lines.map((line, idx) => (
            <div key={idx} className={cn('grid grid-cols-2 border-b border-border/30 text-xs font-mono', getRowBg(line))}>
              {/* 旧版本列 */}
              <div className={cn('px-3 py-1.5 border-r border-border/30 min-h-[1.75rem] whitespace-pre-wrap break-words leading-relaxed',
                line.type === 'ins' ? 'bg-muted/20' : ''
              )}>
                {line.type !== 'ins' && (
                  <span className="select-none text-[10px] text-muted-foreground/50 mr-2 inline-block w-6 text-right shrink-0">
                    {line.oldNo}
                  </span>
                )}
                {line.type === 'del' && <span className="text-[10px] text-red-400 mr-1 select-none">−</span>}
                {line.type === 'mod' && <span className="text-[10px] text-yellow-400 mr-1 select-none">~</span>}
                <span className="text-foreground/90">
                  {renderSegs(line.oldSegs, 'old')}
                </span>
              </div>
              {/* 新版本列 */}
              <div className={cn('px-3 py-1.5 min-h-[1.75rem] whitespace-pre-wrap break-words leading-relaxed',
                line.type === 'del' ? 'bg-muted/20' : ''
              )}>
                {line.type !== 'del' && (
                  <span className="select-none text-[10px] text-muted-foreground/50 mr-2 inline-block w-6 text-right shrink-0">
                    {line.newNo}
                  </span>
                )}
                {line.type === 'ins' && <span className="text-[10px] text-green-400 mr-1 select-none">+</span>}
                {line.type === 'mod' && <span className="text-[10px] text-yellow-400 mr-1 select-none">~</span>}
                <span className="text-foreground/90">
                  {renderSegs(line.newSegs, 'new')}
                </span>
              </div>
            </div>
          ))}
          {lines.length === 0 && (
            <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">两个版本内容完全相同</div>
          )}
        </div>

        {/* 图例 */}
        <div className="px-4 py-2 border-t border-border bg-muted/20 flex items-center gap-4 shrink-0">
          <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <span className="w-3 h-3 rounded-sm bg-red-500/25 border border-red-500/30 shrink-0" />删除内容
          </span>
          <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <span className="w-3 h-3 rounded-sm bg-green-500/25 border border-green-500/30 shrink-0" />新增内容
          </span>
          <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <span className="w-3 h-3 rounded-sm bg-yellow-500/15 border border-yellow-500/25 shrink-0" />修改行
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
};

// ──────────────────────────────────────────────
// 工具
// ──────────────────────────────────────────────

interface ChaptersPanelProps {
  projectId: string;
  insertContent?: string;
  onInsertConsumed?: () => void;
}

function countWords(text: string) {
  return text.replace(/\s/g, '').length;
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const ChaptersPanel: React.FC<ChaptersPanelProps> = ({ projectId, insertContent, onInsertConsumed }) => {
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [titleEditing, setTitleEditing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Chapter | null>(null);
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [addingChapter, setAddingChapter] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [projectTitle, setProjectTitle] = useState('我的小说');
  // 版本历史
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<ChapterVersion[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [restoringVersion, setRestoringVersion] = useState<string | null>(null);
  // diff 对比
  const [selectedForDiff, setSelectedForDiff] = useState<Set<string>>(new Set());
  const [diffOpen, setDiffOpen] = useState(false);
  // 版本批量删除
  const [batchSelectMode, setBatchSelectMode] = useState(false);
  const [batchSelected, setBatchSelected] = useState<Set<string>>(new Set());
  const [deletingBatch, setDeletingBatch] = useState(false);

  // 备份频率（ms）: 30s / 1min / 5min / 手动
  const [backupInterval, setBackupInterval] = useState<number>(60000);
  // AI 语法检查
  const [grammarChecking, setGrammarChecking] = useState(false);
  const [grammarResult, setGrammarResult] = useState<string | null>(null);
  const [grammarOpen, setGrammarOpen] = useState(false);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedRef = useRef<string>('');
  const backupTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [lastBackupTime, setLastBackupTime] = useState<Date | null>(null);
  const [backupLabel, setBackupLabel] = useState<string>('');
  const [backupRetryCount, setBackupRetryCount] = useState(0);

  const activeChapter = chapters.find(c => c.id === activeChapterId) ?? null;

  const load = async () => {
    try {
      const data = await getChapters(projectId);
      setChapters(data);
      if (data.length > 0 && !activeChapterId) {
        setActiveChapterId(data[0].id);
        setEditContent(data[0].content);
        setEditTitle(data[0].title);
        lastSavedRef.current = data[0].content;
      }
    } catch {
      toast.error('加载章节失败');
    }
  };

  useEffect(() => {
    load();
    getProject(projectId).then(p => { if (p?.title) setProjectTitle(p.title); }).catch(() => {});
  }, [projectId]);

  // 60秒自动备份（根据 backupInterval 动态调整，0=手动）
  useEffect(() => {
    if (backupTimerRef.current) clearInterval(backupTimerRef.current);
    if (backupInterval === 0) return; // 手动模式
    backupTimerRef.current = setInterval(async () => {
      if (!activeChapterId) return;
      const current = editContent;
      if (!current || current === lastSavedRef.current) return;
      const wc = countWords(current);
      let attempts = 0;
      while (attempts < 3) {
        try {
          await saveChapterVersion(activeChapterId, projectId, editTitle, current, wc);
          lastSavedRef.current = current;
          setLastBackupTime(new Date());
          setBackupRetryCount(0);
          break;
        } catch {
          attempts++;
          setBackupRetryCount(attempts);
          if (attempts < 3) await new Promise(r => setTimeout(r, 2000 * attempts));
          else { /* 静默失败，下次继续尝试 */ }
        }
      }
    }, backupInterval);
    return () => { if (backupTimerRef.current) clearInterval(backupTimerRef.current); };
  }, [activeChapterId, projectId, editContent, editTitle, backupInterval]);

  // 更新备份时间标签
  useEffect(() => {
    if (!lastBackupTime) return;
    const updateLabel = () => {
      const diff = Math.floor((Date.now() - lastBackupTime.getTime()) / 1000);
      if (diff < 10) setBackupLabel('刚刚');
      else if (diff < 60) setBackupLabel(`${diff}秒前`);
      else setBackupLabel(`${Math.floor(diff / 60)}分钟前`);
    };
    updateLabel();
    const t = setInterval(updateLabel, 30000);
    return () => clearInterval(t);
  }, [lastBackupTime]);

  useEffect(() => {
    const ch = chapters.find(c => c.id === activeChapterId);
    if (ch) {
      setEditContent(ch.content);
      setEditTitle(ch.title);
      lastSavedRef.current = ch.content;
    }
  }, [activeChapterId]);

  useEffect(() => {
    if (insertContent) {
      setEditContent(prev => prev ? prev + '\n\n' + insertContent : insertContent);
      onInsertConsumed?.();
    }
  }, [insertContent]);

  const autoSave = useCallback(async (content: string, title: string) => {
    if (!activeChapterId) return;
    setSaving(true);
    try {
      const wc = countWords(content);
      await updateChapter(activeChapterId, { content, title, word_count: wc });
      setChapters(prev => prev.map(c => c.id === activeChapterId ? { ...c, content, title, word_count: wc } : c));
      if (Math.abs(content.length - lastSavedRef.current.length) > 50) {
        await saveChapterVersion(activeChapterId, projectId, title, content, wc).catch(() => {});
        lastSavedRef.current = content;
        setLastBackupTime(new Date());
      }
    } catch {
      toast.error('自动保存失败');
    } finally {
      setSaving(false);
    }
  }, [activeChapterId, projectId]);

  const handleContentChange = (v: string) => {
    setEditContent(v);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => autoSave(v, editTitle), 1500);
  };

  const handleTitleSave = async () => {
    if (!activeChapterId || !editTitle.trim()) return;
    setTitleEditing(false);
    await autoSave(editContent, editTitle.trim());
  };

  const handleMoveChapter = useCallback(async (id: string, dir: 'up' | 'down') => {
    const idx = chapters.findIndex(c => c.id === id);
    if (idx < 0) return;
    if (dir === 'up' && idx === 0) return;
    if (dir === 'down' && idx === chapters.length - 1) return;
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
    const next = [...chapters];
    [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
    setChapters(next);
    try {
      await reorderChapters(next.map(c => c.id));
    } catch {
      toast.error('排序保存失败');
      await load();
    }
  }, [chapters]);

  const handleAddChapter = async () => {
    if (!newChapterTitle.trim()) { toast.error('请输入章节标题'); return; }
    try {
      const ch = await createChapter(projectId, newChapterTitle.trim());
      toast.success('章节创建成功');
      setNewChapterTitle('');
      setAddingChapter(false);
      await load();
      if (ch) { setActiveChapterId(ch.id); }
    } catch {
      toast.error('创建失败');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteChapter(deleteTarget.id);
      toast.success('章节已删除');
      setDeleteTarget(null);
      const remaining = chapters.filter(c => c.id !== deleteTarget.id);
      setChapters(remaining);
      if (activeChapterId === deleteTarget.id) {
        setActiveChapterId(remaining[0]?.id ?? null);
      }
    } catch {
      toast.error('删除失败');
    }
  };

  const handleOpenHistory = async () => {
    if (!activeChapterId) return;
    setHistoryOpen(true);
    setSelectedForDiff(new Set());
    setBatchSelected(new Set());
    setBatchSelectMode(false);
    setLoadingVersions(true);
    try {
      const data = await getChapterVersions(activeChapterId);
      setVersions(data);
    } catch {
      toast.error('加载历史版本失败');
    } finally {
      setLoadingVersions(false);
    }
  };

  // 版本单条导出 TXT
  const handleExportVersion = (v: ChapterVersion) => {
    const text = `版本 v${v.version_number} · ${fmtDate(v.created_at)}\n${v.title}\n${'─'.repeat(40)}\n${v.content}`;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${v.title}_v${v.version_number}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`已导出版本 v${v.version_number}`);
  };

  // 批量删除版本
  const handleBatchDeleteVersions = async () => {
    if (!batchSelected.size) return;
    setDeletingBatch(true);
    try {
      await deleteChapterVersionsByIds([...batchSelected]);
      setVersions(prev => prev.filter(v => !batchSelected.has(v.id)));
      toast.success(`已删除 ${batchSelected.size} 个版本`);
      setBatchSelected(new Set());
      setBatchSelectMode(false);
    } catch {
      toast.error('批量删除失败');
    } finally {
      setDeletingBatch(false);
    }
  };

  // 手动立即备份
  const handleManualBackup = async () => {
    if (!activeChapterId || !editContent) return;
    const wc = countWords(editContent);
    try {
      await saveChapterVersion(activeChapterId, projectId, editTitle, editContent, wc);
      lastSavedRef.current = editContent;
      setLastBackupTime(new Date());
      toast.success('已手动保存版本');
    } catch {
      toast.error('手动备份失败');
    }
  };

  // AI 语法检查
  const handleGrammarCheck = async () => {
    if (!editContent.trim()) { toast.error('请先输入内容'); return; }
    setGrammarChecking(true);
    setGrammarResult(null);
    try {
      const { supabase } = await import('@/db/supabase');
      const textSlice = editContent.slice(0, 2000);
      const { data, error } = await supabase.functions.invoke('ai-writer', {
        body: {
          projectId,
          userMessage: `请对以下文本进行语法、标点、措辞检查，列出问题并给出修改建议（如无问题请说明文本质量良好）：\n\n${textSlice}`,
        },
      });
      if (error) throw error;
      setGrammarResult(data?.reply ?? data?.text ?? '检查完成，暂无具体反馈。');
      setGrammarOpen(true);
    } catch {
      toast.error('语法检查失败，请重试');
    } finally {
      setGrammarChecking(false);
    }
  };

  const toggleDiffSelect = (id: string) => {
    setSelectedForDiff(prev => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); }
      else if (next.size < 2) { next.add(id); }
      else { toast.info('最多同时选择 2 个版本进行对比'); }
      return next;
    });
  };

  const diffVersions = useMemo(() => {
    if (selectedForDiff.size !== 2) return null;
    const [a, b] = [...selectedForDiff].map(id => versions.find(v => v.id === id)!);
    return { a, b };
  }, [selectedForDiff, versions]);

  const handleRestoreVersion = async (v: ChapterVersion) => {
    if (!activeChapterId) return;
    setRestoringVersion(v.id);
    try {
      await updateChapter(activeChapterId, { content: v.content, title: v.title, word_count: v.word_count });
      setEditContent(v.content);
      setEditTitle(v.title);
      setChapters(prev => prev.map(c => c.id === activeChapterId ? { ...c, content: v.content, title: v.title, word_count: v.word_count } : c));
      lastSavedRef.current = v.content;
      toast.success(`已恢复到版本 v${v.version_number}`);
      setHistoryOpen(false);
    } catch {
      toast.error('恢复失败');
    } finally {
      setRestoringVersion(null);
    }
  };

  const wordCount = countWords(editContent);

  return (
    <div className="flex h-full">
      {/* 章节列表侧边 */}
      <div className="w-48 shrink-0 border-r border-border flex flex-col bg-card">
        <div className="flex items-center justify-between px-3 py-3 border-b border-border">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">章节目录</span>
          <div className="flex items-center gap-0.5">
            <button onClick={() => setExportOpen(true)} title="导出小说"
              className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
              <Download className="w-3.5 h-3.5" />
            </button>
            <button onClick={() => setAddingChapter(true)}
              className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {addingChapter && (
          <div className="px-3 py-2 border-b border-border space-y-1.5">
            <Input autoFocus placeholder="章节标题..." value={newChapterTitle}
              onChange={e => setNewChapterTitle(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleAddChapter(); if (e.key === 'Escape') setAddingChapter(false); }}
              className="h-7 text-xs bg-muted border-border text-foreground px-2" />
            <div className="flex gap-1">
              <Button size="sm" className="h-6 text-xs px-2 flex-1" onClick={handleAddChapter}>确认</Button>
              <Button size="sm" variant="secondary" className="h-6 text-xs px-2" onClick={() => setAddingChapter(false)}>取消</Button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {chapters.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 px-3 text-center">
              <FileText className="w-8 h-8 text-muted-foreground mb-2" />
              <p className="text-xs text-muted-foreground">还没有章节</p>
            </div>
          ) : (
            chapters.map((ch) => (
              <div key={ch.id} className={cn(
                'group flex items-center gap-2 px-3 py-2.5 cursor-pointer border-l-2 transition-all duration-150',
                activeChapterId === ch.id
                  ? 'border-l-primary bg-muted text-foreground'
                  : 'border-l-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground'
              )} onClick={() => setActiveChapterId(ch.id)}>
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium truncate">{ch.title}</p>
                  <p className="text-xs text-muted-foreground font-mono-num">{ch.word_count}字</p>
                </div>
                <div className="opacity-0 group-hover:opacity-100 flex flex-col transition-all shrink-0">
                  <button onClick={e => { e.stopPropagation(); handleMoveChapter(ch.id, 'up'); }}
                    className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                    <ChevronUp className="w-3 h-3" />
                  </button>
                  <button onClick={e => { e.stopPropagation(); handleMoveChapter(ch.id, 'down'); }}
                    className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                    <ChevronDown className="w-3 h-3" />
                  </button>
                </div>
                <button onClick={e => { e.stopPropagation(); setDeleteTarget(ch); }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:text-destructive transition-all">
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 编辑区 */}
      <div className="flex-1 min-w-0 flex flex-col">
        {activeChapter ? (
          <>
            {/* 标题栏 */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-border shrink-0">
              {titleEditing ? (
                <Input autoFocus value={editTitle}
                  onChange={e => setEditTitle(e.target.value)}
                  onBlur={handleTitleSave}
                  onKeyDown={e => { if (e.key === 'Enter') handleTitleSave(); }}
                  className="text-base font-semibold bg-transparent border-0 border-b border-primary rounded-none px-0 h-auto focus-visible:ring-0 text-foreground" />
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  <button className="text-base font-semibold text-foreground hover:text-primary transition-colors"
                    onClick={() => setTitleEditing(true)}>
                    {editTitle}
                  </button>
                  <PanelPresenceAvatars panelKey="chapters" />
                </div>
              )}
              <div className="flex items-center gap-2 shrink-0">
                {saving && <span className="text-xs text-muted-foreground animate-pulse">保存中...</span>}
                {!saving && lastBackupTime && (
                  <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <Clock className="w-3 h-3" />
                    {backupRetryCount > 0
                      ? <span className="text-yellow-500">重试中({backupRetryCount}/3)...</span>
                      : `备份：${backupLabel}`}
                  </span>
                )}
                <span className="text-xs text-muted-foreground font-mono-num">{wordCount} 字</span>
                {/* 备份频率选择 */}
                <select
                  value={String(backupInterval)}
                  onChange={e => setBackupInterval(Number(e.target.value))}
                  title="自动备份频率"
                  className="text-[10px] text-muted-foreground bg-transparent border border-border rounded px-1 py-0.5 focus:outline-none hover:border-primary/40 transition-colors"
                >
                  <option value="30000">30秒</option>
                  <option value="60000">1分钟</option>
                  <option value="300000">5分钟</option>
                  <option value="0">手动</option>
                </select>
                {backupInterval === 0 && (
                  <button onClick={handleManualBackup} title="立即备份"
                    className="p-1.5 rounded text-muted-foreground hover:text-primary hover:bg-muted transition-colors">
                    <Save className="w-3.5 h-3.5" />
                  </button>
                )}
                {/* AI 语法检查 */}
                <button onClick={handleGrammarCheck} disabled={grammarChecking} title="AI 语法检查"
                  className="p-1.5 rounded text-muted-foreground hover:text-primary hover:bg-muted transition-colors disabled:opacity-50">
                  {grammarChecking
                    ? <AlertCircle className="w-3.5 h-3.5 animate-pulse text-primary" />
                    : <Sparkles className="w-3.5 h-3.5" />}
                </button>
                <button onClick={handleOpenHistory} title="查看版本历史"
                  className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
                  <History className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0 p-5">
              <Textarea value={editContent} onChange={e => handleContentChange(e.target.value)}
                placeholder="开始写作..."
                className="w-full h-full resize-none bg-transparent border-0 text-foreground placeholder:text-muted-foreground text-base leading-relaxed focus-visible:ring-0 p-0" />
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
            <FileText className="w-12 h-12 text-muted-foreground mb-3" />
            <p className="text-sm font-medium text-foreground mb-1">选择或新建章节</p>
            <p className="text-xs text-muted-foreground mb-4">从左侧目录选择章节，或点击 + 新建</p>
            <Button size="sm" onClick={() => setAddingChapter(true)} className="gap-1.5">
              <Plus className="w-3.5 h-3.5" />新建第一章
            </Button>
          </div>
        )}
      </div>

      {/* 版本历史对话框 */}
      <Dialog open={historyOpen} onOpenChange={v => { setHistoryOpen(v); if (!v) { setSelectedForDiff(new Set()); setBatchSelected(new Set()); setBatchSelectMode(false); } }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground flex items-center gap-2">
              <History className="w-4 h-4 text-primary" />
              版本历史 · {activeChapter?.title}
            </DialogTitle>
          </DialogHeader>

          {/* 操作栏 */}
          {!loadingVersions && versions.length >= 1 && (
            <div className="flex items-center gap-2 flex-wrap">
              {!batchSelectMode ? (
                <>
                  <span className="text-xs text-muted-foreground flex-1">
                    {selectedForDiff.size === 0 && '勾选两个版本进行对比'}
                    {selectedForDiff.size === 1 && '再选一个版本'}
                    {selectedForDiff.size === 2 && <span className="text-primary font-medium">已选 2 个版本，可以对比</span>}
                  </span>
                  {selectedForDiff.size > 0 && (
                    <button onClick={() => setSelectedForDiff(new Set())} className="text-[10px] text-muted-foreground hover:text-foreground">清除</button>
                  )}
                  <Button size="sm" className="h-7 px-2.5 text-xs gap-1 shrink-0" disabled={selectedForDiff.size !== 2}
                    onClick={() => { setHistoryOpen(false); setDiffOpen(true); }}>
                    <GitCompare className="w-3 h-3" />对比
                  </Button>
                  <button onClick={() => { setBatchSelectMode(true); setSelectedForDiff(new Set()); }}
                    className="text-[10px] px-2 py-1 rounded border border-border text-muted-foreground hover:text-foreground hover:border-primary/40 transition-all">
                    批量管理
                  </button>
                </>
              ) : (
                <>
                  <span className="text-xs text-muted-foreground flex-1">已选 {batchSelected.size} 个</span>
                  <button onClick={() => setBatchSelected(prev => prev.size === versions.length ? new Set() : new Set(versions.map(v => v.id)))}
                    className="text-[10px] text-muted-foreground hover:text-foreground transition-colors">
                    {batchSelected.size === versions.length ? '取消全选' : '全选'}
                  </button>
                  <Button size="sm" variant="secondary" className="h-7 px-2.5 text-xs shrink-0"
                    onClick={() => { setBatchSelectMode(false); setBatchSelected(new Set()); }}>取消</Button>
                  <Button size="sm" className="h-7 px-2.5 text-xs gap-1 shrink-0 bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    disabled={!batchSelected.size || deletingBatch} onClick={handleBatchDeleteVersions}>
                    <Trash2 className="w-3 h-3" />{deletingBatch ? '删除中...' : `删除(${batchSelected.size})`}
                  </Button>
                </>
              )}
            </div>
          )}

          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {loadingVersions ? (
              <div className="flex items-center justify-center py-8 text-muted-foreground text-sm">加载中...</div>
            ) : versions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <Clock className="w-8 h-8 text-muted-foreground mb-2" />
                <p className="text-sm text-muted-foreground">暂无历史版本</p>
                <p className="text-xs text-muted-foreground mt-1">内容变化超过 50 字时自动保存版本</p>
              </div>
            ) : (
              versions.map(v => {
                const isDiffSel = selectedForDiff.has(v.id);
                const isBatchSel = batchSelected.has(v.id);
                const highlighted = batchSelectMode ? isBatchSel : isDiffSel;
                return (
                  <div key={v.id} className={cn(
                    'flex items-start gap-3 p-3 rounded-lg border transition-colors cursor-pointer',
                    highlighted ? 'border-primary/60 bg-primary/8 shadow-sm' : 'border-border bg-muted/30 hover:border-primary/30'
                  )} onClick={() => {
                    if (batchSelectMode) {
                      setBatchSelected(prev => { const n = new Set(prev); n.has(v.id) ? n.delete(v.id) : n.add(v.id); return n; });
                    } else { toggleDiffSelect(v.id); }
                  }}>
                    <div className={cn('w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 mt-1.5 transition-colors',
                      highlighted ? 'border-primary bg-primary' : 'border-border bg-background')}>
                      {highlighted && <svg viewBox="0 0 10 8" className="w-2.5 h-2 text-primary-foreground fill-current"><path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>}
                    </div>
                    <div className="w-8 h-8 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                      <span className="text-xs font-bold text-primary">v{v.version_number}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{v.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{fmtDate(v.created_at)} · {v.word_count} 字</p>
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-2 italic">{v.content.slice(0, 80)}...</p>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <Button size="sm" variant="outline" className="h-7 px-2 text-xs gap-1"
                        onClick={e => { e.stopPropagation(); handleRestoreVersion(v); }} disabled={restoringVersion === v.id}>
                        <RotateCcw className="w-3 h-3" />{restoringVersion === v.id ? '恢复中' : '恢复'}
                      </Button>
                      <button onClick={e => { e.stopPropagation(); handleExportVersion(v); }}
                        className="h-7 px-2 text-xs rounded border border-border text-muted-foreground hover:text-primary hover:border-primary/40 transition-all flex items-center gap-1">
                        <Download className="w-3 h-3" />导出
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* AI 语法检查结果 */}
      <Dialog open={grammarOpen} onOpenChange={setGrammarOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" />AI 语法检查结果
            </DialogTitle>
          </DialogHeader>
          <div className="max-h-80 overflow-y-auto">
            <pre className="text-sm text-foreground whitespace-pre-wrap font-sans leading-relaxed p-3 bg-muted/30 rounded-lg border border-border">
              {grammarResult ?? '暂无结果'}
            </pre>
          </div>
          <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => setGrammarOpen(false)}>关闭</Button></div>
        </DialogContent>
      </Dialog>

      {/* Diff 对比弹窗 */}
      {diffVersions && (
        <DiffDialog
          open={diffOpen}
          onOpenChange={v => { setDiffOpen(v); if (!v) { setHistoryOpen(true); } }}
          versionA={diffVersions.a}
          versionB={diffVersions.b}
        />
      )}

      {/* 删除确认 */}
      <AlertDialog open={!!deleteTarget} onOpenChange={open => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">删除章节</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              确认删除「{deleteTarget?.title}」？此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-secondary border-border text-foreground">取消</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} projectTitle={projectTitle} chapters={chapters} />
    </div>
  );
};
