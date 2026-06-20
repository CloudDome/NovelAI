import ProjectsPage from './pages/ProjectsPage';
import WorkspacePage from './pages/WorkspacePage';
import type { ReactNode } from 'react';

export interface RouteConfig {
  name: string;
  path: string;
  element: ReactNode;
  visible?: boolean;
  public?: boolean;
}

export const routes: RouteConfig[] = [
  {
    name: '项目管理',
    path: '/',
    element: <ProjectsPage />,
    public: true,
  },
  {
    name: '创作工作台',
    path: '/workspace/:projectId',
    element: <WorkspacePage />,
    public: true,
  },
];
