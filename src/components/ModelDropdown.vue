<template>
  <div ref="dropdownRef" class="relative">
    <button
      type="button"
      class="model-trigger"
      aria-haspopup="menu"
      :aria-expanded="isOpen"
      @click="isOpen = !isOpen"
    >
      <span class="truncate max-w-[160px]">{{ selectedModelName }}</span>
      <PhCaretDown
        :size="10"
        weight="bold"
        class="shrink-0 transition-transform"
        :class="{ 'rotate-180': isOpen }"
      />
    </button>

    <Teleport to="body">
      <div v-if="isOpen" class="fixed inset-0 z-[400]" @click="isOpen = false" />
      <div
        v-if="isOpen"
        role="menu"
        class="model-menu fixed z-[400] w-[280px] overflow-y-auto"
        :style="menuStyle"
      >
        <template v-for="cat in CATEGORY_ORDER" :key="cat">
          <div v-if="modelsInCategory(cat).length > 0">
            <div class="context-menu-item-header flex items-center gap-2">
              {{ CATEGORY_LABELS[cat] }}
              <span v-if="!canAccessCategory(cat)" class="lock-pill">
                <PhLock :size="10" />
                {{ CATEGORY_MIN_TIER[cat] === 'pro' ? 'Pro' : 'Max' }}
              </span>
            </div>
            <button
              v-for="model in modelsInCategory(cat)"
              :key="model.id"
              type="button"
              role="menuitem"
              class="model-item"
              :class="{ 'model-item-locked': !canAccessCategory(cat) }"
              @click="
                canAccessCategory(cat) ? selectModel(model.id) : showUpgradeForModel(model, $event)
              "
            >
              <div class="min-w-0">
                <div
                  class="text-[13px] truncate"
                  :class="model.id === selectedModelId ? 'font-medium' : ''"
                >
                  {{ model.name }}
                </div>
                <div class="text-xs truncate" style="color: var(--color-text-tertiary)">
                  {{ model.provider }}
                </div>
              </div>
              <PhCheck v-if="model.id === selectedModelId" :size="14" class="shrink-0" />
            </button>
          </div>
        </template>
      </div>
    </Teleport>

    <UpgradePopover
      :visible="upgradePopover.visible"
      :position="upgradePopover.position"
      :title="upgradePopover.title"
      :description="upgradePopover.description"
      :target-tier="upgradePopover.targetTier"
      @close="upgradePopover.visible = false"
      @upgrade="handleUpgrade"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue';
import type { LLMModel, ModelCategory } from '../types';
import { CATEGORY_ORDER, CATEGORY_LABELS, CATEGORY_MIN_TIER } from '../types';
import { useSubscription } from '../composables/useSubscription';
import { usePostHog } from '../composables/usePostHog';
import { sortModels } from '../services/openrouter';
import UpgradePopover from './UpgradePopover.vue';
import { PhCaretDown, PhCheck, PhLock } from '@phosphor-icons/vue';

interface Props {
  selectedModelId: string | null;
  availableModels: LLMModel[];
}

interface Emits {
  (e: 'select', modelId: string): void;
}

const MENU_MAX_HEIGHT = 360;
const MENU_WIDTH = 280;
const VIEWPORT_MARGIN = 8;

const props = defineProps<Props>();
const emit = defineEmits<Emits>();
const { canAccessCategory, upgradeToTier } = useSubscription();
const posthogAnalytics = usePostHog();

const isOpen = ref(false);
const dropdownRef = ref<HTMLElement | null>(null);
const menuStyle = ref<Record<string, string>>({});

const upgradePopover = ref({
  visible: false,
  position: { top: 0, left: 0 },
  title: '',
  description: '',
  targetTier: 'pro' as 'pro' | 'max',
});

const sortedModels = computed(() => sortModels([...props.availableModels]));

const selectedModelName = computed(() => {
  if (!props.selectedModelId) return 'Select model';
  const model = props.availableModels.find((m) => m.id === props.selectedModelId);
  return model?.name || props.selectedModelId;
});

function modelsInCategory(cat: ModelCategory): LLMModel[] {
  return sortedModels.value.filter((m) => m.category === cat);
}

function selectModel(modelId: string) {
  emit('select', modelId);
  isOpen.value = false;
}

function showUpgradeForModel(model: LLMModel, event: MouseEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const targetTier = CATEGORY_MIN_TIER[model.category] as 'pro' | 'max';
  upgradePopover.value = {
    visible: true,
    position: { top: rect.top, left: rect.right + 8 },
    title: `Unlock ${model.name}`,
    description: `${CATEGORY_LABELS[model.category]} models need a ${targetTier === 'max' ? 'Max' : 'Pro'} plan.`,
    targetTier,
  };
  isOpen.value = false;
  posthogAnalytics.capture('upgrade_prompt_shown', {
    source: 'model_dropdown',
    model: model.id,
    target_tier: targetTier,
  });
}

async function handleUpgrade(tier: 'pro' | 'max') {
  upgradePopover.value.visible = false;
  posthogAnalytics.capture('upgrade_prompt_clicked', {
    source: 'model_dropdown',
    target_tier: tier,
  });
  try {
    await upgradeToTier(tier);
  } catch (error) {
    console.error('Failed to start checkout:', error);
  }
}

watch(isOpen, async (open) => {
  if (!open || !dropdownRef.value) return;
  await nextTick();
  const rect = dropdownRef.value.getBoundingClientRect();
  const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_MARGIN;
  const spaceAbove = rect.top - VIEWPORT_MARGIN;
  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(rect.left, window.innerWidth - MENU_WIDTH - VIEWPORT_MARGIN)
  );
  const openBelow = spaceBelow >= MENU_MAX_HEIGHT || spaceBelow >= spaceAbove;
  const maxHeight = Math.min(MENU_MAX_HEIGHT, (openBelow ? spaceBelow : spaceAbove) - 4);
  // Anchor by bottom when opening upward so a short menu sits against the trigger.
  menuStyle.value = openBelow
    ? { top: `${rect.bottom + 4}px`, left: `${left}px`, maxHeight: `${maxHeight}px` }
    : {
        bottom: `${window.innerHeight - rect.top + 4}px`,
        left: `${left}px`,
        maxHeight: `${maxHeight}px`,
      };
});
</script>

<style scoped>
.model-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid var(--color-border);
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-primary);
  transition: background-color 0.12s var(--ease-in-out);
}

.model-trigger:hover {
  background: var(--color-background-hover);
}

.model-menu {
  background: var(--color-background-elevated);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  box-shadow: var(--shadow-xl);
  padding: 4px;
  animation: var(--animate-fadeIn);
}

.model-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 6px;
  text-align: left;
  color: var(--color-text-primary);
  cursor: pointer;
}

.model-item:hover {
  background: var(--color-background-hover);
}

.model-item-locked {
  opacity: 0.5;
}

.lock-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid var(--color-border-light);
  font-size: 10px;
  line-height: 16px;
  color: var(--color-text-secondary);
}
</style>
