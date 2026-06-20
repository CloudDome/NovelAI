import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { WorkspaceLayout } from '@/components/layouts/WorkspaceLayout';
import { AiPanel } from '@/components/panels/AiPanel';
import { ChaptersPanel } from '@/components/panels/ChaptersPanel';
import { CharactersPanel } from '@/components/panels/CharactersPanel';
import { WorldPanel } from '@/components/panels/WorldPanel';
import { PlotPanel } from '@/components/panels/PlotPanel';
import { AgentPanel } from '@/components/panels/AgentPanel';
import { LlmConfigPanel } from '@/components/panels/LlmConfigPanel';
import { StatsPanel } from '@/components/panels/StatsPanel';
import { TemplateLibrary } from '@/components/modals/TemplateLibrary';
import { PresenceProvider } from '@/contexts/PresenceContext';
import { getProject } from '@/services/api';
import type { WorkspacePanel, Project } from '@/types/types';
import { Skeleton } from '@/components/ui/skeleton';

export const WorkspacePage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [activePanel, setActivePanel] = useState<WorkspacePanel>('ai');
  const [pendingInsert, setPendingInsert] = useState<string | undefined>(undefined);
  const [templateLibraryOpen, setTemplateLibraryOpen] = useState(false);

  useEffect(() => {
    if (!projectId) { navigate('/'); return; }
    getProject(projectId).then(p => {
      if (!p) { toast.error('项目不存在'); navigate('/'); return; }
      setProject(p);
    }).catch(() => {
      toast.error('加载项目失败');
      navigate('/');
    }).finally(() => setLoading(false));
  }, [projectId]);

  const handleInsertToChapter = useCallback((text: string) => {
    setPendingInsert(text);
    setActivePanel('chapters');
  }, []);

  if (loading || !project || !projectId) {
    return (
      <div className="flex min-h-screen bg-background p-8 gap-6">
        <Skeleton className="w-56 h-screen rounded-lg" />
        <div className="flex-1 space-y-4">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  return (
    <PresenceProvider projectId={projectId} activePanel={activePanel}>
      <WorkspaceLayout
        projectTitle={project.title}
        activePanel={activePanel}
        onPanelChange={setActivePanel}
        onOpenTemplateLibrary={() => setTemplateLibraryOpen(true)}
      >
        <div className="h-full">
          {activePanel === 'ai' && <AiPanel projectId={projectId} onInsertToChapter={handleInsertToChapter} onNavigate={setActivePanel} />}
          {activePanel === 'chapters' && (
            <ChaptersPanel projectId={projectId} insertContent={pendingInsert} onInsertConsumed={() => setPendingInsert(undefined)} />
          )}
          {activePanel === 'characters' && <CharactersPanel projectId={projectId} />}
          {activePanel === 'world' && <WorldPanel projectId={projectId} />}
          {activePanel === 'plot' && <PlotPanel projectId={projectId} />}
          {activePanel === 'agent' && <AgentPanel projectId={projectId} />}
          {activePanel === 'llm' && <LlmConfigPanel />}
          {activePanel === 'stats' && <StatsPanel projectId={projectId} />}
        </div>

        <TemplateLibrary
          open={templateLibraryOpen}
          onOpenChange={setTemplateLibraryOpen}
          onUse={(template) => {
            toast.success(`已选择模板「${template.title}」，可在 Agent 面板中开始创作`);
            setActivePanel('agent');
          }}
        />
      </WorkspaceLayout>
    </PresenceProvider>
  );
};

export default WorkspacePage;
