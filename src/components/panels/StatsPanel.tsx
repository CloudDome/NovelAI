import React, { useEffect, useState } from 'react';
import { BarChart2, BookOpen, FileText, Users, Globe, TrendingUp, Calendar, Clock, Award, PieChart, GitBranch } from 'lucide-react';
import { Loader2 } from 'lucide-react';
import { getChapters, getCharacters, getWorldSettings, getPlotNodes } from '@/services/api';
import type { Chapter, Character, WorldSetting, PlotNode } from '@/types/types';
import { cn } from '@/lib/utils';
import { PanelPresenceAvatars } from '@/components/collab/PanelPresenceAvatars';

interface StatsPanelProps { projectId: string; }

function formatRelative(iso: string) {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (d === 0) return '今天'; if (d === 1) return '昨天'; return `${d} 天前`;
}

// ── 按日期统计字数（折线图数据）────────────────────────
function buildDailyWords(chapters: Chapter[]): { date: string; words: number }[] {
  const map: Record<string, number> = {};
  chapters.forEach(ch => { const k = ch.updated_at.slice(0, 10); map[k] = (map[k] ?? 0) + ch.word_count; });
  return Object.entries(map).sort(([a], [b]) => a.localeCompare(b)).slice(-14).map(([date, words]) => ({ date, words }));
}

// ── 角色出现频次（在章节内容中匹配名字）────────────────
function buildCharFrequency(chapters: Chapter[], characters: Character[]): { name: string; count: number }[] {
  const text = chapters.map(c => c.content || '').join('\n');
  return characters
    .map(ch => ({ name: ch.name, count: (text.match(new RegExp(ch.name, 'g')) ?? []).length }))
    .filter(x => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
}

// ── 情节进度（plot节点按状态分布）──────────────────────
function buildPlotProgress(plots: PlotNode[]): { label: string; count: number; color: string }[] {
  const map: Record<string, number> = {};
  plots.forEach(p => { const k = p.status ?? '规划中'; map[k] = (map[k] ?? 0) + 1; });
  const COLOR_MAP: Record<string, string> = {
    '规划中': 'hsl(var(--muted-foreground))',
    '进行中': 'hsl(var(--primary))',
    '已完成': 'hsl(var(--chart-3))',
    '已放弃': 'hsl(var(--destructive))',
  };
  return Object.entries(map).map(([label, count]) => ({ label, count, color: COLOR_MAP[label] ?? 'hsl(var(--chart-4))' }));
}

// ── 折线图（SVG）──────────────────────────────────────
const LineChart: React.FC<{ data: { date: string; words: number }[] }> = ({ data }) => {
  if (data.length < 2) return null;
  const W = 300, H = 80, PAD = 8;
  const maxW = Math.max(...data.map(d => d.words), 1);
  const pts = data.map((d, i) => ({
    x: PAD + (i / (data.length - 1)) * (W - PAD * 2),
    y: H - PAD - (d.words / maxW) * (H - PAD * 2),
    ...d,
  }));
  const polyline = pts.map(p => `${p.x},${p.y}`).join(' ');
  const areaPath = `M${pts[0].x},${H - PAD} ` + pts.map(p => `L${p.x},${p.y}`).join(' ') + ` L${pts[pts.length - 1].x},${H - PAD} Z`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: `${H}px` }}>
      <defs>
        <linearGradient id="lineGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0.25" />
          <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill="url(#lineGrad)" />
      <polyline points={polyline} fill="none" stroke="hsl(var(--primary))" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r="3" fill="hsl(var(--primary))" />
          <title>{p.date}: {p.words.toLocaleString()}字</title>
        </g>
      ))}
      {/* X轴标签 */}
      {pts.filter((_, i) => i === 0 || i === Math.floor(pts.length / 2) || i === pts.length - 1).map((p, i) => (
        <text key={i} x={p.x} y={H} textAnchor="middle" fontSize="8" fill="hsl(var(--muted-foreground))">{p.date.slice(5)}</text>
      ))}
    </svg>
  );
};

