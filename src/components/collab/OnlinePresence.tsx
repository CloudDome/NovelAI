import React, { useEffect, useRef, useState } from 'react';
import { Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePresence } from '@/contexts/PresenceContext';

// ── 用户颜色池 ─────────────────────────────────
const AVATAR_COLORS = [
  'bg-[hsl(var(--primary))]',
  'bg-[hsl(var(--chart-2))]',
  'bg-[hsl(var(--chart-3))]',
  'bg-[hsl(var(--chart-4))]',
  'bg-[hsl(var(--chart-5))]',
];

export function getColorForId(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = ((h << 5) - h + id.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

interface OnlinePresenceProps {
  className?: string;
}

export const OnlinePresence: React.FC<OnlinePresenceProps> = ({ className }) => {
  const { onlineUsers, selfId } = usePresence();
  const [showList, setShowList] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (listRef.current && !listRef.current.contains(e.target as Node)) setShowList(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const totalCount = onlineUsers.length;
  const SHOW_MAX = 3;

  const PANEL_LABEL: Record<string, string> = {
    ai: 'AI助手', chapters: '章节', characters: '角色', world: '世界观',
    plot: '情节', agent: 'Agent', stats: '统计', llm: '模型配置',
  };

  return (
    <div className={cn('relative flex items-center gap-1', className)} ref={listRef}>
      {/* 头像叠加展示 */}
      <div className="flex items-center -space-x-1.5 cursor-pointer" onClick={() => setShowList(v => !v)}>
        {onlineUsers.slice(0, SHOW_MAX).map((user) => (
          <div
            key={user.id}
            title={user.id === selfId ? `${user.name}（我）` : user.name}
            className={cn(
              'w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold text-white border-2 border-background shadow-sm shrink-0',
              getColorForId(user.id),
              user.id === selfId && 'ring-1 ring-primary',
            )}
          >
            {user.name.slice(0, 1)}
          </div>
        ))}
        {totalCount > SHOW_MAX && (
          <div className="w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold bg-muted text-muted-foreground border-2 border-background shadow-sm shrink-0">
            +{totalCount - SHOW_MAX}
          </div>
        )}
      </div>

      {/* 在线人数角标 */}
      <button
        onClick={() => setShowList(v => !v)}
        className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors"
      >
        <Users className="w-3 h-3" />
        <span>{totalCount}</span>
      </button>

      {/* 用户列表浮层 */}
      {showList && (
        <div className="absolute right-0 top-8 z-50 w-52 rounded-lg border border-border bg-popover shadow-lg p-2 space-y-0.5">
          <p className="text-[10px] text-muted-foreground px-2 py-1 font-medium">
            当前在线 · {totalCount} 人
          </p>
          {onlineUsers.map((user) => (
            <div
              key={user.id}
              className={cn(
                'flex items-center gap-2 px-2 py-1.5 rounded-md',
                user.id === selfId ? 'bg-primary/5' : 'hover:bg-muted/50',
              )}
            >
              <div className={cn(
                'w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0',
                getColorForId(user.id),
              )}>
                {user.name.slice(0, 1)}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-foreground truncate">
                  {user.name}
                  {user.id === selfId && (
                    <span className="text-[10px] text-primary ml-1">(我)</span>
                  )}
                </p>
                {user.activePanel && (
                  <p className="text-[10px] text-muted-foreground">
                    正在查看：{PANEL_LABEL[user.activePanel] ?? user.activePanel}
                  </p>
                )}
              </div>
              <div className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />
            </div>
          ))}
          {onlineUsers.filter(u => u.id !== selfId).length === 0 && (
            <p className="text-[10px] text-muted-foreground text-center py-1">只有你一人在线</p>
          )}
        </div>
      )}
    </div>
  );
};
