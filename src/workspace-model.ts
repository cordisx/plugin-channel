import type {
  ChannelManagerAccountV3,
  ChannelManagerSnapshotV3,
  ChannelManagerV2,
} from "@cordisx/protocol/channel-manager/v2";
import type {
  ChannelManagerAccountV4,
  ChannelManagerSnapshotV4,
  ChannelManagerV3,
} from "@cordisx/protocol/channel-manager/v3";
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "cordisx/react";
import { DEFAULT_AUTO_REVALIDATE_INTERVAL_MS, useAutoRevalidate } from "./auto-revalidate.js";
import { copy } from "./locales.js";
import { formatDeviceGroupLabel, type MeshChannelAccount, type MeshChannelNode } from "./mesh-channels.js";
import { stateLabel } from "./model.js";
import { platformLabel, searchText } from "./presentation.js";

export type ChannelDetailTab = "configuration" | "runtime" | "logs" | "sessions";
export type ChannelStateFilter = "all" | "error" | ChannelManagerAccountV3["connectionState"];
export type ChannelDeviceFilter = "all" | string;
export type ChannelConnectionDotTone = "ready" | "starting" | "retrying" | "unavailable" | "inactive";

export const CHANNEL_CONNECTION_STATES = [
  "ready",
  "starting",
  "retrying",
  "disabled",
  "stopped",
  "unavailable",
] as const;

export const CHANNEL_STATE_FILTER_OPTIONS = [
  "ready",
  "starting",
  "disabled",
  "error",
] as const;

const SELECTION_STORAGE_KEY = "cordisx.channel.workspace.selection/v1";
const COLLAPSED_DEVICES_STORAGE_KEY = "cordisx.channel.workspace.collapsed-devices/v1";
export const HIDDEN_NODES_STORAGE_KEY = "cordisx:channel:hidden-nodes:v1";
export const PINNED_ITEMS_STORAGE_KEY = "cordisx:channel:pinned-items:v1";

export interface ChannelPinnedItems {
  readonly devices: readonly string[];
  readonly bots: readonly string[];
  readonly conversations: readonly string[];
}

export const EMPTY_PINNED_ITEMS: ChannelPinnedItems = {
  devices: [],
  bots: [],
  conversations: [],
};

export interface StoredChannelSelection {
  readonly nodeId?: string;
  readonly connectionToken?: string;
  readonly conversationId?: string;
  readonly tab?: ChannelDetailTab;
}

export interface ChannelConnectionSelection {
  readonly nodeId: string;
  readonly connectionToken: string;
}

export function selectionKey(nodeId: string, connectionToken: string): string {
  return `${nodeId}::${connectionToken}`;
}

export function shouldGroupByDevice(nodes: readonly Pick<MeshChannelNode, "nodeId">[]): boolean {
  return nodes.length >= 2;
}

/** Keep only devices that have at least one configured bot/connection for the Channel sidebar tree. */
export function filterConfiguredDeviceNodes<T extends Pick<MeshChannelNode, "accounts">>(
  nodes: readonly T[],
): readonly T[] {
  return nodes.filter(node => node.accounts.length > 0);
}

export function filterVisibleDeviceNodes<T extends Pick<MeshChannelNode, "nodeId">>(
  nodes: readonly T[],
  hiddenNodeIds: readonly string[],
): readonly T[] {
  if (hiddenNodeIds.length === 0) return nodes;
  const hidden = new Set(hiddenNodeIds);
  return nodes.filter(node => !hidden.has(node.nodeId));
}

