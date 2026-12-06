import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  useReactFlow,
  type Edge,
  type NodeChangeset,
  type NodeTypes,
} from '@xyflow/react';
import {
  Plus,
  Trash,
  PencilSimple,
  GitBranch,
  ArrowClockwise,
  Copy,
  ArrowsOut,
} from '@phosphor-icons/react';
import '@xyflow/react/dist/style.css';
import type { MessageNode } from '../types';
import { useRiverStore, focusedNodeId } from '../stores/river';
import { useUIStore, setUI } from '../stores/ui';
import {
  regenerate,
  requestEdit,
  requestDelete,
  copyMessage,
  viewMessage,
  startNewThread,
  closeThread,
  focusChatInput,
} from '../app/actions';
import CustomNode, { type RiverFlowNode } from './CustomNode';
import './GraphCanvas.css';

const nodeTypes: NodeTypes = { custom: CustomNode };
const DEFAULT_VIEWPORT = { x: 80, y: 120, zoom: 0.9 };
const PAN_BUTTONS = [0, 1];
const DRAG_THRESHOLD = 5;
const MENU_WIDTH = 220;
const VIEWPORT_MARGIN = 8;

type Point = { x: number; y: number };
type Rect = Point & { width: number; height: number };

type Menu =
  | { kind: 'pane'; at: Point }
  | { kind: 'node'; at: Point; node: MessageNode }
  | { kind: 'selection'; at: Point; nodeIds: string[] };

type RightGesture =
  | { kind: 'idle'; boxedLast: boolean }
  | { kind: 'pressed'; start: Point; onPane: boolean; menu: Menu | null }
  | { kind: 'boxing'; start: Point; box: Rect };

function layoutTree(
  rootId: string,
  nodes: Record<string, MessageNode>,
  startX: number
): Record<string, Point> {
  const positions: Record<string, Point> = {};
  const HORIZONTAL_SPACING = 350;
  const VERTICAL_SPACING = 200;

  function layoutNode(nodeId: string, depth: number, horizontalIndex: number): number {
    if (!nodes[nodeId]) return horizontalIndex;
    positions[nodeId] = {
      x: startX + horizontalIndex * HORIZONTAL_SPACING,
      y: depth * VERTICAL_SPACING,
    };
    let currentIndex = horizontalIndex;
    Object.values(nodes)
      .filter((n) => n.parentId === nodeId)
      .forEach((child, index) => {
        if (index > 0) currentIndex++;
        currentIndex = layoutNode(child.id, depth + 1, currentIndex);
      });
    return currentIndex;
  }

  layoutNode(rootId, 0, 0);
  return positions;
}

function calculatePositions(nodes: Record<string, MessageNode>): Record<string, Point> {
  const positions: Record<string, Point> = {};
  const ROOT_SPACING = 500;
  let currentRootX = 0;
  for (const root of Object.values(nodes).filter((n) => !n.parentId)) {
    const tree = layoutTree(root.id, nodes, currentRootX);
    Object.assign(positions, tree);
    currentRootX = Math.max(...Object.values(tree).map((p) => p.x)) + ROOT_SPACING;
  }
  return positions;
}

function buildFlowNodes(
  prev: RiverFlowNode[],
  nodes: Record<string, MessageNode>,
  selectedId: string | null,
  selectionChanged: boolean
): RiverFlowNode[] {
  const prevMap = new Map(prev.map((n) => [n.id, n]));
  const list = Object.values(nodes);
  const fallback = list.some((n) => !n.position) ? calculatePositions(nodes) : {};
  const keepSelection = !selectionChanged || (!!selectedId && !!prevMap.get(selectedId)?.selected);

  return list.map((node) => {
    const position = node.position ?? fallback[node.id] ?? { x: 0, y: 0 };
    const existing = prevMap.get(node.id);
    const selected = keepSelection ? !!existing?.selected : node.id === selectedId;

    if (
      existing &&
      existing.data.message === node &&
      existing.position.x === position.x &&
      existing.position.y === position.y &&
      !!existing.selected === selected
    ) {
      return existing;
    }
    if (existing) return { ...existing, position, data: { message: node }, selected };
    return { id: node.id, type: 'custom', position, data: { message: node }, selected };
  });
}

const minimapNodeColor = (node: RiverFlowNode) =>
  node.data.message.type === 'user' ? '#4a4a4a' : '#333333';

