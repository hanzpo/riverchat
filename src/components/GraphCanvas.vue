<template>
  <div class="graph-canvas" ref="canvasContainer">
    <VueFlow
      v-model:nodes="flowNodes"
      :edges="flowEdges"
      :default-viewport="{ x: 80, y: 120, zoom: 0.9 }"
      :min-zoom="0.2"
      :max-zoom="1.5"
      :delete-key-code="null"
      @node-click="handleNodeClick"
      @node-double-click="handleNodeDoubleClick"
      @node-context-menu="handleNodeContextMenu"
      @node-drag-start="handleNodeDragStart"
      @node-drag-stop="handleNodeDragStop"
      @pane-click="handlePaneClick"
      @pane-context-menu="handlePaneContextMenu"
    >
      <Background variant="dots" pattern-color="#2c2c2c" :gap="24" :size="1.2" />
      <Controls :show-interactive="false" />
      <MiniMap
        v-show="props.showMinimap !== false"
        :node-color="minimapNodeColor"
        node-stroke-color="transparent"
        :node-border-radius="6"
        mask-color="rgba(17, 17, 17, 0.75)"
        pannable
        zoomable
      />

      <template #node-custom="nodeProps">
        <CustomNode :data="nodeProps.data" :selected="nodeProps.selected" />
      </template>
    </VueFlow>

    <div
      v-if="selectionBox.active"
      class="selection-rectangle z-10"
      :style="{
        left: `${selectionBox.x}px`,
        top: `${selectionBox.y}px`,
        width: `${selectionBox.width}px`,
        height: `${selectionBox.height}px`,
      }"
    ></div>

    <div
      v-if="contextMenu.visible"
      class="context-menu z-[300]"
      role="menu"
      :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }"
      @click="closeContextMenu"
    >
      <template v-if="!contextMenu.node && contextMenu.selectedNodes.length === 0">
        <div class="context-menu-item" role="menuitem" @click="handleCreateRootNode">
          <PhPlus :size="16" />
          <span>New thread</span>
        </div>
      </template>

      <template v-else-if="contextMenu.selectedNodes.length > 1">
        <div class="context-menu-item context-menu-item-header">
          {{ contextMenu.selectedNodes.length }} selected
        </div>
        <div
          class="context-menu-item context-menu-item-danger"
          role="menuitem"
          @click="handleDeleteMultipleNodes"
        >
          <PhTrash :size="16" />
          <span>Delete</span>
        </div>
      </template>

      <template v-else>
        <div
          v-if="contextMenu.node?.type === 'user'"
          class="context-menu-item"
          role="menuitem"
          @click="handleEditAndResubmit"
        >
          <PhPencilSimple :size="16" />
          <span>Edit and resend</span>
        </div>
        <div class="context-menu-item" role="menuitem" @click="handleBranchFromHere">
          <PhGitBranch :size="16" />
          <span>Branch from here</span>
        </div>
        <div
          v-if="contextMenu.node?.type === 'ai'"
          class="context-menu-item"
          role="menuitem"
          @click="handleRegenerateResponse"
        >
          <PhArrowClockwise :size="16" />
          <span>Regenerate</span>
        </div>
        <div class="context-menu-item" role="menuitem" @click="handleCopyMessage">
          <PhCopy :size="16" />
          <span>Copy</span>
        </div>
        <div class="context-menu-item" role="menuitem" @click="handleViewFull">
          <PhArrowsOut :size="16" />
          <span>Open full message</span>
        </div>
        <div class="context-menu-separator"></div>
        <div
          class="context-menu-item context-menu-item-danger"
          role="menuitem"
          @click="handleDeleteBranch"
        >
          <PhTrash :size="16" />
          <span>Delete branch</span>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, computed, nextTick, onMounted, onUnmounted } from 'vue';
import { VueFlow, useVueFlow } from '@vue-flow/core';
import type { NodeMouseEvent, NodeDragEvent, GraphNode } from '@vue-flow/core';
import { Background } from '@vue-flow/background';
import { Controls } from '@vue-flow/controls';
import { MiniMap } from '@vue-flow/minimap';
import type { MessageNode, VueFlowNode, VueFlowEdge } from '../types';
import {
  PhPlus,
  PhTrash,
  PhPencilSimple,
  PhGitBranch,
  PhArrowClockwise,
  PhCopy,
  PhArrowsOut,
} from '@phosphor-icons/vue';
import CustomNode from './CustomNode.vue';

