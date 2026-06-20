import React, { createContext, useContext, useEffect, useRef, useState } from 'react';

// ── 类型 ────────────────────────────────────────
export interface OnlineUser {
  id: string;
  name: string;
  activePanel?: string;
  joinedAt: number;
}

interface PresenceContextValue {
  onlineUsers: OnlineUser[];
  selfId: string;
  selfName: string;
}

const PresenceContext = createContext<PresenceContextValue>({
  onlineUsers: [],
  selfId: '',
  selfName: '',
});

export const usePresence = () => useContext(PresenceContext);

// ── 工具函数 ────────────────────────────────────
const AVATAR_ADJECTIVES = ['灵巧', '神秘', '聪慧', '奔放', '沉稳', '温柔', '果敢', '睿智'];
const AVATAR_NOUNS      = ['书匠', '墨客', '诗人', '说书人', '笔侠', '剑客', '词人', '文士'];

function getOrCreateUser(): { id: string; name: string } {
  const LS_KEY = 'ai_writer_presence_user';
  try {
    const stored = JSON.parse(localStorage.getItem(LS_KEY) ?? '{}');
    if (stored.id && stored.name) return stored;
    const name =
      AVATAR_ADJECTIVES[Math.floor(Math.random() * AVATAR_ADJECTIVES.length)] +
      AVATAR_NOUNS[Math.floor(Math.random() * AVATAR_NOUNS.length)];
    const id = `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const user = { id, name };
    localStorage.setItem(LS_KEY, JSON.stringify(user));
    return user;
  } catch {
    return { id: `u-${Date.now()}`, name: '匿名写手' };
  }
}

// ── Provider ────────────────────────────────────
interface PresenceProviderProps {
  projectId: string;
  activePanel: string;
  children: React.ReactNode;
}

export const PresenceProvider: React.FC<PresenceProviderProps> = ({
  projectId,
  activePanel,
  children,
}) => {
  const selfRef = useRef(getOrCreateUser());
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const channelRef = useRef<{ track?: (d: Record<string, unknown>) => void } | null>(null);

  // 初始化 Realtime Presence 订阅
  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let channelInstance: any = null;

    const setup = async () => {
      try {
        const { supabase } = await import('@/db/supabase');
        if (cancelled) return;

        const self = selfRef.current;
        const ch = supabase.channel(`project-presence-${projectId}`, {
          config: { presence: { key: self.id } },
        });
        channelInstance = ch;
        channelRef.current = ch;

        ch.on('presence', { event: 'sync' }, () => {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const state: Record<string, any[]> = ch.presenceState();
            const users: OnlineUser[] = Object.values(state)
              .flat()
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              .map((u: any) => ({
                id: u.id ?? '',
                name: u.name ?? '匿名写手',
                activePanel: u.activePanel as string | undefined,
                joinedAt: (u.joinedAt as number) ?? Date.now(),
              }));
            users.sort((a, b) =>
              a.id === self.id ? -1 : b.id === self.id ? 1 : a.joinedAt - b.joinedAt,
            );
            if (!cancelled) setOnlineUsers(users);
          } catch {
            // 静默忽略
          }
        }).subscribe(async (status: string) => {
          if (status === 'SUBSCRIBED' && !cancelled) {
            try {
              await ch.track({
                id: self.id,
                name: self.name,
                activePanel,
                joinedAt: Date.now(),
              });
            } catch {
              // 静默忽略
            }
          }
        });
      } catch {
        // Realtime 不可用，降级：只显示自己
        if (!cancelled) {
          const self = selfRef.current;
          setOnlineUsers([{ ...self, joinedAt: Date.now() }]);
        }
      }
    };

    setup();

    return () => {
      cancelled = true;
      if (channelInstance) {
        try {
          channelInstance.untrack();
          import('@/db/supabase')
            .then(({ supabase }) => supabase.removeChannel(channelInstance))
            .catch(() => {});
        } catch {
          // 忽略
        }
      }
    };
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  // activePanel 变化时更新 presence track
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ch = channelRef.current as any;
    if (!ch?.track) return;
    const self = selfRef.current;
    try {
      ch.track({ id: self.id, name: self.name, activePanel, joinedAt: Date.now() });
    } catch {
      // 忽略
    }
  }, [activePanel]);

  return (
    <PresenceContext.Provider
      value={{ onlineUsers, selfId: selfRef.current.id, selfName: selfRef.current.name }}
    >
      {children}
    </PresenceContext.Provider>
  );
};