function clampMenu(at: Point, menu: Menu): Point {
  const height = menu.kind === 'node' ? 250 : menu.kind === 'selection' ? 100 : 60;
  return {
    x: Math.max(VIEWPORT_MARGIN, Math.min(at.x, window.innerWidth - MENU_WIDTH - VIEWPORT_MARGIN)),
    y: Math.max(VIEWPORT_MARGIN, Math.min(at.y, window.innerHeight - height - VIEWPORT_MARGIN)),
  };
}

function GraphCanvasInner() {
  const riverNodes = useRiverStore((s) => s.currentRiver?.nodes);
  const riverId = useRiverStore((s) => s.currentRiver?.id);
  const selectedNodeId = useRiverStore((s) => focusedNodeId(s.focus));
  const showMinimap = useUIStore((s) => s.showMinimap);
  const { fitView, zoomIn, zoomOut, setCenter, getInternalNode, getViewport, screenToFlowPosition } =
    useReactFlow<RiverFlowNode>();

  const nodesMap = useMemo(() => riverNodes ?? {}, [riverNodes]);

  const [flowNodes, setFlowNodes] = useState<RiverFlowNode[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [synced, setSynced] = useState<{
    nodes: Record<string, MessageNode> | null;
    selectedId: string | null;
  }>({ nodes: null, selectedId: null });

  if (!isDragging && (synced.nodes !== nodesMap || synced.selectedId !== selectedNodeId)) {
    const selectionChanged = synced.selectedId !== selectedNodeId;
    setSynced({ nodes: nodesMap, selectedId: selectedNodeId });
    setFlowNodes((prev) => buildFlowNodes(prev, nodesMap, selectedNodeId, selectionChanged));
  }

  const flowEdges = useMemo<Edge[]>(() => {
    const result: Edge[] = [];
    for (const node of Object.values(nodesMap)) {
      if (!node.parentId || !nodesMap[node.parentId]) continue;
      const generating = node.state === 'generating';
      result.push({
        id: `${node.parentId}-${node.id}`,
        source: node.parentId,
        target: node.id,
        type: 'smoothstep',
        animated: generating,
        style: { stroke: generating ? '#5a5a5a' : '#3a3a3a', strokeWidth: 1.5 },
      });
    }
    return result;
  }, [nodesMap]);

  const hasMultipleSelected = useMemo(
    () => flowNodes.filter((n) => n.selected).length > 1,
    [flowNodes]
  );

  useEffect(() => {
    setUI({ hasMultipleNodesSelected: hasMultipleSelected });
  }, [hasMultipleSelected]);

  const onNodesChange = useCallback((changes: NodeChangeset<RiverFlowNode>) => {
    setFlowNodes((nodes) => changes.applyTo(nodes));
  }, []);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const flowNodesRef = useRef(flowNodes);
  const gesture = useRef<RightGesture>({ kind: 'idle', boxedLast: false });
  const [menu, setMenu] = useState<Menu | null>(null);
  const [box, setBox] = useState<Rect | null>(null);

  useEffect(() => {
    flowNodesRef.current = flowNodes;
  }, [flowNodes]);

  const hasNodes = Object.keys(nodesMap).length > 0;

  useEffect(() => {
    if (!hasNodes) return;
    const timeout = setTimeout(() => void fitView({ padding: 0.25, maxZoom: 1, duration: 200 }), 60);
    return () => clearTimeout(timeout);
  }, [riverId, hasNodes, fitView]);

  useEffect(() => {
    if (!selectedNodeId) return;
    const timeout = setTimeout(() => {
      const node = getInternalNode(selectedNodeId);
      const container = containerRef.current;
      if (!node || !container) return;
      const { x, y, zoom } = getViewport();
      const width = node.measured.width || 300;
      const height = node.measured.height || 100;
      const pos = node.internals.positionAbsolute;
      const left = pos.x * zoom + x;
      const top = pos.y * zoom + y;
      const margin = 40;
      const visible =
        left >= margin &&
        top >= margin &&
        left + width * zoom <= container.clientWidth - margin &&
        top + height * zoom <= container.clientHeight - margin;
      if (!visible) void setCenter(pos.x + width / 2, pos.y + height / 2, { zoom, duration: 250 });
    }, 80);
    return () => clearTimeout(timeout);
  }, [selectedNodeId, getInternalNode, getViewport, setCenter]);

  const selectedIds = () => flowNodesRef.current.filter((n) => n.selected).map((n) => n.id);

  const selectInBox = useCallback(
    (rect: Rect) => {
      const container = containerRef.current!.getBoundingClientRect();
      const min = screenToFlowPosition({ x: container.left + rect.x, y: container.top + rect.y });
      const max = screenToFlowPosition({
        x: container.left + rect.x + rect.width,
        y: container.top + rect.y + rect.height,
      });
      const ids = new Set<string>();
      for (const node of flowNodesRef.current) {
        const internal = getInternalNode(node.id);
        const width = internal?.measured.width || 300;
        const height = internal?.measured.height || 100;
        if (
          node.position.x < max.x &&
          node.position.x + width > min.x &&
          node.position.y < max.y &&
          node.position.y + height > min.y
        ) {
          ids.add(node.id);
        }
      }
      setFlowNodes((nodes) =>
        nodes.map((n) => (!!n.selected === ids.has(n.id) ? n : { ...n, selected: ids.has(n.id) }))
      );
    },
    [getInternalNode, screenToFlowPosition]
  );

  useEffect(() => {
    const local = (event: MouseEvent): Point => {
      const rect = containerRef.current!.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };

    const onMouseDown = (event: MouseEvent) => {
      if (event.button !== 2 || !containerRef.current?.contains(event.target as Node)) return;
      const onPane = !!(event.target as HTMLElement).closest('.react-flow__pane');
      gesture.current = { kind: 'pressed', start: local(event), onPane, menu: null };
    };

    const onMouseMove = (event: MouseEvent) => {
      const g = gesture.current;
      if (g.kind === 'idle') return;
      const p = local(event);
      const distance = Math.hypot(p.x - g.start.x, p.y - g.start.y);
      if (g.kind === 'pressed' && (!g.onPane || distance <= DRAG_THRESHOLD)) return;
      const rect = {
        x: Math.min(g.start.x, p.x),
        y: Math.min(g.start.y, p.y),
        width: Math.abs(p.x - g.start.x),
        height: Math.abs(p.y - g.start.y),
      };
      gesture.current = { kind: 'boxing', start: g.start, box: rect };
      setBox(rect);
    };

    const onMouseUp = (event: MouseEvent) => {
      if (event.button !== 2) return;
      const g = gesture.current;
      gesture.current = { kind: 'idle', boxedLast: g.kind === 'boxing' };
      if (g.kind === 'boxing') {
        selectInBox(g.box);
        setBox(null);
      } else if (g.kind === 'pressed' && g.menu) {
        setMenu(g.menu);
      }
    };

    const onClick = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest('.context-menu')) setMenu(null);
    };

    document.addEventListener('mousedown', onMouseDown, true);
    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('mouseup', onMouseUp, true);
    window.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('mousedown', onMouseDown, true);
      document.removeEventListener('mousemove', onMouseMove, true);
      document.removeEventListener('mouseup', onMouseUp, true);
      window.removeEventListener('click', onClick);
    };
  }, [selectInBox]);

  useEffect(() => {
    setUI({
      graphApi: {
        zoomIn: () => void zoomIn(),
        zoomOut: () => void zoomOut(),
        fitView: () => void fitView(),
        selectAll: () =>
          setFlowNodes((nodes) => nodes.map((n) => (n.selected ? n : { ...n, selected: true }))),
        deleteSelected: () => {
          const ids = selectedIds();
          requestDelete(ids);
          return ids.length > 0;
        },
      },
    });
    return () => setUI({ graphApi: null });
  }, [zoomIn, zoomOut, fitView]);

  function openMenu(event: ReactMouseEvent | MouseEvent, node: MessageNode | null) {
    event.preventDefault();
    const ids = selectedIds();
    const at = { x: event.clientX, y: event.clientY };
    const next: Menu =
      ids.length > 1
        ? { kind: 'selection', at, nodeIds: ids }
        : node
          ? { kind: 'node', at, node }
          : { kind: 'pane', at };
    const placed = { ...next, at: clampMenu(at, next) } as Menu;
    const g = gesture.current;
    if (g.kind === 'pressed') g.menu = placed;
    else if (g.kind === 'idle' && !g.boxedLast) setMenu(placed);
    else if (g.kind === 'idle') gesture.current = { kind: 'idle', boxedLast: false };
  }

  function onNodeDragStop(_event: unknown, _node: RiverFlowNode, nodes: RiverFlowNode[]) {
    useRiverStore
      .getState()
      .updateNodePositions(nodes.map((n) => ({ nodeId: n.id, position: { ...n.position } })));
    setIsDragging(false);
  }

  const act = (fn: () => void) => () => {
    setMenu(null);
    fn();
  };

  return (
    <div className="graph-canvas" ref={containerRef}>
      <ReactFlow<RiverFlowNode>
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        defaultViewport={DEFAULT_VIEWPORT}
        minZoom={0.2}
        maxZoom={1.5}
        deleteKeyCode={null}
        panOnDrag={PAN_BUTTONS}
        nodesConnectable={false}
        proOptions={{ hideAttribution: true }}
        onNodeClick={(_e, node) => useRiverStore.getState().selectNode(node.id)}
        onNodeDoubleClick={(_e, node) => viewMessage(node.id)}
        onNodeContextMenu={(e, node) => openMenu(e, node.data.message)}
        onSelectionContextMenu={(e) => openMenu(e, null)}
        onPaneContextMenu={(e) => openMenu(e, null)}
        onNodeDragStart={() => setIsDragging(true)}
        onNodeDragStop={onNodeDragStop}
        onPaneClick={() => {
          closeThread();
          setMenu(null);
        }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          color="#2c2c2c"
          bgColor="var(--color-background)"
          gap={24}
          size={1.2}
        />
        <Controls showInteractive={false} />
        {showMinimap && hasNodes && (
          <MiniMap<RiverFlowNode>
            nodeColor={minimapNodeColor}
            nodeStrokeColor="transparent"
            nodeBorderRadius={6}
            maskColor="rgba(17, 17, 17, 0.75)"
            pannable
            zoomable
          />
        )}
      </ReactFlow>

      {box && (
        <div
          className="selection-rectangle z-10"
          style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
        />
      )}

      {menu && (
        <div className="context-menu z-[300]" role="menu" style={{ left: menu.at.x, top: menu.at.y }}>
          {menu.kind === 'pane' && (
            <MenuItem icon={<Plus size={16} />} label="New thread" onClick={act(startNewThread)} />
          )}
          {menu.kind === 'selection' && (
            <>
              <div className="context-menu-item context-menu-item-header">
                {menu.nodeIds.length} selected
              </div>
              <MenuItem
                danger
                icon={<Trash size={16} />}
                label="Delete"
                onClick={act(() => requestDelete(menu.nodeIds))}
              />
            </>
          )}
          {menu.kind === 'node' && <NodeMenu node={menu.node} act={act} />}
        </div>
      )}
    </div>
  );
}

