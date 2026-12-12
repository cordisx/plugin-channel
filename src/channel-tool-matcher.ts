import {
  asRecord,
  type ChannelToolKind,
  extractChannelCliInvocation,
  type ParsedChannelCliInvocation,
  tryParseJsonObject,
} from "./channel-cli-invocation.js";
import {
  TOOL_PRESENTATION_CONTRACT,
  type ToolPresentationOption,
  type ToolPresentationTargetObject,
  type ToolPresentationV1,
  type ToolRenderContext,
  type ToolRendererMatch,
} from "./conversations-tool-renderers.js";

export { type ChannelToolKind, extractChannelCliInvocation } from "./channel-cli-invocation.js";
export type ChannelDeliveryStatus = "sending" | "queued" | "delivered" | "failed";

export interface ChannelToolTargetItem {
  readonly id?: string;
  readonly label?: string;
  readonly kind?: string;
  readonly replyMode?: string;
  readonly text?: string;
  readonly status?: ChannelDeliveryStatus;
  readonly error?: string;
  readonly externalMessageId?: string;
}

export interface ChannelToolRenderData {
  readonly kind: ChannelToolKind;
  readonly platform: string;
  readonly adapterId?: string;
  readonly status: ChannelDeliveryStatus;
  readonly statusLabel?: string;
  readonly title?: string;
  readonly summary?: string;
  readonly targetLabel?: string;
  readonly targetKind?: string;
  readonly replyMode?: string;
  readonly replyTo?: string;
  readonly body?: string;
  readonly contentType?: string;
  readonly options?: readonly ToolPresentationOption[];
  readonly items?: readonly ChannelToolTargetItem[];
  readonly totalCount?: number;
  readonly sentCount?: number;
  readonly failedCount?: number;
  readonly reactionAction?: "add" | "remove";
  readonly emoji?: string;
  readonly emojiDisplay?: string;
  readonly operationId?: string;
  readonly externalMessageId?: string;
  readonly errorCode?: string;
  readonly errorMessage?: string;
}

const FEISHU_EMOJI_MAP: Readonly<Record<string, string>> = {
  THUMBSUP: "👍",
  THUMBSDOWN: "👎",
  OK: "👌",
  DONE: "✅",
  CHECK: "✅",
  HEART: "❤️",
  SMILE: "😊",
  LAUGH: "😂",
  CLAP: "👏",
  APPLAUSE: "👏",
  FIRE: "🔥",
  PARTY: "🎉",
  EYES: "👀",
  THINKING: "🤔",
  THANKS: "🙏",
  PRAISE: "👍",
  JIAYI: "+1",
  PLUSONE: "+1",
  MUSCLE: "💪",
  ROSE: "🌹",
  COFFEE: "☕",
  BEER: "🍺",
  STAR: "⭐",
  SPARKLES: "✨",
  CHECKMARK: "✅",
};

function asString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asRawText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return value.length > 0 ? value : undefined;
}

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function extractOutputJson(ctx: ToolRenderContext): Record<string, unknown> | undefined {
  const parsed = asRecord(ctx.parsedOutputJson);
  if (parsed) return parsed;
  if (!ctx.outputText) return undefined;
  const direct = tryParseJsonObject(ctx.outputText);
  if (direct) return direct;
  const lines = ctx.outputText.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const candidate = tryParseJsonObject(lines[i]);
    if (candidate) return candidate;
  }
  return undefined;
}

function extractPresentation(
  ctx: ToolRenderContext,
  outputJson: Record<string, unknown> | undefined,
): ToolPresentationV1 | undefined {
  if (ctx.presentation?.contract === TOOL_PRESENTATION_CONTRACT) {
    return ctx.presentation;
  }
  const embedded = asRecord(outputJson?.$cordisx);
  if (embedded?.contract === TOOL_PRESENTATION_CONTRACT) {
    return embedded as unknown as ToolPresentationV1;
  }
  return undefined;
}

function extractCommandLine(ctx: ToolRenderContext): string | undefined {
  const direct = asString(ctx.commandLine);
  if (direct) return direct;
  const args = asRecord(ctx.parsedArgs);
  if (!args) return undefined;
  return asString(args.cmd) ?? asString(args.command) ?? asString(args.commandLine);
}

