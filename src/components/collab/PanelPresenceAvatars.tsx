import React from 'react';
import { cn } from '@/lib/utils';
import { usePresence } from '@/contexts/PresenceContext';
import { getColorForId } from '@/components/collab/OnlinePresence';

interface PanelPresenceAvatarsProps {
  /** 当前面板的 key，如 'ai' | 'chapters' | 'characters' 等 */
  panelKey: string;
  className?: string;
}

/**
 * 展示当前正在查看同一面板的其他在线用户头像（不含自己）。
 * 无其他用户时渲染 null，不占空间。
 */
export const PanelPresenceAvatars: React.FC<PanelPresenceAvatarsProps> = ({ panelKey, className }) => {
  const { onlineUsers, selfId } = usePresence();

  const others = onlineUsers.filter(
    (u) => u.id !== selfId && u.activePanel === panelKey,
  );

  if (others.length === 0) return null;

  const SHOW_MAX = 4;

  return (
    <div
      className={cn('flex items-center -space-x-1.5 shrink-0', className)}
      title={others.map((u) => u.name).join('、') + ' 也在此处'}
    >
      {others.slice(0, SHOW_MAX).map((user) => (
        <div
          key={user.id}
          title={`${user.name} 正在查看`}
          className={cn(
            'w-5 h-5 rounded-full flex items-center justify-center text-[8px] font-bold text-white border-2 border-background shadow-sm shrink-0',
            getColorForId(user.id),
          )}
        >
          {user.name.slice(0, 1)}
        </div>
      ))}
      {others.length > SHOW_MAX && (
        <div className="w-5 h-5 rounded-full flex items-center justify-center text-[8px] font-bold bg-muted text-muted-foreground border-2 border-background shadow-sm shrink-0">
          +{others.length - SHOW_MAX}
        </div>
      )}
    </div>
  );
};
