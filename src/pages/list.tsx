import type { ChannelManagerV4 } from "@cordisx/protocol/channel-manager/v4";
import type { ChannelManagerV6 } from "@cordisx/protocol/channel-manager/v6";
import type { ChannelManagerV7 } from "@cordisx/protocol/channel-manager/v7";
import type { ChannelManagerV11 } from "@cordisx/protocol/channel-manager/v11";
import { useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Button, Icon } from "cordisx/ui";
import { shouldDefaultToSettingsMode } from "../channel-chat-api.js";
import { resolveWorkspaceColumns } from "../host-workspace.js";
import { copy } from "../locales.js";
import { buildDeviceNodes, type MeshChannelNode, useMeshChannelOverview } from "../mesh-channels.js";
import { availablePlatforms, routeToken } from "../model.js";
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
  type ChannelStateFilter,
  filterChannelAccounts,
  filterDeviceNodes,
  readStoredSelection,
  resolveDetailTab,
  resolveSelectedDeviceConnection,
  shouldGroupByDevice,
  useChannelWorkspaceModel,
  visibleDetailTabs,
  writeStoredSelection,
} from "../workspace-model.js";
import { ChannelChatPane } from "./channel-chat-pane.js";
import { ChannelDetailPane } from "./channel-detail-pane.js";
import { ChannelSidebar } from "./channel-sidebar.js";
import { ChannelCreate, type ChannelCreateActions } from "./create.js";
import { DetailDeviceIndicator, DetailLeadingNavButton } from "./detail-header.js";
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
  const groupedByDevice = shouldGroupByDevice(devices);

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
  const [requestedTab, setRequestedTab] = useState<ChannelDetailTab | undefined>(() => initialSelection.tab);
  const [paneMode, setPaneMode] = useState<"chat" | "settings">("chat");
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

  const effectiveSelection = resolveSelectedDeviceConnection(devices, selection, initialSelection);
  const selectedNode = effectiveSelection
    ? devices.find(device => device.nodeId === effectiveSelection.nodeId)
    : undefined;
  const selectedAccount = effectiveSelection && selectedNode
    ? selectedNode.accounts.find(account => account.connectionToken === effectiveSelection.connectionToken)
    : undefined;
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
        tab: activeTab,
      });
    }
  }, [effectiveSelection?.nodeId, effectiveSelection?.connectionToken, activeTab]);

  const desktopListCollapsed = !narrow && listCollapsed;
  useEffect(() => {
    const element = sidebarShellRef.current as (HTMLDivElement & { inert: boolean }) | null;
    if (element) element.inert = desktopListCollapsed;
  }, [desktopListCollapsed]);

  const effectiveDeviceFilter: ChannelDeviceFilter =
    groupedByDevice && deviceFilter !== "all" && devices.some(device => device.nodeId === deviceFilter)
      ? deviceFilter
      : "all";

  const filteredLocalAccounts = useMemo(
    () => filterChannelAccounts(localAccounts, locale, query, stateFilter),
    [localAccounts, locale, query, stateFilter],
  );
  const filteredDeviceGroups = useMemo(
    () => filterDeviceNodes(devices, locale, query, stateFilter, effectiveDeviceFilter),
    [devices, locale, query, stateFilter, effectiveDeviceFilter],
  );
  const totalConnectionCount = useMemo(
    () => devices.reduce((sum, device) => sum + device.accounts.length, 0),
    [devices],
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

  const handleSelectConnection = (connectionToken: string, nodeId?: string) => {
    setCreatingTargetNodeId(undefined);
    setPaneMode("chat");
    setSelection(nodeId === undefined ? { connectionToken } : { nodeId, connectionToken });
    if (narrow) setShowingDetail(true);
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
    if (groupedByDevice) {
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
      devices={devices}
      deviceGroups={filteredDeviceGroups}
      groupedByDevice={groupedByDevice}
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
              {createDevice && groupedByDevice
                ? <DetailDeviceIndicator node={createDevice} locale={locale} />
                : null}
            </div>
          </div>
          <div className="cxc-detail-header-actions" data-channel-detail-actions="true">
            <Button
              variant="secondary"
              className="cxc-detail-header-btn"
              disabled={createActions?.busy ?? false}
              data-channel-form-action="cancel"
              onClick={() => {
                if (createActions?.onCancel) createActions.onCancel();
                else {
                  setCreatingTargetNodeId(undefined);
                  if (narrow) setShowingDetail(false);
                }
              }}
            >
              {copy(locale, "cancel")}
            </Button>
            <Button
              variant="primary"
              className="cxc-detail-header-btn"
              disabled={!(createActions?.canSubmit ?? false)}
              data-channel-form-action="create"
              onClick={() => createActions?.onSubmit()}
            >
              {copy(locale, "create.save")}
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
                if (created) setSelection(created);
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
        meshOverviewLoading={meshOverviewLoading}
        groupedByDevice={groupedByDevice}
        narrow={narrow}
        listCollapsed={desktopListCollapsed}
        onReturnToList={() => setShowingDetail(false)}
        onExpandList={() => setListCollapsed(false)}
        onOpenSettings={() => setPaneMode("settings")}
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
        onBackToChat={forceSettings ? undefined : () => setPaneMode("chat")}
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
        onBackToChat={!selectedAccount || forceSettings ? undefined : () => setPaneMode("chat")}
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