import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
import '@vue-flow/controls/dist/style.css';
import '@vue-flow/minimap/dist/style.css';

interface Props {
  nodes: Record<string, MessageNode>;
  rootNodeId: string | null;
  selectedNodeId: string | null;
  showMinimap?: boolean;
}

interface Emits {
  (e: 'node-select', nodeId: string | null): void;
  (e: 'node-double-click', node: MessageNode): void;
  (e: 'branch-from', nodeId: string): void;
  (e: 'regenerate', nodeId: string): void;
  (e: 'edit-resubmit', nodeId: string): void;
  (e: 'delete-branch', nodeId: string): void;
  (e: 'delete-branches-batch', nodeIds: string[]): void;
  (e: 'copy-message', content: string): void;
  (e: 'update-position', nodeId: string, position: { x: number; y: number }): void;
  (
    e: 'update-positions-batch',
    updates: Array<{ nodeId: string; position: { x: number; y: number } }>
  ): void;
  (e: 'create-root-node'): void;
  (e: 'pane-click'): void;
  (e: 'selection-change', hasMultipleSelected: boolean): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const {
  getSelectedNodes,
  project,
  vueFlowRef,
  zoomIn,
  zoomOut,
  fitView,
  addSelectedNodes,
  findNode,
  viewport,
  dimensions,
  setCenter,
} = useVueFlow();

const draggedNodes = ref<Set<string>>(new Set());
const isDragging = ref(false);

const canvasContainer = ref<HTMLElement | null>(null);
const selectionBox = ref({
  active: false,
  startX: 0,
  startY: 0,
  x: 0,
  y: 0,
  width: 0,
  height: 0,
});
const isRightDragging = ref(false);
let rightButtonDown = false;
let rightDragDetected = false;
let rightClickStart: { x: number; y: number } | null = null;
let pendingContextMenu:
  | { type: 'pane'; event: MouseEvent }
  | { type: 'node'; event: NodeMouseEvent | MouseEvent }
  | null = null;

function onDocMouseDown(event: MouseEvent) {
  if (event.button === 2) {
    rightButtonDown = true;
    rightDragDetected = false;
    rightClickStart = { x: event.clientX, y: event.clientY };
    pendingContextMenu = null;
  }
}

function onDocMouseMove(event: MouseEvent) {
  if (rightButtonDown && rightClickStart && !rightDragDetected) {
    const dx = event.clientX - rightClickStart.x;
    const dy = event.clientY - rightClickStart.y;
    if (dx * dx + dy * dy > 25) {
      rightDragDetected = true;
    }
  }
}

function onDocMouseUp(event: MouseEvent) {
  if (event.button === 2) {
    rightButtonDown = false;
    if (pendingContextMenu && !isRightDragging.value && !rightDragDetected) {
      const pending = pendingContextMenu;
      pendingContextMenu = null;
      if (pending.type === 'pane') {
        showPaneContextMenu(pending.event);
      } else {
        showNodeContextMenu(pending.event);
      }
    } else {
      pendingContextMenu = null;
    }
  }
}

watch(
  () => getSelectedNodes.value.length,
  (selectedCount) => {
    emit('selection-change', selectedCount > 1);
  }
);

const contextMenu = ref({
  visible: false,
  x: 0,
  y: 0,
  node: null as MessageNode | null,
  selectedNodes: [] as MessageNode[],
});

const flowNodes = ref<VueFlowNode[]>([]);

function syncFlowNodes() {
  if (isDragging.value) return;

  const nodeMap = props.nodes;

  const positions = calculatePositions(nodeMap, props.rootNodeId);

  const currentFlowNodesMap = new Map(flowNodes.value.map((n) => [n.id, n]));

  const result: VueFlowNode[] = [];

  Object.values(nodeMap).forEach((node) => {
    const pos = node.position || positions[node.id] || { x: 0, y: 0 };

    const existingNode = currentFlowNodesMap.get(node.id);

    if (existingNode) {
      existingNode.position = pos;
      existingNode.data = node;
      result.push(existingNode);
    } else {
      result.push({
        id: node.id,
        type: 'custom',
        position: pos,
        data: node,
      });
    }
  });

  flowNodes.value = result;
}

watch(() => [props.nodes, Object.keys(props.nodes).join('\n')] as const, syncFlowNodes, {
  immediate: true,
});

function revealNode(nodeId: string | null) {
  if (!nodeId) return;
  const node = findNode(nodeId);
  if (!node) return;
  const { x, y, zoom } = viewport.value;
  const width = node.dimensions.width || 300;
  const height = node.dimensions.height || 100;
  const left = node.position.x * zoom + x;
  const top = node.position.y * zoom + y;
  const margin = 40;
  const visible =
    left >= margin &&
    top >= margin &&
    left + width * zoom <= dimensions.value.width - margin &&
    top + height * zoom <= dimensions.value.height - margin;
  if (!visible) {
    setCenter(node.position.x + width / 2, node.position.y + height / 2, { zoom, duration: 250 });
  }
}

watch(
  () => props.selectedNodeId,
  (id) => setTimeout(() => revealNode(id), 80),
  { flush: 'post' }
);

function fitToNodes() {
  if (flowNodes.value.length === 0) return;
  setTimeout(() => fitView({ padding: 0.25, maxZoom: 1, duration: 200 }), 60);
}

watch(
  () => props.nodes,
  () => fitToNodes(),
  { flush: 'post' }
);

watch(
  () => Object.keys(props.nodes).length === 0,
  (isEmpty, wasEmpty) => {
    if (!isEmpty && wasEmpty) fitToNodes();
  },
  { flush: 'post' }
);

onMounted(fitToNodes);

function minimapNodeColor(node: GraphNode): string {
  return (node.data as MessageNode).type === 'user' ? '#4a4a4a' : '#333333';
}

const flowEdges = computed<VueFlowEdge[]>(() => {
  const result: VueFlowEdge[] = [];

  Object.values(props.nodes).forEach((node) => {
    if (node.parentId && props.nodes[node.parentId]) {
      result.push({
        id: `${node.parentId}-${node.id}`,
        source: node.parentId,
        target: node.id,
        type: 'smoothstep',
        animated: node.state === 'generating',
        style: {
          stroke: node.state === 'generating' ? '#5a5a5a' : '#3a3a3a',
          strokeWidth: '1.5',
        },
      });
    }
  });

  return result;
});

function calculatePositions(
  nodes: Record<string, MessageNode>,
  _rootId: string | null
): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};

  const ROOT_SPACING = 500; // Space between different root trees

  const rootNodes = Object.values(nodes).filter((n) => !n.parentId);

  if (rootNodes.length === 0) return positions;

  let currentRootX = 0;

  rootNodes.forEach((rootNode) => {
    const treePositions = layoutTree(rootNode.id, nodes, currentRootX);
    Object.assign(positions, treePositions);

    const maxX = Math.max(...Object.values(treePositions).map((p) => p.x));
    currentRootX = maxX + ROOT_SPACING;
  });

  return positions;
}

