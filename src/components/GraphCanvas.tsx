import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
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
import { useRiverStore } from '../stores/river';
import { useUIStore, setUI, isAnyModalOpen } from '../stores/ui';
import {
  branchFrom,
  regenerate,
  requestEditResubmit,
  requestDeleteBranch,
  requestDeleteBranchesBatch,
  copyMessage,
  viewMessage,
  createRootNode,
} from '../app/actions';
import CustomNode, { type RiverFlowNode } from './CustomNode';
import './GraphCanvas.css';

const nodeTypes: NodeTypes = { custom: CustomNode };
const DEFAULT_VIEWPORT = { x: 80, y: 120, zoom: 0.9 };
const PAN_BUTTONS = [0, 1];

type Point = { x: number; y: number };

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

function clampMenuPosition(x: number, y: number, menuWidth = 220, menuHeight = 250): Point {
  return {
    x: Math.max(8, Math.min(x, window.innerWidth - menuWidth - 8)),
    y: Math.max(8, Math.min(y, window.innerHeight - menuHeight - 8)),
  };
}

const minimapNodeColor = (node: RiverFlowNode) =>
  node.data.message.type === 'user' ? '#4a4a4a' : '#333333';

interface ContextMenuState {
  visible: boolean;
  x: number;
  y: number;
  node: MessageNode | null;
  selectedNodes: MessageNode[];
}

const CLOSED_MENU: ContextMenuState = { visible: false, x: 0, y: 0, node: null, selectedNodes: [] };

type PendingMenu = { type: 'pane'; x: number; y: number } | { type: 'node'; x: number; y: number; node: MessageNode };

