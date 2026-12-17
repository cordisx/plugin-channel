import type { ChannelManagerV4 } from "@cordisx/protocol/channel-manager/v4";
import type { ChannelManagerV6 } from "@cordisx/protocol/channel-manager/v6";
import type { ChannelManagerV7 } from "@cordisx/protocol/channel-manager/v7";
import type { ChannelManagerV11 } from "@cordisx/protocol/channel-manager/v11";
import { useEffect, useMemo, useRef, useState } from "cordisx/react";
import { resolveWorkspaceColumns } from "../host-workspace.js";
import { copy } from "../locales.js";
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
  type ChannelDetailTab,
  type ChannelStateFilter,
  filterChannelAccounts,
  readStoredSelection,
  resolveDetailTab,
  resolveSelectedConnectionToken,
  useChannelWorkspaceModel,
  visibleDetailTabs,
  writeStoredSelection,
} from "../workspace-model.js";
import { ChannelDetailPane } from "./channel-detail-pane.js";
import { ChannelSidebar } from "./channel-sidebar.js";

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
  const { snapshot, accounts } = useChannelWorkspaceModel(manager);
  const HostWorkspaceColumns = useMemo(() => resolveWorkspaceColumns(), []);
  const useHostColumns = HostWorkspaceColumns !== undefined;

  const initialSelection = useMemo(() => readStoredSelection(), []);
  const routeSelectedToken = routeToken(props.params.connectionToken);
  const [selectedToken, setSelectedToken] = useState<string | undefined>(
    () => routeSelectedToken ?? initialSelection.connectionToken,
  );
  const [requestedTab, setRequestedTab] = useState<ChannelDetailTab | undefined>(() => initialSelection.tab);
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<ChannelStateFilter>("all");
  const [narrow, setNarrow] = useState<boolean>(initialNarrowViewport);
  const [showingDetail, setShowingDetail] = useState(false);
  const [listCollapsed, setListCollapsed] = useState(false);
  const sidebarShellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (routeSelectedToken !== undefined) {
      setSelectedToken(routeSelectedToken);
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

  const effectiveToken = resolveSelectedConnectionToken(accounts, selectedToken);
  const selectedAccount = accounts.find(account => account.connectionToken === effectiveToken);
  const pendingResolution = configurationOnly && configurationPendingTenantResolution(manager);
  const availableTabs = selectedAccount
    ? visibleDetailTabs(selectedAccount, { snapshotOnly, configurationOnly, pendingResolution })
    : [];
  const activeTab = resolveDetailTab(availableTabs, requestedTab);

  useEffect(() => {
    if (effectiveToken !== undefined) {
      writeStoredSelection({ connectionToken: effectiveToken, tab: activeTab });
    }
  }, [effectiveToken, activeTab]);

  const desktopListCollapsed = !narrow && listCollapsed;
  useEffect(() => {
    const element = sidebarShellRef.current as (HTMLDivElement & { inert: boolean }) | null;
    if (element) element.inert = desktopListCollapsed;
  }, [desktopListCollapsed]);

  const filteredAccounts = useMemo(
    () => filterChannelAccounts(accounts, locale, query, stateFilter),
    [accounts, locale, query, stateFilter],
  );

  const credentialCreate = configurationOnly && configurationConnectionCreate(manager);
  const creationAvailable = !restricted || credentialCreate;
  const creationPlatforms = availablePlatforms(snapshot).filter(platform =>
    !configurationOnly || platform !== "simulator"
  );
  const canCreate = creationAvailable && creationPlatforms.length > 0;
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

  const handleSelectConnection = (connectionToken: string) => {
    setSelectedToken(connectionToken);
    if (narrow) setShowingDetail(true);
  };

  const handleCreate = () => {
    if (!canCreate) return;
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

  const sidebar = (
    <ChannelSidebar
      accounts={filteredAccounts}
      totalCount={accounts.length}
      selectedToken={effectiveToken}
      locale={locale}
      query={query}
      onQueryChange={setQuery}
      stateFilter={stateFilter}
      onStateFilterChange={setStateFilter}
      headerHosted={useHostColumns}
      canCreate={canCreate}
      onCreate={handleCreate}
      canOpenSettings={canOpenSettings}
      settingsLabelKey={settingsAvailable ? "settings.title" : "policy.configure"}
      onOpenSettings={handleOpenSettings}
      onSelect={handleSelectConnection}
      onCollapseList={useHostColumns ? undefined : () => setListCollapsed(true)}
    />
  );

  const detailPane = (
    <ChannelDetailPane
      pageProps={props}
      snapshot={snapshot}
      account={selectedAccount}
      activeTab={activeTab}
      availableTabs={availableTabs}
      onSelectTab={setRequestedTab}
      narrow={narrow}
      listCollapsed={desktopListCollapsed}
      onReturnToList={() => setShowingDetail(false)}
      onExpandList={() => setListCollapsed(false)}
      canCreate={canCreate}
      onCreate={handleCreate}
      allowConnectionControl={allowConnectionControl}
      allowConnectionReconnect={allowConnectionReconnect}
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
