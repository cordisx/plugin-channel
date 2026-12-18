import type { MeshChannelAccount } from "./mesh-channels.js";

export const TREE_ORDER_STORAGE_KEY = "cordisx.channel.treeOrder.v1";

export interface ChannelTreeOrder {
  readonly devices: readonly string[];
  readonly botsByDevice: Readonly<Record<string, readonly string[]>>;
}

export const EMPTY_TREE_ORDER: ChannelTreeOrder = {
  devices: [],
  botsByDevice: {},
};

export type TreeDropPosition = "before" | "after";

function compactUniqueIds(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (trimmed !== "" && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

export function canonicalBotOrderId(
  account: Pick<MeshChannelAccount, "connectionToken" | "meshConnectionToken">,
): string {
  return account.meshConnectionToken ?? account.connectionToken;
}

export function readTreeOrder(storage?: Pick<Storage, "getItem"> | null): ChannelTreeOrder {
  try {
    const target = storage ?? (typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null);
    const raw = target?.getItem(TREE_ORDER_STORAGE_KEY);
    if (!raw) return EMPTY_TREE_ORDER;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return EMPTY_TREE_ORDER;
    const devices = compactUniqueIds(Reflect.get(parsed, "devices"));
    const rawBots = Reflect.get(parsed, "botsByDevice");
    const botsByDevice: Record<string, readonly string[]> = {};
    if (typeof rawBots === "object" && rawBots !== null && !Array.isArray(rawBots)) {
      for (const [nodeId, list] of Object.entries(rawBots as Record<string, unknown>)) {
        const trimmedNode = nodeId.trim();
        const compacted = compactUniqueIds(list);
        if (trimmedNode !== "" && compacted.length > 0) {
          botsByDevice[trimmedNode] = compacted;
        }
      }
    }
    return { devices, botsByDevice };
  } catch {
    return EMPTY_TREE_ORDER;
  }
}

export function writeTreeOrder(
  order: ChannelTreeOrder,
  storage?: Pick<Storage, "setItem"> | null,
): void {
  try {
    const target = storage ?? (typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null);
    const botsByDevice: Record<string, readonly string[]> = {};
    for (const [nodeId, list] of Object.entries(order.botsByDevice)) {
      const trimmedNode = nodeId.trim();
      const compacted = compactUniqueIds(list);
      if (trimmedNode !== "" && compacted.length > 0) {
        botsByDevice[trimmedNode] = compacted;
      }
    }
    target?.setItem(
      TREE_ORDER_STORAGE_KEY,
      JSON.stringify({
        devices: compactUniqueIds(order.devices),
        botsByDevice,
      }),
    );
  } catch {
    // Ignore storage unavailability in private/sandboxed environments.
  }
}

/**
 * Apply persisted drag-and-drop order within each bucket (pinned items stay above unpinned items).
 * Newly discovered items not yet present in `savedOrder` merge seamlessly at the end of their bucket.
 */
export function sortWithPinAndTreeOrder<T>(
  items: readonly T[],
  options: {
    readonly getId: (item: T) => string;
    readonly getFallbackId?: (item: T) => string | undefined;
    readonly getPinIndex: (item: T) => number;
    readonly savedOrder: readonly string[];
  },
): readonly T[] {
  if (items.length <= 1) return items;
  const orderIndex = new Map<string, number>();
  options.savedOrder.forEach((id, idx) => orderIndex.set(id, idx));

  const resolveCustomIndex = (item: T): number => {
    const primary = orderIndex.get(options.getId(item));
    if (primary !== undefined) return primary;
    const fallback = options.getFallbackId?.(item);
    if (fallback !== undefined) {
      const secondary = orderIndex.get(fallback);
      if (secondary !== undefined) return secondary;
    }
    return Number.POSITIVE_INFINITY;
  };

  const annotated = items.map((item, originalIndex) => {
    const pinIndex = options.getPinIndex(item);
    const customIndex = resolveCustomIndex(item);
    return { item, originalIndex, pinIndex, customIndex };
  });

  annotated.sort((left, right) => {
    const leftPinned = left.pinIndex >= 0;
    const rightPinned = right.pinIndex >= 0;
    if (leftPinned !== rightPinned) return leftPinned ? -1 : 1;
    if (left.customIndex !== right.customIndex) return left.customIndex - right.customIndex;
    if (leftPinned && rightPinned && left.pinIndex !== right.pinIndex) {
      return left.pinIndex - right.pinIndex;
    }
    return left.originalIndex - right.originalIndex;
  });

  return annotated.map(entry => entry.item);
}

/**
 * Reorder `draggedId` relative to `targetId` within the same pinned/unpinned bucket,
 * preserving any previously persisted IDs for currently hidden or offline items.
 */
export function reorderBucketIds(input: {
  readonly visibleOrderedIds: readonly string[];
  readonly existingSavedIds: readonly string[];
  readonly draggedId: string;
  readonly targetId: string;
  readonly position: TreeDropPosition;
  readonly isPinned: (id: string) => boolean;
}): readonly string[] | undefined {
  const { visibleOrderedIds, existingSavedIds, draggedId, targetId, position, isPinned } = input;
  if (draggedId === targetId) return undefined;
  if (!visibleOrderedIds.includes(draggedId) || !visibleOrderedIds.includes(targetId)) return undefined;
  if (isPinned(draggedId) !== isPinned(targetId)) return undefined;

  const withoutDragged = visibleOrderedIds.filter(id => id !== draggedId);
  const targetIndex = withoutDragged.indexOf(targetId);
  if (targetIndex < 0) return undefined;
  const insertAt = position === "before" ? targetIndex : targetIndex + 1;
  const nextVisible = [
    ...withoutDragged.slice(0, insertAt),
    draggedId,
    ...withoutDragged.slice(insertAt),
  ];

  // If the order did not actually change, skip unnecessary state/storage writes.
  if (nextVisible.every((id, index) => id === visibleOrderedIds[index])) return undefined;

  // Keep any hidden/offline IDs appended so restoring hidden devices retains their prior slots.
  const visibleSet = new Set(nextVisible);
  const preservedHidden = existingSavedIds.filter(id => !visibleSet.has(id));
  return [...nextVisible, ...preservedHidden];
}

export function updateDeviceTreeOrder(
  current: ChannelTreeOrder,
  nextDeviceIds: readonly string[],
): ChannelTreeOrder {
  return {
    ...current,
    devices: compactUniqueIds(nextDeviceIds),
  };
}

export function updateBotTreeOrder(
  current: ChannelTreeOrder,
  nodeId: string,
  nextBotIds: readonly string[],
): ChannelTreeOrder {
  return {
    ...current,
    botsByDevice: {
      ...current.botsByDevice,
      [nodeId]: compactUniqueIds(nextBotIds),
    },
  };
}
