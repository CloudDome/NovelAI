import React, { useState } from 'react';
import { BookOpen, Search, ChevronRight, Sparkles, Star } from 'lucide-react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface Template {
  id: string;
  title: string;
  genre: string;
  synopsis: string;
  tags: string[];
  chapters: number;
  wordsPerChapter: number;
  featured?: boolean;
}

const TEMPLATES: Template[] = [
  {
    id: 'xuanhuan-1', title: '天地之间', genre: '玄幻', featured: true,
    synopsis: '少年机缘修仙，踏上问鼎天下之路，途中结义兄弟、历经磨难、悟透大道。',
    tags: ['热血', '成长', '修炼体系'], chapters: 12, wordsPerChapter: 3000,
  },
  {
    id: 'dushi-1', title: '归途', genre: '都市', featured: true,
    synopsis: '落魄青年回乡，在故土重新找到方向，商场、情感双线并行。',
    tags: ['现实', '奋斗', '情感'], chapters: 10, wordsPerChapter: 2500,
  },
  {
    id: 'kehuan-1', title: '银河遗迹', genre: '科幻',
    synopsis: '人类探险队在废弃星球发现上古文明遗迹，揭开宇宙存亡的秘密。',
    tags: ['冒险', '硬科幻', '悬疑'], chapters: 15, wordsPerChapter: 3500,
  },
  {
    id: 'xuanyi-1', title: '午夜告白', genre: '悬疑',
    synopsis: '侦探在连环失踪案中发现超自然线索，与神秘势力斗智斗勇。',
    tags: ['推理', '悬疑', '惊悚'], chapters: 8, wordsPerChapter: 2800,
  },
  {
    id: 'lishi-1', title: '江山如故', genre: '历史',
    synopsis: '布衣少年逢乱世，辅佐明主一统天下，书写一段历史传奇。',
    tags: ['权谋', '战争', '历史'], chapters: 20, wordsPerChapter: 3000,
  },
  {
    id: 'yanqing-1', title: '初遇', genre: '言情',
    synopsis: '两个性格迥异的年轻人在错误的时间相遇，却在对的时候选择彼此。',
    tags: ['甜宠', '青春', '情感成长'], chapters: 10, wordsPerChapter: 2000,
  },
  {
    id: 'qihuan-1', title: '异界旅人', genre: '奇幻',
    synopsis: '普通人意外穿越到魔法大陆，用现代知识与智慧在异世界开创新天地。',
    tags: ['异界', '成长', '冒险'], chapters: 14, wordsPerChapter: 3000,
  },
  {
    id: 'wuxia-1', title: '江湖令', genre: '武侠',
    synopsis: '年轻侠客偶得武林秘籍，卷入江湖纷争，为正义而战。',
    tags: ['快意恩仇', '江湖', '武功'], chapters: 12, wordsPerChapter: 2800,
  },
];

const GENRES = ['全部', '玄幻', '都市', '科幻', '悬疑', '历史', '言情', '奇幻', '武侠'];

interface TemplateLibraryProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onUse: (template: Template) => void;
}

export const TemplateLibrary: React.FC<TemplateLibraryProps> = ({ open, onOpenChange, onUse }) => {
  const [search, setSearch] = useState('');
  const [genre, setGenre] = useState('全部');

  const filtered = TEMPLATES.filter(t => {
    const matchGenre = genre === '全部' || t.genre === genre;
    const matchSearch = !search || t.title.includes(search) || t.synopsis.includes(search) || t.tags.some(tag => tag.includes(search));
    return matchGenre && matchSearch;
  });

  const featured = filtered.filter(t => t.featured);
  const rest = filtered.filter(t => !t.featured);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-2xl bg-card border-border max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-foreground flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary" />
            模板库
            <span className="text-xs font-normal text-muted-foreground ml-1">选择一个模板快速开始创作</span>
          </DialogTitle>
        </DialogHeader>

        {/* 搜索 + 类型筛选 */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input placeholder="搜索模板..." value={search} onChange={e => setSearch(e.target.value)}
              className="pl-9 h-9 text-sm bg-muted border-border text-foreground" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {GENRES.map(g => (
              <button key={g} onClick={() => setGenre(g)}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-medium transition-colors border',
                  genre === g
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-muted text-muted-foreground border-border hover:border-primary/40 hover:text-foreground'
                )}>
                {g}
              </button>
            ))}
          </div>
        </div>

        {/* 精选模板 */}
        {featured.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <Star className="w-3.5 h-3.5 text-primary" />
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">精选推荐</p>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {featured.map(t => <TemplateCard key={t.id} template={t} onUse={() => { onUse(t); onOpenChange(false); }} featured />)}
            </div>
          </div>
        )}

        {/* 全部模板 */}
        {rest.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">全部模板</p>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {rest.map(t => <TemplateCard key={t.id} template={t} onUse={() => { onUse(t); onOpenChange(false); }} />)}
            </div>
          </div>
        )}

        {filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Sparkles className="w-10 h-10 text-muted-foreground mb-3" />
            <p className="text-sm text-muted-foreground">没有找到匹配的模板</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

const TemplateCard: React.FC<{ template: Template; onUse: () => void; featured?: boolean }> = ({ template: t, onUse, featured }) => (
  <div className={cn(
    'rounded-lg border p-4 flex flex-col gap-2 transition-all hover:border-primary/40 group',
    featured ? 'border-primary/25 bg-primary/5' : 'border-border bg-card hover:bg-muted/30'
  )}>
    <div className="flex items-start justify-between gap-2">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap mb-1">
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted border border-border text-muted-foreground font-medium">{t.genre}</span>
          {featured && <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/15 text-primary border border-primary/30 font-medium flex items-center gap-0.5"><Star className="w-2.5 h-2.5" />精选</span>}
        </div>
        <h3 className="text-sm font-semibold text-foreground">{t.title}</h3>
      </div>
    </div>
    <p className="text-xs text-muted-foreground leading-relaxed flex-1">{t.synopsis}</p>
    <div className="flex flex-wrap gap-1">
      {t.tags.map(tag => (
        <span key={tag} className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">{tag}</span>
      ))}
    </div>
    <div className="flex items-center justify-between mt-1">
      <span className="text-[10px] text-muted-foreground">{t.chapters} 章 · 每章约 {t.wordsPerChapter.toLocaleString()} 字</span>
      <Button size="sm" className="h-7 px-3 text-xs gap-1 shrink-0" onClick={onUse}>
        使用模板 <ChevronRight className="w-3 h-3" />
      </Button>
    </div>
  </div>
);

export type { Template };
