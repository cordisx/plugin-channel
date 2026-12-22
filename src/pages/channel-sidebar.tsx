import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Button, Icon } from "cordisx/ui";
import type { MeshChannelConversationItem } from "../channel-chat-api.js";
import {
  type BotConversationsState,
  botTreeKey,
  buildCollapsedSelectedPath,
  type ChannelTreeDepth,
  type FilteredBotTreeNode,
  type FilteredDeviceTreeGroup,
} from "../channel-tree-conversations.js";
import { canonicalBotOrderId, sortWithPinAndTreeOrder } from "../channel-tree-order.js";
import { resolveBrandIcon, resolveIconButton, resolveNavTree } from "../host-workspace.js";
import { copy } from "../locales.js";
import { formatDeviceGroupLabel, type MeshChannelNode } from "../mesh-channels.js";
import {
  connectionDisplayName,
  connectionSummaryText,
  connectionToggleOperation,
  EMPTY_PINNED_ITEMS,
  findBotPinIndex,
  findConversationPinIndex,
  readCollapsedDevices,
  sortByPinOrder,
  writeCollapsedDevices,
} from "../workspace-model.js";
import { ChannelSidebarActiveFilters, ChannelSidebarSearchPanel } from "./channel-sidebar-filter.js";
import type { ChannelSidebarProps } from "./channel-sidebar-props.js";
export type { ChannelSidebarProps } from "./channel-sidebar-props.js";
import {
  ChannelConversationTreeLeaf,
  ChannelSidebarHeader,
  ChannelTreeGroupRow,
  ConnectionBotVisual,
  DeviceFolderVisual,
  TreeRowActionButton,
  useChannelTreeDrag,
} from "./channel-sidebar-tree.js";
import {
  ChannelTreeContextMenu,
  type ChannelTreeContextMenuState,
  type ChannelTreeMenuHandlers,
  ChannelTreeMoreButton,
} from "./channel-tree-menu.js";

interface FlatConversationEntry {
  readonly key: string;
  readonly nodeId: string | undefined;
  readonly connectionToken: string;
  readonly conversationId: string;
}

type ActiveTreeMenu =
  | { readonly source: "trigger"; readonly key: string }
  | { readonly source: "context"; readonly menu: ChannelTreeContextMenuState };