function layoutTree(
  rootId: string,
  nodes: Record<string, MessageNode>,
  startX: number
): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};
  const HORIZONTAL_SPACING = 350;
  const VERTICAL_SPACING = 200;

  function layoutNode(nodeId: string, depth: number, horizontalIndex: number): number {
    const node = nodes[nodeId];
    if (!node) return horizontalIndex;

    positions[nodeId] = {
      x: startX + horizontalIndex * HORIZONTAL_SPACING,
      y: depth * VERTICAL_SPACING,
    };

    const children = Object.values(nodes).filter((n) => n.parentId === nodeId);

    let currentIndex = horizontalIndex;
    children.forEach((child, index) => {
      if (index > 0) currentIndex++;
      currentIndex = layoutNode(child.id, depth + 1, currentIndex);
    });

    return currentIndex;
  }

  layoutNode(rootId, 0, 0);
  return positions;
}

function startSelectionBox(event: MouseEvent) {
  if (event.button !== 2) return;

  const rect = canvasContainer.value?.getBoundingClientRect();
  if (!rect) return;

  isRightDragging.value = false;

  selectionBox.value = {
    active: true,
    startX: event.clientX - rect.left,
    startY: event.clientY - rect.top,
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
    width: 0,
    height: 0,
  };

  document.addEventListener('mousemove', updateSelectionBox);
  document.addEventListener('mouseup', endSelectionBox);
}