export function normalizePlatformKind(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const lower = raw.trim().toLowerCase();
  if (!lower) return undefined;
  if (lower === "feishu" || lower.includes("feishu")) return "feishu";
  if (lower === "lark" || lower.includes("lark")) return "lark";
  if (lower === "simulator" || lower.includes("simulator")) return "simulator";
  return lower;
}

function inferKnownPlatformHint(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const lower = raw.trim().toLowerCase();
  if (lower.includes("feishu")) return "feishu";
  if (lower.includes("lark")) return "lark";
  if (lower.includes("simulator")) return "simulator";
  return undefined;
}

function resolvePlatform(
  presentation: ToolPresentationV1 | undefined,
  outputJson: Record<string, unknown> | undefined,
  cli: ParsedChannelCliInvocation | undefined,
  resolveDefaultPlatform?: () => string | undefined,
): { readonly platform: string; readonly adapterId?: string } {
  const input = cli?.input;
  const outputChannel = asRecord(outputJson?.channel);
  const inputTarget = asRecord(input?.target);
  const firstInputItem = Array.isArray(input?.items) ? asRecord(input.items[0]) : undefined;
  const adapterId = asString(presentation?.channel?.adapterId)
    ?? asString(outputChannel?.adapterId)
    ?? asString(outputJson?.adapterId)
    ?? asString(input?.adapterId)
    ?? asString(inputTarget?.adapterId)
    ?? asString(firstInputItem?.adapterId)
    ?? asString(cli?.flags.adapter);
  const explicitPlatform = normalizePlatformKind(presentation?.channel?.platform)
    ?? normalizePlatformKind(adapterId)
    ?? normalizePlatformKind(asString(outputChannel?.platform))
    ?? normalizePlatformKind(asString(outputJson?.platform))
    ?? normalizePlatformKind(asString(input?.platform))
    ?? normalizePlatformKind(asString(cli?.flags.platform))
    ?? inferKnownPlatformHint(asString(cli?.flags.profile));
  if (explicitPlatform) {
    return { platform: explicitPlatform, ...(adapterId ? { adapterId } : {}) };
  }
  const fallbackPlatform = normalizePlatformKind(resolveDefaultPlatform?.());
  return { platform: fallbackPlatform ?? "channel", ...(adapterId ? { adapterId } : {}) };
}

function resolveDeliveryStatus(
  ctx: ToolRenderContext,
  presentation: ToolPresentationV1 | undefined,
  outputJson: Record<string, unknown> | undefined,
): ChannelDeliveryStatus {
  const meta = asRecord(presentation?.meta);
  const rawStatus = asString(presentation?.status)?.toLowerCase()
    ?? asString(meta?.deliveryState)?.toLowerCase()
    ?? asString(outputJson?.deliveryState)?.toLowerCase()
    ?? asString(outputJson?.status)?.toLowerCase();
  const ctxState = asString(ctx.state)?.toLowerCase();
  const failed = rawStatus === "failed"
    || rawStatus === "declined"
    || rawStatus === "error"
    || rawStatus === "rejected"
    || outputJson?.ok === false
    || (ctx.exitCode !== undefined && ctx.exitCode !== 0)
    || ctxState === "failed"
    || ctxState === "error"
    || ctxState === "declined";
  if (failed) return "failed";
  if (rawStatus === "queued") return "queued";
  const inProgress = rawStatus === "sending"
    || rawStatus === "running"
    || rawStatus === "pending"
    || ctxState === "running"
    || ctxState === "pending"
    || ctxState === "in_progress"
    || ctxState === "in-progress"
    || ctxState === "active"
    || (ctx.turnState === "running" && outputJson === undefined && presentation === undefined);
  if (inProgress) return "sending";
  return "delivered";
}