export function resolveSelectedDeviceConnection(
  nodes: readonly MeshChannelNode[],
  requested: Partial<ChannelConnectionSelection> | undefined,
  stored?: StoredChannelSelection,
): ChannelConnectionSelection | undefined {
  const findExact = (nodeId: string | undefined, connectionToken: string | undefined) => {
    if (!connectionToken) return undefined;
    if (nodeId) {
      const node = nodes.find(candidate => candidate.nodeId === nodeId);
      if (node?.accounts.some(account => account.connectionToken === connectionToken)) {
        return { nodeId: node.nodeId, connectionToken };
      }
    }
    const fallbackNode = nodes.find(node => node.accounts.some(account => account.connectionToken === connectionToken));
    return fallbackNode ? { nodeId: fallbackNode.nodeId, connectionToken } : undefined;
  };
  const explicit = findExact(requested?.nodeId, requested?.connectionToken);
  if (explicit) return explicit;
  const persisted = findExact(stored?.nodeId, stored?.connectionToken);
  if (persisted) return persisted;
  for (const node of nodes) {
    const first = node.accounts[0];
    if (first) return { nodeId: node.nodeId, connectionToken: first.connectionToken };
  }
  return undefined;
}

export interface FilteredDeviceGroup {
  readonly node: MeshChannelNode;
  readonly accounts: readonly MeshChannelAccount[];
}

export function filterDeviceNodes(
  nodes: readonly MeshChannelNode[],
  locale: string,
  query: string,
  stateFilter: ChannelStateFilter,
  deviceFilter: ChannelDeviceFilter = "all",
): readonly FilteredDeviceGroup[] {
  const needle = searchText(query);
  const hasDeviceFilter = deviceFilter !== "all";
  const filteringAccounts = needle !== "" || stateFilter !== "all";
  const groups: FilteredDeviceGroup[] = [];
  for (const node of nodes) {
    if (hasDeviceFilter && node.nodeId !== deviceFilter) continue;
    const deviceLabel = formatDeviceGroupLabel(node, locale);
    const deviceMatchesQuery = needle !== ""
      && searchText(`${deviceLabel} ${node.displayName} ${node.nodeId}`).includes(needle);
    const accounts = deviceMatchesQuery
      ? filterChannelAccounts(node.accounts, locale, "", stateFilter)
      : filterChannelAccounts(node.accounts, locale, query, stateFilter);
    if (!filteringAccounts || accounts.length > 0 || (deviceMatchesQuery && stateFilter === "all")) {
      groups.push({ node, accounts });
    }
  }
  return groups;
}

function isDetailTab(value: unknown): value is ChannelDetailTab {
  return value === "configuration" || value === "runtime" || value === "logs" || value === "sessions";
}

export function supportsIdentitySnapshot(manager: ChannelManagerV2): manager is ChannelManagerV3 {
  return "snapshotWithIdentity" in manager && typeof manager.snapshotWithIdentity === "function"
    && "refreshIdentity" in manager && typeof manager.refreshIdentity === "function";
}

export function publicConnectionName(value: string): string {
  return Array.from(value.replace(/[\u0000-\u001F\u007F]/gu, "\uFFFD")).slice(0, 256).join("");
}

export function connectionDisplayName(account: ChannelManagerAccountV4, locale: string): string {
  const platform = platformLabel(locale, account.adapterKind);
  return publicConnectionName(account.displayName ?? account.accountName ?? platform);
}

export function connectionStateSummary(account: ChannelManagerAccountV3, locale: string): string {
  return account.lastErrorCode === "TENANT_IDENTIFICATION_PENDING"
    ? copy(locale, "configuration.tenant-pending")
    : stateLabel(locale, account.connectionState);
}

export function connectionSummaryText(account: ChannelManagerAccountV3, locale: string): string {
  const platform = platformLabel(locale, account.adapterKind);
  const state = connectionStateSummary(account, locale);
  return `${platform} · ${state}`;
}

export function connectionStatusTone(account: ChannelManagerAccountV3): ChannelConnectionDotTone {
  if (account.lastErrorCode === "TENANT_IDENTIFICATION_PENDING") return "retrying";
  if (account.connectionState === "ready") return "ready";
  if (account.connectionState === "starting") return "starting";
  if (account.connectionState === "retrying") return "retrying";
  if (account.connectionState === "unavailable") return "unavailable";
  return "inactive";
}

