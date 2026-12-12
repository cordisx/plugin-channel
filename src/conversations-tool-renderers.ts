import type { Context } from "@deepseek-ai/cordis";
import type { ComponentType, MouseEvent as ReactMouseEvent, ReactElement } from "cordisx/react";
import {
  type ChannelToolRenderData,
  matchChannelAsk,
  matchChannelReaction,
  matchChannelSend,
  matchChannelSendMany,
} from "./channel-tool-matcher.js";
import { ChannelPromotedMessageRenderer, ChannelReactionStepRenderer } from "./channel-tool-renderer-ui.js";

export const CONVERSATIONS_TOOL_RENDERERS_CONTRACT = "cordisx.conversations.tool-renderers/v1";
export const TOOL_PRESENTATION_CONTRACT = "cordisx.tool-presentation/v1";
export const CHANNEL_TOOL_RENDERER_PRIORITY = 100;

export type ToolPresentationPlacement = "promoted-message" | "inline-card" | "step-summary";

export type ToolPresentationStatus =
  | "sending"
  | "running"
  | "pending"
  | "queued"
  | "sent"
  | "delivered"
  | "partial"
  | "completed"
  | "failed"
  | "declined";

export interface ToolPresentationChannel {
  readonly adapterId: string;
  readonly platform?: string;
  readonly accountId?: string;
  readonly accountLabel?: string;
  readonly conversationId?: string;
  readonly conversationName?: string;
}

export interface ToolPresentationTargetEntry {
  readonly id?: string;
  readonly label?: string;
  readonly name?: string;
  readonly kind?: string;
  readonly replyMode?: string;
}

export interface ToolPresentationTargetObject {
  readonly id?: string;
  readonly label?: string;
  readonly name?: string;
  readonly kind?: string;
  readonly conversationId?: string;
  readonly replyMode?: string;
  readonly replyTo?: string;
  readonly threadId?: string;
  readonly count?: number;
  readonly targets?: readonly ToolPresentationTargetEntry[];
}

export interface ToolPresentationOption {
  readonly label: string;
  readonly value?: string;
}

export interface ToolPresentationBatchSummary {
  readonly totalCount: number;
  readonly sentCount: number;
  readonly queuedCount?: number;
  readonly pendingCount?: number;
  readonly failedCount: number;
}

export interface ToolPresentationBatchItem {
  readonly target?: ToolPresentationTargetObject;
  readonly channel?: ToolPresentationChannel;
  readonly title?: string;
  readonly body?: string;
  readonly status?: ToolPresentationStatus;
  readonly externalMessageId?: string;
  readonly code?: string;
  readonly error?: string;
}

export interface ToolPresentationV1 {
  readonly contract: typeof TOOL_PRESENTATION_CONTRACT;
  readonly placement: ToolPresentationPlacement;
  readonly type?: string;
  readonly badge?: string;
  readonly icon?: string;
  readonly title?: string;
  readonly summary?: string;
  readonly channel?: ToolPresentationChannel;
  readonly target?: string | ToolPresentationTargetObject;
  readonly body?: string;
  readonly options?: readonly ToolPresentationOption[];
  readonly sentAt?: string;
  readonly batch?: ToolPresentationBatchSummary;
  readonly items?: readonly ToolPresentationBatchItem[];
  readonly status?: ToolPresentationStatus;
  readonly statusLabel?: string;
  readonly meta?: Readonly<Record<string, unknown>>;
}

export interface SessionChannelConversationHint {
  readonly adapterId: string;
  readonly platform?: string;
  readonly accountId?: string;
  readonly accountLabel?: string;
  readonly conversationId?: string;
  readonly conversationName?: string;
  readonly conversationKind?: string;
  readonly senderName?: string;
}

export interface SessionChannelFallbackContext {
  readonly byConversationId: ReadonlyMap<string, SessionChannelConversationHint>;
  readonly byAccountId: ReadonlyMap<string, SessionChannelConversationHint>;
  readonly defaultChannel?: SessionChannelConversationHint;
}

export interface ToolRenderContext {
  readonly item: unknown;
  readonly itemIndex: number;
  readonly turnState: string;
  readonly projection?: unknown;
  readonly display?: unknown;
  readonly toolName?: string;
  readonly commandLine?: string;
  readonly parsedArgs?: unknown;
  readonly outputText?: string;
  readonly parsedOutputJson?: unknown;
  readonly presentation?: ToolPresentationV1;
  readonly state: string | undefined;
  readonly exitCode?: number;
  readonly itemTimestamp?: string;
  readonly stdinText?: string;
  readonly sessionChannel?: SessionChannelFallbackContext;
}

