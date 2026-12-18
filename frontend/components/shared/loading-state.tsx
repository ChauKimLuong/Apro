import type { ReactNode } from 'react';
import { TbCloud as Cloud } from 'react-icons/tb';
import './loading-state.css';

function LoadingRows({ label }: { label: string }) {
  return (
    <div className="data-loading" role="status">
      <span className="loading-caption"><Cloud size={18} aria-hidden="true" /> {label}</span>
      <div className="data-loading-rows" aria-hidden="true">
        {[0, 1, 2].map((row) => (
          <div className="data-loading-row" key={row}>
            <span className="loading-placeholder data-loading-marker" />
            <div className="data-loading-lines">
              <span className="loading-placeholder data-loading-title" />
              <span className="loading-placeholder data-loading-detail" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DataLoading() {
  return <LoadingRows label="Đang tải dữ liệu…" />;
}

export function WorkspaceLoading() {
  return (
    <div className="workspace-loading">
      <LoadingRows label="Đang tải nội dung…" />
    </div>
  );
}

export function AppStatus({ children }: { children: ReactNode }) {
  return (
    <main className="app-status">
      <div className="app-status-panel">
        <span className="app-status-cloud" aria-hidden="true"><Cloud size={34} strokeWidth={1.6} /></span>
        {children}
      </div>
    </main>
  );
}

export function AppLoading() {
  return (
    <AppStatus>
      <div className="app-loading" role="status">
        <p>Đang tải Apro…</p>
        <span className="app-loading-track" aria-hidden="true" />
      </div>
    </AppStatus>
  );
}