function updateSelectionBox(event: MouseEvent) {
  if (!selectionBox.value.active) return;

  const rect = canvasContainer.value?.getBoundingClientRect();
  if (!rect) return;

  const currentX = event.clientX - rect.left;
  const currentY = event.clientY - rect.top;

  const minX = Math.min(selectionBox.value.startX, currentX);
  const minY = Math.min(selectionBox.value.startY, currentY);
  const maxX = Math.max(selectionBox.value.startX, currentX);
  const maxY = Math.max(selectionBox.value.startY, currentY);

  selectionBox.value.x = minX;
  selectionBox.value.y = minY;
  selectionBox.value.width = maxX - minX;
  selectionBox.value.height = maxY - minY;

  const dragDistance = Math.sqrt(
    Math.pow(currentX - selectionBox.value.startX, 2) +
      Math.pow(currentY - selectionBox.value.startY, 2)
  );

  if (dragDistance > 5) {
    isRightDragging.value = true;
  }
}

function endSelectionBox(_event: MouseEvent) {
  if (!selectionBox.value.active) return;

  if (isRightDragging.value) {
    selectNodesInBox();
  }

  isRightDragging.value = false;
  selectionBox.value.active = false;

  document.removeEventListener('mousemove', updateSelectionBox);
  document.removeEventListener('mouseup', endSelectionBox);
}

function selectNodesInBox() {
  if (!selectionBox.value.active || !vueFlowRef.value) return;

  const rect = canvasContainer.value?.getBoundingClientRect();
  if (!rect) return;

  const boxMinScreen = {
    x: selectionBox.value.x,
    y: selectionBox.value.y,
  };
  const boxMaxScreen = {
    x: selectionBox.value.x + selectionBox.value.width,
    y: selectionBox.value.y + selectionBox.value.height,
  };

  const boxMin = project(boxMinScreen);
  const boxMax = project(boxMaxScreen);

  const nodeIdsToSelect: string[] = [];

  flowNodes.value.forEach((node) => {
    const nodeLeft = node.position.x;
    const nodeTop = node.position.y;
    const graphNode = findNode(node.id);
    const nodeWidth = graphNode?.dimensions.width || 300;
    const nodeHeight = graphNode?.dimensions.height || 100;
    const nodeRight = nodeLeft + nodeWidth;
    const nodeBottom = nodeTop + nodeHeight;

    const intersects =
      nodeLeft < boxMax.x && nodeRight > boxMin.x && nodeTop < boxMax.y && nodeBottom > boxMin.y;

    if (intersects) {
      nodeIdsToSelect.push(node.id);
    }
  });

  flowNodes.value.forEach((node) => {
    const graphNode = findNode(node.id);
    if (graphNode) {
      graphNode.selected = nodeIdsToSelect.includes(node.id);
    }
  });
}

function handleNodeClick(event: NodeMouseEvent) {
  emit('node-select', event.node.id);
}

function handleNodeDoubleClick(event: NodeMouseEvent) {
  emit('node-double-click', event.node.data as MessageNode);
}

function clampMenuPosition(
  x: number,
  y: number,
  menuWidth: number = 220,
  menuHeight: number = 250
): { x: number; y: number } {
  const maxX = window.innerWidth - menuWidth - 8;
  const maxY = window.innerHeight - menuHeight - 8;
  return {
    x: Math.max(8, Math.min(x, maxX)),
    y: Math.max(8, Math.min(y, maxY)),
  };
}

