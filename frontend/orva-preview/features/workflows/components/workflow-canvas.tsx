'use client';
import { useTheme } from '@/features/theme/theme-provider';
import type { Field } from '@/features/forms/types';
import {
  buildWorkflowGraph,
  workflowStepFocusIds,
  type FlowNode,
} from '@/features/workflows/lib/workflow-graph';
import {
  TbArrowRight as ArrowRight,
  TbRefresh as ArrowsClockwise,
  TbClock as Clock,
  TbPointer as CursorClick,
  TbGitBranch as GitBranch,
  TbPlayerPlayFilled,
  TbCircleCheckFilled,
  TbUserCircle as UserCircle,
  TbUsers as UsersThree,
} from 'react-icons/tb';
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  Handle,
  Position,
  ReactFlow,
  useNodesState,
  type EdgeProps,
  type NodeChange,
  type NodeProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { memo, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { WorkflowLayout } from '../lib/workflow-layout';
import type { Definition, WorkflowDirectory, WorkflowSimulation } from '../types';

const WorkflowNode = memo(function WorkflowNode({ data }: NodeProps<FlowNode>) {
  const kind = data.kind,
    tiny = kind === 'merge';
  const Icon =
    kind === 'start'
      ? TbPlayerPlayFilled
      : kind === 'end'
        ? TbCircleCheckFilled
        : kind === 'condition'
          ? GitBranch
          : kind === 'participant'
            ? UserCircle
            : kind === 'join'
              ? UsersThree
              : kind === 'skip'
                ? ArrowRight
                : UsersThree;
  return (
    <div
      className={`wf-node wf-node-${kind}${data.selected ? ' is-active' : ''}${data.state ? ' is-' + data.state : ''}${data.playbackCurrent ? ' is-playback-current' : ''}`}
    >
      {kind !== 'start' && (
        <Handle type="target" position={Position.Top} id="in" isConnectable={false} />
      )}
      {['skip', 'merge'].includes(kind) && (
        <Handle
          type="target"
          position={kind === 'skip' ? Position.Left : Position.Right}
          id="side"
          isConnectable={false}
        />
      )}
      {!tiny && (
        <div className="wf-node-heading">
          <span className="wf-node-icon">
            <Icon size={19} />
          </span>
          <span className="wf-node-eyebrow">
            {kind === 'approval'
              ? `BƯỚC ${(data.stepIndex || 0) + 1}`
              : kind === 'condition'
                ? `TRƯỚC BƯỚC ${(data.stepIndex || 0) + 1}`
                : kind === 'join'
                  ? `KẾT QUẢ BƯỚC ${(data.stepIndex || 0) + 1}`
                  : kind === 'participant'
                    ? `NGƯỜI DUYỆT · BƯỚC ${(data.stepIndex || 0) + 1}`
                    : kind === 'skip'
                      ? 'NHÁNH BỎ QUA'
                      : kind === 'start'
                        ? 'ĐẦU VÀO'
                        : 'KẾT THÚC'}
          </span>
          {data.state && (
            <span className="wf-node-state">
              {data.state === 'matched'
                ? 'Đi qua'
                : data.state === 'skipped'
                  ? 'Bỏ qua'
                  : 'Cần sửa'}
            </span>
          )}
        </div>
      )}
      <strong className="wf-node-title" title={data.title}>
        {data.title}
      </strong>
      {data.subtitle && (
        <span className="wf-node-subtitle" title={data.subtitle}>
          {data.subtitle}
        </span>
      )}
      {!!data.lines?.length && (
        <div className="wf-node-lines">
          {data.lines.map((line, i) => (
            <span key={i} title={line}>
              {line}
            </span>
          ))}
        </div>
      )}
      {(data.policy || data.sla) && (
        <div className="wf-node-footer">
          {data.policy && <span>{data.policy}</span>}
          {data.sla && (
            <span>
              <Clock size={12} />
              {data.sla}
            </span>
          )}
        </div>
      )}
      {kind !== 'end' && (
        <Handle type="source" position={Position.Bottom} id="out" isConnectable={false} />
      )}
      {kind === 'condition' && (
        <Handle type="source" position={Position.Right} id="no" isConnectable={false} />
      )}
    </div>
  );
});
function BypassEdge({ id, sourceX, sourceY, targetX, targetY, markerEnd, style }: EdgeProps) {
  const elbow = 14,
    vertical = Math.max(sourceY, targetY - elbow);
  const direction = sourceX > targetX ? -1 : 1;
  const path = `M ${sourceX} ${sourceY} L ${sourceX} ${vertical} Q ${sourceX} ${targetY} ${sourceX + direction * elbow} ${targetY} L ${targetX} ${targetY}`;
  return <BaseEdge id={id} path={path} markerEnd={markerEnd} style={style} />;
}
const nodeTypes = { workflow: WorkflowNode },
  edgeTypes = { bypass: BypassEdge };
export function WorkflowCanvas({
  definition,
  directory,
  fields,
  simulation,
  selectedStepId,
  playbackStep,
  onSelect,
  layout,
  onLayoutChange,
}: {
  definition: Definition;
  directory: WorkflowDirectory;
  fields: Field[];
  simulation: WorkflowSimulation | null;
  selectedStepId: string;
  playbackStep: number | null;
  onSelect: (id: string) => void;
  layout: WorkflowLayout;
  onLayoutChange: (layout: WorkflowLayout) => void;
}) {
  const { resolvedTheme } = useTheme();
  const playbackStepId = playbackStep === null ? undefined : simulation?.steps[playbackStep]?.id;
  const graph = useMemo(
    () => buildWorkflowGraph(
      definition, directory, fields, simulation,
      playbackStepId ? undefined : selectedStepId,
      playbackStep === null ? undefined : playbackStep + 1,
    ),
    [definition, directory, fields, simulation, selectedStepId, playbackStepId, playbackStep],
  );
  const focusNodeIds = workflowStepFocusIds(graph.nodes, selectedStepId).join('|');
  const playbackNodeId = playbackStepId
    ? workflowStepFocusIds(graph.nodes, playbackStepId, true).at(-1)
    : undefined;
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(graph.nodes);
  const [flow, setFlow] = useState<ReactFlowInstance<FlowNode> | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setNodes((current) => {
      const previousNodes = new Map(current.map((item) => [item.id, item]));
      return graph.nodes.map((node) => {
        const previous = previousNodes.get(node.id);
        return {
          ...node,
          data: node.id === playbackNodeId ? { ...node.data, playbackCurrent: true } : node.data,
          position: previous?.dragging ? previous.position : layout[node.id] ?? node.position,
          dragging: previous?.dragging,
          selected: previous?.selected,
        };
      });
    });
  }, [graph, layout, playbackNodeId, setNodes]);
  const isSimulating = useEffectEvent(() => simulation !== null);
  useEffect(() => {
    if (!flow || !focusNodeIds) return;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (isSimulating()) return;
        void flow.fitView({
          nodes: focusNodeIds.split('|').map((id) => ({ id })),
          padding: 0.12,
          minZoom: 0.55,
          maxZoom: 1,
          duration: 0,
        });
      });
    };
    fit();
    const observer = new ResizeObserver(fit);
    const viewport = root.current?.querySelector('.wf-flow');
    if (viewport) observer.observe(viewport);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [flow, focusNodeIds]);
  function updateNodes(changes: NodeChange<FlowNode>[]) {
    onNodesChange(changes);
    const positions: WorkflowLayout = {};
    for (const change of changes) {
      if (change.type !== 'position' || change.dragging !== false || !change.position) continue;
      const previous = layout[change.id] ?? graph.nodes.find((node) => node.id === change.id)?.position;
      if (previous?.x !== change.position.x || previous?.y !== change.position.y) {
        positions[change.id] = change.position;
      }
    }
    if (Object.keys(positions).length) onLayoutChange({ ...layout, ...positions });
  }
  function reset() {
    if (Object.keys(layout).length) onLayoutChange({});
    requestAnimationFrame(() => {
      void flow?.fitView({ padding: 0.15, maxZoom: 0.85, duration: 0 });
    });
  }
  return (
    <section className="wf-canvas-shell" ref={root} aria-label="Sơ đồ cấu hình quy trình">
      <div
        className="wf-flow"
        onKeyDownCapture={(event) => {
          if (['Enter', ' '].includes(event.key) && event.target instanceof HTMLElement) {
            const wrapper = event.target.closest('.react-flow__node');
            const node = graph.nodes.find((n) => n.id === wrapper?.getAttribute('data-id'));
            if (node?.data.stepId) {
              event.preventDefault();
              onSelect(node.data.stepId);
            }
          }
        }}
      >
        <ReactFlow<FlowNode>
          colorMode={resolvedTheme}
          nodes={nodes}
          edges={graph.edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={updateNodes}
          onInit={setFlow}
          onNodeClick={(_, node) => {
            if (node.data.stepId) onSelect(node.data.stepId);
          }}
          nodesConnectable={false}
          edgesReconnectable={false}
          deleteKeyCode={null}
          edgesFocusable={false}
          nodesFocusable
          fitView
          fitViewOptions={simulation
            ? { padding: 0.15, maxZoom: 0.85 }
            : {
                nodes: graph.nodes.filter((n) => n.id === 'start' || n.id === 'step:' + selectedStepId),
                padding: 0.2,
                minZoom: 0.55,
                maxZoom: 0.85,
              }}
          minZoom={0.12}
          maxZoom={1.6}
          snapToGrid
          snapGrid={[16, 16]}
          defaultEdgeOptions={{
            labelStyle: { fontSize: 12, fontWeight: 600 },
            labelBgStyle: { fill: 'var(--surface)' },
            labelBgBorderRadius: 6,
            labelBgPadding: [8, 5],
          }}
          ariaLabelConfig={{
            'node.a11yDescription.default':
              'Nhấn Enter để mở cấu hình bước. Dùng phím mũi tên để di chuyển vị trí node.',
            'controls.zoomIn.ariaLabel': 'Phóng to sơ đồ',
            'controls.zoomOut.ariaLabel': 'Thu nhỏ sơ đồ',
            'controls.fitView.ariaLabel': 'Vừa màn hình',
          }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={22}
            size={resolvedTheme === 'light' ? 1.35 : 1.1}
            color={resolvedTheme === 'light' ? '#9fb4cf' : 'var(--chart-grid)'}
          />
          <Controls showInteractive={false} showFitView={false} orientation="horizontal">
            <button
              type="button"
              className="react-flow__controls-button wf-fit-view"
              title="Hiển thị toàn bộ quy trình"
              aria-label="Vừa màn hình"
              onClick={() => void flow?.fitView({ padding: 0.15, maxZoom: 1, duration: 0 })}
            >
              Vừa khung
            </button>
            <button
              type="button"
              className="react-flow__controls-button"
              title="Sắp xếp lại các khối"
              aria-label="Sắp xếp lại các khối"
              onClick={reset}
            >
              <ArrowsClockwise size={16} />
            </button>
          </Controls>
        </ReactFlow>
      </div>
      <footer className="wf-canvas-footer">
        <span>
          <CursorClick size={16} />
          Kéo khối để bố trí sơ đồ · Cuộn để phóng to
        </span>
        <span>
          <i className="wf-line-sample" />
          Chạy bước <i className="wf-line-sample dashed" />
          Bỏ qua
        </span>
      </footer>
    </section>
  );
}
