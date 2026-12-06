import { useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { CaretDown, Check, Lock as LockIcon } from '@phosphor-icons/react';
import type { LLMModel } from '../types';
import {
  CATEGORY_ORDER,
  CATEGORY_LABELS,
  CATEGORY_MIN_TIER,
  TIER_CONFIGS,
  tierCanAccessCategory,
} from '../../functions/src/config/tiers';
import { MODELS, findModel } from '../config/models';
import { useSubscriptionStore, type PaidTier } from '../stores/subscription';
import { analytics } from '../lib/analytics';
import { upgrade } from '../app/actions';
import UpgradePopover, { type UpgradeOffer } from './UpgradePopover';
import './ModelDropdown.css';

interface ModelDropdownProps {
  selectedModelId: string;
  onSelect: (modelId: string) => void;
}

const MENU_MAX_HEIGHT = 360;
const MENU_WIDTH = 280;
const VIEWPORT_MARGIN = 8;

function menuStyleFor(rect: DOMRect): CSSProperties {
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

type Popup = { kind: 'closed' } | { kind: 'menu'; style: CSSProperties } | { kind: 'upgrade'; offer: UpgradeOffer };

export default function ModelDropdown({ selectedModelId, onSelect }: ModelDropdownProps) {
  const tier = useSubscriptionStore((s) => s.tier);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [popup, setPopup] = useState<Popup>({ kind: 'closed' });
  const close = () => setPopup({ kind: 'closed' });

  function toggle() {
    if (popup.kind === 'menu' || !triggerRef.current) return close();
    setPopup({ kind: 'menu', style: menuStyleFor(triggerRef.current.getBoundingClientRect()) });
  }

  function offerUpgrade(model: LLMModel, event: MouseEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const target = CATEGORY_MIN_TIER[model.category] as PaidTier;
    setPopup({
      kind: 'upgrade',
      offer: {
        position: { top: rect.top, left: rect.right + 8 },
        title: `Unlock ${model.name}`,
        description: `${CATEGORY_LABELS[model.category]} models need the ${TIER_CONFIGS[target].name} plan.`,
        tier: target,
      },
    });
    analytics.capture('upgrade_prompt_shown', {
      source: 'model_dropdown',
      model: model.id,
      target_tier: target,
    });
  }

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        className="md-trigger"
        aria-haspopup="menu"
        aria-expanded={popup.kind === 'menu'}
        onClick={toggle}
      >
        <span className="truncate max-w-[160px]">{findModel(selectedModelId)?.name ?? selectedModelId}</span>
        <CaretDown
          size={10}
          weight="bold"
          className={`shrink-0 transition-transform${popup.kind === 'menu' ? ' rotate-180' : ''}`}
        />
      </button>

      {popup.kind === 'menu' &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[400]" onClick={close} />
            <div role="menu" className="md-menu fixed z-[400] w-[280px] overflow-y-auto" style={popup.style}>
              {CATEGORY_ORDER.map((category) => {
                const accessible = tierCanAccessCategory(tier, category);
                return (
                  <div key={category}>
                    <div className="context-menu-item-header flex items-center gap-2">
                      {CATEGORY_LABELS[category]}
                      {!accessible && (
                        <span className="md-lock-pill">
                          <LockIcon size={10} />
                          {TIER_CONFIGS[CATEGORY_MIN_TIER[category]].name}
                        </span>
                      )}
                    </div>
                    {MODELS.filter((m) => m.category === category).map((model) => (
                      <button
                        key={model.id}
                        type="button"
                        role="menuitem"
                        className={`md-item${accessible ? '' : ' md-item-locked'}`}
                        onClick={(e) => {
                          if (!accessible) return offerUpgrade(model, e);
                          onSelect(model.id);
                          close();
                        }}
                      >
                        <div className="min-w-0">
                          <div className={`text-[13px] truncate${model.id === selectedModelId ? ' font-medium' : ''}`}>
                            {model.name}
                          </div>
                          <div className="text-xs truncate" style={{ color: 'var(--color-text-tertiary)' }}>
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

      {popup.kind === 'upgrade' && (
        <UpgradePopover
          offer={popup.offer}
          onClose={close}
          onUpgrade={(target) => upgrade(target, 'model_dropdown')}
        />
      )}
    </div>
  );
}
