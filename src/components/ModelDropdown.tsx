import { useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { CaretDown, Check, Lock as LockIcon } from '@phosphor-icons/react';
import type { LLMModel, ModelCategory } from '../types';
import { CATEGORY_ORDER, CATEGORY_LABELS, CATEGORY_MIN_TIER } from '../types';
import { useSubscriptionStore, canAccessCategory } from '../stores/subscription';
import { analytics } from '../lib/analytics';
import { sortModels } from '../config/models';
import UpgradePopover from './UpgradePopover';
import './ModelDropdown.css';

interface ModelDropdownProps {
  selectedModelId: string | null;
  availableModels: LLMModel[];
  onSelect?: (modelId: string) => void;
}

interface UpgradePopoverState {
  visible: boolean;
  position: { top: number; left: number };
  title: string;
  description: string;
  targetTier: 'pro' | 'max';
}

const MENU_MAX_HEIGHT = 360;
const MENU_WIDTH = 280;
const VIEWPORT_MARGIN = 8;

function computeMenuStyle(rect: DOMRect): CSSProperties {
  const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_MARGIN;
  const spaceAbove = rect.top - VIEWPORT_MARGIN;
  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(rect.left, window.innerWidth - MENU_WIDTH - VIEWPORT_MARGIN)
  );
  const openBelow = spaceBelow >= MENU_MAX_HEIGHT || spaceBelow >= spaceAbove;
  const maxHeight = Math.min(MENU_MAX_HEIGHT, (openBelow ? spaceBelow : spaceAbove) - 4);
  return openBelow
    ? { top: rect.bottom + 4, left, maxHeight }
    : { bottom: window.innerHeight - rect.top + 4, left, maxHeight };
}

export default function ModelDropdown({
  selectedModelId,
  availableModels,
  onSelect,
}: ModelDropdownProps) {
  const tier = useSubscriptionStore((s) => s.tier);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const [upgradePopover, setUpgradePopover] = useState<UpgradePopoverState>({
    visible: false,
    position: { top: 0, left: 0 },
    title: '',
    description: '',
    targetTier: 'pro',
  });

  const sortedModels = useMemo(() => sortModels([...availableModels]), [availableModels]);

  const selectedModelName = selectedModelId
    ? (availableModels.find((m) => m.id === selectedModelId)?.name ?? selectedModelId)
    : 'Select model';

  function modelsInCategory(cat: ModelCategory): LLMModel[] {
    return sortedModels.filter((m) => m.category === cat);
  }

  function toggleOpen() {
    if (!isOpen && dropdownRef.current) {
      setMenuStyle(computeMenuStyle(dropdownRef.current.getBoundingClientRect()));
    }
    setIsOpen(!isOpen);
  }

  function selectModel(modelId: string) {
    onSelect?.(modelId);
    setIsOpen(false);
  }

  function showUpgradeForModel(model: LLMModel, event: MouseEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const targetTier = CATEGORY_MIN_TIER[model.category] as 'pro' | 'max';
    setUpgradePopover({
      visible: true,
      position: { top: rect.top, left: rect.right + 8 },
      title: `Unlock ${model.name}`,
      description: `${CATEGORY_LABELS[model.category]} models need a ${targetTier === 'max' ? 'Max' : 'Pro'} plan.`,
      targetTier,
    });
    setIsOpen(false);
    analytics.capture('upgrade_prompt_shown', {
      source: 'model_dropdown',
      model: model.id,
      target_tier: targetTier,
    });
  }

  async function handleUpgrade(targetTier: 'pro' | 'max') {
    setUpgradePopover((p) => ({ ...p, visible: false }));
    analytics.capture('upgrade_prompt_clicked', {
      source: 'model_dropdown',
      target_tier: targetTier,
    });
    try {
      await useSubscriptionStore.getState().upgradeToTier(targetTier);
    } catch (error) {
      console.error('Failed to start checkout:', error);
    }
  }

  return (
    <div ref={dropdownRef} className="relative">
      <button
        type="button"
        className="md-trigger"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={toggleOpen}
      >
        <span className="truncate max-w-[160px]">{selectedModelName}</span>
        <CaretDown
          size={10}
          weight="bold"
          className={`shrink-0 transition-transform${isOpen ? ' rotate-180' : ''}`}
        />
      </button>

      {isOpen &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[400]" onClick={() => setIsOpen(false)} />
            <div
              role="menu"
              className="md-menu fixed z-[400] w-[280px] overflow-y-auto"
              style={menuStyle}
            >
              {CATEGORY_ORDER.map((cat) => {
                const models = modelsInCategory(cat);
                if (models.length === 0) return null;
                const accessible = canAccessCategory(tier, cat);
                return (
                  <div key={cat}>
                    <div className="context-menu-item-header flex items-center gap-2">
                      {CATEGORY_LABELS[cat]}
                      {!accessible && (
                        <span className="md-lock-pill">
                          <LockIcon size={10} />
                          {CATEGORY_MIN_TIER[cat] === 'pro' ? 'Pro' : 'Max'}
                        </span>
                      )}
                    </div>
                    {models.map((model) => (
                      <button
                        key={model.id}
                        type="button"
                        role="menuitem"
                        className={`md-item${accessible ? '' : ' md-item-locked'}`}
                        onClick={(e) =>
                          accessible ? selectModel(model.id) : showUpgradeForModel(model, e)
                        }
                      >
                        <div className="min-w-0">
                          <div
                            className={`text-[13px] truncate${model.id === selectedModelId ? ' font-medium' : ''}`}
                          >
                            {model.name}
                          </div>
                          <div
                            className="text-xs truncate"
                            style={{ color: 'var(--color-text-tertiary)' }}
                          >
                            {model.provider}
                          </div>
                        </div>
                        {model.id === selectedModelId && <Check size={14} className="shrink-0" />}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </>,
          document.body
        )}

      <UpgradePopover
        visible={upgradePopover.visible}
        position={upgradePopover.position}
        title={upgradePopover.title}
        description={upgradePopover.description}
        targetTier={upgradePopover.targetTier}
        onClose={() => setUpgradePopover((p) => ({ ...p, visible: false }))}
        onUpgrade={handleUpgrade}
      />
    </div>
  );
}
