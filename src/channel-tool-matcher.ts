import {
  asRecord,
  type ChannelToolKind,
  extractChannelCliInvocation,
  flattenChannelContent,
  type ParsedChannelCliInvocation,
  tryParseJsonObject,
} from "./channel-cli-invocation.js";
import {
  type SessionChannelConversationHint,
  TOOL_PRESENTATION_CONTRACT,
  type ToolPresentationOption,
  type ToolPresentationTargetObject,
  type ToolPresentationV1,
  type ToolRenderContext,
  type ToolRendererMatch,
} from "./conversations-tool-renderers.js";

export { type ChannelToolKind, extractChannelCliInvocation, flattenChannelContent } from "./channel-cli-invocation.js";
export type ChannelDeliveryStatus = "sending" | "queued" | "delivered" | "partial" | "failed";

export interface ChannelToolTargetItem {
  readonly id?: string;
  readonly label?: string;
  readonly kind?: string;
  readonly replyMode?: string;
  readonly platform?: string;
  readonly adapterId?: string;
  readonly accountLabel?: string;
  readonly title?: string;
  readonly text?: string;
  readonly status?: ChannelDeliveryStatus;
  readonly code?: string;
  readonly error?: string;
  readonly externalMessageId?: string;
}

export interface ChannelToolRenderData {
  readonly kind: ChannelToolKind;
  readonly platform: string;
  readonly adapterId?: string;
  readonly accountId?: string;
  readonly accountLabel?: string;
  readonly status: ChannelDeliveryStatus;
  readonly statusLabel?: string;
  readonly sentAt?: string;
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
  readonly isHomogeneous?: boolean;
  readonly totalCount?: number;
  readonly sentCount?: number;
  readonly queuedCount?: number;
  readonly pendingCount?: number;
  readonly failedCount?: number;
  readonly reactionAction?: "add" | "remove";
  readonly emoji?: string;
  readonly emojiDisplay?: string;
  readonly operationId?: string;
  readonly externalMessageId?: string;
  readonly errorCode?: string;
  readonly errorMessage?: string;
}

const OPAQUE_CHANNEL_ID_RE = /^(?:oc|ou|om|on|cli)_[a-z0-9]{8,}$/i;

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

function normalizeIsoTimestamp(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    const ms = value < 1e12 ? value * 1000 : value;
    const d = new Date(ms);
    return Number.isFinite(d.getTime()) ? d.toISOString() : undefined;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : undefined;
  }
  return undefined;
}

function scoreOutputJson(obj: Record<string, unknown>): number {
  if ("$cordisx" in obj) return 100;
  if ("receipt" in obj || "deliveryState" in obj || "results" in obj || "externalMessageId" in obj) return 80;
  if ("acknowledgment" in obj && !("deliveryState" in obj)) return 10;
  return 40;
}

function extractOutputJson(ctx: ToolRenderContext): Record<string, unknown> | undefined {
  const parsed = asRecord(ctx.parsedOutputJson);
  if (parsed && scoreOutputJson(parsed) >= 40) return parsed;
  if (ctx.outputText) {
    const direct = tryParseJsonObject(ctx.outputText);
    if (direct) return direct;
    const lines = ctx.outputText.split(/\r?\n/);
    let best: Record<string, unknown> | undefined = parsed;
    let bestScore = parsed ? scoreOutputJson(parsed) : -1;
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const candidate = tryParseJsonObject(lines[i]);
      if (!candidate) continue;
      const score = scoreOutputJson(candidate);
      if (score > bestScore) {
        best = candidate;
        bestScore = score;
        if (score >= 100) return best;
      }
    }
    return best;
  }
  return parsed;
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
  if (lower === "feishu" || lower.includes("feishu") || lower === "飞书") return "feishu";
  if (lower === "lark" || lower.includes("lark")) return "lark";
  if (lower === "simulator" || lower.includes("simulator")) return "simulator";
  return lower;
}

function inferKnownPlatformHint(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const lower = raw.trim().toLowerCase();
  if (lower.includes("feishu") || lower === "飞书") return "feishu";
  if (lower.includes("lark")) return "lark";
  if (lower.includes("simulator")) return "simulator";
  return undefined;
}

