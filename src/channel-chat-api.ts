import type { ChannelManagerAccountV3 } from "@cordisx/protocol/channel-manager/v2";
import type {
  ChannelManagerConversationActivityV1,
  ChannelManagerConversationV1,
} from "@cordisx/protocol/channel-manager/v10";
import type { ChannelManagerBindingDisplayV1 } from "@cordisx/protocol/channel-manager/v9";
import type { RasterImageSnapshotV1 } from "@cordisx/protocol/raster-image/v1";
import {
  type ChannelChatCapabilities,
  type ChannelMessageAttachmentInput,
  type ChannelMessageReaction,
  type ChannelSentAttachmentSummary,
  normalizeChatCapabilities,
  normalizeMessageReactions,
} from "./channel-chat-features.js";
import { copy, type CopyKey } from "./locales.js";
import { type MeshChannelAccount, type MeshChannelNode, normalizeRasterImageSnapshot } from "./mesh-channels.js";
import { searchText } from "./presentation.js";

export type ChannelChatConversationKind = "group" | "direct" | "broadcast";

export interface MeshChannelConversationItem {
  readonly conversationId: string;
  readonly externalConversationId: string;
  readonly kind: ChannelChatConversationKind;
  readonly title: string;
  readonly avatarUrl?: string;
  readonly avatar?: RasterImageSnapshotV1;
  readonly bindingCount: number;
  readonly receivedCount: number;
  readonly sentCount: number;
  readonly lastActivityAt?: string;
  readonly lastMessagePreview?: string;
  /** Present only when loaded from local ChannelManagerV10 fallback. */
  readonly localConversationToken?: string;
}

export interface MeshChannelMessageSourceSession {
  readonly sessionId: string;
  readonly providerId?: string;
  readonly nodeId?: string;
  readonly title?: string;
  readonly turnId?: string;
  readonly messageId?: string;
  readonly bindingToken?: string;
  readonly origin?: "cli" | "binding" | "manual";
}

export type MeshChannelMessageSenderRole = "user" | "bot" | "system";

export interface MeshChannelMessageItem {
  readonly messageId: string;
  readonly direction: "inbound" | "outbound";
  readonly isBot: boolean;
  readonly senderName?: string;
  readonly senderId?: string;
  readonly senderAvatar?: string;
  readonly senderRole?: MeshChannelMessageSenderRole;
  readonly text: string;
  readonly occurredAt: string;
  readonly state?: string;
  readonly replyToMessageId?: string;
  readonly sessionName?: string;
  readonly code?: string;
  readonly sourceSession?: MeshChannelMessageSourceSession;
  readonly reactions?: readonly ChannelMessageReaction[];
  /** Client-only optimistic delivery state for bot-sent messages. */
  readonly optimistic?: boolean;
  readonly localError?: string;
}

export interface MeshChannelBindingItem {
  readonly bindingToken: string;
  readonly sessionId?: string;
  readonly providerId?: string;
  readonly nodeId?: string;
  readonly title?: string;
  readonly state?: "active" | "archived" | "unavailable";
  readonly updatedAt?: string;
}

export interface ChannelChatConversationsPage {
  readonly items: readonly MeshChannelConversationItem[];
  readonly nextCursor?: string;
  readonly unsupported?: boolean;
}

export interface ChannelChatMessagesPage {
  readonly items: readonly MeshChannelMessageItem[];
  readonly nextCursor?: string;
  readonly source?: "remote-history" | "activity" | "merged";
  readonly capabilities?: ChannelChatCapabilities;
  readonly unsupported?: boolean;
}

export interface ChannelChatBindingsPage {
  readonly items: readonly MeshChannelBindingItem[];
  readonly unsupported?: boolean;
}

export interface ChannelChatSendResult {
  readonly ok: boolean;
  readonly messageId?: string;
  readonly deliveryId?: string;
  readonly state?: string;
  readonly occurredAt?: string;
  readonly text?: string;
  readonly replyToMessageId?: string;
  readonly sentAttachments?: readonly ChannelSentAttachmentSummary[];
  readonly code?: string;
  readonly error?: string;
  readonly status?: number;
  readonly unsupported?: boolean;
}