function GraphCanvasInner() {
  const riverNodes = useRiverStore((s) => s.currentRiver?.nodes);
  const riverId = useRiverStore((s) => s.currentRiver?.id);
  const selectedNodeId = useRiverStore((s) => s.selectedNodeId);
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

  const selectedFlowNodes = useMemo(() => flowNodes.filter((n) => n.selected), [flowNodes]);
  const hasMultipleSelected = selectedFlowNodes.length > 1;

  useEffect(() => {
    setUI({ hasMultipleNodesSelected: hasMultipleSelected });
  }, [hasMultipleSelected]);

  const onNodesChange = useCallback((changes: NodeChangeset<RiverFlowNode>) => {
    setFlowNodes((nodes) => changes.applyTo(nodes));
  }, []);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(CLOSED_MENU);
  const [selectionBox, setSelectionBox] = useState({
    active: false,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  });

  const flowNodesRef = useRef(flowNodes);
  const rightButtonDown = useRef(false);
  const rightDragDetected = useRef(false);
  const rightClickStart = useRef<Point | null>(null);
  const pendingMenu = useRef<PendingMenu | null>(null);
  const isRightDragging = useRef(false);

  useEffect(() => {
    flowNodesRef.current = flowNodes;
  }, [flowNodes]);

  const hasNodes = Object.keys(nodesMap).length > 0;

  useEffect(() => {
    if (!hasNodes) return;
    const timeout = setTimeout(() => {
      void fitView({ padding: 0.25, maxZoom: 1, duration: 200 });
    }, 60);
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
      if (!visible) {
        void setCenter(pos.x + width / 2, pos.y + height / 2, { zoom, duration: 250 });
      }
    }, 80);
    return () => clearTimeout(timeout);
  }, [selectedNodeId, getInternalNode, getViewport, setCenter]);

  const showPaneMenu = useCallback((clientX: number, clientY: number) => {
    const selected = flowNodesRef.current.filter((n) => n.selected).map((n) => n.data.message);
    const selectedNodes = selected.length > 1 ? selected : [];
    const pos = clampMenuPosition(clientX, clientY, 220, selectedNodes.length > 1 ? 100 : 60);
    setContextMenu({ visible: true, x: pos.x, y: pos.y, node: null, selectedNodes });
  }, []);

  const showNodeMenu = useCallback((clientX: number, clientY: number, node: MessageNode) => {
    const selected = flowNodesRef.current.filter((n) => n.selected).map((n) => n.data.message);
    const pos = clampMenuPosition(clientX, clientY);
    setContextMenu({
      visible: true,
      x: pos.x,
      y: pos.y,
      node,
      selectedNodes: selected.length > 1 ? selected : [],
    });
  }, []);

  useEffect(() => {
    const onDocMouseDown = (event: MouseEvent) => {
      if (event.button !== 2) return;
      rightButtonDown.current = true;
      rightDragDetected.current = false;
      rightClickStart.current = { x: event.clientX, y: event.clientY };
      pendingMenu.current = null;
    };
    const onDocMouseMove = (event: MouseEvent) => {
      const start = rightClickStart.current;
      if (!rightButtonDown.current || !start || rightDragDetected.current) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (dx * dx + dy * dy > 25) rightDragDetected.current = true;
    };
    const onDocMouseUp = (event: MouseEvent) => {
      if (event.button !== 2) return;
      rightButtonDown.current = false;
      const pending = pendingMenu.current;
      pendingMenu.current = null;
      if (!pending || isRightDragging.current || rightDragDetected.current) return;
      if (pending.type === 'pane') showPaneMenu(pending.x, pending.y);
      else showNodeMenu(pending.x, pending.y, pending.node);
    };
    const onWindowClick = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest('.context-menu')) setContextMenu(CLOSED_MENU);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
        return;
      if (isAnyModalOpen()) return;
      const ids = flowNodesRef.current.filter((n) => n.selected).map((n) => n.id);
      if (ids.length === 0) return;
      event.preventDefault();
      requestDeleteBranchesBatch(ids);
    };

    document.addEventListener('mousedown', onDocMouseDown, true);
    document.addEventListener('mousemove', onDocMouseMove, true);
    document.addEventListener('mouseup', onDocMouseUp, true);
    window.addEventListener('click', onWindowClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown, true);
      document.removeEventListener('mousemove', onDocMouseMove, true);
      document.removeEventListener('mouseup', onDocMouseUp, true);
      window.removeEventListener('click', onWindowClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showPaneMenu, showNodeMenu]);

  useEffect(() => {
    const container = containerRef.current;
    const pane = container?.querySelector('.react-flow__pane');
    if (!container || !pane) return;

    let start: Point | null = null;
    let box = { x: 0, y: 0, width: 0, height: 0 };

    const update = (event: MouseEvent) => {
      if (!start) return;
      const rect = container.getBoundingClientRect();
      const cx = event.clientX - rect.left;
      const cy = event.clientY - rect.top;
      box = {
        x: Math.min(start.x, cx),
        y: Math.min(start.y, cy),
        width: Math.abs(cx - start.x),
        height: Math.abs(cy - start.y),
      };
      setSelectionBox({ active: true, ...box });
      if (Math.hypot(cx - start.x, cy - start.y) > 5) isRightDragging.current = true;
    };

    const end = () => {
      if (!start) return;
      if (isRightDragging.current) {
        const rect = container.getBoundingClientRect();
        const min = screenToFlowPosition({ x: rect.left + box.x, y: rect.top + box.y });
        const max = screenToFlowPosition({
          x: rect.left + box.x + box.width,
          y: rect.top + box.y + box.height,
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
      }
      isRightDragging.current = false;
      start = null;
      setSelectionBox((s) => ({ ...s, active: false }));
      document.removeEventListener('mousemove', update);
      document.removeEventListener('mouseup', end);
    };

    const begin = (event: Event) => {
      const mouse = event as MouseEvent;
      if (mouse.button !== 2) return;
      const rect = container.getBoundingClientRect();
      isRightDragging.current = false;
      start = { x: mouse.clientX - rect.left, y: mouse.clientY - rect.top };
      box = { x: start.x, y: start.y, width: 0, height: 0 };
      setSelectionBox({ active: true, ...box });
      document.addEventListener('mousemove', update);
      document.addEventListener('mouseup', end);
    };

    pane.addEventListener('mousedown', begin);
    return () => {
      pane.removeEventListener('mousedown', begin);
      document.removeEventListener('mousemove', update);
      document.removeEventListener('mouseup', end);
    };
  }, [getInternalNode, screenToFlowPosition]);

  useEffect(() => {
    setUI({
      graphApi: {
        zoomIn: () => void zoomIn(),
        zoomOut: () => void zoomOut(),
        fitView: () => void fitView(),
        selectAllNodes: () => {
          const count = flowNodesRef.current.length;
          setFlowNodes((nodes) => nodes.map((n) => (n.selected ? n : { ...n, selected: true })));
          return count;
        },
      },
    });
    return () => setUI({ graphApi: null });
  }, [zoomIn, zoomOut, fitView]);

  function onNodeContextMenu(event: ReactMouseEvent, node: RiverFlowNode) {
    event.preventDefault();
    const message = node.data.message;
    if (rightButtonDown.current) {
      pendingMenu.current = { type: 'node', x: event.clientX, y: event.clientY, node: message };
      return;
    }
    showNodeMenu(event.clientX, event.clientY, message);
  }

  function onPaneContextMenu(event: ReactMouseEvent | MouseEvent) {
    event.preventDefault();
    if (rightButtonDown.current) {
      pendingMenu.current = { type: 'pane', x: event.clientX, y: event.clientY };
      return;
    }
    showPaneMenu(event.clientX, event.clientY);
  }

  function onPaneClick() {
    useRiverStore.getState().selectNode(null);
    setUI({ isNewRootMode: false, hasMultipleNodesSelected: false });
    setContextMenu(CLOSED_MENU);
  }

  function onNodeDragStop(_event: unknown, node: RiverFlowNode, nodes: RiverFlowNode[]) {
    const store = useRiverStore.getState();
    if (nodes.length > 1) {
      store.updateNodePositionsBatch(
        nodes.map((n) => ({ nodeId: n.id, position: { x: n.position.x, y: n.position.y } }))
      );
    } else {
      store.updateNodePosition(node.id, { x: node.position.x, y: node.position.y });
    }
    setIsDragging(false);
  }

  const menuNode = contextMenu.node;
  const menuAction = (fn: (node: MessageNode) => void) => () => {
    if (menuNode) fn(menuNode);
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
        onNodeContextMenu={onNodeContextMenu}
        onSelectionContextMenu={(event) => onPaneContextMenu(event)}
        onNodeDragStart={() => setIsDragging(true)}
        onNodeDragStop={onNodeDragStop}
        onPaneClick={onPaneClick}
        onPaneContextMenu={onPaneContextMenu}
      >
        <Background
          variant={BackgroundVariant.Dots}
          color="#2c2c2c"
          bgColor="var(--color-background)"
          gap={24}
          size={1.2}
        />
        <Controls showInteractive={false} />
        {showMinimap && (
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

      {selectionBox.active && (
        <div
          className="selection-rectangle z-10"
          style={{
            left: selectionBox.x,
            top: selectionBox.y,
            width: selectionBox.width,
            height: selectionBox.height,
          }}
        />
      )}

      {contextMenu.visible && (
        <div
          className="context-menu z-[300]"
          role="menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={() => setContextMenu(CLOSED_MENU)}
        >
          {!menuNode && contextMenu.selectedNodes.length === 0 ? (
            <div className="context-menu-item" role="menuitem" onClick={createRootNode}>
              <Plus size={16} />
              <span>New thread</span>
            </div>
          ) : contextMenu.selectedNodes.length > 1 ? (
            <>
              <div className="context-menu-item context-menu-item-header">
                {contextMenu.selectedNodes.length} selected
              </div>
              <div
                className="context-menu-item context-menu-item-danger"
                role="menuitem"
                onClick={() => requestDeleteBranchesBatch(contextMenu.selectedNodes.map((n) => n.id))}
              >
                <Trash size={16} />
                <span>Delete</span>
              </div>
            </>
          ) : (
            <>
              {menuNode?.type === 'user' && (
                <div
                  className="context-menu-item"
                  role="menuitem"
                  onClick={menuAction((n) => requestEditResubmit(n.id))}
                >
                  <PencilSimple size={16} />
                  <span>Edit and resend</span>
                </div>
              )}
              <div
                className="context-menu-item"
                role="menuitem"
                onClick={menuAction((n) => branchFrom(n.id))}
              >
                <GitBranch size={16} />
                <span>Branch from here</span>
              </div>
              {menuNode?.type === 'ai' && (
                <div
                  className="context-menu-item"
                  role="menuitem"
                  onClick={menuAction((n) => {
                    if (n.parentId) void regenerate(n.id);
                  })}
                >
                  <ArrowClockwise size={16} />
                  <span>Regenerate</span>
                </div>
              )}
              <div
                className="context-menu-item"
                role="menuitem"
                onClick={menuAction((n) => void copyMessage(n.content))}
              >
                <Copy size={16} />
                <span>Copy</span>
              </div>
              <div
                className="context-menu-item"
                role="menuitem"
                onClick={menuAction((n) => viewMessage(n.id))}
              >
                <ArrowsOut size={16} />
                <span>Open full message</span>
              </div>
              <div className="context-menu-separator" />
              <div
                className="context-menu-item context-menu-item-danger"
                role="menuitem"
                onClick={menuAction((n) => requestDeleteBranch(n.id))}
              >
                <Trash size={16} />
                <span>Delete branch</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function GraphCanvas() {
  return (
    <ReactFlowProvider>
      <GraphCanvasInner />
    </ReactFlowProvider>
  );
}