function resolveHintTargetLabel(hint: SessionChannelConversationHint | undefined): string | undefined {
  if (!hint) return undefined;
  if (hint.conversationName && !OPAQUE_CHANNEL_ID_RE.test(hint.conversationName)) return hint.conversationName;
  if (hint.conversationKind === "direct" && hint.senderName && !OPAQUE_CHANNEL_ID_RE.test(hint.senderName)) {
    return hint.senderName;
  }
  return undefined;
}

function resolvePlatformAndAccount(
  ctx: ToolRenderContext,
  presentation: ToolPresentationV1 | undefined,
  outputJson: Record<string, unknown> | undefined,
  cli: ParsedChannelCliInvocation | undefined,
  resolveDefaultPlatform?: () => string | undefined,
): {
  readonly platform: string;
  readonly adapterId?: string;
  readonly accountId?: string;
  readonly accountLabel?: string;
} {
  const input = cli?.input;
  const receipt = asRecord(outputJson?.receipt);
  const receiptTarget = asRecord(receipt?.target);
  const outputChannel = asRecord(outputJson?.channel) ?? asRecord(outputJson?.source);
  const inputAccount = asRecord(input?.account);
  const inputTarget = asRecord(input?.target);
  const firstInputItem = Array.isArray(input?.items) ? asRecord(input.items[0]) : undefined;
  const firstInputAccount = asRecord(firstInputItem?.account);

  const adapterId = asString(presentation?.channel?.adapterId)
    ?? asString(outputChannel?.adapterId)
    ?? asString(receiptTarget?.adapterId)
    ?? asString(outputJson?.adapterId)
    ?? asString(inputAccount?.adapterId)
    ?? asString(input?.adapterId)
    ?? asString(inputTarget?.adapterId)
    ?? asString(firstInputAccount?.adapterId)
    ?? asString(firstInputItem?.adapterId)
    ?? asString(cli?.flags.adapter);
  const accountId = asString(presentation?.channel?.accountId)
    ?? asString(outputChannel?.accountId)
    ?? asString(receiptTarget?.accountId)
    ?? asString(outputJson?.accountId)
    ?? asString(inputAccount?.accountId)
    ?? asString(firstInputAccount?.accountId);

  const sessionHint = (accountId ? ctx.sessionChannel?.byAccountId.get(accountId) : undefined)
    ?? ctx.sessionChannel?.defaultChannel;
  const accountLabel = asString(presentation?.channel?.accountLabel)
    ?? asString(outputChannel?.accountLabel)
    ?? asString(inputAccount?.accountLabel)
    ?? asString(inputAccount?.label)
    ?? asString(inputAccount?.name)
    ?? (sessionHint && (!accountId || !sessionHint.accountId || sessionHint.accountId === accountId)
      ? sessionHint.accountLabel
      : undefined);

  const targetIdHint = asString(receiptTarget?.conversationId)
    ?? asString(inputTarget?.conversationId)
    ?? asString(inputTarget?.id)
    ?? asString(receipt?.externalMessageId)
    ?? asString(outputJson?.externalMessageId);
  const idImpliesFeishu = targetIdHint && /^(?:oc|om|ou)_/.test(targetIdHint) ? "feishu" : undefined;

  const explicitPlatform = normalizePlatformKind(presentation?.channel?.platform)
    ?? normalizePlatformKind(adapterId)
    ?? normalizePlatformKind(asString(outputChannel?.platform))
    ?? normalizePlatformKind(asString(outputJson?.platform))
    ?? normalizePlatformKind(asString(inputAccount?.platform))
    ?? normalizePlatformKind(asString(input?.platform))
    ?? normalizePlatformKind(asString(cli?.flags.platform))
    ?? inferKnownPlatformHint(asString(cli?.flags.profile))
    ?? idImpliesFeishu
    ?? normalizePlatformKind(sessionHint?.platform ?? sessionHint?.adapterId);

  const resolvedAdapterId = adapterId ?? sessionHint?.adapterId ?? idImpliesFeishu;
  if (explicitPlatform) {
    return {
      platform: explicitPlatform,
      ...(resolvedAdapterId ? { adapterId: resolvedAdapterId } : {}),
      ...(accountId ? { accountId } : {}),
      ...(accountLabel ? { accountLabel } : {}),
    };
  }
  const fallbackPlatform = normalizePlatformKind(resolveDefaultPlatform?.());
  return {
    platform: fallbackPlatform ?? "channel",
    ...(resolvedAdapterId ? { adapterId: resolvedAdapterId } : {}),
    ...(accountId ? { accountId } : {}),
    ...(accountLabel ? { accountLabel } : {}),
  };
}

