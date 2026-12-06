import type { SubscriptionTier, ModelCategory } from '../../functions/src/config/tiers';

export type { SubscriptionTier, ModelCategory };

export interface LLMModel {
  id: string;
  name: string;
  contextLength: number;
  pricing: {
    prompt: number;
    completion: number;
  };
  category: ModelCategory;
  provider: string;
}

export interface UserBalance {
  subscriptionCredits: number;
  prepaidCredits: number;
  total: number;
  tier: SubscriptionTier;
  currentPeriodEnd: number | null;
}

export interface UsageMetadata {
  cost: number;
  promptTokens: number;
  completionTokens: number;
  balanceAfter?: {
    subscriptionCredits: number;
    prepaidCredits: number;
    total: number;
  };
}

export interface Settings {
  lastUsedModelId: string | null;
  selectedModelIds: string[];
  lastVisitedRiverId?: string | null;
  dismissedTips?: string[];
  messageCount?: number;
  sessionCount?: number;
  firstVisitTimestamp?: number;
}

export type NodeType = 'user' | 'ai';

export type NodeState = 'complete' | 'generating' | 'error';

export interface MessageNode {
  id: string;
  type: NodeType;
  content: string;
  timestamp: number;
  parentId: string | null;
  state: NodeState;
  model?: LLMModel;
  error?: string;
  truncated?: boolean;
  position?: { x: number; y: number };
  branchMetadata?: BranchMetadata;
}

export interface BranchMetadata {
  sourceNodeId: string;
  highlightedText: string;
  elaborationPrompt?: string;
}

export interface River {
  id: string;
  name: string;
  createdAt: string;
  lastModified: string;
  nodes: Record<string, MessageNode>;
  rootNodeId: string | null;
}

export interface RiverMetadata extends Omit<River, 'nodes'> {
  nodeCount: number;
}