export function visibleDetailTabs(
  account: Pick<ChannelManagerAccountV3, "lastErrorCode">,
  options: {
    readonly snapshotOnly?: boolean;
    readonly configurationOnly?: boolean;
    readonly pendingResolution?: boolean;
  } = {},
): readonly ChannelDetailTab[] {
  if (options.snapshotOnly) return ["runtime"];
  if (options.configurationOnly) {
    if (!options.pendingResolution && account.lastErrorCode === "TENANT_IDENTIFICATION_PENDING") {
      return ["runtime"];
    }
    return ["configuration", "runtime"];
  }
  return ["configuration", "runtime", "logs", "sessions"];
}

export function resolveDetailTab(
  availableTabs: readonly ChannelDetailTab[],
  requestedTab: ChannelDetailTab | undefined,
): ChannelDetailTab {
  if (requestedTab !== undefined && availableTabs.includes(requestedTab)) return requestedTab;
  return availableTabs[0] ?? "configuration";
}

export function resolveSelectedConnectionToken(
  accounts: readonly Pick<ChannelManagerAccountV3, "connectionToken">[],
  requestedToken: string | undefined,
  storedToken?: string,
): string | undefined {
  if (requestedToken !== undefined && accounts.some(account => account.connectionToken === requestedToken)) {
    return requestedToken;
  }
  if (storedToken !== undefined && accounts.some(account => account.connectionToken === storedToken)) {
    return storedToken;
  }
  return accounts[0]?.connectionToken;
}

export function matchesChannelStateFilter(
  account: Pick<ChannelManagerAccountV3, "connectionState" | "lastErrorCode">,
  stateFilter: ChannelStateFilter,
): boolean {
  if (stateFilter === "all") return true;
  if (stateFilter === "error") {
    return account.connectionState === "unavailable"
      || account.connectionState === "retrying"
      || account.connectionState === "stopped"
      || (account.connectionState !== "ready"
        && account.connectionState !== "disabled"
        && Boolean(account.lastErrorCode));
  }
  return account.connectionState === stateFilter;
}

export function stateFilterLabel(locale: string, stateFilter: ChannelStateFilter): string {
  if (stateFilter === "all") return copy(locale, "filter.all-states");
  if (stateFilter === "error") return copy(locale, "state.error");
  return copy(locale, `state.${stateFilter}`);
}

export function filterChannelAccounts<T extends ChannelManagerAccountV4 & { readonly appId?: string }>(
  accounts: readonly T[],
  locale: string,
  query: string,
  stateFilter: ChannelStateFilter,
): readonly T[] {
  const needle = searchText(query);
  return accounts.filter(account => {
    if (!matchesChannelStateFilter(account, stateFilter)) return false;
    if (needle === "") return true;
    const appId = typeof account.appId === "string" ? account.appId : "";
    const haystack = searchText([
      connectionDisplayName(account, locale),
      account.accountName ?? "",
      platformLabel(locale, account.adapterKind),
      platformLabel("zh-CN", account.adapterKind),
      platformLabel("en", account.adapterKind),
      account.adapterKind,
      connectionStateSummary(account, locale),
      appId,
    ].join(" "));
    return haystack.includes(needle);
  });
}

export function connectionToggleOperation(
  account: Pick<ChannelManagerAccountV3, "availableOperations" | "connectionState"> | undefined,
): "connection.enable" | "connection.disable" {
  const canEnable = account?.availableOperations.includes("connection.enable") ?? false;
  const canDisable = account?.availableOperations.includes("connection.disable") ?? false;
  if (canEnable !== canDisable) return canEnable ? "connection.enable" : "connection.disable";
  return account?.connectionState === "disabled" ? "connection.enable" : "connection.disable";
}

