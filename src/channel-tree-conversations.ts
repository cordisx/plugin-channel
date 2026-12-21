import type { ChannelManagerV2 } from "@cordisx/protocol/channel-manager/v2";
import type { ChannelManagerV10 } from "@cordisx/protocol/channel-manager/v10";
import { useCallback, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { DEFAULT_AUTO_REVALIDATE_INTERVAL_MS, useAutoRevalidate } from "./auto-revalidate.js";
import {
  type ChannelChatTarget,
  fetchChannelConversations,
  filterChatConversations,
  mapLocalConversationItem,
  type MeshChannelConversationItem,
  resolveChannelChatTarget,
} from "./channel-chat-api.js";
import { formatDeviceGroupLabel, type MeshChannelAccount, type MeshChannelNode } from "./mesh-channels.js";
import { searchText } from "./presentation.js";
import {
  type ChannelDeviceFilter,
  type ChannelStateFilter,
  filterChannelAccounts,
  matchesChannelStateFilter,
  selectionKey,
} from "./workspace-model.js";

export interface BotConversationsState {
  readonly items: readonly MeshChannelConversationItem[];
  readonly nextCursor?: string;
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly loaded: boolean;
  readonly failed: boolean;
  readonly unsupported: boolean;
  readonly usingLocalFallback: boolean;
  readonly targetKey?: string;
}

export const EMPTY_BOT_CONVERSATIONS_STATE: BotConversationsState = {
  items: [],
  loading: false,
  loadingMore: false,
  loaded: false,
  failed: false,
  unsupported: false,
  usingLocalFallback: false,
};

export interface FilteredBotTreeNode {
  readonly account: MeshChannelAccount;
  readonly matchedByConversation: boolean;
  /** When defined, only these conversations matched the search query (and this bot should auto-expand). */
  readonly visibleConversations: readonly MeshChannelConversationItem[] | undefined;
}

export interface FilteredDeviceTreeGroup {
  readonly node: MeshChannelNode;
  readonly bots: readonly FilteredBotTreeNode[];
}

export type ChannelTreeDepth = 1 | 2 | 3;

export interface CollapsedSelectedPath {
  /** Segments shown inline on the collapsed row (e.g. `[x, y, z]`, `[x, y]`, or `[y, z]`). */
  readonly segments: readonly string[];
  /** Full path string (e.g. `x / y / z`) for tooltip and accessible label. */
  readonly fullTitle: string;
}

/** Build inline selected-path metadata for a collapsed ancestor row, requiring at least two segments. */
export function buildCollapsedSelectedPath(
  segments: readonly (string | undefined)[],
  fullSegments: readonly (string | undefined)[] = segments,
): CollapsedSelectedPath | undefined {
  const cleanSegments = segments.map(part => part?.trim() ?? "").filter(Boolean);
  if (cleanSegments.length < 2) return undefined;
  const cleanFull = fullSegments.map(part => part?.trim() ?? "").filter(Boolean);
  return {
    segments: cleanSegments,
    fullTitle: (cleanFull.length > 0 ? cleanFull : cleanSegments).join(" / "),
  };
}

export function resolveChannelTreeDepth(
  visibleNodes: readonly Pick<MeshChannelNode, "nodeId" | "accounts">[],
): ChannelTreeDepth {
  if (visibleNodes.length >= 2) return 3;
  const totalBots = visibleNodes.reduce((sum, node) => sum + node.accounts.length, 0);
  return totalBots === 1 ? 1 : 2;
}

export function botTreeKey(nodeId: string | undefined, connectionToken: string): string {
  return nodeId === undefined ? connectionToken : selectionKey(nodeId, connectionToken);
}

/**
 * Filter devices, bots, and loaded Level-3 conversations together for the unified top-header search.
 * Matching conversations keep their parent bot & device visible and flag `matchedByConversation`
 * so the tree auto-expands matching branches.
 */
export function filterChannelTree(
  nodes: readonly MeshChannelNode[],
  conversationsByBot: Readonly<Record<string, Pick<BotConversationsState, "items">>>,
  locale: string,
  query: string,
  stateFilter: ChannelStateFilter,
  deviceFilter: ChannelDeviceFilter = "all",
): readonly FilteredDeviceTreeGroup[] {
  const needle = searchText(query);
  const hasDeviceFilter = deviceFilter !== "all";
  const filteringAccounts = needle !== "" || stateFilter !== "all";
  const groups: FilteredDeviceTreeGroup[] = [];

  for (const node of nodes) {
    if (hasDeviceFilter && node.nodeId !== deviceFilter) continue;
    const deviceLabel = formatDeviceGroupLabel(node, locale);
    const deviceMatchesQuery = needle !== ""
      && searchText(`${deviceLabel} ${node.displayName} ${node.nodeId}`).includes(needle);
    const bots: FilteredBotTreeNode[] = [];

    for (const account of node.accounts) {
      if (!matchesChannelStateFilter(account, stateFilter)) continue;
      if (needle === "") {
        bots.push({ account, matchedByConversation: false, visibleConversations: undefined });
        continue;
      }

      const key = selectionKey(node.nodeId, account.connectionToken);
      const loadedItems = conversationsByBot[key]?.items ?? conversationsByBot[account.connectionToken]?.items ?? [];
      const matchedConversations = loadedItems.length > 0
        ? filterChatConversations(loadedItems, query, locale)
        : [];

      if (deviceMatchesQuery) {
        bots.push({
          account,
          matchedByConversation: matchedConversations.length > 0,
          visibleConversations: undefined,
        });
        continue;
      }

      const botMatches = filterChannelAccounts([account], locale, query, stateFilter).length > 0;
      if (botMatches) {
        bots.push({
          account,
          matchedByConversation: matchedConversations.length > 0,
          visibleConversations: undefined,
        });
      } else if (matchedConversations.length > 0) {
        bots.push({
          account,
          matchedByConversation: true,
          visibleConversations: matchedConversations,
        });
      }
    }

    if (!filteringAccounts || bots.length > 0 || (deviceMatchesQuery && stateFilter === "all")) {
      groups.push({ node, bots });
    }
  }

  return groups;
}

interface BotTargetInfo {
  readonly node: MeshChannelNode;
  readonly account: MeshChannelAccount;
  readonly target: ChannelChatTarget;
  readonly targetKey: string;
}

function buildTargetKey(target: ChannelChatTarget): string {
  if (target.mode === "http") return `http::${target.nodeId}::${target.connectionToken}`;
  if (target.mode === "local-fallback") return `local::${target.connectionToken}`;
  return target.mode;
}

function computeBotTarget(
  node: MeshChannelNode,
  account: MeshChannelAccount,
  meshOverviewLoading: boolean,
): BotTargetInfo {
  const needsMeshResolution = node.isSelf
    && (node.nodeId === "local"
      || (account.meshConnectionToken === undefined && account.connectionToken.startsWith("chm1_")));
  const target = resolveChannelChatTarget(node, account, {
    meshOverviewLoading: needsMeshResolution && meshOverviewLoading,
  });
  return { node, account, target, targetKey: buildTargetKey(target) };
}

export interface UseChannelTreeConversationsOptions {
  readonly devices: readonly MeshChannelNode[];
  readonly expandedBotKeys: readonly string[];
  readonly meshOverviewLoading: boolean;
  readonly manager: ChannelManagerV2;
  readonly initialConversationsByBot?: Readonly<Record<string, BotConversationsState>> | undefined;
}

export interface UseChannelTreeConversationsResult {
  readonly conversationsByBot: Readonly<Record<string, BotConversationsState>>;
  readonly refreshBot: (botKey: string, silent?: boolean) => void;
  readonly loadMoreBot: (botKey: string) => void;
}

/**
 * Lazily loads Level-3 conversations for expanded bots in the 3-level Channel tree,
 * waiting cleanly for `meshOverview` (`chm_...`) on self nodes, falling back to local
 * `ChannelManagerV10` on older Hosts, and revalidating expanded bots in the background.
 */
export function useChannelTreeConversations({
  devices,
  expandedBotKeys,
  meshOverviewLoading,
  manager,
  initialConversationsByBot,
}: UseChannelTreeConversationsOptions): UseChannelTreeConversationsResult {
  const localManager = manager as Partial<ChannelManagerV10>;
  const [rawStateByBot, setRawStateByBot] = useState<Readonly<Record<string, BotConversationsState>>>(
    () => initialConversationsByBot ?? {},
  );

  const stateRef = useRef(rawStateByBot);
  stateRef.current = rawStateByBot;

  const controllersRef = useRef(new Map<string, AbortController>());
  const inFlightRef = useRef(new Set<string>());

  const targetsByKey = useMemo(() => {
    const map = new Map<string, BotTargetInfo>();
    for (const node of devices) {
      for (const account of node.accounts) {
        const key = selectionKey(node.nodeId, account.connectionToken);
        map.set(key, computeBotTarget(node, account, meshOverviewLoading));
      }
    }
    return map;
  }, [devices, meshOverviewLoading]);

  const targetsRef = useRef(targetsByKey);
  targetsRef.current = targetsByKey;

  const loadBotConversations = useCallback(async (
    botKey: string,
    options: { readonly cursor?: string; readonly silent?: boolean } = {},
  ) => {
    const info = targetsRef.current.get(botKey);
    if (!info || info.target.mode === "offline" || info.target.mode === "awaiting-mesh") return;
    const { node, account, target, targetKey } = info;
    const silent = options.silent === true;
    const cursor = options.cursor;
    if (silent && inFlightRef.current.has(botKey)) return;
    if (!silent) controllersRef.current.get(botKey)?.abort();

    const controller = new AbortController();
    controllersRef.current.set(botKey, controller);
    inFlightRef.current.add(botKey);

    if (!silent) {
      setRawStateByBot(current => {
        const prev = current[botKey] ?? EMPTY_BOT_CONVERSATIONS_STATE;
        return {
          ...current,
          [botKey]: {
            ...prev,
            loading: cursor === undefined,
            loadingMore: cursor !== undefined,
            failed: false,
            targetKey,
          },
        };
      });
    }

    const runLocalFallback = async (): Promise<boolean> => {
      if (!node.isSelf || typeof localManager.conversationPage !== "function") return false;
      const localPage = await localManager.conversationPage({
        connectionToken: account.connectionToken,
        limit: 50,
        ...(cursor === undefined ? {} : { afterCursor: cursor }),
      }, controller.signal);
      if (controller.signal.aborted) return true;
      const mapped = localPage.conversations.map(mapLocalConversationItem);
      setRawStateByBot(current => {
        const prev = current[botKey] ?? EMPTY_BOT_CONVERSATIONS_STATE;
        const items = cursor
          ? [...new Map([...prev.items, ...mapped].map(item => [item.conversationId, item])).values()]
          : mapped;
        return {
          ...current,
          [botKey]: {
            items,
            ...(localPage.nextCursor === undefined ? {} : { nextCursor: localPage.nextCursor }),
            loading: false,
            loadingMore: false,
            loaded: true,
            failed: false,
            unsupported: false,
            usingLocalFallback: true,
            targetKey,
          },
        };
      });
      return true;
    };

    try {
      if (target.mode === "local-fallback") {
        const loaded = await runLocalFallback();
        if (!controller.signal.aborted && !loaded) {
          setRawStateByBot(current => ({
            ...current,
            [botKey]: {
              items: [],
              loading: false,
              loadingMore: false,
              loaded: true,
              failed: false,
              unsupported: true,
              usingLocalFallback: false,
              targetKey,
            },
          }));
        }
        return;
      }

      const page = await fetchChannelConversations(target.nodeId, target.connectionToken, {
        limit: 30,
        ...(cursor === undefined ? {} : { cursor }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      if (page.unsupported) {
        const loaded = await runLocalFallback();
        if (!controller.signal.aborted && !loaded) {
          setRawStateByBot(current => ({
            ...current,
            [botKey]: {
              items: [],
              loading: false,
              loadingMore: false,
              loaded: true,
              failed: false,
              unsupported: true,
              usingLocalFallback: false,
              targetKey,
            },
          }));
        }
        return;
      }

      setRawStateByBot(current => {
        const prev = current[botKey] ?? EMPTY_BOT_CONVERSATIONS_STATE;
        const items = cursor
          ? [...new Map([...prev.items, ...page.items].map(item => [item.conversationId, item])).values()]
          : page.items;
        return {
          ...current,
          [botKey]: {
            items,
            ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }),
            loading: false,
            loadingMore: false,
            loaded: true,
            failed: false,
            unsupported: false,
            usingLocalFallback: false,
            targetKey,
          },
        };
      });
    } catch {
      if (!controller.signal.aborted && !silent) {
        setRawStateByBot(current => {
          const prev = current[botKey] ?? EMPTY_BOT_CONVERSATIONS_STATE;
          return {
            ...current,
            [botKey]: {
              ...prev,
              loading: false,
              loadingMore: false,
              loaded: true,
              failed: true,
              targetKey,
            },
          };
        });
      }
    } finally {
      if (controllersRef.current.get(botKey) === controller) {
        inFlightRef.current.delete(botKey);
      }
    }
  }, [localManager]);

  const expandedSignature = useMemo(
    () =>
      [...expandedBotKeys]
        .sort()
        .map(key => `${key}=${targetsByKey.get(key)?.targetKey ?? "missing"}`)
        .join("|"),
    [expandedBotKeys, targetsByKey],
  );

  // Lazily fetch conversations whenever a bot expands or its resolved mesh target upgrades (e.g. local -> chm_...).
  useEffect(() => {
    for (const botKey of expandedBotKeys) {
      const info = targetsRef.current.get(botKey);
      if (!info || info.target.mode === "offline" || info.target.mode === "awaiting-mesh") continue;
      const existing = stateRef.current[botKey];
      if (initialConversationsByBot?.[botKey] !== undefined && existing?.loaded) continue;
      if (
        !existing || existing.targetKey !== info.targetKey
        || (!existing.loaded && !existing.loading && !existing.failed)
      ) {
        void loadBotConversations(botKey);
      }
    }
  }, [expandedSignature, initialConversationsByBot, loadBotConversations]);

  // Revalidate all currently expanded bots in the background while visible.
  useAutoRevalidate(
    expandedBotKeys.length > 0 && initialConversationsByBot === undefined,
    () => {
      for (const botKey of expandedBotKeys) {
        const info = targetsRef.current.get(botKey);
        const existing = stateRef.current[botKey];
        if (!info || (info.target.mode !== "http" && info.target.mode !== "local-fallback")) continue;
        if (existing?.unsupported) continue;
        void loadBotConversations(botKey, { silent: true });
      }
    },
    { intervalMs: DEFAULT_AUTO_REVALIDATE_INTERVAL_MS, revalidateOnMount: false },
  );

  useEffect(() => () => {
    for (const controller of controllersRef.current.values()) controller.abort();
    controllersRef.current.clear();
    inFlightRef.current.clear();
  }, []);

  // Merge synthetic awaiting-mesh loading state so SSR & initial mount show loading cleanly before meshOverview arrives.
  const conversationsByBot = useMemo(() => {
    const result: Record<string, BotConversationsState> = { ...rawStateByBot };
    for (const [botKey, info] of targetsByKey.entries()) {
      const existing = result[botKey];
      if (info.target.mode === "awaiting-mesh" && !existing?.loaded) {
        result[botKey] = {
          ...(existing ?? EMPTY_BOT_CONVERSATIONS_STATE),
          loading: true,
        };
      }
    }
    return result;
  }, [rawStateByBot, targetsByKey]);

  const refreshBot = useCallback((botKey: string, silent = false) => {
    void loadBotConversations(botKey, { silent });
  }, [loadBotConversations]);

  const loadMoreBot = useCallback((botKey: string) => {
    const cursor = stateRef.current[botKey]?.nextCursor;
    if (cursor) void loadBotConversations(botKey, { cursor });
  }, [loadBotConversations]);

  return { conversationsByBot, refreshBot, loadMoreBot };
}