export interface ToolRendererMatch<TData = unknown> {
  readonly placement: ToolPresentationPlacement;
  readonly data: TData;
  readonly title?: string;
  readonly summary?: string;
  readonly icon?: string;
}

export interface ToolRendererProps<TData = unknown> {
  readonly match: ToolRendererMatch<TData>;
  readonly data: TData;
  readonly context: ToolRenderContext;
  readonly placement: ToolPresentationPlacement;
  readonly locale?: "zh-CN" | "en" | string;
  readonly t?: unknown;
  readonly theme: "dark" | "light";
  readonly highlighted?: boolean;
  readonly renderRawToolCall: () => ReactElement;
  readonly onCopy?: (text: string) => void;
  readonly onOpenContextMenu?: (event: ReactMouseEvent<HTMLElement>) => void;
}

export interface ToolRendererRegistration<TData = unknown> {
  readonly id: string;
  readonly priority?: number;
  readonly match: (ctx: ToolRenderContext) => ToolRendererMatch<TData> | null | undefined;
  readonly render?: ComponentType<ToolRendererProps<TData>>;
}

export interface ConversationsToolRenderersService {
  readonly contract: typeof CONVERSATIONS_TOOL_RENDERERS_CONTRACT;
  register<TData = unknown>(registration: ToolRendererRegistration<TData>): () => void;
  list?(): readonly ToolRendererRegistration<unknown>[];
  subscribe?(listener: () => void): () => void;
  resolve?(ctx: ToolRenderContext): unknown;
}

interface InjectableContext {
  inject?: (
    deps: readonly string[],
    callback: (subCtx: Context & { readonly conversationsToolRenderers?: unknown }) => void,
  ) => unknown;
}

export function isConversationsToolRenderersService(value: unknown): value is ConversationsToolRenderersService {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ConversationsToolRenderersService>;
  return candidate.contract === CONVERSATIONS_TOOL_RENDERERS_CONTRACT
    && typeof candidate.register === "function";
}

export function createChannelToolRegistrations(
  resolveDefaultPlatform?: () => string | undefined,
): readonly ToolRendererRegistration<ChannelToolRenderData>[] {
  return [
    {
      id: "channel:send",
      priority: CHANNEL_TOOL_RENDERER_PRIORITY,
      match: toolCtx => matchChannelSend(toolCtx, resolveDefaultPlatform),
      render: ChannelPromotedMessageRenderer,
    },
    {
      id: "channel:send-many",
      priority: CHANNEL_TOOL_RENDERER_PRIORITY,
      match: toolCtx => matchChannelSendMany(toolCtx, resolveDefaultPlatform),
      render: ChannelPromotedMessageRenderer,
    },
    {
      id: "channel:ask",
      priority: CHANNEL_TOOL_RENDERER_PRIORITY,
      match: toolCtx => matchChannelAsk(toolCtx, resolveDefaultPlatform),
      render: ChannelPromotedMessageRenderer,
    },
    {
      id: "channel:reaction",
      priority: CHANNEL_TOOL_RENDERER_PRIORITY,
      match: toolCtx => matchChannelReaction(toolCtx, resolveDefaultPlatform),
      render: ChannelReactionStepRenderer,
    },
  ];
}

/**
 * Optionally attaches Channel custom tool renderers when `plugin-conversations`
 * provides `conversationsToolRenderers` on the shared Cordis Context.
 * Channel remains fully functional when `plugin-conversations` is absent or disabled.
 */
export function registerChannelToolRenderers(
  ctx: Context,
  resolveDefaultPlatform?: () => string | undefined,
): void {
  const injectable = ctx as unknown as InjectableContext;
  if (typeof injectable.inject !== "function") return;
  injectable.inject(["conversationsToolRenderers"], subCtx => {
    const raw = subCtx.conversationsToolRenderers
      ?? (typeof subCtx.reflect?.get === "function"
        ? subCtx.reflect.get("conversationsToolRenderers" as never)
        : undefined);
    if (!isConversationsToolRenderersService(raw)) return;
    const registrations = createChannelToolRegistrations(resolveDefaultPlatform);
    subCtx.effect(() => {
      const disposers: (() => void)[] = [];
      for (const registration of registrations) {
        try {
          const dispose = raw.register(registration);
          if (typeof dispose === "function") disposers.push(dispose);
        } catch {
          // Keep remaining Channel registrations resilient if one fails.
        }
      }
      return () => {
        for (const dispose of disposers.splice(0).reverse()) {
          try {
            dispose();
          } catch {
            // Disposal must stay best-effort on plugin unload or reload.
          }
        }
      };
    }, "channel: conversations tool renderers");
  });
}