function handleNodeContextMenu(event: NodeMouseEvent | MouseEvent) {
  if (rightButtonDown) {
    pendingContextMenu = { type: 'node', event };
    return;
  }
  showNodeContextMenu(event);
}

function showNodeContextMenu(event: NodeMouseEvent | MouseEvent) {
  const mouseEvent = event instanceof Event ? event : event.event;
  const node = event instanceof Event ? null : (event.node.data as MessageNode);

  if (node && mouseEvent && 'clientX' in mouseEvent) {
    const selectedNodes = getSelectedNodes.value || [];
    const selectedNodesData = selectedNodes.map((n) => n.data as MessageNode);

    const pos = clampMenuPosition(mouseEvent.clientX, mouseEvent.clientY);

    contextMenu.value = {
      visible: true,
      x: pos.x,
      y: pos.y,
      node,
      selectedNodes: selectedNodesData.length > 1 ? selectedNodesData : [],
    };
  }
}

function handlePaneClick() {
  emit('node-select', null);
  emit('pane-click');
  emit('selection-change', false);
  closeContextMenu();
}

function handlePaneContextMenu(event: MouseEvent) {
  if (rightButtonDown) {
    pendingContextMenu = { type: 'pane', event };
    return;
  }
  showPaneContextMenu(event);
}

function showPaneContextMenu(mouseEvent: MouseEvent) {
  if (mouseEvent) {
    const selectedNodes = getSelectedNodes.value || [];
    const selectedNodesData =
      selectedNodes.length > 1 ? selectedNodes.map((n) => n.data as MessageNode) : [];

    const menuHeight = selectedNodesData.length > 1 ? 100 : 60;
    const pos = clampMenuPosition(mouseEvent.clientX, mouseEvent.clientY, 220, menuHeight);

    contextMenu.value = {
      visible: true,
      x: pos.x,
      y: pos.y,
      node: null,
      selectedNodes: selectedNodesData,
    };
  }
}

let dragBatchTimeout: ReturnType<typeof setTimeout> | null = null;

function handleNodeDragStart() {
  isDragging.value = true;
  draggedNodes.value.clear();
  if (dragBatchTimeout) {
    clearTimeout(dragBatchTimeout);
    dragBatchTimeout = null;
  }
}

async function handleNodeDragStop(event: NodeDragEvent) {
  const nodeId = event.node?.id;
  const position = event.node?.position;

  if (!nodeId || !position) return;

  const selectedNodes = getSelectedNodes.value || [];

  if (selectedNodes.length > 1) {
    draggedNodes.value.add(nodeId);

    if (dragBatchTimeout) clearTimeout(dragBatchTimeout);
    dragBatchTimeout = setTimeout(async () => {
      dragBatchTimeout = null;
      const updates = selectedNodes
        .filter((node) => node.position)
        .map((node) => ({
          nodeId: node.id,
          position: { x: node.position!.x, y: node.position!.y },
        }));

      emit('update-positions-batch', updates);

      draggedNodes.value.clear();

      await nextTick();
      await nextTick(); // Double nextTick to ensure props have propagated
      isDragging.value = false;
    }, 50);
  } else {
    emit('update-position', nodeId, { x: position.x, y: position.y });

    await nextTick();
    await nextTick(); // Double nextTick to ensure props have propagated
    isDragging.value = false;
  }
}

function closeContextMenu() {
  contextMenu.value.visible = false;
}

function handleBranchFromHere() {
  if (contextMenu.value.node) {
    emit('branch-from', contextMenu.value.node.id);
  }
}

function handleRegenerateResponse() {
  if (contextMenu.value.node?.parentId) {
    emit('regenerate', contextMenu.value.node.id);
  }
}

function handleEditAndResubmit() {
  if (contextMenu.value.node) {
    emit('edit-resubmit', contextMenu.value.node.id);
  }
}

function handleDeleteBranch() {
  if (contextMenu.value.node) {
    emit('delete-branch', contextMenu.value.node.id);
  }
}

function handleDeleteMultipleNodes() {
  if (contextMenu.value.selectedNodes.length > 0) {
    const nodeIds = contextMenu.value.selectedNodes.map((node) => node.id);
    emit('delete-branches-batch', nodeIds);
  }
}