function resolveSentAtIso(
  ctx: ToolRenderContext,
  presentation: ToolPresentationV1 | undefined,
  outputJson: Record<string, unknown> | undefined,
): string | undefined {
  const meta = asRecord(presentation?.meta);
  const receipt = asRecord(outputJson?.receipt);
  const itemRec = asRecord(ctx.item);
  return normalizeIsoTimestamp(presentation?.sentAt)
    ?? normalizeIsoTimestamp(meta?.sentAt)
    ?? normalizeIsoTimestamp(meta?.updatedAt)
    ?? normalizeIsoTimestamp(receipt?.updatedAt)
    ?? normalizeIsoTimestamp(receipt?.sentAt)
    ?? normalizeIsoTimestamp(receipt?.createdAt)
    ?? normalizeIsoTimestamp(outputJson?.updatedAt)
    ?? normalizeIsoTimestamp(outputJson?.sentAt)
    ?? normalizeIsoTimestamp(outputJson?.createdAt)
    ?? normalizeIsoTimestamp(outputJson?.timestamp)
    ?? normalizeIsoTimestamp(ctx.itemTimestamp)
    ?? normalizeIsoTimestamp(itemRec?.completedAt)
    ?? normalizeIsoTimestamp(itemRec?.startedAt)
    ?? normalizeIsoTimestamp(itemRec?.timestamp)
    ?? normalizeIsoTimestamp(itemRec?.createdAt);
}

