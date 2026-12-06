<template>
  <div v-if="isOpen" class="modal-backdrop z-[200]" @click.self="emit('close')">
    <div
      ref="modalEl"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="river-dashboard-title"
      class="modal-content w-[560px] max-h-[80vh] p-6 flex flex-col"
    >
      <div class="flex items-center justify-between mb-4">
        <h2 id="river-dashboard-title" class="text-base font-semibold">Rivers</h2>
        <button type="button" class="icon-btn -mr-1.5" aria-label="Close" @click="emit('close')">
          <PhX :size="16" />
        </button>
      </div>

      <div class="flex gap-2 mb-4">
        <input
          v-model="newRiverName"
          type="text"
          placeholder="New river name"
          aria-label="New river name"
          class="input-material flex-1"
          @keyup.enter="handleCreateRiver"
        />
        <button
          type="button"
          class="btn-primary whitespace-nowrap"
          :disabled="!newRiverName.trim() || isLoading"
          @click="handleCreateRiver"
        >
          Create river
        </button>
      </div>

      <div class="flex-1 overflow-y-auto -mx-2 min-h-0">
        <div
          v-for="river in sortedRivers"
          :key="river.id"
          class="river-row"
          role="button"
          tabindex="0"
          @click="handleOpenRiver(river.id)"
          @keydown.enter.self="handleOpenRiver(river.id)"
        >
          <div
            v-if="editingRiverId === river.id"
            class="flex items-center gap-1 flex-1"
            @click.stop
          >
            <input
              ref="renameInput"
              v-model="editingRiverName"
              type="text"
              aria-label="River name"
              class="input-material flex-1"
              style="padding: 4px 8px"
              @keydown.enter.stop="confirmRename"
              @keydown.escape.stop="cancelRename"
              @blur="confirmRename"
            />
            <button
              type="button"
              class="icon-btn"
              aria-label="Save"
              @mousedown.prevent="confirmRename"
            >
              <PhCheck :size="14" />
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label="Cancel"
              @mousedown.prevent="cancelRename"
            >
              <PhX :size="14" />
            </button>
          </div>

          <template v-else>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-[13px] font-medium truncate">{{ river.name }}</span>
                <span v-if="river.id === activeRiverId" class="current-pill">Current</span>
              </div>
              <div class="text-xs mt-0.5" style="color: var(--color-text-tertiary)">
                {{ formatDate(river.lastModified) }} · {{ getNodeCount(river) }}
                {{ getNodeCount(river) === 1 ? 'message' : 'messages' }}
              </div>
            </div>
            <div class="row-actions flex gap-0.5" @click.stop>
              <button
                type="button"
                class="icon-btn"
                :disabled="isLoading"
                aria-label="Rename"
                title="Rename"
                @click="handleRenameRiver(river)"
              >
                <PhPencilSimple :size="14" />
              </button>
              <button
                type="button"
                class="icon-btn"
                :disabled="isLoading"
                aria-label="Delete"
                title="Delete"
                @click="handleDeleteRiver(river)"
              >
                <PhTrash :size="14" />
              </button>
            </div>
          </template>
        </div>
      </div>

      <div
        v-if="isLoading"
        class="absolute inset-0 flex items-center justify-center rounded-xl"
        style="background: rgba(0, 0, 0, 0.5)"
        role="status"
        aria-label="Loading"
      >
        <span class="spinner" style="width: 20px; height: 20px"></span>
      </div>
    </div>
  </div>

  <ConfirmationModal
    :is-open="deleteConfirmation.isOpen"
    :title="`Delete “${deleteConfirmation.riverName}”?`"
    message="This river and all its messages will be deleted. This can't be undone."
    confirm-text="Delete"
    cancel-text="Cancel"
    :is-dangerous="true"
    @confirm="confirmDelete"
    @close="deleteConfirmation.isOpen = false"
  />
</template>