function NodeMenu({ node, act }: { node: MessageNode; act: (fn: () => void) => () => void }) {
  return (
    <>
      {node.type === 'user' && (
        <MenuItem
          icon={<PencilSimple size={16} />}
          label="Edit and resend"
          onClick={act(() => requestEdit(node.id))}
        />
      )}
      <MenuItem
        icon={<GitBranch size={16} />}
        label="Reply from here"
        onClick={act(() => {
          useRiverStore.getState().selectNode(node.id);
          requestAnimationFrame(focusChatInput);
        })}
      />
      {node.type === 'ai' && (
        <MenuItem
          icon={<ArrowClockwise size={16} />}
          label="Regenerate"
          onClick={act(() => void regenerate(node.id))}
        />
      )}
      <MenuItem icon={<Copy size={16} />} label="Copy" onClick={act(() => void copyMessage(node.content))} />
      <MenuItem
        icon={<ArrowsOut size={16} />}
        label="Open full message"
        onClick={act(() => viewMessage(node.id))}
      />
      <div className="context-menu-separator" />
      <MenuItem
        danger
        icon={<Trash size={16} />}
        label="Delete branch"
        onClick={act(() => requestDelete([node.id]))}
      />
    </>
  );
}

function MenuItem(props: { icon: ReactNode; label: string; danger?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      className={`context-menu-item${props.danger ? ' context-menu-item-danger' : ''}`}
      onClick={props.onClick}
    >
      {props.icon}
      <span>{props.label}</span>
    </button>
  );
}

export default function GraphCanvas() {
  return (
    <ReactFlowProvider>
      <GraphCanvasInner />
    </ReactFlowProvider>
  );
}