function formatTargetObject(target: string | ToolPresentationTargetObject | undefined): {
  readonly label?: string;
  readonly kind?: string;
  readonly replyMode?: string;
  readonly replyTo?: string;
  readonly count?: number;
} {
  if (typeof target === "string") {
    const label = asString(target);
    return label ? { label } : {};
  }
  const obj = asRecord(target);
  if (!obj) return {};
  const label = asString(obj.label) ?? asString(obj.name) ?? asString(obj.conversationName)
    ?? asString(obj.recipientName) ?? asString(obj.conversationId) ?? asString(obj.id);
  const kind = asString(obj.kind);
  const replyMode = asString(obj.replyMode);
  const replyTo = asString(obj.replyTo);
  const count = asFiniteNumber(obj.count);
  return {
    ...(label ? { label } : {}),
    ...(kind ? { kind } : {}),
    ...(replyMode ? { replyMode } : {}),
    ...(replyTo ? { replyTo } : {}),
    ...(count !== undefined ? { count } : {}),
  };
}

function extractInputText(input: Record<string, unknown> | undefined): string | undefined {
  if (!input) return undefined;
  const direct = asRawText(input.text)
    ?? asRawText(input.body)
    ?? asRawText(input.message)
    ?? asRawText(input.prompt)
    ?? asRawText(input.question);
  if (direct !== undefined) return direct;
  const content = asRecord(input.content);
  if (content) {
    return asRawText(content.text) ?? asRawText(content.markdown) ?? asRawText(content.title);
  }
  return undefined;
}

function extractOptions(
  presentation: ToolPresentationV1 | undefined,
  input: Record<string, unknown> | undefined,
): readonly ToolPresentationOption[] | undefined {
  if (Array.isArray(presentation?.options) && presentation.options.length > 0) {
    const valid = presentation.options
      .map(item => {
        const label = asString(item.label);
        if (!label) return undefined;
        const value = asString(item.value);
        return value ? { label, value } : { label };
      })
      .filter((item): item is ToolPresentationOption => item !== undefined);
    if (valid.length > 0) return valid;
  }
  const rawOptions = Array.isArray(input?.options)
    ? input.options
    : Array.isArray(input?.choices)
    ? input.choices
    : undefined;
  if (!rawOptions || rawOptions.length === 0) return undefined;
  const parsed: ToolPresentationOption[] = [];
  for (const entry of rawOptions) {
    if (typeof entry === "string") {
      const label = asString(entry);
      if (label) parsed.push({ label });
      continue;
    }
    const obj = asRecord(entry);
    if (!obj) continue;
    const label = asString(obj.label) ?? asString(obj.title) ?? asString(obj.text) ?? asString(obj.value);
    if (!label) continue;
    const value = asString(obj.value) ?? asString(obj.id);
    parsed.push(value && value !== label ? { label, value } : { label });
  }
  return parsed.length > 0 ? parsed : undefined;
}

function extractErrorDetails(
  presentation: ToolPresentationV1 | undefined,
  outputJson: Record<string, unknown> | undefined,
  status: ChannelDeliveryStatus,
): { readonly errorCode?: string; readonly errorMessage?: string } {
  if (status !== "failed") return {};
  const meta = asRecord(presentation?.meta);
  const errorObj = asRecord(outputJson?.error);
  const errorCode = asString(meta?.code) ?? asString(outputJson?.code) ?? asString(errorObj?.code);
  const errorMessage = asString(meta?.error)
    ?? asString(outputJson?.error)
    ?? asString(errorObj?.message)
    ?? asString(outputJson?.reason)
    ?? (outputJson?.ok === false ? asString(outputJson.message) : undefined);
  return {
    ...(errorCode ? { errorCode } : {}),
    ...(errorMessage ? { errorMessage } : {}),
  };
}

export function formatReactionEmoji(raw: string | undefined): string | undefined {
  const cleaned = asString(raw);
  if (!cleaned) return undefined;
  return FEISHU_EMOJI_MAP[cleaned.toUpperCase()] ?? cleaned;
}