export interface ChannelConversationDeepLinkInput {
  readonly sessionId?: string | undefined;
  readonly providerId?: string | undefined;
  readonly nodeId?: string | undefined;
  readonly selfNodeId?: string | undefined;
  readonly isRemoteNode?: boolean | undefined;
  readonly turnId?: string | undefined;
  readonly messageId?: string | undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

function asRawString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

function normalizeKind(value: unknown): ChannelChatConversationKind {
  if (value === "direct" || value === "broadcast" || value === "group") return value;
  return "group";
}

function normalizeSourceOrigin(value: unknown): "cli" | "binding" | "manual" | undefined {
  return value === "cli" || value === "binding" || value === "manual" ? value : undefined;
}

function normalizeSafeAvatarUrl(value: unknown): string | undefined {
  const url = asString(value);
  if (!url) return undefined;
  if (
    url.startsWith("https://")
    || url.startsWith("http://")
    || url.startsWith("/")
    || /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/iu.test(url)
  ) {
    return url;
  }
  return undefined;
}

function normalizeSenderRole(value: unknown): MeshChannelMessageSenderRole | undefined {
  return value === "user" || value === "bot" || value === "system" ? value : undefined;
}

export function normalizeConversationItem(raw: unknown): MeshChannelConversationItem | undefined {
  const record = asRecord(raw);
  const conversationId = asString(record?.conversationId);
  if (!conversationId) return undefined;
  const externalConversationId = asString(record?.externalConversationId) ?? conversationId;
  const kind = normalizeKind(record?.kind);
  const title = asString(record?.title) ?? asString(record?.name) ?? externalConversationId;
  const avatarUrl = normalizeSafeAvatarUrl(record?.avatarUrl);
  const avatar = normalizeRasterImageSnapshot(record?.avatar);
  const lastActivityAt = asString(record?.lastActivityAt);
  const lastMessagePreview = asString(record?.lastMessagePreview);
  return {
    conversationId,
    externalConversationId,
    kind,
    title,
    bindingCount: asNumber(record?.bindingCount),
    receivedCount: asNumber(record?.receivedCount),
    sentCount: asNumber(record?.sentCount),
    ...(avatarUrl === undefined ? {} : { avatarUrl }),
    ...(avatar === undefined ? {} : { avatar }),
    ...(lastActivityAt === undefined ? {} : { lastActivityAt }),
    ...(lastMessagePreview === undefined ? {} : { lastMessagePreview }),
  };
}

export function normalizeSourceSession(raw: unknown): MeshChannelMessageSourceSession | undefined {
  const record = asRecord(raw);
  const sessionId = asString(record?.sessionId);
  if (!sessionId) return undefined;
  const providerId = asString(record?.providerId);
  const nodeId = asString(record?.nodeId);
  const title = asString(record?.title);
  const turnId = asString(record?.turnId);
  const messageId = asString(record?.messageId);
  const bindingToken = asString(record?.bindingToken);
  const origin = normalizeSourceOrigin(record?.origin);
  return {
    sessionId,
    ...(providerId === undefined ? {} : { providerId }),
    ...(nodeId === undefined ? {} : { nodeId }),
    ...(title === undefined ? {} : { title }),
    ...(turnId === undefined ? {} : { turnId }),
    ...(messageId === undefined ? {} : { messageId }),
    ...(bindingToken === undefined ? {} : { bindingToken }),
    ...(origin === undefined ? {} : { origin }),
  };
}

export function normalizeMessageItem(raw: unknown): MeshChannelMessageItem | undefined {
  const record = asRecord(raw);
  const messageId = asString(record?.messageId);
  if (!messageId) return undefined;
  const direction = record?.direction === "outbound" || record?.direction === "outgoing" ? "outbound" : "inbound";
  const isBot = record?.isBot === true || direction === "outbound";
  const senderName = asString(record?.senderName);
  const senderId = asString(record?.senderId);
  const senderAvatar = normalizeSafeAvatarUrl(record?.senderAvatar);
  const senderRole = normalizeSenderRole(record?.senderRole);
  const text = asRawString(record?.text) ?? "";
  const occurredAt = asString(record?.occurredAt) ?? new Date(0).toISOString();
  const state = asString(record?.state);
  const replyToMessageId = asString(record?.replyToMessageId);
  const sessionName = asString(record?.sessionName);
  const code = asString(record?.code);
  const sourceSession = normalizeSourceSession(record?.sourceSession);
  const reactions = normalizeMessageReactions(record?.reactions);
  return {
    messageId,
    direction,
    isBot,
    text,
    occurredAt,
    ...(senderName === undefined ? {} : { senderName }),
    ...(senderId === undefined ? {} : { senderId }),
    ...(senderAvatar === undefined ? {} : { senderAvatar }),
    ...(senderRole === undefined ? {} : { senderRole }),
    ...(state === undefined ? {} : { state }),
    ...(replyToMessageId === undefined ? {} : { replyToMessageId }),
    ...(sessionName === undefined ? {} : { sessionName }),
    ...(code === undefined ? {} : { code }),
    ...(sourceSession === undefined ? {} : { sourceSession }),
    ...(reactions === undefined ? {} : { reactions }),
  };
}

export function normalizeBindingItem(raw: unknown): MeshChannelBindingItem | undefined {
  const record = asRecord(raw);
  const bindingToken = asString(record?.bindingToken);
  const sessionId = asString(record?.sessionId);
  if (!bindingToken && !sessionId) return undefined;
  const providerId = asString(record?.providerId);
  const nodeId = asString(record?.nodeId);
  const title = asString(record?.title) ?? asString(record?.sessionName);
  const state = record?.state === "active" || record?.state === "archived" || record?.state === "unavailable"
    ? record.state
    : undefined;
  const updatedAt = asString(record?.updatedAt);
  return {
    bindingToken: bindingToken ?? sessionId!,
    ...(sessionId === undefined ? {} : { sessionId }),
    ...(providerId === undefined ? {} : { providerId }),
    ...(nodeId === undefined ? {} : { nodeId }),
    ...(title === undefined ? {} : { title }),
    ...(state === undefined ? {} : { state }),
    ...(updatedAt === undefined ? {} : { updatedAt }),
  };
}

function isUnsupportedStatus(status: number): boolean {
  return status === 404 || status === 405 || status === 501;
}

export async function fetchChannelConversations(
  nodeId: string,
  connectionToken: string,
  options: { readonly limit?: number; readonly cursor?: string; readonly signal?: AbortSignal } = {},
  fetchFn: typeof fetch | undefined = typeof globalThis.fetch === "function" ? globalThis.fetch : undefined,
): Promise<ChannelChatConversationsPage> {
  if (!fetchFn) return { items: [], unsupported: true };
  const params = new URLSearchParams({ limit: String(options.limit ?? 30) });
  if (options.cursor) params.set("cursor", options.cursor);
  const response = await fetchFn(
    `/api/mesh/nodes/${encodeURIComponent(nodeId)}/channels/connections/${
      encodeURIComponent(connectionToken)
    }/conversations?${params}`,
    {
      method: "GET",
      credentials: "same-origin",
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    },
  );
  const data = asRecord(await response.json().catch(() => undefined));
  if (isUnsupportedStatus(response.status)) {
    const code = asString(data?.code);
    if (response.status === 501 || response.status === 405 || code !== "CONNECTION_NOT_FOUND") {
      return { items: [], unsupported: true };
    }
  }
  if (!response.ok || data?.ok === false) {
    throw new Error(asString(data?.code) ?? `CHANNEL_CONVERSATIONS_${response.status}`);
  }
  const items = Array.isArray(data?.items)
    ? data.items.map(normalizeConversationItem).filter((item): item is MeshChannelConversationItem =>
      item !== undefined
    )
    : [];
  const nextCursor = asString(data?.nextCursor);
  return {
    items,
    ...(nextCursor === undefined ? {} : { nextCursor }),
  };
}

export async function fetchChannelMessages(
  nodeId: string,
  connectionToken: string,
  conversationId: string,
  options: {
    readonly kind: ChannelChatConversationKind;
    readonly limit?: number;
    readonly cursor?: string;
    readonly source?: "auto" | "remote-history" | "activity";
    readonly signal?: AbortSignal;
  },
  fetchFn: typeof fetch | undefined = typeof globalThis.fetch === "function" ? globalThis.fetch : undefined,
): Promise<ChannelChatMessagesPage> {
  if (!fetchFn) return { items: [], unsupported: true };
  const params = new URLSearchParams({
    kind: options.kind,
    limit: String(options.limit ?? 40),
    source: options.source ?? "auto",
  });
  if (options.cursor) params.set("cursor", options.cursor);
  const response = await fetchFn(
    `/api/mesh/nodes/${encodeURIComponent(nodeId)}/channels/connections/${
      encodeURIComponent(connectionToken)
    }/conversations/${encodeURIComponent(conversationId)}/messages?${params}`,
    {
      method: "GET",
      credentials: "same-origin",
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    },
  );
  const data = asRecord(await response.json().catch(() => undefined));
  if (isUnsupportedStatus(response.status)) {
    const code = asString(data?.code);
    if (response.status === 501 || response.status === 405 || code !== "CONNECTION_NOT_FOUND") {
      return { items: [], unsupported: true };
    }
  }
  if (!response.ok || data?.ok === false) {
    throw new Error(asString(data?.code) ?? `CHANNEL_MESSAGES_${response.status}`);
  }
  const items = Array.isArray(data?.items)
    ? data.items.map(normalizeMessageItem).filter((item): item is MeshChannelMessageItem => item !== undefined)
    : [];
  const nextCursor = asString(data?.nextCursor);
  const source = data?.source === "remote-history" || data?.source === "activity" || data?.source === "merged"
    ? data.source
    : undefined;
  const capabilities = normalizeChatCapabilities(data?.capabilities);
  return {
    items: sortMessagesChronologically(items),
    ...(nextCursor === undefined ? {} : { nextCursor }),
    ...(source === undefined ? {} : { source }),
    ...(capabilities === undefined ? {} : { capabilities }),
  };
}

export async function fetchChannelBindings(
  nodeId: string,
  connectionToken: string,
  conversationId: string,
  options: { readonly kind: ChannelChatConversationKind; readonly signal?: AbortSignal },
  fetchFn: typeof fetch | undefined = typeof globalThis.fetch === "function" ? globalThis.fetch : undefined,
): Promise<ChannelChatBindingsPage> {
  if (!fetchFn) return { items: [], unsupported: true };
  const params = new URLSearchParams({ kind: options.kind });
  const response = await fetchFn(
    `/api/mesh/nodes/${encodeURIComponent(nodeId)}/channels/connections/${
      encodeURIComponent(connectionToken)
    }/conversations/${encodeURIComponent(conversationId)}/bindings?${params}`,
    {
      method: "GET",
      credentials: "same-origin",
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    },
  );
  const data = asRecord(await response.json().catch(() => undefined));
  if (isUnsupportedStatus(response.status)) {
    const code = asString(data?.code);
    if (response.status === 501 || response.status === 405 || code !== "CONNECTION_NOT_FOUND") {
      return { items: [], unsupported: true };
    }
  }
  if (!response.ok || data?.ok === false) {
    throw new Error(asString(data?.code) ?? `CHANNEL_BINDINGS_${response.status}`);
  }
  const items = Array.isArray(data?.items)
    ? data.items.map(normalizeBindingItem).filter((item): item is MeshChannelBindingItem => item !== undefined)
    : [];
  return { items };
}

export async function sendChannelMessage(
  nodeId: string,
  connectionToken: string,
  conversationId: string,
  input: {
    readonly kind: ChannelChatConversationKind;
    readonly text?: string;
    readonly replyToMessageId?: string;
    readonly attachments?: readonly ChannelMessageAttachmentInput[];
  },
  signal?: AbortSignal,
  fetchFn: typeof fetch | undefined = typeof globalThis.fetch === "function" ? globalThis.fetch : undefined,
): Promise<ChannelChatSendResult> {
  if (!fetchFn) return { ok: false, unsupported: true, code: "UNAVAILABLE" };
  try {
    const response = await fetchFn(
      `/api/mesh/nodes/${encodeURIComponent(nodeId)}/channels/connections/${
        encodeURIComponent(connectionToken)
      }/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: input.kind,
          ...(input.text !== undefined ? { text: input.text } : {}),
          ...(input.replyToMessageId === undefined ? {} : { replyToMessageId: input.replyToMessageId }),
          ...(input.attachments && input.attachments.length > 0 ? { attachments: input.attachments } : {}),
        }),
        ...(signal === undefined ? {} : { signal }),
      },
    );
    const data = asRecord(await response.json().catch(() => undefined));
    const code = asString(data?.code);
    const error = asString(data?.error);
    if (isUnsupportedStatus(response.status) && code !== "CONNECTION_NOT_FOUND") {
      return {
        ok: false,
        status: response.status,
        unsupported: true,
        ...(code === undefined ? {} : { code }),
        ...(error === undefined ? {} : { error }),
      };
    }
    if (!response.ok || data?.ok === false) {
      return {
        ok: false,
        status: response.status,
        ...(code === undefined ? {} : { code }),
        ...(error === undefined ? {} : { error }),
      };
    }
    const messageId = asString(data?.messageId);
    const deliveryId = asString(data?.deliveryId);
    const state = asString(data?.state);
    const occurredAt = asString(data?.occurredAt);
    const text = asRawString(data?.text);
    const replyToMessageId = asString(data?.replyToMessageId);
    const sentAttachments = Array.isArray(data?.sentAttachments)
      ? data.sentAttachments.flatMap(entry => {
        const rec = asRecord(entry);
        const name = asString(rec?.name);
        if (!name) return [];
        const kind: "image" | "file" = rec?.kind === "image" ? "image" : "file";
        const attMsgId = asString(rec?.messageId);
        return [{ name, kind, ...(attMsgId === undefined ? {} : { messageId: attMsgId }) }];
      })
      : undefined;
    return {
      ok: true,
      status: response.status,
      ...(messageId === undefined ? {} : { messageId }),
      ...(deliveryId === undefined ? {} : { deliveryId }),
      ...(state === undefined ? {} : { state }),
      ...(occurredAt === undefined ? {} : { occurredAt }),
      ...(text === undefined ? {} : { text }),
      ...(replyToMessageId === undefined ? {} : { replyToMessageId }),
      ...(sentAttachments && sentAttachments.length > 0 ? { sentAttachments } : {}),
    };
  } catch {
    return { ok: false, code: "NETWORK_ERROR" };
  }
}

/** Map local ChannelManagerV10 conversation to unified IM item when unified Host routes are unavailable. */
export function mapLocalConversationItem(item: ChannelManagerConversationV1): MeshChannelConversationItem {
  return {
    conversationId: item.conversationToken,
    externalConversationId: item.conversationToken,
    localConversationToken: item.conversationToken,
    kind: item.kind,
    title: item.name,
    ...(item.avatar === undefined ? {} : { avatar: item.avatar }),
    bindingCount: item.bindingCount,
    receivedCount: item.receivedCount,
    sentCount: item.sentCount,
    ...(item.lastActivityAt === undefined ? {} : { lastActivityAt: item.lastActivityAt }),
  };
}

/** Map local ChannelManagerV10 activity entry to unified IM message item. */
export function mapLocalActivityMessage(entry: ChannelManagerConversationActivityV1): MeshChannelMessageItem {
  const direction = entry.direction === "outgoing" ? "outbound" : "inbound";
  return {
    messageId: entry.entryId,
    direction,
    isBot: direction === "outbound",
    ...(entry.senderName === undefined ? {} : { senderName: entry.senderName }),
    text: entry.text,
    occurredAt: entry.occurredAt,
    state: entry.state,
    ...(entry.sessionName === undefined ? {} : { sessionName: entry.sessionName }),
    ...(entry.code === undefined ? {} : { code: entry.code }),
  };
}

/** Map local ChannelManagerV10 binding display entry to unified IM binding item. */
export function mapLocalBindingItem(binding: ChannelManagerBindingDisplayV1): MeshChannelBindingItem {
  return {
    bindingToken: binding.bindingToken,
    title: binding.sessionName,
    state: binding.state,
  };
}

/** Build the canonical Web Manager deep-link URL for a Conversations session (and optional message/turn fragment). */
export function buildConversationDeepLink(input: ChannelConversationDeepLinkInput): string | undefined {
  const sessionId = asString(input.sessionId);
  if (!sessionId) return undefined;
  const baseProviderId = asString(input.providerId) ?? "codex";
  const nodeId = asString(input.nodeId);
  const remote = input.isRemoteNode === true
    || Boolean(nodeId && nodeId !== "local" && input.selfNodeId && nodeId !== input.selfNodeId);
  const effectiveProviderId = remote && nodeId && !baseProviderId.startsWith("mesh:")
    ? `mesh:${nodeId}:${baseProviderId}`
    : baseProviderId;
  const params = new URLSearchParams();
  params.set("p.providerId", JSON.stringify(effectiveProviderId));
  params.set("p.sessionId", JSON.stringify(sessionId));
  const messageId = asString(input.messageId);
  const turnId = asString(input.turnId);
  const hash = messageId
    ? `#message-${encodeURIComponent(messageId)}`
    : turnId
    ? `#turn-${encodeURIComponent(turnId)}`
    : "";
  return `/manager/app/conversations%3Aopen-web/web-chat-session?${params.toString()}${hash}`;
}

export function buildAbsoluteDeepLink(relativeUrl: string, origin?: string): string {
  const base = origin
    ?? (typeof window !== "undefined" && window.location?.origin ? window.location.origin : "");
  if (!base || relativeUrl.startsWith("http://") || relativeUrl.startsWith("https://")) return relativeUrl;
  return `${base.replace(/\/$/u, "")}${relativeUrl.startsWith("/") ? relativeUrl : `/${relativeUrl}`}`;
}

export type ChannelChatTarget =
  | { readonly mode: "offline" }
  | { readonly mode: "awaiting-mesh" }
  | { readonly mode: "http"; readonly nodeId: string; readonly connectionToken: string }
  | { readonly mode: "local-fallback"; readonly connectionToken: string };

/**
 * Resolve how `ChannelChatPane` should query conversations, messages, and bindings.
 *
 * Local `channelManager.snapshot()` emits ephemeral browser-memory tokens (`chm1_...`)
 * whereas `/api/mesh/nodes/:nodeId/channels/connections/:token/...` expects deterministic
 * server tokens (`chm_...`) from `/api/mesh/channels/overview` alongside a real `nodeId`.
 * Avoid firing doomed 404s against placeholder `nodeId === "local"` or `chm1_...` tokens:
 * wait cleanly while `meshOverview` is loading, then either query the unified HTTP route
 * with `meshConnectionToken` or fall back directly to local `channelManager` methods on
 * older Hosts where `/api/mesh/channels/overview` is unavailable.
 */
export function resolveChannelChatTarget(
  node: Pick<MeshChannelNode, "nodeId" | "isSelf" | "online">,
  account: Pick<MeshChannelAccount, "connectionToken" | "meshConnectionToken">,
  options: { readonly meshOverviewLoading?: boolean } = {},
): ChannelChatTarget {
  if (!node.isSelf && !node.online) return { mode: "offline" };
  if (!node.isSelf) {
    return {
      mode: "http",
      nodeId: node.nodeId,
      connectionToken: account.meshConnectionToken ?? account.connectionToken,
    };
  }
  const hasPlaceholderNode = node.nodeId === "local";
  const hasEphemeralTokenOnly = account.meshConnectionToken === undefined
    && account.connectionToken.startsWith("chm1_");
  if (hasPlaceholderNode || hasEphemeralTokenOnly) {
    if (options.meshOverviewLoading) return { mode: "awaiting-mesh" };
    return { mode: "local-fallback", connectionToken: account.connectionToken };
  }
  return {
    mode: "http",
    nodeId: node.nodeId,
    connectionToken: account.meshConnectionToken ?? account.connectionToken,
  };
}

/**
 * Determine whether a connection should open directly into Settings instead of IM Chat mode.
 *
 * Standalone Web Manager presentation modes (`configurationOnly`, `snapshotOnly`) do not force
 * Settings mode because the unified `/api/mesh/nodes/...` chat endpoints work independently;
 * only missing, incomplete, or tenant-pending connections lock Settings mode.
 */
export function shouldDefaultToSettingsMode(
  account: Pick<ChannelManagerAccountV3, "configurationState" | "lastErrorCode"> | undefined,
  _options: { readonly snapshotOnly?: boolean; readonly configurationOnly?: boolean } = {},
): boolean {
  if (!account) return true;
  if (account.configurationState === "incomplete") return true;
  if (account.lastErrorCode === "TENANT_IDENTIFICATION_PENDING") return true;
  return false;
}

export function filterChatConversations(
  items: readonly MeshChannelConversationItem[],
  query: string,
  locale: string,
): readonly MeshChannelConversationItem[] {
  const needle = searchText(query);
  if (needle === "") return items;
  return items.filter(item => {
    const haystack = searchText([
      item.title,
      item.externalConversationId,
      item.lastMessagePreview ?? "",
      copy(locale, `conversation.kind.${item.kind}`),
      copy("zh-CN", `conversation.kind.${item.kind}`),
      copy("en", `conversation.kind.${item.kind}`),
    ].join(" "));
    return haystack.includes(needle);
  });
}

function messageTimestampMs(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function sortMessagesChronologically(
  items: readonly MeshChannelMessageItem[],
): readonly MeshChannelMessageItem[] {
  return [...items].sort((left, right) => {
    const diff = messageTimestampMs(left.occurredAt) - messageTimestampMs(right.occurredAt);
    if (diff !== 0) return diff;
    return left.messageId.localeCompare(right.messageId);
  });
}

export function mergeChatMessages(
  existing: readonly MeshChannelMessageItem[],
  incoming: readonly MeshChannelMessageItem[],
  mode: "replace" | "prepend" | "append",
): readonly MeshChannelMessageItem[] {
  const byId = new Map<string, MeshChannelMessageItem>();
  if (mode === "replace") {
    for (const item of incoming) byId.set(item.messageId, item);
    // Keep any client-side failed optimistic messages so the user can retry/dismiss in-stream.
    for (const item of existing) {
      if (item.optimistic && item.localError && !byId.has(item.messageId)) {
        byId.set(item.messageId, item);
      }
    }
  } else {
    for (const item of existing) byId.set(item.messageId, item);
    for (const item of incoming) byId.set(item.messageId, item);
  }
  return sortMessagesChronologically([...byId.values()]);
}

export function formatCopy(locale: string, key: CopyKey, params: Readonly<Record<string, string | number>>): string {
  let result = copy(locale, key);
  for (const [name, value] of Object.entries(params)) {
    result = result.replaceAll(`{${name}}`, String(value));
  }
  return result;
}

export function formatRelativeChatTime(iso: string | undefined, locale: string, nowMs = Date.now()): string {
  if (!iso) return "";
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return "";
  const diffMs = nowMs - timestamp;
  if (diffMs >= 0 && diffMs < 60_000) return copy(locale, "chat.time.just-now");
  const date = new Date(timestamp);
  const now = new Date(nowMs);
  const sameDay = date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const isYesterday = date.getFullYear() === yesterday.getFullYear()
    && date.getMonth() === yesterday.getMonth()
    && date.getDate() === yesterday.getDate();
  if (isYesterday) return copy(locale, "chat.time.yesterday");
  if (date.getFullYear() === now.getFullYear()) {
    return date.toLocaleDateString(locale, { month: "short", day: "numeric" });
  }
  return date.toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" });
}

export function formatChatMessageTime(iso: string, locale: string, nowMs = Date.now()): string {
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return "";
  const date = new Date(timestamp);
  const now = new Date(nowMs);
  const sameDay = date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  return date.toLocaleString(locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

const RAW_EXTERNAL_SENDER_ID_RE = /^(?:ou|on|oc|cli|om|u|user)_[a-zA-Z0-9_-]{8,}$/u;
const LONG_OPAQUE_HEX_ID_RE = /^[a-f0-9]{16,}$/iu;

/** Detect raw platform external IDs (e.g. Feishu `ou_...` / `on_...`) that should never be dumped bare as display names. */
export function isRawExternalSenderId(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed === "") return false;
  return RAW_EXTERNAL_SENDER_ID_RE.test(trimmed) || LONG_OPAQUE_HEX_ID_RE.test(trimmed);
}

export interface FormattedChannelSender {
  readonly label: string;
  readonly tooltip?: string;
  readonly isFallbackId: boolean;
}

/** Resolve a crisp human-readable sender name, replacing raw platform IDs (`ou_...` / `on_...`) with a compact member label + tooltip. */
export function formatChannelSenderName(
  message: Pick<MeshChannelMessageItem, "direction" | "isBot" | "senderName" | "senderId" | "senderRole">,
  options: { readonly locale: string; readonly botDisplayName: string },
): FormattedChannelSender {
  const outbound = message.direction === "outbound" || message.isBot || message.senderRole === "bot";
  const rawName = message.senderName?.trim();
  const rawId = message.senderId?.trim();
  if (outbound) {
    const label = rawName && !isRawExternalSenderId(rawName)
      ? rawName
      : (options.botDisplayName || copy(options.locale, "chat.bot-label"));
    return {
      label,
      ...(rawId ? { tooltip: rawId } : {}),
      isFallbackId: false,
    };
  }
  if (rawName && !isRawExternalSenderId(rawName)) {
    return {
      label: rawName,
      ...(rawId && rawId !== rawName ? { tooltip: rawId } : {}),
      isFallbackId: false,
    };
  }
  const opaqueId = rawId ?? (rawName && isRawExternalSenderId(rawName) ? rawName : undefined);
  if (opaqueId) {
    const suffix = opaqueId.slice(-5);
    return {
      label: formatCopy(options.locale, "chat.member-short", { suffix }),
      tooltip: opaqueId,
      isFallbackId: true,
    };
  }
  return {
    label: copy(options.locale, "chat.member-fallback"),
    isFallbackId: false,
  };
}

/** Derive a 1-2 character monogram for circular fallback avatars when no photo URL is available. */
export function senderAvatarInitials(displayName: string, isFallbackId: boolean): string | undefined {
  if (isFallbackId) return undefined;
  const cleaned = displayName.trim();
  if (!cleaned) return undefined;
  const parts = cleaned.split(/\s+/u).filter(Boolean);
  if (parts.length >= 2) {
    const first = Array.from(parts[0]!)[0] ?? "";
    const second = Array.from(parts[1]!)[0] ?? "";
    const combined = `${first}${second}`.toUpperCase();
    return combined || undefined;
  }
  const chars = Array.from(cleaned);
  const firstChar = chars[0];
  if (!firstChar) return undefined;
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(firstChar)) {
    return firstChar;
  }
  return firstChar.toUpperCase();
}

/** Deterministic soft palette slot (0..5) keyed by sender identity so group members remain visually distinct. */
export function senderAvatarToneIndex(seed: string): number {
  let hash = 0;
  for (let idx = 0; idx < seed.length; idx += 1) {
    hash = ((hash << 5) - hash + seed.charCodeAt(idx)) | 0;
  }
  return Math.abs(hash) % 6;
}