export function ChannelSidebar({
  accounts,
  totalCount,
  selectedToken,
  selectedNodeId,
  selectedConversationId,
  paneMode = "chat",
  devices,
  allDevices,
  hiddenNodeIds = [],
  pinnedItems = EMPTY_PINNED_ITEMS,
  treeOrder: controlledTreeOrder,
  onTreeOrderChange,
  onTogglePinDevice,
  onTogglePinBot,
  onTogglePinConversation,
  onHideDevice,
  onToggleDeviceHidden,
  onShowAllDevices,
  deviceGroups,
  treeGroups,
  flatBotNodes,
  groupedByDevice = false,
  treeDepth,
  conversationsByBot,
  expandedBots,
  onBotExpandedChange,
  onSelectConversation,
  onOpenBotSettings,
  onReconnectBot,
  onToggleBotConnection,
  canReconnectBot,
  botToggleOperation,
  onOpenConversationSettings,
  onRetryBotConversations,
  onLoadMoreBotConversations,
  locale,
  query,
  onQueryChange,
  stateFilter,
  onStateFilterChange,
  deviceFilter = "all",
  onDeviceFilterChange,
  defaultFilterTrayOpen = false,
  searchOpen: controlledSearchOpen,
  onSearchOpenChange,
  headerHosted,
  canCreate,
  onCreate,
  canCreateOnDevice,
  canOpenSettings,
  settingsLabelKey,
  onOpenSettings,
  onSelect,
  onCollapseList,
}: ChannelSidebarProps) {
  const HostNavTree = useMemo(() => resolveNavTree(), []);
  const HostIconButton = useMemo(() => resolveIconButton(), []);
  const HostBrandIcon = useMemo(() => resolveBrandIcon(), []);
  const { treeOrder, bindGroupDrag } = useChannelTreeDrag({
    controlledOrder: controlledTreeOrder,
    onOrderChange: onTreeOrderChange,
  });

  const [uncontrolledSearchOpen, setUncontrolledSearchOpen] = useState(false);
  const searchOpen = controlledSearchOpen ?? uncontrolledSearchOpen;
  const setSearchOpen = (next: boolean) => {
    if (controlledSearchOpen === undefined) setUncontrolledSearchOpen(next);
    onSearchOpenChange?.(next);
  };

  const [filterTrayOpen, setFilterTrayOpen] = useState(defaultFilterTrayOpen);
  const [collapsedDevices, setCollapsedDevices] = useState<Readonly<Record<string, boolean>>>(() =>
    readCollapsedDevices()
  );
  const [uncontrolledExpandedBots, setUncontrolledExpandedBots] = useState<Readonly<Record<string, boolean>>>({});
  const [activeTreeMenu, setActiveTreeMenu] = useState<ActiveTreeMenu | undefined>(undefined);
  const sidebarRef = useRef<HTMLElement>(null);
  const searchPanelRef = useRef<HTMLDivElement>(null);
  const leafRefs = useRef(new Map<string, HTMLButtonElement>());

  const treeMenuHandlers: ChannelTreeMenuHandlers = {
    onTogglePinDevice,
    onTogglePinBot,
    onTogglePinConversation,
    onHideDevice,
    onCreateOnDevice: onCreate,
    onReconnectBot,
    onToggleBotConnection,
    onOpenConversationSettings,
  };

  const isTriggerMenuOpen = (key: string): boolean =>
    activeTreeMenu?.source === "trigger" && activeTreeMenu.key === key;

  const setTriggerMenuOpen = (key: string, nextOpen: boolean) => {
    setActiveTreeMenu(current => {
      if (nextOpen) return { source: "trigger", key };
      if (current?.source === "trigger" && current.key === key) return undefined;
      return current;
    });
  };

  const openContextMenu = (menu: ChannelTreeContextMenuState) => {
    const sidebarRect = sidebarRef.current?.getBoundingClientRect?.();
    const anchorX = sidebarRect ? menu.x - sidebarRect.left : menu.x;
    const anchorY = sidebarRect ? menu.y - sidebarRect.top : menu.y;
    setActiveTreeMenu({ source: "context", menu: { ...menu, anchorX, anchorY } });
  };

  const contextMenu = activeTreeMenu?.source === "context" ? activeTreeMenu.menu : undefined;

  const trimmedQuery = query.trim();
  const hasTextFilter = trimmedQuery !== "";
  const hasStateFilter = stateFilter !== "all";
  const hasDeviceFilter = groupedByDevice && deviceFilter !== "all";
  const hasFilter = hasTextFilter || hasStateFilter || hasDeviceFilter;
  const availableDevices = devices ?? treeGroups?.map(group => group.node) ?? deviceGroups?.map(group => group.node);
  const discoveredDevices = allDevices ?? availableDevices;
  const allDevicesHidden = discoveredDevices !== undefined
    && discoveredDevices.length > 0
    && availableDevices !== undefined
    && availableDevices.length === 0;
  const localDeviceNode = availableDevices?.find(device => device.isSelf) ?? availableDevices?.[0];
  const resolvedTreeDepth: ChannelTreeDepth = treeDepth
    ?? (groupedByDevice ? 3 : totalCount === 1 ? 1 : 2);

  useEffect(() => {
    if (!searchOpen || typeof requestAnimationFrame !== "function") return;
    const frame = requestAnimationFrame(() => {
      searchPanelRef.current?.querySelector<HTMLInputElement>("input")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [searchOpen]);

  const effectiveTreeGroups: readonly FilteredDeviceTreeGroup[] | undefined = useMemo(() => {
    const rawGroups: readonly FilteredDeviceTreeGroup[] | undefined = treeGroups
      ?? deviceGroups?.map(group => ({
        node: group.node,
        bots: group.accounts.map(account => ({
          account,
          matchedByConversation: false,
          visibleConversations: undefined,
        })),
      }));
    if (!rawGroups) return undefined;
    const sortedDevices = sortWithPinAndTreeOrder(rawGroups, {
      getId: group => group.node.nodeId,
      getPinIndex: group => pinnedItems.devices.indexOf(group.node.nodeId),
      savedOrder: treeOrder.devices,
    });
    return sortedDevices.map(group => ({
      ...group,
      bots: sortWithPinAndTreeOrder(group.bots, {
        getId: bot => canonicalBotOrderId(bot.account),
        getFallbackId: bot => bot.account.connectionToken,
        getPinIndex: bot => findBotPinIndex(pinnedItems, group.node.nodeId, bot.account),
        savedOrder: treeOrder.botsByDevice[group.node.nodeId] ?? [],
      }),
    }));
  }, [treeGroups, deviceGroups, pinnedItems, treeOrder]);

  const effectiveFlatBots: readonly FilteredBotTreeNode[] = useMemo(() => {
    const rawBots: readonly FilteredBotTreeNode[] = flatBotNodes
      ?? accounts.map(account => ({
        account,
        matchedByConversation: false,
        visibleConversations: undefined,
      }));
    const effectiveNodeId = localDeviceNode?.nodeId ?? selectedNodeId ?? "local";
    return sortWithPinAndTreeOrder(rawBots, {
      getId: bot => canonicalBotOrderId(bot.account),
      getFallbackId: bot => bot.account.connectionToken,
      getPinIndex: bot => findBotPinIndex(pinnedItems, effectiveNodeId, bot.account),
      savedOrder: treeOrder.botsByDevice[effectiveNodeId] ?? [],
    });
  }, [flatBotNodes, accounts, pinnedItems, treeOrder, localDeviceNode?.nodeId, selectedNodeId]);

  const isDeviceExpanded = (nodeId: string): boolean => hasFilter || !collapsedDevices[nodeId];

  const setDeviceExpanded = (nodeId: string, expanded: boolean) => {
    setCollapsedDevices(current => {
      const next = { ...current, [nodeId]: !expanded };
      writeCollapsedDevices(next);
      return next;
    });
  };

  const isBotSelected = (account: ChannelManagerAccountV4, nodeId: string | undefined): boolean => {
    if (account.connectionToken !== selectedToken) return false;
    if (nodeId !== undefined && selectedNodeId !== undefined) return nodeId === selectedNodeId;
    return true;
  };

  const lookupBotState = (
    connectionToken: string,
    nodeId: string | undefined,
  ): BotConversationsState | undefined => {
    if (!conversationsByBot) return undefined;
    const effectiveNodeId = nodeId ?? localDeviceNode?.nodeId ?? selectedNodeId;
    if (effectiveNodeId !== undefined) {
      const scoped = conversationsByBot[botTreeKey(effectiveNodeId, connectionToken)];
      if (scoped !== undefined) return scoped;
    }
    return conversationsByBot[connectionToken];
  };

  const isBotExpanded = (botNode: FilteredBotTreeNode, nodeId: string | undefined): boolean => {
    if (hasTextFilter && botNode.matchedByConversation) return true;
    const effectiveNodeId = nodeId ?? localDeviceNode?.nodeId;
    const scopedKey = botTreeKey(effectiveNodeId, botNode.account.connectionToken);
    const localKey = botTreeKey(nodeId, botNode.account.connectionToken);
    if (expandedBots !== undefined) {
      if (scopedKey in expandedBots) return Boolean(expandedBots[scopedKey]);
      if (localKey in expandedBots) return Boolean(expandedBots[localKey]);
      if (botNode.account.connectionToken in expandedBots) {
        return Boolean(expandedBots[botNode.account.connectionToken]);
      }
    }
    if (scopedKey in uncontrolledExpandedBots) return Boolean(uncontrolledExpandedBots[scopedKey]);
    if (localKey in uncontrolledExpandedBots) return Boolean(uncontrolledExpandedBots[localKey]);
    return isBotSelected(botNode.account, nodeId);
  };

  const handleToggleBot = (account: ChannelManagerAccountV4, nodeId: string | undefined, expanded: boolean) => {
    const key = botTreeKey(nodeId, account.connectionToken);
    if (onBotExpandedChange) {
      onBotExpandedChange(account.connectionToken, expanded, nodeId);
      return;
    }
    setUncontrolledExpandedBots(current => ({ ...current, [key]: expanded }));
    onSelect(account.connectionToken, nodeId);
  };

  const visibleBotConversations = (
    botNode: FilteredBotTreeNode,
    nodeId: string | undefined,
  ): readonly MeshChannelConversationItem[] => {
    const items = botNode.visibleConversations !== undefined
      ? botNode.visibleConversations
      : (lookupBotState(botNode.account.connectionToken, nodeId)?.items ?? []);
    const effectiveNodeId = nodeId ?? localDeviceNode?.nodeId ?? selectedNodeId ?? "local";
    return sortByPinOrder(
      items,
      conv => findConversationPinIndex(pinnedItems, effectiveNodeId, botNode.account, conv.conversationId),
    );
  };

  const findSelectedConversation = (
    botNode: FilteredBotTreeNode,
    nodeId: string | undefined,
  ): MeshChannelConversationItem | undefined => {
    if (paneMode === "settings" || !selectedConversationId) return undefined;
    if (!isBotSelected(botNode.account, nodeId)) return undefined;
    return visibleBotConversations(botNode, nodeId).find(item => item.conversationId === selectedConversationId)
      ?? lookupBotState(botNode.account.connectionToken, nodeId)?.items.find(
        item => item.conversationId === selectedConversationId,
      );
  };

  const flatLeaves: FlatConversationEntry[] = [];
  const collectLeaves = (bots: readonly FilteredBotTreeNode[], nodeId: string | undefined, forceExpanded = false) => {
    for (const botNode of bots) {
      if (!forceExpanded && !isBotExpanded(botNode, nodeId)) continue;
      const items = visibleBotConversations(botNode, nodeId);
      const bKey = botTreeKey(nodeId, botNode.account.connectionToken);
      for (const item of items) {
        flatLeaves.push({
          key: `${bKey}::${item.conversationId}`,
          nodeId,
          connectionToken: botNode.account.connectionToken,
          conversationId: item.conversationId,
        });
      }
    }
  };
  if (resolvedTreeDepth === 3 && effectiveTreeGroups) {
    for (const group of effectiveTreeGroups) {
      if (!isDeviceExpanded(group.node.nodeId)) continue;
      collectLeaves(group.bots, group.node.nodeId);
    }
  } else {
    collectLeaves(effectiveFlatBots, undefined, resolvedTreeDepth === 1);
  }

  const handleLeafKeyDown = (event: KeyboardEvent<HTMLButtonElement>, leafKey: string) => {
    if (flatLeaves.length <= 1) return;
    const currentIndex = flatLeaves.findIndex(item => item.key === leafKey);
    if (currentIndex < 0) return;
    const nextIndex = event.key === "ArrowDown"
      ? (currentIndex + 1) % flatLeaves.length
      : event.key === "ArrowUp"
      ? (currentIndex - 1 + flatLeaves.length) % flatLeaves.length
      : event.key === "Home"
      ? 0
      : event.key === "End"
      ? flatLeaves.length - 1
      : undefined;
    if (nextIndex === undefined) return;
    event.preventDefault();
    const target = flatLeaves[nextIndex];
    if (!target) return;
    leafRefs.current.get(target.key)?.focus({ preventScroll: true });
    if (onSelectConversation) {
      onSelectConversation(target.connectionToken, target.conversationId, target.nodeId);
    } else {
      onSelect(target.connectionToken, target.nodeId);
    }
  };

  const clearFilters = () => {
    onQueryChange("");
    onStateFilterChange("all");
    onDeviceFilterChange?.("all");
  };

  const renderBotChildren = (
    botNode: FilteredBotTreeNode,
    nodeId: string | undefined,
    deviceNode: MeshChannelNode | undefined,
  ) => {
    const { account } = botNode;
    const isOfflineNode = deviceNode !== undefined && !deviceNode.isSelf && !deviceNode.online;
    if (isOfflineNode) {
      return (
        <p className="cxc-tree-group-empty" data-channel-bot-status-leaf="offline">
          {copy(locale, "device.offline")}
        </p>
      );
    }

    const botState = lookupBotState(account.connectionToken, nodeId);
    const items = visibleBotConversations(botNode, nodeId);
    const bKey = botTreeKey(nodeId ?? localDeviceNode?.nodeId ?? selectedNodeId, account.connectionToken);

    if (botState?.unsupported) {
      return (
        <p className="cxc-tree-group-empty" data-channel-bot-status-leaf="unsupported">
          {copy(locale, "chat.tree.upgrade")}
        </p>
      );
    }

    if (items.length === 0) {
      if (botState?.loading) {
        return (
          <p className="cxc-tree-group-empty" data-channel-bot-status-leaf="loading" aria-busy="true">
            {copy(locale, "chat.tree.loading")}
          </p>
        );
      }
      if (botState?.failed) {
        return (
          <div className="cxc-tree-status-leaf-row" data-channel-bot-status-leaf="failed">
            <span className="cxc-tree-status-leaf-text">{copy(locale, "chat.tree.failed")}</span>
            {onRetryBotConversations
              ? (
                <button
                  type="button"
                  className="cxc-tree-status-retry-btn"
                  onClick={() => onRetryBotConversations(bKey)}
                >
                  {copy(locale, "configuration.retry")}
                </button>
              )
              : null}
          </div>
        );
      }
      return (
        <p className="cxc-tree-group-empty" data-channel-bot-status-leaf="empty">
          {copy(locale, hasTextFilter ? "chat.conversations.no-match" : "chat.tree.empty")}
        </p>
      );
    }

    const effectiveNodeId = nodeId ?? localDeviceNode?.nodeId ?? selectedNodeId ?? "local";

    return (
      <>
        {items.map(conversation => {
          const leafKey = `${botTreeKey(nodeId, account.connectionToken)}::${conversation.conversationId}`;
          const selected = isBotSelected(account, nodeId)
            && paneMode !== "settings"
            && selectedConversationId === conversation.conversationId;
          const isConvPinned = findConversationPinIndex(
            pinnedItems,
            effectiveNodeId,
            account,
            conversation.conversationId,
          ) >= 0;
          const convMenuKey = `conv:${effectiveNodeId}:${account.connectionToken}:${conversation.conversationId}`;
          const isConvPopoverOpen = isTriggerMenuOpen(convMenuKey);
          const isConvContextOpen = contextMenu?.kind === "conversation"
            && contextMenu.conversationId === conversation.conversationId
            && contextMenu.connectionToken === account.connectionToken
            && (contextMenu.nodeId ?? effectiveNodeId) === effectiveNodeId;
          const isConvMenuOpen = isConvPopoverOpen || isConvContextOpen;
          const hasConvMenu = onTogglePinConversation !== undefined || onOpenConversationSettings !== undefined;
          const convMoreAction = hasConvMenu
            ? (
              <ChannelTreeMoreButton
                open={isConvPopoverOpen}
                expanded={isConvMenuOpen}
                onOpenChange={nextOpen => setTriggerMenuOpen(convMenuKey, nextOpen)}
                itemLabel={conversation.title}
                spec={{
                  kind: "conversation",
                  nodeId,
                  connectionToken: account.connectionToken,
                  conversationId: conversation.conversationId,
                  pinned: isConvPinned,
                }}
                locale={locale}
                handlers={treeMenuHandlers}
                dataConversationMore={conversation.conversationId}
                dataNodeId={nodeId}
              />
            )
            : undefined;
          return (
            <ChannelConversationTreeLeaf
              key={leafKey}
              HostNavTree={HostNavTree}
              locale={locale}
              account={account}
              conversation={conversation}
              nodeId={nodeId}
              selected={selected}
              pinned={isConvPinned}
              menuOpen={isConvMenuOpen}
              onRef={node => {
                if (node === null) leafRefs.current.delete(leafKey);
                else leafRefs.current.set(leafKey, node);
              }}
              onSelect={() => {
                if (onSelectConversation) {
                  onSelectConversation(account.connectionToken, conversation.conversationId, nodeId);
                } else {
                  onSelect(account.connectionToken, nodeId);
                }
              }}
              onKeyDown={event => handleLeafKeyDown(event, leafKey)}
              moreAction={convMoreAction}
              onContextMenu={hasConvMenu
                ? event => {
                  event.preventDefault();
                  event.stopPropagation();
                  openContextMenu({
                    kind: "conversation",
                    x: event.clientX,
                    y: event.clientY,
                    nodeId,
                    connectionToken: account.connectionToken,
                    conversationId: conversation.conversationId,
                    pinned: isConvPinned,
                  });
                }
                : undefined}
            />
          );
        })}
        {botNode.visibleConversations === undefined && botState?.nextCursor && onLoadMoreBotConversations
          ? (
            <button
              type="button"
              className="cxc-tree-load-more-btn"
              disabled={botState.loadingMore}
              data-channel-bot-load-more={bKey}
              onClick={() => onLoadMoreBotConversations(bKey)}
            >
              {copy(locale, botState.loadingMore ? "logs.loading-more" : "logs.load-more")}
            </button>
          )
          : null}
      </>
    );
  };

  const renderBotGroup = (
    botNode: FilteredBotTreeNode,
    nodeId: string | undefined,
    deviceNode: MeshChannelNode | undefined,
    siblingBots: readonly FilteredBotTreeNode[],
  ) => {
    const { account } = botNode;
    const bKey = botTreeKey(nodeId, account.connectionToken);
    const effectiveNodeId = nodeId ?? localDeviceNode?.nodeId ?? selectedNodeId ?? "local";
    const expanded = isBotExpanded(botNode, nodeId);
    const selected = isBotSelected(account, nodeId);
    const selectedConversation = selected ? findSelectedConversation(botNode, nodeId) : undefined;
    const isBotPinned = findBotPinIndex(pinnedItems, effectiveNodeId, account) >= 0;
    const botMenuKey = `bot:${effectiveNodeId}:${account.connectionToken}`;
    const isBotPopoverOpen = isTriggerMenuOpen(botMenuKey);
    const isBotContextOpen = contextMenu?.kind === "bot"
      && contextMenu.connectionToken === account.connectionToken
      && (contextMenu.nodeId ?? effectiveNodeId) === effectiveNodeId;
    const isBotMenuOpen = isBotPopoverOpen || isBotContextOpen;
    const title = connectionDisplayName(account, locale);
    const parentDeviceLabel = nodeId !== undefined && deviceNode
      ? formatDeviceGroupLabel(deviceNode, locale)
      : undefined;
    const botCollapsedPath = !expanded && selectedConversation
      ? buildCollapsedSelectedPath(
        [title, selectedConversation.title],
        [parentDeviceLabel, title, selectedConversation.title],
      )
      : undefined;
    const tooltip = `${title} · ${connectionSummaryText(account, locale)}`;
    const settingsLabel = copy(locale, "chat.open-settings");
    const settingsBtn = onOpenBotSettings
      ? (
        <TreeRowActionButton
          icon={<Icon name="host:settings" className="cxc-tree-action-icon" />}
          label={settingsLabel}
          title={settingsLabel}
          active={selected && paneMode === "settings"}
          dataBotSettings={account.connectionToken}
          {...(nodeId === undefined ? {} : { dataNodeId: nodeId })}
          onClick={event => {
            event.stopPropagation();
            onOpenBotSettings(account.connectionToken, nodeId);
          }}
        />
      )
      : undefined;
    const defaultCanReconnect = account.availableOperations.includes("connection.reconnect")
      && account.connectionState !== "disabled"
      && account.connectionState !== "stopped"
      && (deviceNode === undefined || deviceNode.isSelf || (deviceNode.online && deviceNode.remoteWritable !== false));
    const canReconnect = canReconnectBot ? canReconnectBot(account, deviceNode) : defaultCanReconnect;
    const defaultToggleOp = (() => {
      const op = connectionToggleOperation(account);
      return account.availableOperations.includes(op) ? op : undefined;
    })();
    const toggleOp = botToggleOperation ? botToggleOperation(account, deviceNode) : defaultToggleOp;
    const hasBotMenu = onTogglePinBot !== undefined
      || (canReconnect && onReconnectBot !== undefined)
      || (toggleOp !== undefined && onToggleBotConnection !== undefined);
    const moreBotBtn = hasBotMenu
      ? (
        <ChannelTreeMoreButton
          open={isBotPopoverOpen}
          expanded={isBotMenuOpen}
          onOpenChange={nextOpen => setTriggerMenuOpen(botMenuKey, nextOpen)}
          itemLabel={title}
          spec={{
            kind: "bot",
            nodeId,
            connectionToken: account.connectionToken,
            pinned: isBotPinned,
            canReconnect,
            toggleOperation: toggleOp,
          }}
          locale={locale}
          handlers={treeMenuHandlers}
          dataBotMore={account.connectionToken}
          dataNodeId={nodeId}
        />
      )
      : undefined;
    const botActionCount = (settingsBtn ? 1 : 0) + (moreBotBtn ? 1 : 0);
    const botActions = botActionCount > 0
      ? (
        <div
          className="cxc-group-actions-slot"
          role="group"
          aria-label={copy(locale, "tree.group-actions")}
          data-open={isBotMenuOpen ? "true" : undefined}
        >
          {settingsBtn}
          {moreBotBtn}
        </div>
      )
      : undefined;
    const handleBotContextMenu = hasBotMenu
      ? (event: { preventDefault: () => void; stopPropagation: () => void; clientX: number; clientY: number }) => {
        event.preventDefault();
        event.stopPropagation();
        openContextMenu({
          kind: "bot",
          x: event.clientX,
          y: event.clientY,
          nodeId,
          connectionToken: account.connectionToken,
          pinned: isBotPinned,
          canReconnect,
          toggleOperation: toggleOp,
        });
      }
      : undefined;

    const botOrderId = canonicalBotOrderId(account);
    const botDragBindings = siblingBots.length > 1
      ? bindGroupDrag(
        { kind: "bot", id: botOrderId, scopeNodeId: effectiveNodeId, pinned: isBotPinned },
        siblingBots.map(item => canonicalBotOrderId(item.account)),
        candidateId =>
          siblingBots.some(item =>
            canonicalBotOrderId(item.account) === candidateId
            && findBotPinIndex(pinnedItems, effectiveNodeId, item.account) >= 0
          ),
      )
      : undefined;

    return (
      <ChannelTreeGroupRow
        key={bKey}
        HostNavTree={HostNavTree}
        locale={locale}
        id={bKey}
        label={title}
        title={tooltip}
        icon={
          <ConnectionBotVisual account={account} HostBrandIcon={HostBrandIcon} pinned={isBotPinned} locale={locale} />
        }
        expanded={expanded}
        active={selected}
        collapsedPath={botCollapsedPath}
        pinned={isBotPinned}
        actions={botActions}
        actionCount={botActionCount}
        menuOpen={isBotMenuOpen}
        dragBindings={botDragBindings}
        className="cxc-channel-bot-group"
        headerClassName="cxc-tree-bot-header"
        toggleClassName="cxc-tree-bot-toggle"
        dataAttributes={{
          "data-channel-bot-group": "true",
          "data-connection-token": account.connectionToken,
          ...(nodeId === undefined ? {} : { "data-node-id": nodeId }),
          "data-selected": selected ? "true" : undefined,
        }}
        toggleDataAttributes={{
          "data-selected": selected ? "true" : undefined,
          "data-connection-token": account.connectionToken,
          ...(nodeId === undefined ? {} : { "data-node-id": nodeId }),
        }}
        onExpandedChange={next => handleToggleBot(account, nodeId, next)}
        onContextMenu={handleBotContextMenu}
      >
        {expanded ? renderBotChildren(botNode, nodeId, deviceNode) : null}
      </ChannelTreeGroupRow>
    );
  };

  const renderDeviceGroup = ({ node, bots }: FilteredDeviceTreeGroup) => {
    const expanded = isDeviceExpanded(node.nodeId);
    const deviceLabel = formatDeviceGroupLabel(node, locale);
    const allowAdd = canCreateOnDevice ? canCreateOnDevice(node) : (canCreate && node.online);
    const addLabel = `${copy(locale, "device.add-connection")} (${deviceLabel})`;
    const addTitle = allowAdd
      ? addLabel
      : copy(locale, node.online ? "create.unavailable" : "device.offline");
    const selectedBotNode = bots.find(bot => isBotSelected(bot.account, node.nodeId));
    const groupHasSelected = selectedBotNode !== undefined;
    const selectedBotConversation = selectedBotNode
      ? findSelectedConversation(selectedBotNode, node.nodeId)
      : undefined;
    const deviceCollapsedPath = !expanded && selectedBotNode
      ? buildCollapsedSelectedPath([
        deviceLabel,
        connectionDisplayName(selectedBotNode.account, locale),
        selectedBotConversation?.title,
      ])
      : undefined;
    const isDevicePinned = pinnedItems.devices.includes(node.nodeId);
    const deviceMenuKey = `device:${node.nodeId}`;
    const isDevicePopoverOpen = isTriggerMenuOpen(deviceMenuKey);
    const isDeviceContextOpen = contextMenu?.kind === "device" && contextMenu.nodeId === node.nodeId;
    const isMenuOpen = isDevicePopoverOpen || isDeviceContextOpen;
    const hasDeviceMenu = onHideDevice !== undefined || onTogglePinDevice !== undefined;
    const addAction = onCreate
      ? (
        <TreeRowActionButton
          icon={<Icon name="host:new" className="cxc-tree-action-icon" />}
          label={addLabel}
          title={addTitle}
          disabled={!allowAdd}
          dataDeviceAdd={node.nodeId}
          onClick={event => {
            event.stopPropagation();
            onCreate(node.nodeId);
          }}
        />
      )
      : undefined;
    const moreAction = hasDeviceMenu
      ? (
        <ChannelTreeMoreButton
          open={isDevicePopoverOpen}
          expanded={isMenuOpen}
          onOpenChange={nextOpen => setTriggerMenuOpen(deviceMenuKey, nextOpen)}
          itemLabel={deviceLabel}
          spec={{
            kind: "device",
            nodeId: node.nodeId,
            canAdd: allowAdd && onCreate !== undefined,
            pinned: isDevicePinned,
          }}
          locale={locale}
          handlers={treeMenuHandlers}
          dataDeviceMore={node.nodeId}
        />
      )
      : undefined;
    const actionCount = (addAction ? 1 : 0) + (moreAction ? 1 : 0);
    const groupActions = actionCount > 0
      ? (
        <div
          className="cxc-group-actions-slot"
          role="group"
          aria-label={copy(locale, "tree.group-actions")}
          data-open={isMenuOpen ? "true" : undefined}
        >
          {addAction}
          {moreAction}
        </div>
      )
      : undefined;
    const handleDeviceContextMenu = hasDeviceMenu
      ? (event: { preventDefault: () => void; stopPropagation: () => void; clientX: number; clientY: number }) => {
        event.preventDefault();
        event.stopPropagation();
        openContextMenu({
          kind: "device",
          x: event.clientX,
          y: event.clientY,
          nodeId: node.nodeId,
          canAdd: allowAdd && onCreate !== undefined,
          pinned: isDevicePinned,
        });
      }
      : undefined;

    const childrenContent = bots.length === 0
      ? (
        <p
          className="cxc-tree-group-empty"
          data-device-loading={node.loading ? "true" : undefined}
          aria-busy={node.loading ? true : undefined}
        >
          {!node.online
            ? copy(locale, "device.offline")
            : node.loading
            ? copy(locale, "conversation.loading")
            : node.error === "unsupported"
            ? copy(locale, "device.unsupported")
            : node.error
            ? copy(locale, "device.unreachable")
            : copy(locale, "device.empty")}
        </p>
      )
      : bots.map(botNode => renderBotGroup(botNode, node.nodeId, node, bots));

    const deviceIds = effectiveTreeGroups?.map(group => group.node.nodeId) ?? [];
    const deviceDragBindings = deviceIds.length > 1
      ? bindGroupDrag(
        { kind: "device", id: node.nodeId, pinned: isDevicePinned },
        deviceIds,
        candidateId => pinnedItems.devices.includes(candidateId),
      )
      : undefined;

    return (
      <ChannelTreeGroupRow
        key={node.nodeId}
        HostNavTree={HostNavTree}
        locale={locale}
        id={node.nodeId}
        label={deviceLabel}
        icon={<DeviceFolderVisual node={node} locale={locale} pinned={isDevicePinned} />}
        expanded={expanded}
        active={groupHasSelected}
        collapsedPath={deviceCollapsedPath}
        pinned={isDevicePinned}
        actions={groupActions}
        actionCount={actionCount}
        menuOpen={isMenuOpen}
        dragBindings={deviceDragBindings}
        className="cxc-channel-device-group"
        dataAttributes={{
          "data-device-group": node.nodeId,
          "data-device-self": node.isSelf ? "true" : undefined,
          "data-device-online": node.online ? "true" : "false",
        }}
        onExpandedChange={next => setDeviceExpanded(node.nodeId, next)}
        onContextMenu={handleDeviceContextMenu}
      >
        {childrenContent}
      </ChannelTreeGroupRow>
    );
  };

  const renderTreeContainer = (children: ReactNode) => {
    if (HostNavTree) {
      const { NavTree } = HostNavTree;
      return <NavTree>{children}</NavTree>;
    }
    return <div className="cxc-tree-fallback">{children}</div>;
  };

  return (
    <aside
      ref={sidebarRef}
      className="cxc-sidebar"
      aria-label={copy(locale, "accounts")}
      data-channel-sidebar="true"
      data-grouped-by-device={groupedByDevice ? "true" : undefined}
      data-channel-tree-depth={String(resolvedTreeDepth)}
    >
      {headerHosted ? null : (
        <ChannelSidebarHeader
          HostIconButton={HostIconButton}
          locale={locale}
          searchOpen={searchOpen}
          hasFilter={hasFilter}
          canCreate={canCreate}
          canOpenSettings={canOpenSettings}
          settingsLabelKey={settingsLabelKey}
          onToggleSearch={() => setSearchOpen(!searchOpen)}
          onCreate={onCreate ? () => onCreate() : undefined}
          onOpenSettings={onOpenSettings}
          onCollapseList={onCollapseList}
        />
      )}

      {searchOpen
        ? (
          <ChannelSidebarSearchPanel
            locale={locale}
            query={query}
            onQueryChange={onQueryChange}
            stateFilter={stateFilter}
            onStateFilterChange={onStateFilterChange}
            devices={availableDevices}
            allDevices={discoveredDevices}
            hiddenNodeIds={hiddenNodeIds}
            onToggleDeviceHidden={onToggleDeviceHidden}
            onShowAllDevices={onShowAllDevices}
            groupedByDevice={groupedByDevice}
            deviceFilter={deviceFilter}
            onDeviceFilterChange={onDeviceFilterChange}
            filterTrayOpen={filterTrayOpen}
            onFilterTrayOpenChange={setFilterTrayOpen}
            onCloseSearch={() => setSearchOpen(false)}
            searchPanelRef={searchPanelRef}
          />
        )
        : null}

      <ChannelSidebarActiveFilters
        locale={locale}
        searchOpen={searchOpen}
        filterTrayOpen={filterTrayOpen}
        query={query}
        onClearQuery={() => onQueryChange("")}
        stateFilter={stateFilter}
        onClearStateFilter={() => onStateFilterChange("all")}
        deviceFilter={deviceFilter}
        devices={availableDevices}
        allDevices={discoveredDevices}
        hiddenNodeIds={hiddenNodeIds}
        onToggleDeviceHidden={onToggleDeviceHidden}
        onShowAllDevices={onShowAllDevices}
        groupedByDevice={groupedByDevice}
        onClearDeviceFilter={onDeviceFilterChange ? () => onDeviceFilterChange("all") : undefined}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenFilterTray={() => {
          setSearchOpen(true);
          setFilterTrayOpen(true);
        }}
      />

      <div className="cxc-sidebar-list" data-channel-connection-list="true">
        {allDevicesHidden
          ? (
            <div className="cxc-sidebar-empty" role="status" data-channel-all-devices-hidden="true">
              <p className="cxc-sidebar-empty-title">{copy(locale, "device.all-hidden")}</p>
              {onShowAllDevices
                ? (
                  <Button
                    variant="secondary"
                    data-channel-show-all-devices="true"
                    onClick={onShowAllDevices}
                  >
                    {copy(locale, "device.show-all")}
                  </Button>
                )
                : null}
            </div>
          )
          : resolvedTreeDepth === 3 && effectiveTreeGroups
          ? effectiveTreeGroups.length === 0
            ? (
              <div className="cxc-sidebar-empty" role="status">
                <p className="cxc-sidebar-empty-title">{copy(locale, "empty.search")}</p>
                {hasFilter
                  ? <Button variant="ghost" onClick={clearFilters}>{copy(locale, "filter.clear")}</Button>
                  : null}
              </div>
            )
            : renderTreeContainer(effectiveTreeGroups.map(renderDeviceGroup))
          : effectiveFlatBots.length === 0
          ? (
            <div className="cxc-sidebar-empty" role="status">
              <p className="cxc-sidebar-empty-title">
                {copy(locale, totalCount === 0 ? "accounts.empty" : "empty.search")}
              </p>
              {totalCount === 0 && canCreate && onCreate
                ? <Button variant="secondary" onClick={() => onCreate()}>{copy(locale, "create")}</Button>
                : hasFilter
                ? <Button variant="ghost" onClick={clearFilters}>{copy(locale, "filter.clear")}</Button>
                : null}
            </div>
          )
          : resolvedTreeDepth === 1
          ? renderTreeContainer(renderBotChildren(effectiveFlatBots[0]!, undefined, localDeviceNode))
          : renderTreeContainer(
            effectiveFlatBots.map(botNode => renderBotGroup(botNode, undefined, localDeviceNode, effectiveFlatBots)),
          )}
      </div>

      <ChannelTreeContextMenu
        menu={contextMenu}
        locale={locale}
        onClose={() => setActiveTreeMenu(current => (current?.source === "context" ? undefined : current))}
        {...treeMenuHandlers}
      />
    </aside>
  );
}