// ── 柱状图（角色频次）────────────────────────────────
const CharFreqChart: React.FC<{ data: { name: string; count: number }[] }> = ({ data }) => {
  if (!data.length) return <p className="text-xs text-muted-foreground text-center py-4">章节内容中未检测到角色名称</p>;
  const max = Math.max(...data.map(d => d.count), 1);
  const colors = ['hsl(var(--primary))', 'hsl(var(--chart-2))', 'hsl(var(--chart-3))', 'hsl(var(--chart-4))', 'hsl(var(--chart-5))'];
  return (
    <div className="space-y-2">
      {data.map((d, i) => (
        <div key={d.name} className="flex items-center gap-2">
          <span className="text-xs text-foreground w-16 shrink-0 truncate">{d.name}</span>
          <div className="flex-1 h-4 bg-muted rounded-sm overflow-hidden">
            <div
              className="h-full rounded-sm transition-all"
              style={{ width: `${(d.count / max) * 100}%`, backgroundColor: colors[i % colors.length] }}
            />
          </div>
          <span className="text-[10px] text-muted-foreground w-8 text-right shrink-0">{d.count}次</span>
        </div>
      ))}
    </div>
  );
};

// ── 情节进度饼图（SVG）────────────────────────────────
const PlotPieChart: React.FC<{ data: { label: string; count: number; color: string }[] }> = ({ data }) => {
  const total = data.reduce((s, d) => s + d.count, 0);
  if (!total) return <p className="text-xs text-muted-foreground text-center py-4">暂无情节节点数据</p>;
  const R = 36, CX = 50, CY = 50;
  let angle = -Math.PI / 2;
  const slices = data.map(d => {
    const sweep = (d.count / total) * 2 * Math.PI;
    const x1 = CX + R * Math.cos(angle), y1 = CY + R * Math.sin(angle);
    angle += sweep;
    const x2 = CX + R * Math.cos(angle), y2 = CY + R * Math.sin(angle);
    const large = sweep > Math.PI ? 1 : 0;
    return { ...d, path: `M${CX},${CY} L${x1},${y1} A${R},${R} 0 ${large} 1 ${x2},${y2} Z`, pct: Math.round((d.count / total) * 100) };
  });
  return (
    <div className="flex items-center gap-4 flex-wrap">
      <svg viewBox="0 0 100 100" className="w-24 h-24 shrink-0">
        {slices.map((s, i) => <path key={i} d={s.path} fill={s.color}><title>{s.label}: {s.count}个 ({s.pct}%)</title></path>)}
        <circle cx={CX} cy={CY} r={R * 0.45} fill="hsl(var(--card))" />
        <text x={CX} y={CY + 1} textAnchor="middle" dominantBaseline="middle" fontSize="9" fontWeight="bold" fill="hsl(var(--foreground))">{total}</text>
        <text x={CX} y={CY + 10} textAnchor="middle" fontSize="6" fill="hsl(var(--muted-foreground))">个节点</text>
      </svg>
      <div className="flex flex-col gap-1.5">
        {slices.map((s, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: s.color }} />
            <span className="text-xs text-foreground">{s.label}</span>
            <span className="text-[10px] text-muted-foreground ml-1">{s.count}个 · {s.pct}%</span>
          </div>
        ))}
      </div>
    </div>
  );
};