export function readStoredSelection(storage?: Pick<Storage, "getItem"> | null): StoredChannelSelection {
  try {
    const target = storage ?? (typeof globalThis.sessionStorage !== "undefined" ? globalThis.sessionStorage : null);
    const raw = target?.getItem(SELECTION_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const nodeId = typeof Reflect.get(parsed, "nodeId") === "string"
      ? (Reflect.get(parsed, "nodeId") as string)
      : undefined;
    const connectionToken = typeof Reflect.get(parsed, "connectionToken") === "string"
      ? (Reflect.get(parsed, "connectionToken") as string)
      : undefined;
    const conversationId = typeof Reflect.get(parsed, "conversationId") === "string"
      ? (Reflect.get(parsed, "conversationId") as string)
      : undefined;
    const rawTab: unknown = Reflect.get(parsed, "tab");
    const tab = isDetailTab(rawTab) ? rawTab : undefined;
    return {
      ...(nodeId === undefined ? {} : { nodeId }),
      ...(connectionToken === undefined ? {} : { connectionToken }),
      ...(conversationId === undefined ? {} : { conversationId }),
      ...(tab === undefined ? {} : { tab }),
    };
  } catch {
    return {};
  }
}

export function writeStoredSelection(
  selection: StoredChannelSelection,
  storage?: Pick<Storage, "setItem"> | null,
): void {
  try {
    const target = storage ?? (typeof globalThis.sessionStorage !== "undefined" ? globalThis.sessionStorage : null);
    target?.setItem(SELECTION_STORAGE_KEY, JSON.stringify(selection));
  } catch {
    // Ignore storage unavailability in private/sandboxed environments.
  }
}

export function readCollapsedDevices(
  storage?: Pick<Storage, "getItem"> | null,
): Readonly<Record<string, boolean>> {
  try {
    const target = storage ?? (typeof globalThis.sessionStorage !== "undefined" ? globalThis.sessionStorage : null);
    const raw = target?.getItem(COLLAPSED_DEVICES_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const result: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (value === true) result[key] = true;
    }
    return result;
  } catch {
    return {};
  }
}

export function writeCollapsedDevices(
  collapsed: Readonly<Record<string, boolean>>,
  storage?: Pick<Storage, "setItem"> | null,
): void {
  try {
    const target = storage ?? (typeof globalThis.sessionStorage !== "undefined" ? globalThis.sessionStorage : null);
    const compacted: Record<string, true> = {};
    for (const [key, value] of Object.entries(collapsed)) {
      if (value) compacted[key] = true;
    }
    target?.setItem(COLLAPSED_DEVICES_STORAGE_KEY, JSON.stringify(compacted));
  } catch {
    // Ignore storage unavailability in private/sandboxed environments.
  }
}

export function readHiddenNodeIds(storage?: Pick<Storage, "getItem"> | null): readonly string[] {
  try {
    const target = storage ?? (typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null);
    const raw = target?.getItem(HIDDEN_NODES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      const trimmed = item.trim();
      if (trimmed !== "" && !seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function writeHiddenNodeIds(
  nodeIds: readonly string[],
  storage?: Pick<Storage, "setItem"> | null,
): void {
  try {
    const target = storage ?? (typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null);
    const compacted: string[] = [];
    const seen = new Set<string>();
    for (const item of nodeIds) {
      const trimmed = item.trim();
      if (trimmed !== "" && !seen.has(trimmed)) {
        seen.add(trimmed);
        compacted.push(trimmed);
      }
    }
    target?.setItem(HIDDEN_NODES_STORAGE_KEY, JSON.stringify(compacted));
  } catch {
    // Ignore storage unavailability in private/sandboxed environments.
  }
}

function compactUniqueStrings(raw: unknown): readonly string[] {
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

export function readPinnedItems(storage?: Pick<Storage, "getItem"> | null): ChannelPinnedItems {
  try {
    const target = storage ?? (typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null);
    const raw = target?.getItem(PINNED_ITEMS_STORAGE_KEY);
    if (!raw) return EMPTY_PINNED_ITEMS;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return EMPTY_PINNED_ITEMS;
    return {
      devices: compactUniqueStrings(Reflect.get(parsed, "devices")),
      bots: compactUniqueStrings(Reflect.get(parsed, "bots")),
      conversations: compactUniqueStrings(Reflect.get(parsed, "conversations")),
    };
  } catch {
    return EMPTY_PINNED_ITEMS;
  }
}

export function writePinnedItems(
  items: ChannelPinnedItems,
  storage?: Pick<Storage, "setItem"> | null,
): void {
  try {
    const target = storage ?? (typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null);
    target?.setItem(
      PINNED_ITEMS_STORAGE_KEY,
      JSON.stringify({
        devices: compactUniqueStrings(items.devices),
        bots: compactUniqueStrings(items.bots),
        conversations: compactUniqueStrings(items.conversations),
      }),
    );
  } catch {
    // Ignore storage unavailability in private/sandboxed environments.
  }
}

export function canonicalBotPinId(
  nodeId: string,
  account: Pick<MeshChannelAccount, "connectionToken" | "meshConnectionToken">,
): string {
  return `${nodeId}:${account.meshConnectionToken ?? account.connectionToken}`;
}

export function canonicalConversationPinId(
  nodeId: string,
  account: Pick<MeshChannelAccount, "connectionToken" | "meshConnectionToken">,
  conversationId: string,
): string {
  return `${canonicalBotPinId(nodeId, account)}:${conversationId}`;
}

export function findBotPinIndex(
  pinned: ChannelPinnedItems,
  nodeId: string,
  account: Pick<MeshChannelAccount, "connectionToken" | "meshConnectionToken">,
): number {
  const canonical = canonicalBotPinId(nodeId, account);
  const idx = pinned.bots.indexOf(canonical);
  if (idx >= 0) return idx;
  if (account.meshConnectionToken !== undefined) {
    return pinned.bots.indexOf(`${nodeId}:${account.connectionToken}`);
  }
  return -1;
}

export function findConversationPinIndex(
  pinned: ChannelPinnedItems,
  nodeId: string,
  account: Pick<MeshChannelAccount, "connectionToken" | "meshConnectionToken">,
  conversationId: string,
): number {
  const canonical = canonicalConversationPinId(nodeId, account, conversationId);
  const idx = pinned.conversations.indexOf(canonical);
  if (idx >= 0) return idx;
  if (account.meshConnectionToken !== undefined) {
    return pinned.conversations.indexOf(`${nodeId}:${account.connectionToken}:${conversationId}`);
  }
  return -1;
}

export function togglePinnedDevice(pinned: ChannelPinnedItems, nodeId: string): ChannelPinnedItems {
  const exists = pinned.devices.includes(nodeId);
  return {
    ...pinned,
    devices: exists ? pinned.devices.filter(id => id !== nodeId) : [...pinned.devices, nodeId],
  };
}

export function togglePinnedBot(
  pinned: ChannelPinnedItems,
  nodeId: string,
  account: Pick<MeshChannelAccount, "connectionToken" | "meshConnectionToken">,
): ChannelPinnedItems {
  const canonical = canonicalBotPinId(nodeId, account);
  const fallback = `${nodeId}:${account.connectionToken}`;
  const isPinned = pinned.bots.includes(canonical) || pinned.bots.includes(fallback);
  return {
    ...pinned,
    bots: isPinned
      ? pinned.bots.filter(id => id !== canonical && id !== fallback)
      : [...pinned.bots, canonical],
  };
}

export function togglePinnedConversation(
  pinned: ChannelPinnedItems,
  nodeId: string,
  account: Pick<MeshChannelAccount, "connectionToken" | "meshConnectionToken">,
  conversationId: string,
): ChannelPinnedItems {
  const canonical = canonicalConversationPinId(nodeId, account, conversationId);
  const fallback = `${nodeId}:${account.connectionToken}:${conversationId}`;
  const isPinned = pinned.conversations.includes(canonical) || pinned.conversations.includes(fallback);
  return {
    ...pinned,
    conversations: isPinned
      ? pinned.conversations.filter(id => id !== canonical && id !== fallback)
      : [...pinned.conversations, canonical],
  };
}

/** Sort items so pinned entries appear first in exact pin order, followed by unpinned entries in original order. */
export function sortByPinOrder<T>(items: readonly T[], getPinIndex: (item: T) => number): readonly T[] {
  if (items.length <= 1) return items;
  let hasPinned = false;
  const annotated = items.map((item, originalIndex) => {
    const pinIndex = getPinIndex(item);
    if (pinIndex >= 0) hasPinned = true;
    return { item, originalIndex, pinIndex };
  });
  if (!hasPinned) return items;
  annotated.sort((left, right) => {
    const leftPinned = left.pinIndex >= 0;
    const rightPinned = right.pinIndex >= 0;
    if (leftPinned !== rightPinned) return leftPinned ? -1 : 1;
    if (leftPinned && rightPinned) return left.pinIndex - right.pinIndex;
    return left.originalIndex - right.originalIndex;
  });
  return annotated.map(entry => entry.item);
}

interface ChannelIdentitySnapshot {
  readonly snapshot: ChannelManagerSnapshotV3 | ChannelManagerSnapshotV4;
  readonly accounts: readonly ChannelManagerAccountV4[];
}

function readIdentitySnapshot(manager: ChannelManagerV2): ChannelIdentitySnapshot {
  if (supportsIdentitySnapshot(manager)) {
    const identity = manager.snapshotWithIdentity();
    return { snapshot: identity, accounts: identity.accounts };
  }
  const base = manager.snapshot();
  return { snapshot: base, accounts: base.accounts };
}

/** Subscribes to Channel accounts with optional public identity artwork and bounded refresh. */
export function useChannelWorkspaceModel(manager: ChannelManagerV2): ChannelIdentitySnapshot {
  const store = useMemo(() => {
    let current = readIdentitySnapshot(manager);
    let sourceSubscription: ReturnType<ChannelManagerV2["subscribe"]> | undefined;
    const listeners = new Set<() => void>();
    const refresh = () => {
      current = readIdentitySnapshot(manager);
      for (const listener of listeners) listener();
    };
    return {
      snapshot: () => current,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        if (sourceSubscription === undefined) {
          sourceSubscription = manager.subscribe(refresh);
          current = readIdentitySnapshot(manager);
        }
        return () => {
          listeners.delete(listener);
          if (listeners.size === 0) {
            sourceSubscription?.dispose();
            sourceSubscription = undefined;
          }
        };
      },
    };
  }, [manager]);

  const data = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);

  const hasIdentity = supportsIdentitySnapshot(manager);
  const lifetimeRef = useRef<AbortController | undefined>(undefined);
  const pendingRef = useRef(false);

  useEffect(() => {
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    pendingRef.current = false;
    return () => {
      lifetime.abort();
      if (lifetimeRef.current === lifetime) lifetimeRef.current = undefined;
    };
  }, [manager]);

  const revalidateIdentity = useCallback(() => {
    const lifetime = lifetimeRef.current;
    if (!supportsIdentitySnapshot(manager) || !lifetime || lifetime.signal.aborted || pendingRef.current) return;
    pendingRef.current = true;
    void manager.refreshIdentity(lifetime.signal).catch(() => undefined).finally(() => {
      if (lifetimeRef.current === lifetime) pendingRef.current = false;
    });
  }, [manager]);

  useAutoRevalidate(hasIdentity, revalidateIdentity, {
    intervalMs: DEFAULT_AUTO_REVALIDATE_INTERVAL_MS,
    revalidateOnMount: true,
  });

  return data;
}
