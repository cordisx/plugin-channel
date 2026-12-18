import type { ChannelChatConversationKind, MeshChannelMessageItem } from "./channel-chat-api.js";

export interface ChannelChatCapabilities {
  readonly reactions: boolean;
  readonly mediaUpload: boolean;
  readonly reply: boolean;
}

export interface ChannelMessageReaction {
  readonly emojiType: string;
  readonly count: number;
  readonly reactionId?: string;
  readonly bySelf?: boolean;
}

export interface ChannelMessageAttachmentInput {
  readonly name: string;
  readonly mimeType: string;
  readonly dataBase64: string;
  readonly kind?: "image" | "file";
}

export interface ChannelSentAttachmentSummary {
  readonly name: string;
  readonly kind: "image" | "file";
  readonly messageId?: string;
}

export interface ChannelPendingAttachment {
  readonly id: string;
  readonly name: string;
  readonly mimeType: string;
  readonly size: number;
  readonly kind: "image" | "file";
  readonly file: File;
  readonly previewUrl?: string;
}

export interface ChannelReactionResult {
  readonly ok: boolean;
  readonly action?: "add" | "remove";
  readonly emojiType?: string;
  readonly reactionId?: string;
  readonly status?: number;
  readonly code?: string;
  readonly error?: string;
  readonly unsupported?: boolean;
}

export interface QuickReactionEmoji {
  readonly emojiType: string;
  readonly symbol: string;
  readonly labelZh: string;
  readonly labelEn: string;
}

/** Curated Feishu/Lark quick reaction emojis matching Host reaction contract. */
export const QUICK_REACTION_EMOJIS: readonly QuickReactionEmoji[] = [
  { emojiType: "THUMBSUP", symbol: "👍", labelZh: "赞", labelEn: "Thumbs up" },
  { emojiType: "HEART", symbol: "❤️", labelZh: "比心", labelEn: "Heart" },
  { emojiType: "JIAYI", symbol: "+1", labelZh: "+1", labelEn: "+1" },
  { emojiType: "LAUGH", symbol: "😂", labelZh: "大笑", labelEn: "Laugh" },
  { emojiType: "CLAP", symbol: "👏", labelZh: "鼓掌", labelEn: "Clap" },
  { emojiType: "OK", symbol: "👌", labelZh: "OK", labelEn: "OK" },
  { emojiType: "DONE", symbol: "✅", labelZh: "完成", labelEn: "Done" },
  { emojiType: "THANKS", symbol: "🙏", labelZh: "感谢", labelEn: "Thanks" },
];

const EXTRA_REACTION_SYMBOLS: Readonly<Record<string, string>> = {
  SMILE: "😄",
  BLUSH: "😊",
  APPLAUSE: "👏",
  FIRE: "🔥",
  MUSCLE: "💪",
  PARTY: "🎉",
  CRY: "😢",
  SURPRISED: "😮",
  THINKING: "🤔",
  CHECK: "✅",
  CROSS: "❌",
  SALUTE: "🫡",
  ROSE: "🌹",
  LGTM: "👍",
  LOVE: "❤️",
};

const QUICK_REACTION_MAP = new Map(QUICK_REACTION_EMOJIS.map(item => [item.emojiType, item.symbol]));

export function reactionEmojiDisplay(emojiType: string): string {
  const normalized = emojiType.trim().toUpperCase();
  return QUICK_REACTION_MAP.get(normalized) ?? EXTRA_REACTION_SYMBOLS[normalized] ?? emojiType;
}

export const MAX_CHANNEL_ATTACHMENTS = 5;
export const MAX_CHANNEL_ATTACHMENT_BYTES = 15 * 1024 * 1024;
export const MESSAGE_GROUP_GAP_MS = 30 * 60 * 1000;

export type ChannelMessageGroupPosition = "single" | "first" | "middle" | "last";

export interface ChannelGroupedMessageEntry {
  readonly message: MeshChannelMessageItem;
  readonly position: ChannelMessageGroupPosition;
}

export interface ChannelMessageGroup {
  readonly key: string;
  readonly direction: "inbound" | "outbound";
  readonly firstMessage: MeshChannelMessageItem;
  readonly lastMessage: MeshChannelMessageItem;
  readonly entries: readonly ChannelGroupedMessageEntry[];
}

function messageDirectionKey(
  message: Pick<MeshChannelMessageItem, "direction" | "isBot" | "senderRole">,
): "inbound" | "outbound" {
  return message.direction === "outbound" || message.isBot || message.senderRole === "bot" ? "outbound" : "inbound";
}