function resolveDeliveryStatus(
  ctx: ToolRenderContext,
  presentation: ToolPresentationV1 | undefined,
  outputJson: Record<string, unknown> | undefined,
): ChannelDeliveryStatus {
  const meta = asRecord(presentation?.meta);
  const receipt = asRecord(outputJson?.receipt);
  const rawStatus = asString(presentation?.status)?.toLowerCase()
    ?? asString(meta?.deliveryState)?.toLowerCase()
    ?? asString(outputJson?.deliveryState)?.toLowerCase()
    ?? asString(receipt?.state)?.toLowerCase()
    ?? asString(outputJson?.status)?.toLowerCase();
  const ctxState = asString(ctx.state)?.toLowerCase();
  if (rawStatus === "partial") return "partial";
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
  readonly id?: string;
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
  const id = asString(obj.conversationId) ?? asString(obj.id);
  const rawLabel = asString(obj.label) ?? asString(obj.name) ?? asString(obj.conversationName)
    ?? asString(obj.recipientName);
  const label = rawLabel ?? id;
  const kind = asString(obj.kind);
  const replyMode = asString(obj.replyMode) ?? asString(obj.semantics);
  const replyTo = asString(obj.replyTo);
  const count = asFiniteNumber(obj.count);
  return {
    ...(id ? { id } : {}),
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
  return flattenChannelContent(input.content);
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
  const { platform, adapterId, accountId, accountLabel } = resolvePlatformAndAccount(
    ctx,
    presentation,
    outputJson,
    cli,
    resolveDefaultPlatform,
  );
  const status = resolveDeliveryStatus(ctx, presentation, outputJson);
  const sentAt = resolveSentAtIso(ctx, presentation, outputJson);
  const meta = asRecord(presentation?.meta);
  const receipt = asRecord(outputJson?.receipt);
  const receiptTarget = formatTargetObject(receipt?.target as ToolPresentationTargetObject | undefined);
  const input = cli?.input;
  const presTarget = formatTargetObject(presentation?.target);
  const outTarget = formatTargetObject(outputJson?.target as string | ToolPresentationTargetObject | undefined);
  const inTarget = formatTargetObject(input?.target as string | ToolPresentationTargetObject | undefined);

  const targetConvId = presTarget.id
    ?? asString(presentation?.channel?.conversationId)
    ?? outTarget.id
    ?? receiptTarget.id
    ?? inTarget.id
    ?? asString(input?.conversationId)
    ?? asString(outputJson?.conversationId);
  const convHint = targetConvId ? ctx.sessionChannel?.byConversationId.get(targetConvId) : undefined;
  const sessionFallbackLabel = resolveHintTargetLabel(convHint)
    ?? (!targetConvId ? resolveHintTargetLabel(ctx.sessionChannel?.defaultChannel) : undefined);

  const rawTargetLabel = presTarget.label
    ?? asString(presentation?.channel?.conversationName)
    ?? outTarget.label
    ?? asString(outputJson?.conversationName)
    ?? asString(outputJson?.recipientName)
    ?? inTarget.label
    ?? asString(input?.conversationName)
    ?? asString(input?.recipientName)
    ?? receiptTarget.label
    ?? asString(cli?.flags.target)
    ?? asString(cli?.flags.conversation);
  const targetLabel = (rawTargetLabel && !OPAQUE_CHANNEL_ID_RE.test(rawTargetLabel))
    ? rawTargetLabel
    : (sessionFallbackLabel ?? rawTargetLabel);
  const targetKind = presTarget.kind
    ?? outTarget.kind
    ?? receiptTarget.kind
    ?? inTarget.kind
    ?? asString(input?.kind)
    ?? convHint?.conversationKind
    ?? (!targetConvId ? ctx.sessionChannel?.defaultChannel?.conversationKind : undefined);
  const replyMode = presTarget.replyMode
    ?? outTarget.replyMode
    ?? receiptTarget.replyMode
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
  const contentObj = asRecord(input?.content);
  const contentType = asString(meta?.contentType)
    ?? asString(outputJson?.contentType)
    ?? asString(receipt?.effectiveType)
    ?? asString(contentObj?.type)
    ?? asString(input?.contentType)
    ?? asString(input?.type);
  const operationId = asString(meta?.operationId) ?? asString(outputJson?.operationId);
  const externalMessageId = asString(meta?.externalMessageId)
    ?? asString(receipt?.externalMessageId)
    ?? asString(outputJson?.externalMessageId);
  const { errorCode, errorMessage } = extractErrorDetails(presentation, outputJson, status);
  const title = asString(presentation?.title);
  const summary = asString(presentation?.summary);
  const statusLabel = asString(presentation?.statusLabel);

  return {
    kind,
    platform,
    ...(adapterId ? { adapterId } : {}),
    ...(accountId ? { accountId } : {}),
    ...(accountLabel ? { accountLabel } : {}),
    status,
    ...(statusLabel ? { statusLabel } : {}),
    ...(sentAt ? { sentAt } : {}),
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
  const cli = extractChannelCliInvocation(extractCommandLine(ctx), ctx.stdinText);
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

function mapItemDeliveryStatus(
  rawState: string | undefined,
  ok: unknown,
  hasError: boolean,
  hasExternalId: boolean,
  fallbackStatus: ChannelDeliveryStatus,
): ChannelDeliveryStatus | undefined {
  if (hasError || ok === false || rawState === "failed" || rawState === "rejected" || rawState === "declined") {
    return "failed";
  }
  if (rawState === "queued") return "queued";
  if (rawState === "sending" || rawState === "running" || rawState === "pending") return "sending";
  if (rawState === "sent" || rawState === "delivered" || rawState === "completed" || ok === true || hasExternalId) {
    return "delivered";
  }
  return fallbackStatus === "sending" ? "sending" : undefined;
}

function extractBatchItems(
  ctx: ToolRenderContext,
  presentation: ToolPresentationV1 | undefined,
  outputJson: Record<string, unknown> | undefined,
  input: Record<string, unknown> | undefined,
  fallbackStatus: ChannelDeliveryStatus,
  defaultPlatform: string,
): {
  readonly items: readonly ChannelToolTargetItem[];
  readonly isHomogeneous: boolean;
  readonly sharedBody?: string;
  readonly aggregateStatus: ChannelDeliveryStatus;
  readonly totalCount?: number;
  readonly sentCount?: number;
  readonly queuedCount?: number;
  readonly pendingCount?: number;
  readonly failedCount?: number;
} {
  const items: ChannelToolTargetItem[] = [];
  const presItems = Array.isArray(presentation?.items) ? presentation.items : undefined;
  const presTarget = asRecord(presentation?.target);
  const presTargets = Array.isArray(presTarget?.targets) ? presTarget.targets : undefined;
  const outputResults = Array.isArray(outputJson?.results)
    ? outputJson.results
    : Array.isArray(outputJson?.receipts)
    ? outputJson.receipts
    : undefined;
  const inputItems = Array.isArray(input?.items)
    ? input.items
    : Array.isArray(input?.messages)
    ? input.messages
    : Array.isArray(input?.targets)
    ? input.targets
    : undefined;
  const sharedText = asRawText(presentation?.body) ?? extractInputText(input);
  const count = Math.max(
    presItems?.length ?? 0,
    presTargets?.length ?? 0,
    outputResults?.length ?? 0,
    inputItems?.length ?? 0,
  );

  for (let i = 0; i < count; i += 1) {
    const pi = presItems?.[i];
    const p = asRecord(pi?.target) ?? asRecord(presTargets?.[i]);
    const o = asRecord(outputResults?.[i]);
    const oReceipt = asRecord(o?.receipt);
    const oTarget = asRecord(o?.target) ?? asRecord(oReceipt?.target);
    const inp = asRecord(inputItems?.[i]);
    const inpTarget = asRecord(inp?.target);
    const inpAccount = asRecord(inp?.account);

    const id = asString(p?.conversationId) ?? asString(p?.id)
      ?? asString(oTarget?.conversationId) ?? asString(oTarget?.id) ?? asString(o?.targetId)
      ?? asString(o?.conversationId)
      ?? asString(inpTarget?.conversationId) ?? asString(inpTarget?.id) ?? asString(inp?.conversationId)
      ?? asString(inp?.id);
    const convHint = id ? ctx.sessionChannel?.byConversationId.get(id) : undefined;
    const rawLabel = asString(p?.label)
      ?? asString(p?.name)
      ?? asString(oTarget?.label)
      ?? asString(o?.label)
      ?? asString(o?.conversationName)
      ?? asString(inpTarget?.label)
      ?? asString(inpTarget?.name)
      ?? asString(inp?.label)
      ?? asString(inp?.name)
      ?? asString(inp?.conversationName)
      ?? (typeof inputItems?.[i] === "string" ? asString(inputItems[i]) : undefined);
    const label = (rawLabel && !OPAQUE_CHANNEL_ID_RE.test(rawLabel))
      ? rawLabel
      : (resolveHintTargetLabel(convHint) ?? rawLabel ?? id);
    const kind = asString(p?.kind) ?? asString(oTarget?.kind) ?? asString(inpTarget?.kind) ?? asString(inp?.kind)
      ?? convHint?.conversationKind;
    const replyMode = asString(p?.replyMode) ?? asString(oTarget?.semantics) ?? asString(inpTarget?.replyMode)
      ?? asString(inp?.replyMode);
    const itemAdapter = asString(pi?.channel?.adapterId) ?? asString(oTarget?.adapterId)
      ?? asString(inpAccount?.adapterId) ?? asString(inpTarget?.adapterId);
    const itemPlatform = normalizePlatformKind(pi?.channel?.platform)
      ?? normalizePlatformKind(itemAdapter)
      ?? defaultPlatform;
    const itemAccountLabel = asString(pi?.channel?.accountLabel) ?? asString(inpAccount?.accountLabel)
      ?? asString(inpAccount?.label);
    const itemTitle = asString(pi?.title);
    const itemText = asRawText(pi?.body) ?? extractInputText(inp);
    const externalMessageId = asString(pi?.externalMessageId) ?? asString(o?.externalMessageId)
      ?? asString(oReceipt?.externalMessageId);
    const code = asString(pi?.code) ?? asString(o?.code);
    const itemError = asString(pi?.error) ?? asString(o?.error)
      ?? (o?.ok === false ? asString(o.message) ?? code : undefined);
    const rawItemStatus = asString(pi?.status)?.toLowerCase()
      ?? asString(o?.deliveryState)?.toLowerCase()
      ?? asString(oReceipt?.state)?.toLowerCase()
      ?? asString(o?.status)?.toLowerCase();
    const status = mapItemDeliveryStatus(
      rawItemStatus,
      o?.ok,
      Boolean(itemError),
      Boolean(externalMessageId),
      fallbackStatus,
    );

    items.push({
      ...(id ? { id } : {}),
      ...(label ? { label } : {}),
      ...(kind ? { kind } : {}),
      ...(replyMode ? { replyMode } : {}),
      ...(itemPlatform ? { platform: itemPlatform } : {}),
      ...(itemAdapter ? { adapterId: itemAdapter } : {}),
      ...(itemAccountLabel ? { accountLabel: itemAccountLabel } : {}),
      ...(itemTitle ? { title: itemTitle } : {}),
      ...(itemText !== undefined ? { text: itemText } : {}),
      ...(status ? { status } : {}),
      ...(code ? { code } : {}),
      ...(itemError ? { error: itemError } : {}),
      ...(externalMessageId ? { externalMessageId } : {}),
    });
  }

  const presBatch = presentation?.batch;
  const meta = asRecord(presentation?.meta);
  const totalCount = asFiniteNumber(presBatch?.totalCount)
    ?? asFiniteNumber(presTarget?.count)
    ?? asFiniteNumber(meta?.totalCount)
    ?? (items.length > 0 ? items.length : undefined);
  const sentCount = asFiniteNumber(presBatch?.sentCount)
    ?? asFiniteNumber(meta?.sentCount)
    ?? asFiniteNumber(outputJson?.sentCount)
    ?? (items.some(item => item.status === "delivered")
      ? items.filter(item => item.status === "delivered").length
      : undefined);
  const queuedCount = asFiniteNumber(presBatch?.queuedCount)
    ?? (items.some(item => item.status === "queued")
      ? items.filter(item => item.status === "queued").length
      : undefined);
  const pendingCount = asFiniteNumber(presBatch?.pendingCount);
  const failedCount = asFiniteNumber(presBatch?.failedCount)
    ?? asFiniteNumber(meta?.failedCount)
    ?? asFiniteNumber(outputJson?.failedCount)
    ?? (items.some(item => item.status === "failed")
      ? items.filter(item => item.status === "failed").length
      : undefined);

  const distinctBodies = new Set<string>();
  let hasTitleVariation = false;
  for (const item of items) {
    if (item.title) hasTitleVariation = true;
    const trimmed = item.text?.trim();
    if (trimmed) distinctBodies.add(trimmed);
  }
  const trimmedShared = sharedText?.trim();
  const isHomogeneous = !hasTitleVariation
    && (distinctBodies.size === 0
      || (distinctBodies.size === 1 && (!trimmedShared || distinctBodies.has(trimmedShared))));
  const resolvedSharedBody = isHomogeneous
    ? (sharedText ?? items.find(entry => entry.text)?.text)
    : undefined;

  const total = totalCount ?? items.length;
  const sent = sentCount ?? 0;
  const failed = failedCount ?? 0;
  const aggregateStatus: ChannelDeliveryStatus = fallbackStatus === "sending"
    ? "sending"
    : sent > 0 && failed > 0
    ? "partial"
    : fallbackStatus === "partial"
    ? "partial"
    : total > 0 && failed >= total
    ? "failed"
    : total > 0 && sent >= total
    ? "delivered"
    : fallbackStatus;

  return {
    items,
    isHomogeneous,
    ...(resolvedSharedBody !== undefined ? { sharedBody: resolvedSharedBody } : {}),
    aggregateStatus,
    ...(totalCount !== undefined ? { totalCount } : {}),
    ...(sentCount !== undefined ? { sentCount } : {}),
    ...(queuedCount !== undefined ? { queuedCount } : {}),
    ...(pendingCount !== undefined ? { pendingCount } : {}),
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
  const batch = extractBatchItems(
    ctx,
    matched.presentation,
    matched.outputJson,
    matched.cli?.input,
    base.status,
    base.platform,
  );
  const data: ChannelToolRenderData = {
    ...base,
    status: batch.aggregateStatus,
    ...(batch.sharedBody !== undefined ? { body: batch.sharedBody } : {}),
    isHomogeneous: batch.isHomogeneous,
    ...(batch.items.length > 0 ? { items: batch.items } : {}),
    ...(batch.totalCount !== undefined ? { totalCount: batch.totalCount } : {}),
    ...(batch.sentCount !== undefined ? { sentCount: batch.sentCount } : {}),
    ...(batch.queuedCount !== undefined ? { queuedCount: batch.queuedCount } : {}),
    ...(batch.pendingCount !== undefined ? { pendingCount: batch.pendingCount } : {}),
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
