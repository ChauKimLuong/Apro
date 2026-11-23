import './loading-state.css';

function LoadingRows({ label }: { label: string }) {
  return (
    <div className="data-loading" role="status">
      <span className="loading-caption">{label}</span>
      <div className="data-loading-rows" aria-hidden="true">
        {[0, 1, 2].map((row) => (
          <div className="data-loading-row" key={row}>
            <span className="loading-placeholder data-loading-title" />
            <span className="loading-placeholder data-loading-detail" />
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

export function AppLoading() {
  return (
    <div className="app-loading" role="status">
      <div className="app-loading-content">
        <span className="app-loading-brand">Apro</span>
        <span className="app-loading-track" aria-hidden="true" />
        <p>Đang tải…</p>
      </div>
    </div>
  );
}