<script setup lang="ts">
import { ref, computed, nextTick, watch } from 'vue';
import type { River } from '../types';
import { PhPencilSimple, PhTrash, PhCheck, PhX } from '@phosphor-icons/vue';
import ConfirmationModal from './ConfirmationModal.vue';
import { useModalA11y } from '../composables/useModalA11y';

interface Props {
  isOpen: boolean;
  rivers: River[];
  activeRiverId: string | null;
  isLoading?: boolean;
}

interface Emits {
  (e: 'create', name: string): void;
  (e: 'open', riverId: string): void;
  (e: 'rename', riverId: string, newName: string): void;
  (e: 'delete', riverId: string): void;
  (e: 'close'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const modalEl = ref<HTMLElement | null>(null);
useModalA11y(() => props.isOpen, modalEl);

const newRiverName = ref('');
const editingRiverId = ref<string | null>(null);
const editingRiverName = ref('');
const renameInput = ref<HTMLInputElement[] | HTMLInputElement | null>(null);
const deleteConfirmation = ref({
  isOpen: false,
  riverId: '',
  riverName: '',
});

const sortedRivers = computed(() => {
  if (!Array.isArray(props.rivers)) return [];
  return [...props.rivers].sort(
    (a, b) => new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime()
  );
});

// The delete confirmation lives outside the v-if root, so it must be reset
// when the dashboard is closed (for example with Escape) or it stays open.
watch(
  () => props.isOpen,
  (open) => {
    if (!open) {
      cancelRename();
      deleteConfirmation.value = { isOpen: false, riverId: '', riverName: '' };
    }
  }
);

function handleCreateRiver() {
  const name = newRiverName.value.trim();
  if (!name || props.isLoading) return;
  emit('create', name);
  newRiverName.value = '';
}

function handleOpenRiver(riverId: string) {
  if (editingRiverId.value) return;
  emit('open', riverId);
  emit('close');
}

function handleRenameRiver(river: River) {
  editingRiverId.value = river.id;
  editingRiverName.value = river.name;
  nextTick(() => {
    const input = Array.isArray(renameInput.value) ? renameInput.value[0] : renameInput.value;
    input?.focus();
    input?.select();
  });
}

function confirmRename() {
  if (!editingRiverId.value) return;
  const trimmed = editingRiverName.value.trim();
  const river = props.rivers.find((r) => r.id === editingRiverId.value);
  if (trimmed && river && trimmed !== river.name) {
    emit('rename', editingRiverId.value, trimmed);
  }
  cancelRename();
}

function cancelRename() {
  editingRiverId.value = null;
  editingRiverName.value = '';
}

function handleDeleteRiver(river: River) {
  deleteConfirmation.value = {
    isOpen: true,
    riverId: river.id,
    riverName: river.name,
  };
}

function confirmDelete() {
  if (deleteConfirmation.value.riverId) {
    emit('delete', deleteConfirmation.value.riverId);
  }
  deleteConfirmation.value = { isOpen: false, riverId: '', riverName: '' };
}

function formatDate(dateString: string): string {
  const date = new Date(dateString);
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

function getNodeCount(river: River): number {
  if (!river.nodes || typeof river.nodes !== 'object') return 0;
  return Object.keys(river.nodes).length;
}
</script>

<style scoped>
.river-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 8px 8px 8px 10px;
  border-radius: 8px;
  cursor: pointer;
  outline: none;
  transition: background-color 0.12s var(--ease-in-out);
}

.river-row:hover,
.river-row:focus-visible {
  background: var(--color-background-hover);
}

.row-actions {
  opacity: 0;
  transition: opacity 0.12s var(--ease-in-out);
}

.river-row:hover .row-actions,
.river-row:focus-within .row-actions {
  opacity: 1;
}

@media (hover: none) {
  .row-actions {
    opacity: 1;
  }
}

.current-pill {
  flex-shrink: 0;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid var(--color-border-light);
  font-size: 11px;
  line-height: 18px;
  color: var(--color-text-secondary);
}
</style>
