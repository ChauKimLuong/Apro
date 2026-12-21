'use client';
import {Avatar} from '@/components/shared';
import { useEffect, useRef, useState } from 'react';
import {
  Background,
  Controls,
  ReactFlow,
  Handle,
  Position,
  type Node,
  type Edge,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {useResource} from '@/lib/api/use-resource';
import {api} from '@/lib/api/client';
import {useSession} from '@/features/auth/hooks/use-session';
import {useAction} from '@/components/shared/use-action';
import type { Chart } from '../api';
import { normalizeSearchText } from '@/lib/format/search-text';
import { TbMinus, TbPlus } from 'react-icons/tb';
import './org-chart.css';

const types: Record<string, string> = {
  COMPANY: 'Công ty',
  DIVISION: 'Khối',
  DEPARTMENT: 'Phòng ban',
  TEAM: 'Nhóm',
};
function people(unit: Chart): string[] {
  return [...unit.members.map((m) => m.employeeId), ...unit.children.flatMap(people)];
}
function flatten(units: Chart[]): Chart[] {
  return units.flatMap((u) => [u, ...flatten(u.children)]);
}
const nodeTypes = {
  unit: ({ data }: { data: Node['data'] }) => (
    <div className="unit-box">
      <Handle type="target" position={Position.Top} />
      {data.body as React.ReactNode}
      <Handle type="source" position={Position.Bottom} />
    </div>
  ),
};

export function OrgChart({ roots, add }: { roots: Chart[]; add?: (u: Chart) => void }) {
  const leaders=useResource<Record<string,string>>('profile/leaders'),action=useAction(),{actor}=useSession();
  const [fold, setFold] = useState<string[]>([]);
  const [selected, setSelected] = useState('');
  const [search, setSearch] = useState('');
  const [flow, setFlow] = useState<ReactFlowInstance>();
  const [large, setLarge] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!flow || !area.current) return;
    let timer: number;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void flow.fitView({padding:0.12,maxZoom:1}), 180);
    });
    observer.observe(area.current);
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [flow]);
  const units = flatten(roots),
    current = units.find((u) => u.id === selected);
  const matches = units.filter((u) =>
    normalizeSearchText(u.name).includes(normalizeSearchText(search.trim())),
  );
  const path = new Set<string>();
  for (
    let item = current;
    item && !path.has(item.id);
    item = units.find((u) => u.id === item?.parentId)
  )
    path.add(item.id);
  const nodes: Node[] = [],
    edges: Edge[] = [];
  let leaf = 0;
  const fit = () =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => flow?.fitView({ padding: 0.12, maxZoom: 1 })),
    );
  function visit(u: Chart, level: number): number {
    const closed = fold.includes(u.id);
    const xs = closed ? [] : u.children.map((child) => visit(child, level + 1));
    const x = xs.length ? (xs[0] + xs[xs.length - 1]) / 2 : leaf++ * 268;
    const y = level * 204;
    const total = new Set(people(u)).size;
    const managers = u.members.filter((m) =>
      m.assignments.some((a)=>a.id===leaders.data?.[u.id]),
    );
    nodes.push({
      id: u.id,
      type: 'unit',
      // Provide dimensions before React Flow measures the first frame for fitView.
      initialWidth: 238,
      initialHeight: 155,
      position: { x, y },
      className: path.has(u.id) ? 'org-selected' : '',
      data: {
        body: (
          <>
            <button
              type="button"
              className="org-open nodrag nopan"
              onClick={() => {
                setSelected(u.id);
                fit();
              }}
            >
              <small>
                {types[u.type]}
                {u.status !== 'ACTIVE' ? ' · Ngừng hoạt động' : ''}
              </small>
              <strong title={u.name}>{u.name}</strong>
              <span>
                {u.members.length} trực thuộc · {total} tổng cộng
              </span>
              {managers.length > 0 && (
                <small>Phụ trách: {managers.map((m) => m.fullName).join(', ')}</small>
              )}
            </button>
            {u.children.length > 0 && (
              <button
                type="button"
                className="org-fold nodrag nopan"
                aria-expanded={!closed}
                aria-label={(closed ? 'Mở rộng ' : 'Thu gọn ') + u.name}
                onClick={() => {
                  setFold(closed ? fold.filter((id) => id !== u.id) : [...fold, u.id]);
                  fit();
                }}
              >
                {closed ? (
                  <TbPlus size={16} aria-hidden="true" />
                ) : (
                  <TbMinus size={16} aria-hidden="true" />
                )}
              </button>
            )}
          </>
        ),
      },
    });
    if (u.parentId && level)
      edges.push({
        id: u.id,
        source: u.parentId,
        target: u.id,
        type: 'smoothstep',
        style: { stroke: path.has(u.id) ? 'var(--primary)' : '#92aaca', strokeWidth: 2 },
      });
    return x;
  }
  roots.forEach((u) => visit(u, 0));
  function focus(u: Chart) {
    setFold([]);
    setSelected(u.id);
    setSearch('');
    requestAnimationFrame(() =>
      requestAnimationFrame(() => flow?.fitView({ nodes: [{ id: u.id }], maxZoom: 1 })),
    );
  }
  return (
    <div
      className={'org-chart panel ' + (large ? 'org-large' : '')}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setLarge(false);
          fit();
        }
      }}
    >
      <div className="org-tools">
        <div className="org-find">
          <input
            placeholder="Tìm đơn vị…"
            aria-label="Tìm đơn vị trên sơ đồ"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && matches[0]) focus(matches[0]);
            }}
          />
          {search.trim() && (
            <div>
              {matches.length
                ? matches.map((u) => (
                    <button type="button" key={u.id} onClick={() => focus(u)}>
                      {u.name}
                    </button>
                  ))
                : 'Không tìm thấy đơn vị'}
            </div>
          )}
        </div>
        <button
          className="button"
          onClick={() => {
            setFold([]);
            fit();
          }}
        >
          Mở rộng tất cả
        </button>
        <button
          className="button"
          onClick={() => {
            setFold(units.map((u) => u.id));
            setSelected('');
            fit();
          }}
        >
          Thu gọn tất cả
        </button>
        <button className="button" onClick={fit}>
          Vừa khung
        </button>
        <button
          className="button"
          onClick={() => {
            setLarge(!large);
            fit();
          }}
        >
          {large ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
        </button>
      </div>
      <div className="org-area" ref={area}>
        <ReactFlow
          ariaLabelConfig={{'controls.zoomIn.ariaLabel':'Phóng to','controls.zoomOut.ariaLabel':'Thu nhỏ','controls.fitView.ariaLabel':'Vừa khung'}}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onInit={setFlow}
          fitView
          fitViewOptions={{ maxZoom: 1, padding: 0.12 }}
          minZoom={0.05}
          maxZoom={1.6}
          nodesFocusable={false}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
        >
          <Controls showInteractive={false} />
          <Background />
        </ReactFlow>
        {current && (
          <aside>
            <button
              className="button"
              onClick={() => {
                setSelected('');
                fit();
              }}
            >
              Đóng
            </button>
            <h3>{current.name}</h3>
            <p>
              {[...path]
                .reverse()
                .map((id) => units.find((u) => u.id === id)?.name)
                .join(' › ')}
            </p>
            {add && current.type !== 'TEAM' && current.status === 'ACTIVE' && (
              <button
                className="button primary"
                onClick={() => {
                  setLarge(false);
                  add(current);
                }}
              >
                Thêm đơn vị con
              </button>
            )}
            {actor.permissions.ORGANIZATION_MANAGE?.includes('ORGANIZATION')&&leaders.data&&<label className="field-label">Người phụ trách đơn vị
 <select disabled={action.busy} value={leaders.data[current.id]||''} onChange={e=>{const assignment=e.target.value;void action.run(async()=>{await api('profile/leaders/'+current.id,'PATCH',{assignment});leaders.reload()},'Đã lưu người phụ trách.')}}>
 <option value="">Chưa chỉ định</option>{current.members.flatMap(m=>m.assignments.map(a=><option key={a.id} value={a.id}>{m.fullName} · {a.position.name}</option>))}</select></label>}
 {(action.error||leaders.error)&&<p role="alert">{action.error||leaders.error}</p>}
 <h4>Nhân sự trực thuộc ({current.members.length})</h4>
            {current.members.map((m) => (
              <p key={m.employeeId}>
                <Avatar small name={m.fullName} id={m.employeeId}/> <strong>{m.fullName}</strong> · {m.employeeCode}
                <br />
                {m.assignments.map((a) => a.position.name).join(', ')}
              </p>
            ))}
          </aside>
        )}
      </div>
    </div>
  );
}