function buildSharedBase(
  kind: ChannelToolKind,
  ctx: ToolRenderContext,
  presentation: ToolPresentationV1 | undefined,
  outputJson: Record<string, unknown> | undefined,
  cli: ParsedChannelCliInvocation | undefined,
  resolveDefaultPlatform?: () => string | undefined,
): ChannelToolRenderData {
  const { platform, adapterId } = resolvePlatform(presentation, outputJson, cli, resolveDefaultPlatform);
  const status = resolveDeliveryStatus(ctx, presentation, outputJson);
  const meta = asRecord(presentation?.meta);
  const input = cli?.input;
  const presTarget = formatTargetObject(presentation?.target);
  const outTarget = formatTargetObject(
    outputJson?.target as string | ToolPresentationTargetObject | undefined,
  );
  const inTarget = formatTargetObject(
    input?.target as string | ToolPresentationTargetObject | undefined,
  );
  const targetLabel = presTarget.label
    ?? asString(presentation?.channel?.conversationName)
    ?? outTarget.label
    ?? asString(outputJson?.conversationName)
    ?? asString(outputJson?.recipientName)
    ?? inTarget.label
    ?? asString(input?.conversationName)
    ?? asString(input?.recipientName)
    ?? asString(cli?.flags.target)
    ?? asString(cli?.flags.conversation);
  const targetKind = presTarget.kind ?? outTarget.kind ?? inTarget.kind ?? asString(input?.kind);
  const replyMode = presTarget.replyMode
    ?? outTarget.replyMode
    ?? inTarget.replyMode
    ?? asString(input?.replyMode)
    ?? asString(cli?.flags["reply-mode"]);
  const replyTo = presTarget.replyTo
    ?? outTarget.replyTo
    ?? inTarget.replyTo
    ?? asString(input?.replyTo)
    ?? asString(input?.replyToMessageId)
    ?? asString(input?.messageId);
  const body = asRawText(presentation?.body)
    ?? extractInputText(input)
    ?? asRawText(cli?.flags.text)
    ?? asRawText(cli?.flags.message)
    ?? asRawText(cli?.flags.prompt);
  const contentType = asString(meta?.contentType)
    ?? asString(outputJson?.contentType)
    ?? asString(input?.contentType)
    ?? asString(input?.type);
  const operationId = asString(meta?.operationId) ?? asString(outputJson?.operationId);
  const externalMessageId = asString(meta?.externalMessageId) ?? asString(outputJson?.externalMessageId);
  const { errorCode, errorMessage } = extractErrorDetails(presentation, outputJson, status);
  const title = asString(presentation?.title);
  const summary = asString(presentation?.summary);
  const statusLabel = asString(presentation?.statusLabel);

  return {
    kind,
    platform,
    ...(adapterId ? { adapterId } : {}),
    status,
    ...(statusLabel ? { statusLabel } : {}),
    ...(title ? { title } : {}),
    ...(summary ? { summary } : {}),
    ...(targetLabel ? { targetLabel } : {}),
    ...(targetKind ? { targetKind } : {}),
    ...(replyMode ? { replyMode } : {}),
    ...(replyTo ? { replyTo } : {}),
    ...(body !== undefined ? { body } : {}),
    ...(contentType ? { contentType } : {}),
    ...(operationId ? { operationId } : {}),
    ...(externalMessageId ? { externalMessageId } : {}),
    ...(errorCode ? { errorCode } : {}),
    ...(errorMessage ? { errorMessage } : {}),
  };
}

function matchesKind(
  kind: ChannelToolKind,
  ctx: ToolRenderContext,
): {
  readonly presentation: ToolPresentationV1 | undefined;
  readonly outputJson: Record<string, unknown> | undefined;
  readonly cli: ParsedChannelCliInvocation | undefined;
} | null {
  const outputJson = extractOutputJson(ctx);
  const presentation = extractPresentation(ctx, outputJson);
  const cli = extractChannelCliInvocation(extractCommandLine(ctx));
  const expectedType = `channel.${kind}`;
  if (presentation?.type === expectedType) {
    return { presentation, outputJson, cli: cli?.kind === kind ? cli : undefined };
  }
  if (presentation?.type && presentation.type !== expectedType) {
    return null;
  }
  if (cli?.kind === kind) {
    return { presentation, outputJson, cli };
  }
  return null;
}

export function matchChannelSend(
  ctx: ToolRenderContext,
  resolveDefaultPlatform?: () => string | undefined,
): ToolRendererMatch<ChannelToolRenderData> | null {
  const matched = matchesKind("send", ctx);
  if (!matched) return null;
  const data = buildSharedBase(
    "send",
    ctx,
    matched.presentation,
    matched.outputJson,
    matched.cli,
    resolveDefaultPlatform,
  );
  return {
    placement: "promoted-message",
    data,
    ...(data.title ? { title: data.title } : {}),
    ...(data.summary ? { summary: data.summary } : {}),
  };
}

