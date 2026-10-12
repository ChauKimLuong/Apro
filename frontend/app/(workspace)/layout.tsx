import WorkspaceShell from '@/components/layout/workspace-shell';
import '@/components/shared/cloud-surface.css';
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