// ── StatCard ────────────────────────────────────────
const StatCard: React.FC<{
  icon: React.ElementType; label: string; value: string | number; sub?: string; accent?: boolean;
}> = ({ icon: Icon, label, value, sub, accent }) => (
  <div className={cn('rounded-lg border p-4 flex items-start gap-3', accent ? 'border-primary/30 bg-primary/5' : 'border-border bg-card')}>
    <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center shrink-0', accent ? 'bg-primary/15' : 'bg-muted')}>
      <Icon className={cn('w-4 h-4', accent ? 'text-primary' : 'text-muted-foreground')} />
    </div>
    <div className="flex-1 min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('text-xl font-bold mt-0.5', accent ? 'text-primary' : 'text-foreground')}>{value}</p>
      {sub && <p className="text-[10px] text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  </div>
);

// ── 主组件 ──────────────────────────────────────────
export const StatsPanel: React.FC<StatsPanelProps> = ({ projectId }) => {
  const [chapters,   setChapters]   = useState<Chapter[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [worlds,     setWorlds]     = useState<WorldSetting[]>([]);
  const [plots,      setPlots]      = useState<PlotNode[]>([]);
  const [loading,    setLoading]    = useState(true);

  useEffect(() => {
    Promise.all([getChapters(projectId), getCharacters(projectId), getWorldSettings(projectId), getPlotNodes(projectId)])
      .then(([chs, chars, ws, ps]) => { setChapters(chs); setCharacters(chars); setWorlds(ws); setPlots(ps); })
      .catch(() => {}).finally(() => setLoading(false));
  }, [projectId]);

  if (loading) return <div className="flex items-center justify-center h-full"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>;

  const totalWords = chapters.reduce((s, c) => s + c.word_count, 0);
  const avgWords   = chapters.length > 0 ? Math.round(totalWords / chapters.length) : 0;
  const maxChapter = chapters.reduce<Chapter | null>((m, c) => (!m || c.word_count > m.word_count) ? c : m, null);
  const latestChapter = chapters.reduce<Chapter | null>((m, c) => (!m || c.updated_at > m.updated_at) ? c : m, null);
  const dailyData     = buildDailyWords(chapters);
  const charFreqData  = buildCharFrequency(chapters, characters);
  const plotProgress  = buildPlotProgress(plots);
  const hasData = chapters.length > 0;
  const progressPct = Math.min(100, Math.round((totalWords / 100000) * 100));

  function wordLabel(n: number) { return n >= 10000 ? `${(n / 10000).toFixed(1)}万字` : `${n}字`; }

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      <div className="flex items-center gap-2 px-5 py-4 border-b border-border shrink-0">
        <BarChart2 className="w-4 h-4 text-primary" />
        <span className="text-sm font-semibold text-foreground">创作统计</span>
        <PanelPresenceAvatars panelKey="stats" />
      </div>

      <div className="flex-1 px-5 py-5 space-y-6">
        {/* 核心数据卡片 */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard icon={FileText} label="总字数"     value={wordLabel(totalWords)} sub={`共 ${chapters.length} 章`} accent />
          <StatCard icon={Users}    label="角色数量"   value={characters.length} sub="已创建角色" />
          <StatCard icon={Globe}    label="世界观条目" value={worlds.length} sub="已录入" />
          <StatCard icon={BookOpen} label="情节节点"   value={plots.length} sub="已规划" />
        </div>

        {/* 完本进度 */}
        {hasData && (
          <div className="rounded-lg border border-border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-primary" />
                <p className="text-xs font-semibold text-foreground">完本进度（以 10 万字为参考）</p>
              </div>
              <span className="text-sm font-bold text-primary">{progressPct}%</span>
            </div>
            <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
              <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${progressPct}%` }} />
            </div>
            <p className="text-[10px] text-muted-foreground">当前 {wordLabel(totalWords)} / 目标 10万字</p>
          </div>
        )}

        {/* 折线图：字数趋势 */}
        {dailyData.length > 1 && (
          <div className="rounded-lg border border-border bg-card p-4 space-y-3">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-primary" />
              <p className="text-xs font-semibold text-foreground">近 14 天更新字数趋势</p>
            </div>
            <LineChart data={dailyData} />
          </div>
        )}

        {/* 角色出现频次图 */}
        {characters.length > 0 && (
          <div className="rounded-lg border border-border bg-card p-4 space-y-3">
            <div className="flex items-center gap-1.5">
              <PieChart className="w-3.5 h-3.5 text-primary" />
              <p className="text-xs font-semibold text-foreground">角色出现频次（Top 10）</p>
              <span className="ml-auto text-[10px] text-muted-foreground">基于章节文本匹配</span>
            </div>
            <CharFreqChart data={charFreqData} />
          </div>
        )}

        {/* 情节进度分布饼图 */}
        {plots.length > 0 && (
          <div className="rounded-lg border border-border bg-card p-4 space-y-3">
            <div className="flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-primary" />
              <p className="text-xs font-semibold text-foreground">情节节点进度分布</p>
            </div>
            <PlotPieChart data={plotProgress} />
          </div>
        )}

        {/* 章节字数表 */}
        {hasData && (
          <div className="rounded-lg border border-border bg-card overflow-hidden">
            <div className="flex items-center gap-1.5 px-4 py-3 border-b border-border">
              <FileText className="w-3.5 h-3.5 text-primary" />
              <p className="text-xs font-semibold text-foreground">章节字数一览</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="text-left px-4 py-2 text-muted-foreground font-medium whitespace-nowrap">章节</th>
                    <th className="text-right px-4 py-2 text-muted-foreground font-medium whitespace-nowrap">字数</th>
                    <th className="text-right px-4 py-2 text-muted-foreground font-medium whitespace-nowrap hidden md:table-cell">更新时间</th>
                    <th className="px-4 py-2 w-28 hidden md:table-cell" />
                  </tr>
                </thead>
                <tbody>
                  {chapters.map((ch, i) => {
                    const pct = totalWords > 0 ? (ch.word_count / totalWords) * 100 : 0;
                    return (
                      <tr key={ch.id} className="border-b border-border/50 last:border-0 hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-2 font-medium text-foreground whitespace-nowrap">
                          <span className="text-muted-foreground mr-2">#{i + 1}</span>{ch.title}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-foreground whitespace-nowrap">{ch.word_count.toLocaleString()}</td>
                        <td className="px-4 py-2 text-right text-muted-foreground whitespace-nowrap hidden md:table-cell">{formatRelative(ch.updated_at)}</td>
                        <td className="px-4 py-2 hidden md:table-cell">
                          <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                            <div className="h-full bg-primary/60 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 创作亮点 */}
        {hasData && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {maxChapter && (
              <div className="rounded-lg border border-border bg-card p-3 space-y-1">
                <div className="flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-primary" />
                  <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">最长章节</p>
                </div>
                <p className="text-sm font-medium text-foreground truncate">{maxChapter.title}</p>
                <p className="text-xs text-primary font-bold">{wordLabel(maxChapter.word_count)}</p>
              </div>
            )}
            <div className="rounded-lg border border-border bg-card p-3 space-y-1">
              <div className="flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-primary" />
                <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">平均章节字数</p>
              </div>
              <p className="text-sm font-medium text-foreground">{wordLabel(avgWords)}</p>
              <p className="text-xs text-muted-foreground">共 {chapters.length} 章节</p>
            </div>
            {latestChapter && (
              <div className="rounded-lg border border-border bg-card p-3 space-y-1">
                <div className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-primary" />
                  <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">最近更新</p>
                </div>
                <p className="text-sm font-medium text-foreground truncate">{latestChapter.title}</p>
                <p className="text-xs text-muted-foreground">{formatRelative(latestChapter.updated_at)}</p>
              </div>
            )}
          </div>
        )}

        {/* 空状态 */}
        {!hasData && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <BarChart2 className="w-12 h-12 text-muted-foreground mb-3" />
            <p className="text-sm font-medium text-foreground mb-1">暂无创作数据</p>
            <p className="text-xs text-muted-foreground">开始写作后，统计数据将自动出现在这里</p>
          </div>
        )}
      </div>
    </div>
  );
};
