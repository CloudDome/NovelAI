import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen, Users, Globe, List, Sparkles, ChevronLeft,
  LayoutDashboard, Menu, PenLine, Bot, Settings2, Settings, BarChart2, Library
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { WorkspacePanel } from '@/types/types';
import { SettingsDialog } from '@/components/panels/SettingsDialog';
import { OnlinePresence } from '@/components/collab/OnlinePresence';

interface WorkspaceLayoutProps {
  projectTitle: string;
  activePanel: WorkspacePanel;
  onPanelChange: (panel: WorkspacePanel) => void;
  onOpenTemplateLibrary?: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { key: WorkspacePanel; label: string; icon: React.ElementType }[] = [
  { key: 'ai',         label: 'AI写作',    icon: Sparkles },
  { key: 'chapters',   label: '章节编辑',  icon: PenLine },
  { key: 'characters', label: '角色管理',  icon: Users },
  { key: 'world',      label: '世界观',    icon: Globe },
  { key: 'plot',       label: '情节规划',  icon: List },
  { key: 'agent',      label: 'Agent协作', icon: Bot },
  { key: 'llm',        label: '模型配置',  icon: Settings2 },
  { key: 'stats',      label: '创作统计',  icon: BarChart2 },
];

const SidebarContent: React.FC<{
  projectTitle: string;
  activePanel: WorkspacePanel;
  onPanelChange: (panel: WorkspacePanel) => void;
  onBack: () => void;
  onClose?: () => void;
  onSettings: () => void;
  onOpenTemplateLibrary?: () => void;
}> = ({ projectTitle, activePanel, onPanelChange, onBack, onClose, onSettings, onOpenTemplateLibrary }) => (
  <div className="flex flex-col h-full bg-sidebar">
    {/* 顶部标志 */}
    <div className="px-4 py-5 border-b border-sidebar-border">
      <div className="flex items-center gap-2 mb-4">
        <div className="w-7 h-7 rounded bg-primary/20 flex items-center justify-center shrink-0">
          <BookOpen className="w-4 h-4 text-primary" />
        </div>
        <span className="text-sm font-semibold text-foreground tracking-wide">小说 Agent</span>
      </div>
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        <ChevronLeft className="w-3 h-3" />
        所有项目
      </button>
      <p className="mt-2 text-sm font-medium text-foreground truncate" title={projectTitle}>{projectTitle}</p>
    </div>

    {/* 导航 */}
    <nav className="flex-1 px-2 py-3 space-y-0.5">
      {NAV_ITEMS.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          onClick={() => { onPanelChange(key); onClose?.(); }}
          className={cn(
            'w-full flex items-center gap-3 px-3 py-2.5 rounded text-sm transition-all duration-150',
            activePanel === key
              ? 'nav-active text-foreground font-medium'
              : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-foreground'
          )}
        >
          <Icon className={cn('w-4 h-4 shrink-0', activePanel === key ? 'text-primary' : '')} />
          {label}
        </button>
      ))}
    </nav>

    {/* 底部 */}
    <div className="px-4 py-4 border-t border-sidebar-border space-y-2">
      {onOpenTemplateLibrary && (
        <button
          onClick={() => { onOpenTemplateLibrary(); onClose?.(); }}
          className="w-full flex items-center gap-2 px-3 py-2 rounded text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-foreground transition-all duration-150"
        >
          <Library className="w-4 h-4 shrink-0" />
          模板库
        </button>
      )}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <LayoutDashboard className="w-3.5 h-3.5 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">创作工作台</span>
        </div>
        <button
          onClick={onSettings}
          title="偏好设置"
          className="p-1.5 rounded hover:bg-sidebar-accent text-muted-foreground hover:text-foreground transition-colors"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  </div>
);
export const WorkspaceLayout: React.FC<WorkspaceLayoutProps> = ({
  projectTitle, activePanel, onPanelChange, onOpenTemplateLibrary, children
}) => {
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const handleBack = () => navigate('/');

  return (
    <div className="flex min-h-screen w-full bg-background">
      {/* 桌面侧边栏 */}
      <aside className="hidden lg:flex flex-col w-56 shrink-0 border-r border-border">
        <SidebarContent
          projectTitle={projectTitle}
          activePanel={activePanel}
          onPanelChange={onPanelChange}
          onBack={handleBack}
          onSettings={() => setSettingsOpen(true)}
          onOpenTemplateLibrary={onOpenTemplateLibrary}
        />
      </aside>

      {/* 移动端侧边栏 */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="p-0 w-56 bg-sidebar border-r border-sidebar-border">
          <SidebarContent
            projectTitle={projectTitle}
            activePanel={activePanel}
            onPanelChange={onPanelChange}
            onBack={handleBack}
            onClose={() => setMobileOpen(false)}
            onSettings={() => { setMobileOpen(false); setSettingsOpen(true); }}
            onOpenTemplateLibrary={onOpenTemplateLibrary}
          />
        </SheetContent>
      </Sheet>

      {/* 主内容 */}
      <div className="flex-1 min-w-0 flex flex-col overflow-x-hidden">
        {/* 移动端顶部栏 */}
        <header className="lg:hidden flex items-center gap-3 px-4 py-3 border-b border-border shrink-0">
          <button
            onClick={() => setMobileOpen(true)}
            className="p-1.5 rounded hover:bg-muted transition-colors"
          >
            <Menu className="w-5 h-5 text-muted-foreground" />
          </button>
          <span className="text-sm font-medium text-foreground truncate flex-1 min-w-0">{projectTitle}</span>
          <OnlinePresence className="shrink-0" />
          <span className="text-xs text-primary shrink-0">
            {NAV_ITEMS.find(n => n.key === activePanel)?.label}
          </span>
        </header>

        {/* 桌面端顶部在线状态栏 */}
        <div className="hidden lg:flex items-center justify-end gap-2 px-4 py-2 border-b border-border shrink-0">
          <OnlinePresence />
        </div>

        {/* 内容区 */}
        <main className="flex-1 min-h-0 overflow-hidden">
          {children}
        </main>
      </div>

      {/* 设置弹窗 */}
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
};
