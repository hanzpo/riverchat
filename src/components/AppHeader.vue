<template>
  <header class="app-header fixed top-3 left-3 z-50">
    <span class="app-name">RiverChat</span>
    <span class="app-divider"></span>
    <button class="river-switch" title="Rivers (Ctrl+K)" @click="$emit('show-rivers')">
      <span class="river-name">{{ riverName ?? 'Rivers' }}</span>
      <PhCaretDown :size="12" />
    </button>
    <span class="app-divider"></span>
    <button class="icon-btn" title="Keyboard shortcuts" @click="$emit('show-help')">
      <PhKeyboard :size="16" />
    </button>
    <button class="icon-btn" title="Settings (Ctrl+,)" @click="$emit('show-settings')">
      <PhGearSix :size="16" />
    </button>
    <button
      v-if="!currentUser || currentUser.isAnonymous || isAuthenticating"
      class="btn-primary auth-btn"
      :disabled="isAuthenticating"
      @click="$emit('show-auth')"
    >
      {{ isAuthenticating ? 'Signing in' : currentUser?.isAnonymous ? 'Sign up' : 'Sign in' }}
    </button>
  </header>
</template>

<script setup lang="ts">
import { PhCaretDown, PhKeyboard, PhGearSix } from '@phosphor-icons/vue';
import type { ChatPanelUser } from '../composables/useChatPanel';

defineProps<{
  riverName: string | null;
  currentUser: ChatPanelUser | null;
  isAuthenticating: boolean;
}>();

defineEmits<{
  'show-rivers': [];
  'show-help': [];
  'show-settings': [];
  'show-auth': [];
}>();
</script>

<style scoped>
.app-header {
  display: flex;
  align-items: center;
  gap: 2px;
  height: 44px;
  padding: 0 6px 0 14px;
  border-radius: 12px;
  background: var(--color-background-secondary);
  border: 1px solid var(--color-border);
  box-shadow: var(--shadow-md);
}

.app-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-primary);
  margin-right: 8px;
}

.app-divider {
  width: 1px;
  height: 18px;
  margin: 0 4px;
  background: var(--color-border);
}

.river-switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  max-width: 260px;
  padding: 0 8px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 13px;
  cursor: pointer;
}

.river-switch:hover {
  background: var(--color-background-hover);
  color: var(--color-text-primary);
}

.river-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.auth-btn {
  margin-left: 4px;
  height: 30px;
  padding: 0 12px;
}
</style>