function handleCopyMessage() {
  if (contextMenu.value.node) {
    emit('copy-message', contextMenu.value.node.content);
  }
}

function handleViewFull() {
  if (contextMenu.value.node) {
    emit('node-double-click', contextMenu.value.node);
  }
}

function handleCreateRootNode() {
  emit('create-root-node');
}

function handleKeyboardDelete(event: KeyboardEvent) {
  if (
    (event.key === 'Delete' || event.key === 'Backspace') &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  ) {
    const target = event.target as HTMLElement;
    const isTyping =
      target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

    if (isTyping) {
      return;
    }

    const selectedNodes = getSelectedNodes.value || [];

    if (selectedNodes.length > 0) {
      event.preventDefault();

      const nodeIds = selectedNodes.map((node) => node.id);

      emit('delete-branches-batch', nodeIds);
    }
  }
}

function handleClickOutside(event: MouseEvent) {
  const target = event.target as HTMLElement;
  if (!target.closest('.context-menu')) {
    closeContextMenu();
  }
}

let selectionPaneElement: Element | null = null;

onMounted(() => {
  window.addEventListener('click', handleClickOutside);

  window.addEventListener('keydown', handleKeyboardDelete);

  document.addEventListener('mousedown', onDocMouseDown, true);
  document.addEventListener('mousemove', onDocMouseMove, true);
  document.addEventListener('mouseup', onDocMouseUp, true);

  selectionPaneElement = document.querySelector('.vue-flow__pane');
  selectionPaneElement?.addEventListener('mousedown', startSelectionBox as EventListener);
});

onUnmounted(() => {
  window.removeEventListener('click', handleClickOutside);

  window.removeEventListener('keydown', handleKeyboardDelete);

  document.removeEventListener('mousedown', onDocMouseDown, true);
  document.removeEventListener('mousemove', onDocMouseMove, true);
  document.removeEventListener('mouseup', onDocMouseUp, true);

  selectionPaneElement?.removeEventListener('mousedown', startSelectionBox as EventListener);
  selectionPaneElement = null;

  document.removeEventListener('mousemove', updateSelectionBox);
  document.removeEventListener('mouseup', endSelectionBox);

  if (dragBatchTimeout) {
    clearTimeout(dragBatchTimeout);
    dragBatchTimeout = null;
  }
});

defineExpose({
  zoomIn: () => zoomIn(),
  zoomOut: () => zoomOut(),
  fitView: () => fitView(),
  selectAllNodes: () => {
    const graphNodes = flowNodes.value
      .map((n) => findNode(n.id))
      .filter((n): n is GraphNode => !!n);
    addSelectedNodes(graphNodes);
    return graphNodes.length;
  },
});
</script>

<style scoped>
.graph-canvas {
  width: 100%;
  height: 100%;
  position: relative;
  background: var(--color-background);
}

:deep(.vue-flow__minimap) {
  background: var(--color-background-secondary);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  overflow: hidden;
}

:deep(.vue-flow__controls) {
  background: var(--color-background-secondary);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  overflow: hidden;
  box-shadow: none;
}

:deep(.vue-flow__controls-button) {
  width: 30px;
  height: 30px;
  background: transparent;
  border: none;
  border-bottom: 1px solid var(--color-border);
  transition: background-color 0.12s var(--ease-in-out);
}

:deep(.vue-flow__controls-button:last-child) {
  border-bottom: none;
}

:deep(.vue-flow__controls-button svg) {
  fill: var(--color-text-secondary);
  max-width: 12px;
  max-height: 12px;
}

:deep(.vue-flow__controls-button:hover) {
  background: var(--color-background-hover);
}

:deep(.vue-flow__controls-button:hover svg) {
  fill: var(--color-text-primary);
}

:deep(.vue-flow__node-custom) {
  padding: 0;
  border: none;
  background: transparent;
  border-radius: 12px;
}

:deep(.vue-flow__edge-path) {
  stroke-linecap: round;
}

.selection-rectangle {
  position: absolute;
  border: 1px solid var(--color-primary);
  background: var(--color-primary-muted);
  pointer-events: none;
}
</style>
