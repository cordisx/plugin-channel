import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import { type KeyboardEvent, useRef, useState } from "cordisx/react";
import { Button, Icon, IdentityVisual, SearchField, Select } from "cordisx/ui";
import { copy } from "../locales.js";
import { formatDeviceGroupLabel, type MeshChannelNode } from "../mesh-channels.js";
import { channelPlatformIcon } from "../platform-icons.js";
import {
  CHANNEL_CONNECTION_STATES,
  type ChannelStateFilter,
  connectionDisplayName,
  connectionStatusTone,
  connectionSummaryText,
  type FilteredDeviceGroup,
  selectionKey,
} from "../workspace-model.js";

export interface ChannelSidebarProps {
  readonly accounts: readonly ChannelManagerAccountV4[];
  readonly totalCount: number;
  readonly selectedToken: string | undefined;
  readonly selectedNodeId?: string | undefined;
  readonly deviceGroups?: readonly FilteredDeviceGroup[] | undefined;
  readonly groupedByDevice?: boolean | undefined;
  readonly locale: string;
  readonly query: string;
  readonly onQueryChange: (next: string) => void;
  readonly stateFilter: ChannelStateFilter;
  readonly onStateFilterChange: (next: ChannelStateFilter) => void;
  readonly headerHosted: boolean;
  readonly canCreate: boolean;
  readonly onCreate?: ((nodeId?: string) => void) | undefined;
  readonly canCreateOnDevice?: ((node: MeshChannelNode) => boolean) | undefined;
  readonly canOpenSettings: boolean;
  readonly settingsLabelKey: "settings.title" | "policy.configure";
  readonly onOpenSettings?: (() => void) | undefined;
  readonly onSelect: (connectionToken: string, nodeId?: string) => void;
  readonly onCollapseList?: (() => void) | undefined;
}

interface FlatRowEntry {
  readonly key: string;
  readonly nodeId: string | undefined;
  readonly account: ChannelManagerAccountV4;
}