function senderGroupIdentity(message: MeshChannelMessageItem): string | undefined {
  const dir = messageDirectionKey(message);
  if (dir === "outbound") {
    const id = message.senderId?.trim();
    return id ? `bot:${id}` : "bot:self";
  }
  const id = message.senderId?.trim();
  if (id) return `user-id:${id}`;
  const name = message.senderName?.trim();
  if (name) return `user-name:${name.toLowerCase()}`;
  return undefined;
}

function shouldMergeIntoGroup(prev: MeshChannelMessageItem, next: MeshChannelMessageItem): boolean {
  if (messageDirectionKey(prev) !== messageDirectionKey(next)) return false;
  const prevIdentity = senderGroupIdentity(prev);
  const nextIdentity = senderGroupIdentity(next);
  if (!prevIdentity || !nextIdentity || prevIdentity !== nextIdentity) return false;
  const prevMs = Date.parse(prev.occurredAt);
  const nextMs = Date.parse(next.occurredAt);
  if (!Number.isNaN(prevMs) && !Number.isNaN(nextMs)) {
    const delta = nextMs - prevMs;
    if (delta > MESSAGE_GROUP_GAP_MS || delta < -MESSAGE_GROUP_GAP_MS) return false;
  }
  return true;
}

/** Group consecutive messages from the same sender within the grouping window for compact IM clusters. */
export function groupConsecutiveMessages(
  messages: readonly MeshChannelMessageItem[],
): readonly ChannelMessageGroup[] {
  if (messages.length === 0) return [];
  const buckets: MeshChannelMessageItem[][] = [];
  for (const msg of messages) {
    const current = buckets.at(-1);
    const prev = current?.at(-1);
    if (current && prev && shouldMergeIntoGroup(prev, msg)) {
      current.push(msg);
    } else {
      buckets.push([msg]);
    }
  }
  return buckets.map(items => {
    const firstMessage = items[0]!;
    const lastMessage = items.at(-1)!;
    const entries: ChannelGroupedMessageEntry[] = items.map((message, idx) => ({
      message,
      position: items.length === 1
        ? "single"
        : idx === 0
        ? "first"
        : idx === items.length - 1
        ? "last"
        : "middle",
    }));
    return {
      key: firstMessage.messageId,
      direction: messageDirectionKey(firstMessage),
      firstMessage,
      lastMessage,
      entries,
    };
  });
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

export function normalizeChatCapabilities(raw: unknown): ChannelChatCapabilities | undefined {
  const rec = asRecord(raw);
  if (!rec) return undefined;
  return {
    reactions: rec.reactions === true,
    mediaUpload: rec.mediaUpload === true,
    reply: rec.reply !== false,
  };
}

export function normalizeMessageReactions(raw: unknown): readonly ChannelMessageReaction[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items: ChannelMessageReaction[] = [];
  for (const entry of raw) {
    const rec = asRecord(entry);
    const emojiType = asString(rec?.emojiType);
    const count = typeof rec?.count === "number" && Number.isFinite(rec.count) && rec.count > 0
      ? Math.trunc(rec.count)
      : 0;
    if (!emojiType || count <= 0) continue;
    const reactionId = asString(rec?.reactionId);
    const bySelf = rec?.bySelf === true;
    items.push({
      emojiType,
      count,
      ...(reactionId === undefined ? {} : { reactionId }),
      ...(bySelf ? { bySelf: true } : {}),
    });
  }
  return items.length > 0 ? items : undefined;
}

export function applyOptimisticReaction(
  reactions: readonly ChannelMessageReaction[] | undefined,
  action: "add" | "remove",
  emojiType: string,
  reactionId?: string,
): readonly ChannelMessageReaction[] {
  const list = [...(reactions ?? [])];
  const idx = list.findIndex(item => item.emojiType === emojiType);
  if (action === "add") {
    if (idx >= 0) {
      const existing = list[idx]!;
      list[idx] = {
        ...existing,
        count: existing.bySelf ? existing.count : existing.count + 1,
        bySelf: true,
        ...(reactionId === undefined ? {} : { reactionId }),
      };
    } else {
      list.push({
        emojiType,
        count: 1,
        bySelf: true,
        ...(reactionId === undefined ? {} : { reactionId }),
      });
    }
    return list;
  }
  if (idx < 0) return list;
  const existing = list[idx]!;
  if (existing.count <= 1) {
    list.splice(idx, 1);
  } else {
    const { reactionId: _removedId, bySelf: _removedSelf, ...rest } = existing;
    list[idx] = { ...rest, count: existing.count - 1 };
  }
  return list;
}

export function reconcileReactionId(
  reactions: readonly ChannelMessageReaction[] | undefined,
  emojiType: string,
  reactionId: string | undefined,
): readonly ChannelMessageReaction[] {
  if (!reactions || !reactionId) return reactions ?? [];
  return reactions.map(item => (item.emojiType === emojiType ? { ...item, bySelf: true, reactionId } : item));
}

export async function toggleChannelMessageReaction(
  nodeId: string,
  connectionToken: string,
  conversationId: string,
  messageId: string,
  input:
    | { readonly action: "add"; readonly emojiType: string; readonly kind?: ChannelChatConversationKind }
    | { readonly action: "remove"; readonly reactionId: string; readonly kind?: ChannelChatConversationKind },
  signal?: AbortSignal,
  fetchFn: typeof fetch | undefined = typeof globalThis.fetch === "function" ? globalThis.fetch : undefined,
): Promise<ChannelReactionResult> {
  if (!fetchFn) return { ok: false, unsupported: true, code: "UNAVAILABLE" };
  try {
    const body = input.action === "add"
      ? { action: "add", emojiType: input.emojiType, ...(input.kind ? { kind: input.kind } : {}) }
      : { action: "remove", reactionId: input.reactionId, ...(input.kind ? { kind: input.kind } : {}) };
    const response = await fetchFn(
      `/api/mesh/nodes/${encodeURIComponent(nodeId)}/channels/connections/${
        encodeURIComponent(connectionToken)
      }/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/reactions`,
      {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        ...(signal === undefined ? {} : { signal }),
      },
    );
    const data = asRecord(await response.json().catch(() => undefined));
    const code = asString(data?.code);
    const error = asString(data?.error);
    if (
      (response.status === 404 || response.status === 405 || response.status === 501) && code !== "CONNECTION_NOT_FOUND"
    ) {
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
    const action = data?.action === "remove" ? "remove" : "add";
    const emojiType = asString(data?.emojiType);
    const reactionId = asString(data?.reactionId);
    return {
      ok: true,
      status: response.status,
      action,
      ...(emojiType === undefined ? {} : { emojiType }),
      ...(reactionId === undefined ? {} : { reactionId }),
    };
  } catch {
    return { ok: false, code: "NETWORK_ERROR" };
  }
}

export function isImageMimeType(mimeType: string, fileName?: string): boolean {
  const lower = mimeType.trim().toLowerCase();
  if (lower.startsWith("image/")) return true;
  if (fileName && /\.(?:png|jpe?g|gif|webp|bmp|svg|ico|avif)$/iu.test(fileName)) return true;
  return false;
}

export function formatAttachmentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (typeof Buffer !== "undefined" && typeof Buffer.from === "function") {
    return Buffer.from(bytes).toString("base64");
  }
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function encodeAttachmentFile(
  attachment: Pick<ChannelPendingAttachment, "name" | "mimeType" | "kind" | "file">,
): Promise<ChannelMessageAttachmentInput> {
  const file = attachment.file;
  let dataBase64 = "";
  if (typeof file.arrayBuffer === "function") {
    const buffer = await file.arrayBuffer();
    dataBase64 = arrayBufferToBase64(buffer);
  } else if (typeof FileReader !== "undefined") {
    dataBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        const comma = result.indexOf(",");
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(new Error("FILE_READ_FAILED"));
      reader.readAsDataURL(file);
    });
  }
  return {
    name: attachment.name,
    mimeType: attachment.mimeType || "application/octet-stream",
    dataBase64,
    kind: attachment.kind,
  };
}

export interface ClipboardDataLike {
  readonly items?:
    | ArrayLike<{ readonly kind?: string; readonly type?: string; readonly getAsFile?: () => File | null }>
    | null;
  readonly files?: ArrayLike<File> | null;
}

/** Extract pasted image/file blobs from a clipboard event without intercepting plain-text pastes. */
export function extractClipboardFiles(clipboardData: ClipboardDataLike | null | undefined): readonly File[] {
  if (!clipboardData) return [];
  const collected: File[] = [];
  if (clipboardData.items && clipboardData.items.length > 0) {
    for (let idx = 0; idx < clipboardData.items.length; idx += 1) {
      const item = clipboardData.items[idx];
      if (!item || item.kind !== "file" || typeof item.getAsFile !== "function") continue;
      const file = item.getAsFile();
      if (file) collected.push(file);
    }
  }
  if (collected.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
    for (let idx = 0; idx < clipboardData.files.length; idx += 1) {
      const file = clipboardData.files[idx];
      if (file) collected.push(file);
    }
  }
  return collected;
}