function extractBatchItems(
  presentation: ToolPresentationV1 | undefined,
  outputJson: Record<string, unknown> | undefined,
  input: Record<string, unknown> | undefined,
  fallbackStatus: ChannelDeliveryStatus,
): {
  readonly items: readonly ChannelToolTargetItem[];
  readonly totalCount?: number;
  readonly sentCount?: number;
  readonly failedCount?: number;
} {
  const items: ChannelToolTargetItem[] = [];
  const presTarget = asRecord(presentation?.target);
  const presTargets = Array.isArray(presTarget?.targets) ? presTarget.targets : undefined;
  const outputResults = Array.isArray(outputJson?.results) ? outputJson.results : undefined;
  const inputItems = Array.isArray(input?.items)
    ? input.items
    : Array.isArray(input?.messages)
    ? input.messages
    : Array.isArray(input?.targets)
    ? input.targets
    : undefined;
  const sharedText = extractInputText(input);
  const count = Math.max(presTargets?.length ?? 0, outputResults?.length ?? 0, inputItems?.length ?? 0);

  for (let i = 0; i < count; i += 1) {
    const p = asRecord(presTargets?.[i]);
    const o = asRecord(outputResults?.[i]);
    const inp = asRecord(inputItems?.[i]);
    const inpTarget = asRecord(inp?.target);
    const id = asString(p?.id) ?? asString(o?.targetId) ?? asString(o?.conversationId) ?? asString(inpTarget?.id)
      ?? asString(inp?.conversationId) ?? asString(inp?.id);
    const label = asString(p?.label)
      ?? asString(p?.name)
      ?? asString(o?.label)
      ?? asString(o?.conversationName)
      ?? asString(inpTarget?.label)
      ?? asString(inpTarget?.name)
      ?? asString(inp?.label)
      ?? asString(inp?.name)
      ?? asString(inp?.conversationName)
      ?? (typeof inputItems?.[i] === "string" ? asString(inputItems[i]) : undefined)
      ?? id;
    const kind = asString(p?.kind) ?? asString(inpTarget?.kind) ?? asString(inp?.kind);
    const replyMode = asString(p?.replyMode) ?? asString(inpTarget?.replyMode) ?? asString(inp?.replyMode);
    const text = extractInputText(inp) ?? sharedText;
    const externalMessageId = asString(o?.externalMessageId);
    const itemError = asString(o?.error) ?? (o?.ok === false ? asString(o.code) ?? asString(o.message) : undefined);
    const rawItemStatus = asString(o?.deliveryState)?.toLowerCase() ?? asString(o?.status)?.toLowerCase();
    const status: ChannelDeliveryStatus | undefined = itemError || o?.ok === false || rawItemStatus === "failed"
      ? "failed"
      : rawItemStatus === "queued"
      ? "queued"
      : rawItemStatus === "sent" || rawItemStatus === "delivered" || o?.ok === true || externalMessageId
      ? "delivered"
      : fallbackStatus === "sending"
      ? "sending"
      : undefined;
    items.push({
      ...(id ? { id } : {}),
      ...(label ? { label } : {}),
      ...(kind ? { kind } : {}),
      ...(replyMode ? { replyMode } : {}),
      ...(text !== undefined ? { text } : {}),
      ...(status ? { status } : {}),
      ...(itemError ? { error: itemError } : {}),
      ...(externalMessageId ? { externalMessageId } : {}),
    });
  }

  const meta = asRecord(presentation?.meta);
  const totalCount = asFiniteNumber(presTarget?.count)
    ?? asFiniteNumber(meta?.totalCount)
    ?? (items.length > 0 ? items.length : undefined);
  const sentCount = asFiniteNumber(meta?.sentCount)
    ?? asFiniteNumber(outputJson?.sentCount)
    ?? (items.some(item => item.status === "delivered")
      ? items.filter(item => item.status === "delivered").length
      : undefined);
  const failedCount = asFiniteNumber(meta?.failedCount)
    ?? asFiniteNumber(outputJson?.failedCount)
    ?? (items.some(item => item.status === "failed")
      ? items.filter(item => item.status === "failed").length
      : undefined);

  return {
    items,
    ...(totalCount !== undefined ? { totalCount } : {}),
    ...(sentCount !== undefined ? { sentCount } : {}),
    ...(failedCount !== undefined ? { failedCount } : {}),
  };
}

