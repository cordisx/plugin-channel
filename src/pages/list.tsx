import type { ChannelManagerV4 } from "@cordisx/protocol/channel-manager/v4";
import type { ChannelManagerV6 } from "@cordisx/protocol/channel-manager/v6";
import type { ChannelManagerV7 } from "@cordisx/protocol/channel-manager/v7";
import type { ChannelManagerV11 } from "@cordisx/protocol/channel-manager/v11";
import { useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Button, Icon } from "cordisx/ui";
import { shouldDefaultToSettingsMode } from "../channel-chat-api.js";
import {
  filterChannelTree,
  resolveChannelTreeDepth,
  useChannelTreeConversations,
} from "../channel-tree-conversations.js";
import { type ChannelTreeOrder, readTreeOrder, writeTreeOrder } from "../channel-tree-order.js";
import { resolveWorkspaceColumns } from "../host-workspace.js";
import { copy } from "../locales.js";
import {
  buildDeviceNodes,
  type MeshChannelNode,
  runRemoteChannelAction,
  useMeshChannelOverview,
} from "../mesh-channels.js";
import { availablePlatforms, operationFence, routeToken } from "../model.js";
import { notifyResult } from "../notifications.js";
import type { ChannelPageProps } from "../page-types.js";
import {
  configurationConnectionControl,
  configurationConnectionCreate,
  configurationConnectionReconnect,
  configurationPendingTenantResolution,
} from "../presentation-capabilities.js";
import { ChannelShell } from "../shell.js";
import {
  type ChannelConnectionSelection,
  type ChannelDetailTab,
  type ChannelDeviceFilter,
  type ChannelPinnedItems,
  type ChannelStateFilter,
  connectionToggleOperation,
  filterConfiguredDeviceNodes,
  filterVisibleDeviceNodes,
  findConversationPinIndex,
  readHiddenNodeIds,
  readPinnedItems,
  readStoredSelection,
  resolveDetailTab,
  resolveSelectedDeviceConnection,
  selectionKey,
  shouldGroupByDevice,
  sortByPinOrder,
  togglePinnedBot,
  togglePinnedConversation,
  togglePinnedDevice,
  useChannelWorkspaceModel,
  visibleDetailTabs,
  writeHiddenNodeIds,
  writePinnedItems,
  writeStoredSelection,
} from "../workspace-model.js";
import { ChannelChatPane } from "./channel-chat-pane.js";
import { ChannelDetailPane } from "./channel-detail-pane.js";
import { ChannelSidebar } from "./channel-sidebar.js";
import { ChannelCreate, type ChannelCreateActions } from "./create.js";
import { DetailDeviceIndicator, DetailHeaderIconAction, DetailLeadingNavButton } from "./detail-header.js";
import { RemoteChannelDetailPane } from "./remote-channel-detail-pane.js";

function initialNarrowViewport(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.matchMedia === "function") return window.matchMedia("(max-width: 760px)").matches;
  return window.innerWidth > 0 && window.innerWidth <= 760;
}