export function ChannelSidebar({
  accounts,
  totalCount,
  selectedToken,
  selectedNodeId,
  deviceGroups,
  groupedByDevice = false,
  locale,
  query,
  onQueryChange,
  stateFilter,
  onStateFilterChange,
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
  const [filterOpen, setFilterOpen] = useState(false);
  const [collapsedDevices, setCollapsedDevices] = useState<Readonly<Record<string, boolean>>>({});
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());
  const hasFilter = query.trim() !== "" || stateFilter !== "all";
  const showControls = totalCount > 0 || hasFilter || groupedByDevice;
  const showStateSelect = filterOpen || stateFilter !== "all";

  const stateOptions = [
    { value: "all", label: copy(locale, "filter.all-states") },
    ...CHANNEL_CONNECTION_STATES.map(state => ({
      value: state,
      label: copy(locale, `state.${state}`),
    })),
  ];

  const flatRows: FlatRowEntry[] = groupedByDevice && deviceGroups
    ? deviceGroups.flatMap(group =>
      collapsedDevices[group.node.nodeId]
        ? []
        : group.accounts.map(account => ({
          key: selectionKey(group.node.nodeId, account.connectionToken),
          nodeId: group.node.nodeId,
          account,
        }))
    )
    : accounts.map(account => ({
      key: selectedNodeId ? selectionKey(selectedNodeId, account.connectionToken) : account.connectionToken,
      nodeId: undefined,
      account,
    }));

  const isRowSelected = (account: ChannelManagerAccountV4, nodeId: string | undefined): boolean => {
    if (account.connectionToken !== selectedToken) return false;
    if (nodeId !== undefined && selectedNodeId !== undefined) return nodeId === selectedNodeId;
    return true;
  };

  const handleRowKeyDown = (event: KeyboardEvent<HTMLButtonElement>, rowKey: string) => {
    if (flatRows.length <= 1) return;
    const currentIndex = flatRows.findIndex(item => item.key === rowKey);
    if (currentIndex < 0) return;
    const nextIndex = event.key === "ArrowDown"
      ? (currentIndex + 1) % flatRows.length
      : event.key === "ArrowUp"
      ? (currentIndex - 1 + flatRows.length) % flatRows.length
      : event.key === "Home"
      ? 0
      : event.key === "End"
      ? flatRows.length - 1
      : undefined;
    if (nextIndex === undefined) return;
    event.preventDefault();
    const target = flatRows[nextIndex];
    if (!target) return;
    rowRefs.current.get(target.key)?.focus({ preventScroll: true });
    onSelect(target.account.connectionToken, target.nodeId);
  };

  const toggleDeviceCollapsed = (nodeId: string) => {
    setCollapsedDevices(current => ({ ...current, [nodeId]: !current[nodeId] }));
  };

  const renderConnectionRow = (account: ChannelManagerAccountV4, nodeId: string | undefined) => {
    const rowKey = nodeId === undefined ? account.connectionToken : selectionKey(nodeId, account.connectionToken);
    const isSelected = isRowSelected(account, nodeId);
    const title = connectionDisplayName(account, locale);
    const summary = connectionSummaryText(account, locale);
    return (
      <div
        key={rowKey}
        className="cxc-connection-item"
        role="listitem"
      >
        <button
          ref={node => {
            if (node === null) rowRefs.current.delete(rowKey);
            else rowRefs.current.set(rowKey, node);
          }}
          type="button"
          className="cxc-connection-row"
          aria-current={isSelected ? "page" : undefined}
          aria-pressed={isSelected}
          data-selected={isSelected ? "true" : undefined}
          data-connection-token={account.connectionToken}
          {...(nodeId === undefined ? {} : { "data-node-id": nodeId })}
          onClick={() => onSelect(account.connectionToken, nodeId)}
          onKeyDown={event => handleRowKeyDown(event, rowKey)}
        >
          <span className="cxc-connection-visual">
            <IdentityVisual
              size={32}
              icon={channelPlatformIcon(account.adapterKind)}
              {...(account.accountAvatar === undefined ? {} : { avatar: account.accountAvatar })}
            />
            <span
              className="cxc-connection-status-dot"
              data-tone={connectionStatusTone(account)}
              aria-hidden="true"
            />
          </span>
          <span className="cxc-connection-copy">
            <span className="cxc-connection-name">{title}</span>
            <span className="cxc-connection-summary">{summary}</span>
          </span>
        </button>
      </div>
    );
  };

  return (
    <aside
      className="cxc-sidebar"
      aria-label={copy(locale, "accounts")}
      data-channel-sidebar="true"
      data-grouped-by-device={groupedByDevice ? "true" : undefined}
    >
      {headerHosted ? null : (
        <header className="cxc-sidebar-header">
          <div className="cxc-sidebar-header-leading">
            <span className="cxc-sidebar-title-icon-slot" aria-hidden="true">
              <Icon name="host:hierarchy" className="cxc-sidebar-title-icon" />
            </span>
            <h2 className="cxc-pane-title">{copy(locale, "accounts.short")}</h2>
          </div>
          <div className="cxc-sidebar-header-actions">
            {canOpenSettings && onOpenSettings
              ? (
                <button
                  type="button"
                  className="cxc-sidebar-icon-btn"
                  aria-label={copy(locale, settingsLabelKey)}
                  title={copy(locale, settingsLabelKey)}
                  onClick={onOpenSettings}
                >
                  <Icon name="host:settings" className="cxc-toolbar-icon" />
                </button>
              )
              : null}
            {canCreate && onCreate
              ? (
                <button
                  type="button"
                  className="cxc-sidebar-icon-btn"
                  aria-label={copy(locale, "create")}
                  title={copy(locale, "create")}
                  onClick={() => onCreate()}
                >
                  <Icon name="host:new" className="cxc-toolbar-icon" />
                </button>
              )
              : null}
            {onCollapseList
              ? (
                <button
                  type="button"
                  className="cxc-sidebar-icon-btn"
                  aria-label={copy(locale, "sidebar.collapse")}
                  title={copy(locale, "sidebar.collapse")}
                  onClick={onCollapseList}
                >
                  <Icon name="host:sidebar-collapse" className="cxc-toolbar-icon" />
                </button>
              )
              : null}
          </div>
        </header>
      )}

      {showControls
        ? (
          <div className="cxc-sidebar-controls" data-channel-sidebar-controls="true">
            <div className="cxc-sidebar-search-row">
              <div className="cxc-sidebar-search-field">
                <SearchField
                  value={query}
                  onChange={onQueryChange}
                  clearable
                  clearLabel={copy(locale, "search.clear")}
                  placeholder={copy(locale, "search.connections")}
                  aria-label={copy(locale, "search.connections")}
                />
              </div>
              <button
                type="button"
                className="cxc-sidebar-icon-btn"
                aria-label={copy(locale, "filter.state")}
                title={copy(locale, "filter.state")}
                aria-expanded={showStateSelect}
                aria-pressed={showStateSelect}
                data-filter-active={stateFilter !== "all" ? "true" : undefined}
                onClick={() => setFilterOpen(current => !current)}
              >
                <Icon name="host:layers" className="cxc-toolbar-icon" />
              </button>
            </div>
            {showStateSelect
              ? (
                <div className="cxc-sidebar-filter-row">
                  <Select
                    density="compact"
                    aria-label={copy(locale, "filter.state")}
                    value={stateFilter}
                    options={stateOptions}
                    onChange={value => onStateFilterChange(value as ChannelStateFilter)}
                  />
                </div>
              )
              : null}
          </div>
        )
        : null}

      <div className="cxc-sidebar-list" role={groupedByDevice ? undefined : "list"} data-channel-connection-list="true">
        {groupedByDevice && deviceGroups
          ? (
            deviceGroups.length === 0
              ? (
                <div className="cxc-sidebar-empty" role="status">
                  <p className="cxc-sidebar-empty-title">{copy(locale, "empty.search")}</p>
                  {hasFilter
                    ? (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          onQueryChange("");
                          onStateFilterChange("all");
                        }}
                      >
                        {copy(locale, "filter.clear")}
                      </Button>
                    )
                    : null}
                </div>
              )
              : deviceGroups.map(({ node, accounts: nodeAccounts }) => {
                const collapsed = Boolean(collapsedDevices[node.nodeId]);
                const deviceLabel = formatDeviceGroupLabel(node, locale);
                const allowAdd = canCreateOnDevice ? canCreateOnDevice(node) : (canCreate && node.online);
                const addLabel = `${copy(locale, "device.add-connection")} (${deviceLabel})`;
                return (
                  <section
                    key={node.nodeId}
                    className="cxc-device-group"
                    aria-label={deviceLabel}
                    data-device-group={node.nodeId}
                    data-device-self={node.isSelf ? "true" : undefined}
                    data-device-online={node.online ? "true" : "false"}
                  >
                    <div className="cxc-device-group-header">
                      <button
                        type="button"
                        className="cxc-device-group-toggle"
                        aria-expanded={!collapsed}
                        onClick={() => toggleDeviceCollapsed(node.nodeId)}
                      >
                        <span
                          className="cxc-device-chevron"
                          data-collapsed={collapsed ? "true" : undefined}
                          aria-hidden="true"
                        >
                          <svg className="cxc-device-chevron-svg" viewBox="0 0 12 12" fill="none">
                            <path
                              d="M4.5 2.5L8 6L4.5 9.5"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </span>
                        <span
                          className="cxc-device-dot"
                          data-online={node.online ? "true" : "false"}
                          title={copy(locale, node.online ? "device.online" : "device.offline")}
                          aria-hidden="true"
                        />
                        <span className="cxc-device-name">{deviceLabel}</span>
                        <span className="cxc-device-count" data-device-count={node.accounts.length}>
                          {node.accounts.length}
                        </span>
                      </button>
                      {onCreate
                        ? (
                          <button
                            type="button"
                            className="cxc-device-add-btn"
                            aria-label={addLabel}
                            title={allowAdd
                              ? addLabel
                              : copy(locale, node.online ? "create.unavailable" : "device.offline")}
                            disabled={!allowAdd}
                            data-device-add={node.nodeId}
                            onClick={() => onCreate(node.nodeId)}
                          >
                            <Icon name="host:new" className="cxc-device-add-icon" />
                          </button>
                        )
                        : null}
                    </div>
                    {collapsed ? null : (
                      <div className="cxc-device-group-items" role="list">
                        {nodeAccounts.length === 0
                          ? (
                            <p className="cxc-device-group-empty">
                              {!node.online
                                ? copy(locale, "device.offline")
                                : node.error
                                ? copy(locale, "device.unreachable")
                                : copy(locale, "device.empty")}
                            </p>
                          )
                          : nodeAccounts.map(account => renderConnectionRow(account, node.nodeId))}
                      </div>
                    )}
                  </section>
                );
              })
          )
          : accounts.length === 0
          ? (
            <div className="cxc-sidebar-empty" role="status">
              <p className="cxc-sidebar-empty-title">
                {copy(locale, totalCount === 0 ? "accounts.empty" : "empty.search")}
              </p>
              {totalCount === 0 && canCreate && onCreate
                ? (
                  <Button variant="secondary" onClick={() => onCreate()}>
                    {copy(locale, "create")}
                  </Button>
                )
                : hasFilter
                ? (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      onQueryChange("");
                      onStateFilterChange("all");
                    }}
                  >
                    {copy(locale, "filter.clear")}
                  </Button>
                )
                : null}
            </div>
          )
          : accounts.map(account => renderConnectionRow(account, undefined))}
      </div>
    </aside>
  );
}
