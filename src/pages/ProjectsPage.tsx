import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, BookOpen, Clock, FileText, Trash2, Download, Archive } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import {
  getProjects, createProject, deleteProject,
  getChapters, getCharacters, getWorldSettings, getPlotNodes,
} from '@/services/api';
import type { Project } from '@/types/types';

const GENRES = ['玄幻', '仙侠', '科幻', '武侠', '都市', '历史', '奇幻', '悬疑', '言情', '其他'];

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
}

function formatWordCount(n: number) {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万字`;
  return `${n}字`;
}

function downloadJSON(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export const ProjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [form, setForm] = useState({ title: '', description: '', genre: '玄幻' });
  const [submitting, setSubmitting] = useState(false);
  const [backingUp, setBackingUp] = useState<string | null>(null);

  const load = async () => {
    try {
      const data = await getProjects();
      setProjects(data);
    } catch {
      toast.error('加载项目失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async () => {
    if (!form.title.trim()) { toast.error('请输入项目名称'); return; }
    setSubmitting(true);
    try {
      await createProject({ title: form.title.trim(), description: form.description.trim(), genre: form.genre });
      toast.success('项目创建成功');
      setCreateOpen(false);
      setForm({ title: '', description: '', genre: '玄幻' });
      load();
    } catch {
      toast.error('创建失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteProject(deleteTarget.id);
      toast.success('项目已删除');
      setDeleteTarget(null);
      load();
    } catch {
      toast.error('删除失败');
    }
  };

  const handleBackup = async (project: Project) => {
    setBackingUp(project.id);
    try {
      const [chapters, characters, worlds, plots] = await Promise.all([
        getChapters(project.id),
        getCharacters(project.id),
        getWorldSettings(project.id),
        getPlotNodes(project.id),
      ]);
      const backup = {
        exportedAt: new Date().toISOString(),
        version: '1.0',
        project,
        chapters,
        characters,
        worldSettings: worlds,
        plotNodes: plots,
      };
      const safeTitle = project.title.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_');
      downloadJSON(backup, `${safeTitle}_备份_${new Date().toISOString().slice(0, 10)}.json`);
      toast.success('备份文件已下载');
    } catch {
      toast.error('备份失败，请重试');
    } finally {
      setBackingUp(null);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* 顶部导航栏 */}
      <header className="border-b border-border px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded bg-primary/20 flex items-center justify-center">
              <BookOpen className="w-4 h-4 text-primary" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-foreground">小说 Agent</h1>
              <p className="text-xs text-muted-foreground">AI 辅助创作工具</p>
            </div>
          </div>
          <Button onClick={() => setCreateOpen(true)} size="sm" className="gap-1.5">
            <Plus className="w-4 h-4" />
            新建项目
          </Button>
        </div>
      </header>

      {/* 内容区 */}
      <main className="max-w-6xl mx-auto px-6 py-8">
        <div className="mb-8">
          <h2 className="text-2xl font-bold text-foreground mb-1">我的作品</h2>
          <p className="text-sm text-muted-foreground">管理你的所有小说项目</p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-44 rounded-lg" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
              <BookOpen className="w-7 h-7 text-muted-foreground" />
            </div>
            <p className="text-base font-medium text-foreground mb-1">暂无项目</p>
            <p className="text-sm text-muted-foreground mb-6">点击「新建项目」开始你的创作之旅</p>
            <Button onClick={() => setCreateOpen(true)} size="sm" className="gap-1.5">
              <Plus className="w-4 h-4" />新建项目
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* 新建卡片 */}
            <button
              onClick={() => setCreateOpen(true)}
              className="h-44 rounded-lg border border-dashed border-border hover:border-primary/50 flex flex-col items-center justify-center gap-2 text-muted-foreground hover:text-primary transition-all duration-200 group"
            >
              <div className="w-10 h-10 rounded-full border border-dashed border-current flex items-center justify-center group-hover:bg-primary/10 transition-colors">
                <Plus className="w-5 h-5" />
              </div>
              <span className="text-sm font-medium">新建项目</span>
            </button>

            {projects.map((project) => (
              <Card
                key={project.id}
                className="h-44 flex flex-col card-hover cursor-pointer bg-card border-border relative group"
                onClick={() => navigate(`/workspace/${project.id}`)}
              >
                <CardHeader className="pb-2 pt-4 px-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <span className="inline-block text-xs px-2 py-0.5 rounded bg-primary/15 text-primary font-medium mb-1.5">{project.genre || '未分类'}</span>
                      <h3 className="text-base font-semibold text-foreground truncate">{project.title}</h3>
                    </div>
                    {/* 操作按钮（悬停显示） */}
                    <div
                      className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        title="备份项目"
                        disabled={backingUp === project.id}
                        className="p-1.5 rounded hover:bg-primary/10 hover:text-primary text-muted-foreground transition-colors disabled:opacity-40"
                        onClick={() => handleBackup(project)}
                      >
                        {backingUp === project.id
                          ? <Archive className="w-3.5 h-3.5 animate-pulse" />
                          : <Download className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        className="p-1.5 rounded hover:bg-destructive/20 hover:text-destructive text-muted-foreground transition-colors"
                        onClick={() => setDeleteTarget(project)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="flex-1 px-4 pb-4 flex flex-col justify-between">
                  <p className="text-xs text-muted-foreground line-clamp-2">{project.description || '暂无简介'}</p>
                  <div className="flex items-center justify-between mt-3">
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <FileText className="w-3 h-3" />
                      <span className="font-mono-num">{formatWordCount(project.word_count)}</span>
                    </div>
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="w-3 h-3" />
                      <span>{formatDate(project.updated_at)}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>

      {/* 新建项目对话框 */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground">新建小说项目</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-sm text-foreground">项目名称 <span className="text-destructive">*</span></Label>
              <Input placeholder="输入小说标题..." value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                className="bg-muted border-border text-foreground placeholder:text-muted-foreground" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm text-foreground">简介</Label>
              <Textarea placeholder="简短描述你的故事..." value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                className="bg-muted border-border text-foreground placeholder:text-muted-foreground resize-none" rows={3} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm text-foreground">类型</Label>
              <Select value={form.genre} onValueChange={v => setForm(f => ({ ...f, genre: v }))}>
                <SelectTrigger className="bg-muted border-border text-foreground">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-card border-border">
                  {GENRES.map(g => (
                    <SelectItem key={g} value={g} className="text-foreground hover:bg-muted">{g}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>取消</Button>
            <Button onClick={handleCreate} disabled={submitting}>
              {submitting ? '创建中...' : '创建项目'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除确认 */}
      <AlertDialog open={!!deleteTarget} onOpenChange={open => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">确认删除项目</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              将永久删除「{deleteTarget?.title}」及其所有内容（章节、角色、世界观、情节等），此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-secondary border-border text-foreground hover:bg-muted">取消</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              确认删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default ProjectsPage;