export function ChannelList(props: ChannelPageProps) {
  const { manager, locale } = props;
  const snapshotOnly = props.snapshotOnly ?? false;
  const configurationOnly = props.configurationOnly ?? false;
  const restricted = snapshotOnly || configurationOnly;
  const { snapshot, accounts: localAccounts } = useChannelWorkspaceModel(manager);
  const { overview: meshOverview, loading: meshOverviewLoading, refresh: refreshMesh } = useMeshChannelOverview(true);
  const HostWorkspaceColumns = useMemo(() => resolveWorkspaceColumns(), []);
  const useHostColumns = HostWorkspaceColumns !== undefined;
  const headerBridge = props.headerBridge;

  const devices = useMemo(
    () => buildDeviceNodes(localAccounts, snapshot, meshOverview, locale),
    [localAccounts, snapshot, meshOverview, locale],
  );
  const [hiddenNodeIds, setHiddenNodeIds] = useState<readonly string[]>(() => readHiddenNodeIds());
  const [pinnedItems, setPinnedItems] = useState<ChannelPinnedItems>(() => readPinnedItems());
  const [treeOrder, setTreeOrder] = useState<ChannelTreeOrder>(() => readTreeOrder());
  const configuredDevices = useMemo(
    () => filterConfiguredDeviceNodes(devices),
    [devices],
  );
  const visibleDevices = useMemo(
    () => filterVisibleDeviceNodes(configuredDevices, hiddenNodeIds),
    [configuredDevices, hiddenNodeIds],
  );
  const groupedByDevice = shouldGroupByDevice(visibleDevices);
  const hasMultipleDevices = shouldGroupByDevice(devices);
  const treeDepth = resolveChannelTreeDepth(visibleDevices);

  const initialSelection = useMemo(() => readStoredSelection(), []);
  const routeSelectedToken = routeToken(props.params.connectionToken);
  const [selection, setSelection] = useState<Partial<ChannelConnectionSelection> | undefined>(() =>
    routeSelectedToken !== undefined
      ? { connectionToken: routeSelectedToken }
      : initialSelection.connectionToken
      ? {
        connectionToken: initialSelection.connectionToken,
        ...(initialSelection.nodeId === undefined ? {} : { nodeId: initialSelection.nodeId }),
      }
      : undefined
  );
  const [selectedConversationByBot, setSelectedConversationByBot] = useState<Readonly<Record<string, string>>>(() => {
    if (!initialSelection.connectionToken || !initialSelection.conversationId) return {};
    const storedKey = selectionKey(initialSelection.nodeId ?? "local", initialSelection.connectionToken);
    return {
      [storedKey]: initialSelection.conversationId,
      [initialSelection.connectionToken]: initialSelection.conversationId,
    };
  });
  const [expandedBotOverrides, setExpandedBotOverrides] = useState<Readonly<Record<string, boolean>>>({});
  const [requestedTab, setRequestedTab] = useState<ChannelDetailTab | undefined>(() => initialSelection.tab);
  const [paneMode, setPaneMode] = useState<"chat" | "settings">("chat");
  const [chatSettingsOpen, setChatSettingsOpen] = useState(false);
  const [creatingTargetNodeId, setCreatingTargetNodeId] = useState<string | undefined>(undefined);
  const [createActions, setCreateActions] = useState<ChannelCreateActions | undefined>(undefined);
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<ChannelStateFilter>("all");
  const [deviceFilter, setDeviceFilter] = useState<ChannelDeviceFilter>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [narrow, setNarrow] = useState<boolean>(initialNarrowViewport);
  const [showingDetail, setShowingDetail] = useState(false);
  const [listCollapsed, setListCollapsed] = useState(false);
  const sidebarShellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (routeSelectedToken !== undefined) {
      setSelection({ connectionToken: routeSelectedToken });
      setCreatingTargetNodeId(undefined);
    }
  }, [routeSelectedToken]);

  useEffect(() => {
    if (useHostColumns || typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(max-width: 760px)");
    const sync = () => setNarrow(media.matches);
    sync();
    media.addEventListener?.("change", sync);
    return () => media.removeEventListener?.("change", sync);
  }, [useHostColumns]);

  const effectiveSelection = resolveSelectedDeviceConnection(visibleDevices, selection, initialSelection);
  const selectedNode = effectiveSelection
    ? visibleDevices.find(device => device.nodeId === effectiveSelection.nodeId)
    : undefined;
  const selectedAccount = effectiveSelection && selectedNode
    ? selectedNode.accounts.find(account => account.connectionToken === effectiveSelection.connectionToken)
    : undefined;
  const activeBotKey = effectiveSelection
    ? selectionKey(effectiveSelection.nodeId, effectiveSelection.connectionToken)
    : undefined;

  const expandedBotKeys = useMemo(() => {
    const keys: string[] = [];
    for (const device of visibleDevices) {
      for (const account of device.accounts) {
        const key = selectionKey(device.nodeId, account.connectionToken);
        const expanded = treeDepth === 1
          ? true
          : key in expandedBotOverrides
          ? Boolean(expandedBotOverrides[key])
          : key === activeBotKey;
        if (expanded) keys.push(key);
      }
    }
    return keys;
  }, [visibleDevices, treeDepth, expandedBotOverrides, activeBotKey]);

  const { conversationsByBot, refreshBot, loadMoreBot } = useChannelTreeConversations({
    devices: visibleDevices,
    expandedBotKeys,
    meshOverviewLoading,
    manager,
  });

  const activeBotState = activeBotKey ? conversationsByBot[activeBotKey] : undefined;
  const activeConversation = useMemo(() => {
    const rawItems = activeBotState?.items ?? [];
    if (rawItems.length === 0) return undefined;
    const items = selectedNode && selectedAccount
      ? sortByPinOrder(
        rawItems,
        item => findConversationPinIndex(pinnedItems, selectedNode.nodeId, selectedAccount, item.conversationId),
      )
      : rawItems;
    const requestedId = activeBotKey
      ? (selectedConversationByBot[activeBotKey]
        ?? (effectiveSelection ? selectedConversationByBot[effectiveSelection.connectionToken] : undefined))
      : undefined;
    if (requestedId !== undefined) {
      const matched = items.find(item => item.conversationId === requestedId);
      if (matched) return matched;
    }
    return items[0];
  }, [
    activeBotState?.items,
    activeBotKey,
    effectiveSelection?.connectionToken,
    pinnedItems,
    selectedAccount,
    selectedConversationByBot,
    selectedNode,
  ]);

  const pendingResolution = configurationOnly && configurationPendingTenantResolution(manager);
  const availableTabs = selectedAccount
    ? visibleDetailTabs(selectedAccount, { snapshotOnly, configurationOnly, pendingResolution })
    : [];
  const settingsTabs = useMemo(
    () => availableTabs.filter(tab => tab !== "sessions"),
    [availableTabs],
  );
  const activeTab = resolveDetailTab(settingsTabs, requestedTab);
  const forceSettings = shouldDefaultToSettingsMode(selectedAccount);
  const effectivePaneMode: "chat" | "settings" = forceSettings ? "settings" : paneMode;
  const selfNodeId = meshOverview?.selfNodeId ?? devices.find(device => device.isSelf)?.nodeId;

  useEffect(() => {
    if (effectiveSelection !== undefined) {
      writeStoredSelection({
        nodeId: effectiveSelection.nodeId,
        connectionToken: effectiveSelection.connectionToken,
        ...(activeConversation === undefined ? {} : { conversationId: activeConversation.conversationId }),
        tab: activeTab,
      });
    }
  }, [effectiveSelection?.nodeId, effectiveSelection?.connectionToken, activeConversation?.conversationId, activeTab]);

  const desktopListCollapsed = !narrow && listCollapsed;
  useEffect(() => {
    const element = sidebarShellRef.current as (HTMLDivElement & { inert: boolean }) | null;
    if (element) element.inert = desktopListCollapsed;
  }, [desktopListCollapsed]);

  const effectiveDeviceFilter: ChannelDeviceFilter =
    groupedByDevice && deviceFilter !== "all" && visibleDevices.some(device => device.nodeId === deviceFilter)
      ? deviceFilter
      : "all";

  const filteredTreeGroups = useMemo(
    () => filterChannelTree(visibleDevices, conversationsByBot, locale, query, stateFilter, effectiveDeviceFilter),
    [visibleDevices, conversationsByBot, locale, query, stateFilter, effectiveDeviceFilter],
  );
  const filteredFlatBots = useMemo(
    () => filteredTreeGroups[0]?.bots ?? [],
    [filteredTreeGroups],
  );
  const filteredLocalAccounts = useMemo(
    () => filteredFlatBots.map(bot => bot.account),
    [filteredFlatBots],
  );
  const totalConnectionCount = useMemo(
    () => visibleDevices.reduce((sum, device) => sum + device.accounts.length, 0),
    [visibleDevices],
  );

  const credentialCreate = configurationOnly && configurationConnectionCreate(manager);
  const creationAvailable = !restricted || credentialCreate;
  const localCreationPlatforms = availablePlatforms(snapshot).filter(platform =>
    !configurationOnly || platform !== "simulator"
  );
  const canCreateLocal = creationAvailable && localCreationPlatforms.length > 0;
  const canCreateOnDevice = (node: MeshChannelNode): boolean => {
    if (!creationAvailable) return false;
    if (node.isSelf) return canCreateLocal;
    return node.online && node.remoteWritable !== false;
  };
  const canCreateAny = devices.some(canCreateOnDevice);
  const allowConnectionControl = !restricted || (configurationOnly && configurationConnectionControl(manager));
  const allowConnectionReconnect = !restricted
    || (allowConnectionControl && configurationConnectionReconnect(manager));
  const settingsAvailable = !restricted
    && typeof (manager as Partial<ChannelManagerV11>).mountSettingsForm === "function";
  const canOpenSettings = !restricted && (
    settingsAvailable
    || typeof (manager as Partial<ChannelManagerV7>).mountConversationReplyPolicyForm === "function"
    || typeof (manager as Partial<ChannelManagerV6>).configureConversationReplyPolicy === "function"
    || typeof (manager as Partial<ChannelManagerV4>).configureConversationPolicy === "function"
  );

  const resolveTargetNodeId = (nodeId?: string): string =>
    nodeId ?? visibleDevices[0]?.nodeId ?? devices[0]?.nodeId ?? "local";

  const handleHideDevice = (nodeId: string) => {
    setHiddenNodeIds(current => {
      if (current.includes(nodeId)) return current;
      const next = [...current, nodeId];
      writeHiddenNodeIds(next);
      return next;
    });
    if (deviceFilter === nodeId) setDeviceFilter("all");
  };

  const handleToggleDeviceHidden = (nodeId: string) => {
    setHiddenNodeIds(current => {
      const next = current.includes(nodeId)
        ? current.filter(id => id !== nodeId)
        : [...current, nodeId];
      writeHiddenNodeIds(next);
      return next;
    });
    if (deviceFilter === nodeId) setDeviceFilter("all");
  };

  const handleShowAllDevices = () => {
    setHiddenNodeIds([]);
    writeHiddenNodeIds([]);
  };

  const handleTogglePinDevice = (nodeId: string) => {
    setPinnedItems(current => {
      const next = togglePinnedDevice(current, nodeId);
      writePinnedItems(next);
      return next;
    });
  };

  const handleTogglePinBot = (connectionToken: string, nodeId?: string) => {
    const targetNodeId = resolveTargetNodeId(nodeId);
    const targetAccount = devices
      .find(device => device.nodeId === targetNodeId)
      ?.accounts.find(account => account.connectionToken === connectionToken)
      ?? { connectionToken };
    setPinnedItems(current => {
      const next = togglePinnedBot(current, targetNodeId, targetAccount);
      writePinnedItems(next);
      return next;
    });
  };

  const handleTogglePinConversation = (connectionToken: string, conversationId: string, nodeId?: string) => {
    const targetNodeId = resolveTargetNodeId(nodeId);
    const targetAccount = devices
      .find(device => device.nodeId === targetNodeId)
      ?.accounts.find(account => account.connectionToken === connectionToken)
      ?? { connectionToken };
    setPinnedItems(current => {
      const next = togglePinnedConversation(current, targetNodeId, targetAccount, conversationId);
      writePinnedItems(next);
      return next;
    });
  };

  const handleSelectConnection = (connectionToken: string, nodeId?: string) => {
    const targetNodeId = resolveTargetNodeId(nodeId);
    const targetAccount = devices
      .find(device => device.nodeId === targetNodeId)
      ?.accounts.find(account => account.connectionToken === connectionToken);
    const mustSettings = shouldDefaultToSettingsMode(targetAccount);
    setCreatingTargetNodeId(undefined);
    setChatSettingsOpen(false);
    setPaneMode(mustSettings ? "settings" : "chat");
    setSelection({ nodeId: targetNodeId, connectionToken });
    if (narrow) setShowingDetail(true);
  };

  const handleBotExpandedChange = (connectionToken: string, expanded: boolean, nodeId?: string) => {
    const targetNodeId = resolveTargetNodeId(nodeId);
    const key = selectionKey(targetNodeId, connectionToken);
    const targetAccount = devices
      .find(device => device.nodeId === targetNodeId)
      ?.accounts.find(account => account.connectionToken === connectionToken);
    const mustSettings = shouldDefaultToSettingsMode(targetAccount);
    setExpandedBotOverrides(current => ({ ...current, [key]: expanded }));
    setCreatingTargetNodeId(undefined);
    setChatSettingsOpen(false);
    setSelection({ nodeId: targetNodeId, connectionToken });
    setPaneMode(mustSettings ? "settings" : "chat");
    if (narrow && mustSettings) setShowingDetail(true);
  };

  const handleSelectConversation = (connectionToken: string, conversationId: string, nodeId?: string) => {
    const targetNodeId = resolveTargetNodeId(nodeId);
    const key = selectionKey(targetNodeId, connectionToken);
    setCreatingTargetNodeId(undefined);
    setChatSettingsOpen(false);
    setSelection({ nodeId: targetNodeId, connectionToken });
    setSelectedConversationByBot(current => ({ ...current, [key]: conversationId }));
    setExpandedBotOverrides(current => ({ ...current, [key]: true }));
    setPaneMode("chat");
    if (narrow) setShowingDetail(true);
  };

  const handleOpenConversationSettings = (connectionToken: string, conversationId: string, nodeId?: string) => {
    const targetNodeId = resolveTargetNodeId(nodeId);
    const key = selectionKey(targetNodeId, connectionToken);
    setCreatingTargetNodeId(undefined);
    setSelection({ nodeId: targetNodeId, connectionToken });
    setSelectedConversationByBot(current => ({ ...current, [key]: conversationId }));
    setExpandedBotOverrides(current => ({ ...current, [key]: true }));
    setPaneMode("chat");
    setChatSettingsOpen(true);
    if (narrow) setShowingDetail(true);
  };

  const handleOpenBotSettings = (connectionToken: string, nodeId?: string) => {
    const targetNodeId = resolveTargetNodeId(nodeId);
    setCreatingTargetNodeId(undefined);
    setChatSettingsOpen(false);
    setSelection({ nodeId: targetNodeId, connectionToken });
    setPaneMode("settings");
    if (narrow) setShowingDetail(true);
  };

  const canReconnectBotOnNode = (
    account: { readonly availableOperations: readonly string[]; readonly connectionState: string },
    node: MeshChannelNode | undefined,
  ): boolean => {
    if (account.connectionState === "disabled" || account.connectionState === "stopped") return false;
    if (!node || node.isSelf) {
      return allowConnectionReconnect && account.availableOperations.includes("connection.reconnect");
    }
    return !snapshotOnly
      && node.online
      && node.remoteWritable !== false
      && account.availableOperations.includes("connection.reconnect");
  };

  const resolveBotToggleOp = (
    account: { readonly availableOperations: readonly string[]; readonly connectionState: string },
    node: MeshChannelNode | undefined,
  ): "connection.enable" | "connection.disable" | undefined => {
    const op = connectionToggleOperation(account as Parameters<typeof connectionToggleOperation>[0]);
    if (!node || node.isSelf) {
      return allowConnectionControl && account.availableOperations.includes(op) ? op : undefined;
    }
    const remoteWritable = !snapshotOnly && node.online && node.remoteWritable !== false;
    if (!remoteWritable) return undefined;
    return account.availableOperations.length === 0 || account.availableOperations.includes(op) ? op : undefined;
  };

  const executeBotLifecycleAction = async (
    connectionToken: string,
    operation: "connection.reconnect" | "connection.enable" | "connection.disable",
    nodeId?: string,
  ) => {
    const targetNodeId = resolveTargetNodeId(nodeId);
    const targetNode = devices.find(device => device.nodeId === targetNodeId);
    if (targetNode && !targetNode.isSelf) {
      const result = await runRemoteChannelAction(targetNode.nodeId, connectionToken, operation, props.signal);
      notifyResult(props, operation, result.ok, result.code);
      if (result.ok) refreshMesh();
      return;
    }
    try {
      const result = await manager.execute({
        ...operationFence(snapshot),
        operation,
        target: { kind: "connection", connectionToken },
      });
      notifyResult(props, operation, result.status === "applied");
      if (result.status === "applied") refreshMesh();
    } catch {
      notifyResult(props, operation, false);
    }
  };

  const handleCreate = (targetNodeId?: string) => {
    if (targetNodeId !== undefined) {
      const target = devices.find(device => device.nodeId === targetNodeId);
      if (!target || !canCreateOnDevice(target)) return;
      setCreatingTargetNodeId(targetNodeId);
      if (narrow) setShowingDetail(true);
      return;
    }
    if (!canCreateAny) return;
    if (hasMultipleDevices) {
      const firstWritable = devices.find(canCreateOnDevice);
      if (firstWritable) {
        setCreatingTargetNodeId(firstWritable.nodeId);
        if (narrow) setShowingDetail(true);
        return;
      }
    }
    void props.navigation.navigate({ id: "create" });
  };

  const handleOpenSettings = () => {
    if (!canOpenSettings) return;
    if (settingsAvailable) {
      void props.navigation.navigate({ id: "preferences-defaults" });
      return;
    }
    if (typeof (manager as Partial<ChannelManagerV7>).mountConversationReplyPolicyForm === "function") {
      void props.navigation.navigate({ id: "policy" });
    }
  };

  const handleCreateRef = useRef<() => boolean>(() => false);
  handleCreateRef.current = () => {
    if (!canCreateAny || !groupedByDevice) return false;
    const firstWritable = devices.find(canCreateOnDevice);
    if (!firstWritable) return false;
    setCreatingTargetNodeId(firstWritable.nodeId);
    if (narrow) setShowingDetail(true);
    return true;
  };

  useEffect(() => {
    if (!headerBridge) return;
    return headerBridge.bind({
      toggleSearch: () => setSearchOpen(current => !current),
      openCreate: () => handleCreateRef.current(),
    });
  }, [headerBridge]);

  const sidebar = (
    <ChannelSidebar
      accounts={filteredLocalAccounts}
      totalCount={totalConnectionCount}
      selectedToken={creatingTargetNodeId === undefined ? effectiveSelection?.connectionToken : undefined}
      selectedNodeId={creatingTargetNodeId === undefined ? effectiveSelection?.nodeId : undefined}
      selectedConversationId={creatingTargetNodeId === undefined ? activeConversation?.conversationId : undefined}
      paneMode={effectivePaneMode}
      devices={visibleDevices}
      allDevices={configuredDevices}
      hiddenNodeIds={hiddenNodeIds}
      pinnedItems={pinnedItems}
      treeOrder={treeOrder}
      onTreeOrderChange={next => {
        setTreeOrder(next);
        writeTreeOrder(next);
      }}
      onTogglePinDevice={handleTogglePinDevice}
      onTogglePinBot={handleTogglePinBot}
      onTogglePinConversation={handleTogglePinConversation}
      onHideDevice={handleHideDevice}
      onToggleDeviceHidden={handleToggleDeviceHidden}
      onShowAllDevices={handleShowAllDevices}
      treeGroups={filteredTreeGroups}
      flatBotNodes={filteredFlatBots}
      groupedByDevice={groupedByDevice}
      treeDepth={treeDepth}
      conversationsByBot={conversationsByBot}
      expandedBots={expandedBotOverrides}
      onBotExpandedChange={handleBotExpandedChange}
      onSelectConversation={handleSelectConversation}
      onOpenBotSettings={handleOpenBotSettings}
      onReconnectBot={(token, nodeId) => void executeBotLifecycleAction(token, "connection.reconnect", nodeId)}
      onToggleBotConnection={(token, op, nodeId) => void executeBotLifecycleAction(token, op, nodeId)}
      canReconnectBot={canReconnectBotOnNode}
      botToggleOperation={resolveBotToggleOp}
      onOpenConversationSettings={handleOpenConversationSettings}
      onRetryBotConversations={botKey => refreshBot(botKey, false)}
      onLoadMoreBotConversations={loadMoreBot}
      locale={locale}
      query={query}
      onQueryChange={setQuery}
      stateFilter={stateFilter}
      onStateFilterChange={setStateFilter}
      deviceFilter={effectiveDeviceFilter}
      onDeviceFilterChange={setDeviceFilter}
      searchOpen={searchOpen}
      onSearchOpenChange={setSearchOpen}
      headerHosted={useHostColumns}
      canCreate={canCreateAny}
      onCreate={handleCreate}
      canCreateOnDevice={canCreateOnDevice}
      canOpenSettings={canOpenSettings}
      settingsLabelKey={settingsAvailable ? "settings.title" : "policy.configure"}
      onOpenSettings={handleOpenSettings}
      onSelect={handleSelectConnection}
      onCollapseList={useHostColumns ? undefined : () => setListCollapsed(true)}
    />
  );

  const createDevice = creatingTargetNodeId
    ? devices.find(device => device.nodeId === creatingTargetNodeId)
    : undefined;

  const detailPane = creatingTargetNodeId !== undefined
    ? (
      <main
        className="cxc-detail-main"
        aria-label={copy(locale, "create")}
        data-channel-detail-pane="create"
        data-channel-create-node={creatingTargetNodeId}
      >
        <header className="cxc-detail-header">
          <div className="cxc-detail-header-leading">
            {narrow || desktopListCollapsed
              ? (
                <DetailLeadingNavButton
                  locale={locale}
                  narrow={narrow}
                  listCollapsed={desktopListCollapsed}
                  onReturnToList={() => {
                    setCreatingTargetNodeId(undefined);
                    setShowingDetail(false);
                  }}
                  onExpandList={() => setListCollapsed(false)}
                />
              )
              : null}
            <span className="cxc-sidebar-title-icon-slot" aria-hidden="true">
              <Icon name="host:new" className="cxc-sidebar-title-icon" />
            </span>
            <div className="cxc-detail-header-identity">
              <h2 className="cxc-detail-title">{copy(locale, "create")}</h2>
              {createDevice && hasMultipleDevices
                ? <DetailDeviceIndicator node={createDevice} locale={locale} />
                : null}
            </div>
          </div>
          <div className="cxc-detail-header-actions" data-channel-detail-actions="true">
            <DetailHeaderIconAction
              icon={<Icon name="host:close" className="cxc-toolbar-icon" />}
              label={copy(locale, "cancel")}
              disabled={createActions?.busy ?? false}
              dataAttributes={{ "data-channel-form-action": "cancel" }}
              onClick={() => {
                if (createActions?.onCancel) createActions.onCancel();
                else {
                  setCreatingTargetNodeId(undefined);
                  if (narrow) setShowingDetail(false);
                }
              }}
            />
            <Button
              variant="primary"
              className="cxc-detail-header-btn"
              disabled={!(createActions?.canSubmit ?? false)}
              data-channel-form-action="create"
              onClick={() => createActions?.onSubmit()}
            >
              <Icon name="host:new" className="cxc-detail-header-btn-icon" />
              <span>{copy(locale, "create.save")}</span>
            </Button>
          </div>
        </header>
        <div className="cxc-detail-body">
          <div className="cxc-detail-body-inner">
            <ChannelCreate
              {...props}
              embedded
              devices={devices}
              initialTargetNodeId={creatingTargetNodeId}
              onCreateActionsChange={setCreateActions}
              onCreated={created => {
                setCreatingTargetNodeId(undefined);
                if (created) {
                  if (hiddenNodeIds.includes(created.nodeId)) {
                    setHiddenNodeIds(current => {
                      const next = current.filter(id => id !== created.nodeId);
                      writeHiddenNodeIds(next);
                      return next;
                    });
                  }
                  setSelection(created);
                }
                refreshMesh();
              }}
              onCancel={() => {
                setCreatingTargetNodeId(undefined);
                if (narrow) setShowingDetail(false);
              }}
            />
          </div>
        </div>
      </main>
    )
    : selectedNode && selectedAccount && effectivePaneMode === "chat"
    ? (
      <ChannelChatPane
        key={`${selectedNode.nodeId}::${selectedAccount.connectionToken}`}
        pageProps={props}
        node={selectedNode}
        selfNodeId={selfNodeId}
        account={selectedAccount}
        conversation={activeConversation}
        conversationsLoading={activeBotState?.loading ?? false}
        conversationsFailed={activeBotState?.failed ?? false}
        conversationsUnsupported={activeBotState?.unsupported ?? false}
        usingLocalFallback={activeBotState?.usingLocalFallback ?? false}
        hasAnyConversations={(activeBotState?.items.length ?? 0) > 0}
        meshOverviewLoading={meshOverviewLoading}
        groupedByDevice={groupedByDevice}
        narrow={narrow}
        listCollapsed={desktopListCollapsed}
        chatSettingsOpen={chatSettingsOpen}
        onChatSettingsOpenChange={setChatSettingsOpen}
        onReturnToList={() => setShowingDetail(false)}
        onExpandList={() => setListCollapsed(false)}
        onOpenSettings={() => setPaneMode("settings")}
        onRetryConversations={activeBotKey ? () => refreshBot(activeBotKey, false) : undefined}
        onMessageSent={activeBotKey ? () => refreshBot(activeBotKey, true) : undefined}
      />
    )
    : selectedNode && !selectedNode.isSelf && selectedAccount
    ? (
      <RemoteChannelDetailPane
        pageProps={props}
        node={selectedNode}
        account={selectedAccount}
        activeTab={activeTab}
        onSelectTab={setRequestedTab}
        narrow={narrow}
        listCollapsed={desktopListCollapsed}
        onReturnToList={() => setShowingDetail(false)}
        onExpandList={() => setListCollapsed(false)}
        onMutated={refreshMesh}
      />
    )
    : (
      <ChannelDetailPane
        pageProps={props}
        snapshot={snapshot}
        account={selectedAccount}
        activeTab={activeTab}
        availableTabs={settingsTabs}
        onSelectTab={setRequestedTab}
        narrow={narrow}
        listCollapsed={desktopListCollapsed}
        onReturnToList={() => setShowingDetail(false)}
        onExpandList={() => setListCollapsed(false)}
        canCreate={canCreateAny}
        onCreate={() => handleCreate()}
        allowConnectionControl={allowConnectionControl}
        allowConnectionReconnect={allowConnectionReconnect}
        deviceNode={groupedByDevice ? selectedNode : undefined}
      />
    );

  return (
    <ChannelShell status={selectedAccount?.implementationStatus ?? "implemented"}>
      <div
        className="cxc-workspace-root"
        data-fill="true"
        data-channel-page="workspace"
        data-view={showingDetail ? "detail" : "list"}
        data-narrow={narrow ? "true" : undefined}
        data-list-collapsed={desktopListCollapsed ? "true" : undefined}
      >
        {HostWorkspaceColumns !== undefined
          ? (
            <HostWorkspaceColumns
              className="cxc-workspace-columns"
              initialMiddleSize={280}
              minMiddleSize={220}
              maxMiddleSize={420}
              separatorLabel={copy(locale, "accounts")}
              middleLabel={copy(locale, "accounts")}
              narrowView={showingDetail ? "main" : "middle"}
              onNarrowViewChange={view => setShowingDetail(view === "main")}
              onNarrowModeChange={setNarrow}
              middleCollapsible
              middleCollapsed={listCollapsed}
              onMiddleCollapsedChange={setListCollapsed}
              collapseMiddleLabel={copy(locale, "sidebar.collapse")}
              expandMiddleLabel={copy(locale, "sidebar.expand")}
              middle={sidebar}
              main={detailPane}
            />
          )
          : (
            <div className="cxc-workspace">
              <div
                ref={sidebarShellRef}
                className="cxc-workspace-sidebar-shell"
                data-collapsed={desktopListCollapsed ? "true" : "false"}
                aria-hidden={desktopListCollapsed ? true : undefined}
              >
                <div className="cxc-workspace-sidebar-inner">{sidebar}</div>
              </div>
              {detailPane}
            </div>
          )}
      </div>
    </ChannelShell>
  );
}