export function matchChannelSendMany(
  ctx: ToolRenderContext,
  resolveDefaultPlatform?: () => string | undefined,
): ToolRendererMatch<ChannelToolRenderData> | null {
  const matched = matchesKind("send-many", ctx);
  if (!matched) return null;
  const base = buildSharedBase(
    "send-many",
    ctx,
    matched.presentation,
    matched.outputJson,
    matched.cli,
    resolveDefaultPlatform,
  );
  const batch = extractBatchItems(matched.presentation, matched.outputJson, matched.cli?.input, base.status);
  const data: ChannelToolRenderData = {
    ...base,
    ...(batch.items.length > 0 ? { items: batch.items } : {}),
    ...(batch.totalCount !== undefined ? { totalCount: batch.totalCount } : {}),
    ...(batch.sentCount !== undefined ? { sentCount: batch.sentCount } : {}),
    ...(batch.failedCount !== undefined ? { failedCount: batch.failedCount } : {}),
  };
  return {
    placement: "promoted-message",
    data,
    ...(data.title ? { title: data.title } : {}),
    ...(data.summary ? { summary: data.summary } : {}),
  };
}

export function matchChannelAsk(
  ctx: ToolRenderContext,
  resolveDefaultPlatform?: () => string | undefined,
): ToolRendererMatch<ChannelToolRenderData> | null {
  const matched = matchesKind("ask", ctx);
  if (!matched) return null;
  const base = buildSharedBase(
    "ask",
    ctx,
    matched.presentation,
    matched.outputJson,
    matched.cli,
    resolveDefaultPlatform,
  );
  const options = extractOptions(matched.presentation, matched.cli?.input);
  const data: ChannelToolRenderData = {
    ...base,
    ...(options ? { options } : {}),
  };
  return {
    placement: "promoted-message",
    data,
    ...(data.title ? { title: data.title } : {}),
    ...(data.summary ? { summary: data.summary } : {}),
  };
}

export function matchChannelReaction(
  ctx: ToolRenderContext,
  resolveDefaultPlatform?: () => string | undefined,
): ToolRendererMatch<ChannelToolRenderData> | null {
  const matched = matchesKind("reaction", ctx);
  if (!matched) return null;
  const base = buildSharedBase(
    "reaction",
    ctx,
    matched.presentation,
    matched.outputJson,
    matched.cli,
    resolveDefaultPlatform,
  );
  const meta = asRecord(matched.presentation?.meta);
  const input = matched.cli?.input;
  const rawAction = asString(meta?.action)?.toLowerCase()
    ?? asString(matched.outputJson?.action)?.toLowerCase()
    ?? asString(input?.action)?.toLowerCase()
    ?? asString(matched.cli?.flags.action)?.toLowerCase();
  const reactionAction: "add" | "remove" = rawAction === "remove" || rawAction === "delete" ? "remove" : "add";
  const emoji = asString(meta?.emojiType)
    ?? asString(meta?.emoji)
    ?? asString(matched.outputJson?.emojiType)
    ?? asString(matched.outputJson?.emoji)
    ?? asString(input?.emojiType)
    ?? asString(input?.emoji)
    ?? asString(input?.reaction)
    ?? asString(matched.cli?.flags.emoji)
    ?? asString(matched.cli?.flags["emoji-type"]);
  const emojiDisplay = formatReactionEmoji(emoji);
  const data: ChannelToolRenderData = {
    ...base,
    reactionAction,
    ...(emoji ? { emoji } : {}),
    ...(emojiDisplay ? { emojiDisplay } : {}),
  };
  return {
    placement: "step-summary",
    data,
    ...(data.title ? { title: data.title } : {}),
    ...(data.summary ? { summary: data.summary } : {}),
  };
}
