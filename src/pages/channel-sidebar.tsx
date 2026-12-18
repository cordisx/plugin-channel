import type { BrandIconV1 } from "@cordisx/protocol/brand-icon/v1";
import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Button, Icon, SearchField, Select } from "cordisx/ui";
import {
  type HostBrandIconComponent,
  type HostIconButtonComponent,
  resolveBrandIcon,
  resolveIconButton,
  resolveNavTree,
} from "../host-workspace.js";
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
  readCollapsedDevices,
  selectionKey,
  writeCollapsedDevices,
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
  readonly searchOpen?: boolean | undefined;
  readonly onSearchOpenChange?: ((open: boolean) => void) | undefined;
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

function rasterDataUrl(mediaType: string, data: string): string {
  return `data:${mediaType};base64,${data}`;
}

function ConnectionLeafVisual({
  account,
  HostBrandIcon,
}: {
  readonly account: ChannelManagerAccountV4;
  readonly HostBrandIcon: HostBrandIconComponent | undefined;
}) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const avatar = account.accountAvatar;
  const showAvatar = avatar !== undefined && !avatarFailed;
  const platformIcon: BrandIconV1 = channelPlatformIcon(account.adapterKind);
  const tone = connectionStatusTone(account);

  const glyph = showAvatar
    ? (
      <img
        className="cxc-tree-avatar"
        src={rasterDataUrl(avatar.mediaType, avatar.data)}
        alt=""
        draggable={false}
        onError={() => setAvatarFailed(true)}
      />
    )
    : HostBrandIcon
    ? <HostBrandIcon kind="provider" id={account.adapterKind} icon={platformIcon} size={16} />
    : typeof platformIcon === "string"
    ? <Icon name={platformIcon} className="cxc-tree-glyph" />
    : (
      <img
        className="cxc-tree-platform-img"
        src={rasterDataUrl(platformIcon.image.mediaType, platformIcon.image.data)}
        alt=""
        draggable={false}
      />
    );

  return (
    <span className="cxc-tree-visual">
      {glyph}
      <span className="cxc-tree-status-dot" data-tone={tone} aria-hidden="true" />
    </span>
  );
}

function DeviceFolderVisual({
  node,
  locale,
}: {
  readonly node: MeshChannelNode;
  readonly locale: string;
}) {
  return (
    <span className="cxc-tree-visual" data-device-visual="true">
      <Icon name={node.isSelf ? "host:monitor" : "host:cluster"} className="cxc-tree-glyph" />
      <span
        className="cxc-tree-status-dot"
        data-online={node.online ? "true" : "false"}
        title={copy(locale, node.online ? "device.online" : "device.offline")}
        aria-hidden="true"
      />
    </span>
  );
}

function ToolbarIconAction({
  HostIconButton,
  icon,
  label,
  className,
  active,
  disabled,
  ariaExpanded,
  ariaPressed,
  dataFilterActive,
  dataDeviceAdd,
  title,
  onClick,
  onPointerDown,
}: {
  readonly HostIconButton: HostIconButtonComponent | undefined;
  readonly icon: ReactNode;
  readonly label: string;
  readonly className?: string;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly ariaExpanded?: boolean;
  readonly ariaPressed?: boolean;
  readonly dataFilterActive?: boolean;
  readonly dataDeviceAdd?: string;
  readonly title?: string;
  readonly onClick: (event: { stopPropagation: () => void }) => void;
  readonly onPointerDown?: (event: { stopPropagation: () => void }) => void;
}) {
  const sharedData = {
    ...(dataFilterActive ? { "data-filter-active": "true" } : {}),
    ...(dataDeviceAdd === undefined ? {} : { "data-device-add": dataDeviceAdd }),
  };

  if (HostIconButton) {
    return (
      <HostIconButton
        icon={icon}
        label={label}
        {...(title === undefined ? {} : { title })}
        {...(className === undefined ? {} : { className })}
        {...(active ? { active: true } : {})}
        {...(disabled ? { disabled: true } : {})}
        {...(ariaExpanded === undefined ? {} : { "aria-expanded": ariaExpanded })}
        {...(ariaPressed === undefined ? {} : { "aria-pressed": ariaPressed })}
        {...sharedData}
        onPointerDown={onPointerDown}
        onClick={onClick}
      />
    );
  }

  return (
    <button
      type="button"
      className={className ? `cxc-sidebar-icon-btn ${className}` : "cxc-sidebar-icon-btn"}
      aria-label={label}
      title={title ?? label}
      disabled={disabled}
      aria-expanded={ariaExpanded}
      aria-pressed={ariaPressed}
      {...sharedData}
      onPointerDown={onPointerDown}
      onClick={onClick}
    >
      {icon}
    </button>
  );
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

  const [uncontrolledSearchOpen, setUncontrolledSearchOpen] = useState(false);
  const searchOpen = controlledSearchOpen ?? uncontrolledSearchOpen;
  const setSearchOpen = (next: boolean) => {
    if (controlledSearchOpen === undefined) setUncontrolledSearchOpen(next);
    onSearchOpenChange?.(next);
  };

  const [filterOpen, setFilterOpen] = useState(false);
  const [collapsedDevices, setCollapsedDevices] = useState<Readonly<Record<string, boolean>>>(() =>
    readCollapsedDevices()
  );
  const searchPanelRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());

  const trimmedQuery = query.trim();
  const hasTextFilter = trimmedQuery !== "";
  const hasStateFilter = stateFilter !== "all";
  const hasFilter = hasTextFilter || hasStateFilter;
  const showStateSelect = filterOpen || hasStateFilter;

  useEffect(() => {
    if (!searchOpen || typeof requestAnimationFrame !== "function") return;
    const frame = requestAnimationFrame(() => {
      searchPanelRef.current?.querySelector<HTMLInputElement>("input")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [searchOpen]);

  const stateOptions = [
    { value: "all", label: copy(locale, "filter.all-states") },
    ...CHANNEL_CONNECTION_STATES.map(state => ({
      value: state,
      label: copy(locale, `state.${state}`),
    })),
  ];

  const isDeviceExpanded = (nodeId: string): boolean => hasFilter || !collapsedDevices[nodeId];

  const setDeviceExpanded = (nodeId: string, expanded: boolean) => {
    setCollapsedDevices(current => {
      const next = { ...current, [nodeId]: !expanded };
      writeCollapsedDevices(next);
      return next;
    });
  };

  const flatRows: FlatRowEntry[] = groupedByDevice && deviceGroups
    ? deviceGroups.flatMap(group =>
      !isDeviceExpanded(group.node.nodeId)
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

  const clearFilters = () => {
    onQueryChange("");
    onStateFilterChange("all");
  };

  const activeFilterSummary = [
    ...(hasTextFilter ? [trimmedQuery] : []),
    ...(hasStateFilter ? [copy(locale, `state.${stateFilter}`)] : []),
  ].join(" · ");

  const renderConnectionLeaf = (account: ChannelManagerAccountV4, nodeId: string | undefined) => {
    const rowKey = nodeId === undefined ? account.connectionToken : selectionKey(nodeId, account.connectionToken);
    const isSelected = isRowSelected(account, nodeId);
    const title = connectionDisplayName(account, locale);
    const summary = connectionSummaryText(account, locale);
    const tooltip = `${title} · ${summary}`;
    const visual = <ConnectionLeafVisual account={account} HostBrandIcon={HostBrandIcon} />;

    if (HostNavTree) {
      const { NavTreeItem } = HostNavTree;
      return (
        <NavTreeItem
          key={rowKey}
          ref={node => {
            if (node === null) rowRefs.current.delete(rowKey);
            else rowRefs.current.set(rowKey, node);
          }}
          className="cxc-channel-leaf"
          label={title}
          icon={visual}
          active={isSelected}
          title={tooltip}
          aria-pressed={isSelected}
          data-selected={isSelected ? "true" : undefined}
          data-connection-token={account.connectionToken}
          {...(nodeId === undefined ? {} : { "data-node-id": nodeId })}
          onSelect={() => onSelect(account.connectionToken, nodeId)}
          onKeyDown={event => handleRowKeyDown(event, rowKey)}
        />
      );
    }

    return (
      <button
        key={rowKey}
        ref={node => {
          if (node === null) rowRefs.current.delete(rowKey);
          else rowRefs.current.set(rowKey, node);
        }}
        type="button"
        className="cxc-tree-item-fallback cxc-channel-leaf"
        title={tooltip}
        aria-current={isSelected ? "page" : undefined}
        aria-pressed={isSelected}
        data-active={isSelected ? "true" : undefined}
        data-selected={isSelected ? "true" : undefined}
        data-connection-token={account.connectionToken}
        {...(nodeId === undefined ? {} : { "data-node-id": nodeId })}
        onClick={() => onSelect(account.connectionToken, nodeId)}
        onKeyDown={event => handleRowKeyDown(event, rowKey)}
      >
        <span className="cxc-tree-item-icon" aria-hidden="true">{visual}</span>
        <span className="cxc-tree-item-label">{title}</span>
      </button>
    );
  };

  const renderDeviceGroup = ({ node, accounts: nodeAccounts }: FilteredDeviceGroup) => {
    const expanded = isDeviceExpanded(node.nodeId);
    const deviceLabel = formatDeviceGroupLabel(node, locale);
    const allowAdd = canCreateOnDevice ? canCreateOnDevice(node) : (canCreate && node.online);
    const addLabel = `${copy(locale, "device.add-connection")} (${deviceLabel})`;
    const addTitle = allowAdd
      ? addLabel
      : copy(locale, node.online ? "create.unavailable" : "device.offline");
    const groupHasSelected = nodeAccounts.some(account => isRowSelected(account, node.nodeId));
    const deviceIcon = <DeviceFolderVisual node={node} locale={locale} />;
    const addAction = onCreate
      ? (
        <ToolbarIconAction
          HostIconButton={HostIconButton}
          icon={<Icon name="host:new" className="cxc-tree-action-icon" />}
          label={addLabel}
          title={addTitle}
          className="cxc-tree-group-add-btn"
          disabled={!allowAdd}
          dataDeviceAdd={node.nodeId}
          onPointerDown={event => event.stopPropagation()}
          onClick={event => {
            event.stopPropagation();
            onCreate(node.nodeId);
          }}
        />
      )
      : undefined;

    const childrenContent = nodeAccounts.length === 0
      ? (
        <p className="cxc-tree-group-empty">
          {!node.online
            ? copy(locale, "device.offline")
            : node.error
            ? copy(locale, "device.unreachable")
            : copy(locale, "device.empty")}
        </p>
      )
      : nodeAccounts.map(account => renderConnectionLeaf(account, node.nodeId));

    if (HostNavTree) {
      const { NavTreeGroup } = HostNavTree;
      return (
        <NavTreeGroup
          key={node.nodeId}
          id={node.nodeId}
          label={deviceLabel}
          icon={deviceIcon}
          expanded={expanded}
          active={groupHasSelected}
          onExpandedChange={next => setDeviceExpanded(node.nodeId, next)}
          {...(addAction === undefined ? {} : { actions: addAction })}
          data-device-group={node.nodeId}
          data-device-self={node.isSelf ? "true" : undefined}
          data-device-online={node.online ? "true" : "false"}
        >
          {childrenContent}
        </NavTreeGroup>
      );
    }

    return (
      <div
        key={node.nodeId}
        className="cxc-tree-group-fallback"
        role="group"
        aria-label={deviceLabel}
        data-device-group={node.nodeId}
        data-device-self={node.isSelf ? "true" : undefined}
        data-device-online={node.online ? "true" : "false"}
        data-expanded={expanded ? "true" : "false"}
        data-has-active={groupHasSelected ? "true" : undefined}
      >
        <div className="cxc-tree-group-header" data-has-actions={addAction ? "true" : undefined}>
          <button
            type="button"
            className="cxc-tree-group-toggle"
            aria-expanded={expanded}
            onClick={() => setDeviceExpanded(node.nodeId, !expanded)}
            onKeyDown={event => {
              if (event.key === "ArrowLeft" && expanded) {
                event.preventDefault();
                setDeviceExpanded(node.nodeId, false);
              } else if (event.key === "ArrowRight" && !expanded) {
                event.preventDefault();
                setDeviceExpanded(node.nodeId, true);
              }
            }}
          >
            <span className="cxc-tree-group-icon" aria-hidden="true">{deviceIcon}</span>
            <span className="cxc-tree-group-heading">
              <span className="cxc-tree-group-label">{deviceLabel}</span>
              <span className="cxc-tree-chevron" data-collapsed={!expanded ? "true" : undefined} aria-hidden="true">
                <Icon name="host:chevron-right" className="cxc-tree-chevron-icon" />
              </span>
            </span>
          </button>
          {addAction ? <div className="cxc-tree-group-actions">{addAction}</div> : null}
        </div>
        {expanded ? <div className="cxc-tree-children">{childrenContent}</div> : null}
      </div>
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
            <ToolbarIconAction
              HostIconButton={HostIconButton}
              icon={<Icon name="search" className="cxc-toolbar-icon" />}
              label={copy(locale, "search.connections")}
              active={searchOpen || hasFilter}
              ariaExpanded={searchOpen}
              ariaPressed={searchOpen || hasFilter}
              dataFilterActive={!searchOpen && hasFilter}
              onClick={() => setSearchOpen(!searchOpen)}
            />
            {canCreate && onCreate
              ? (
                <ToolbarIconAction
                  HostIconButton={HostIconButton}
                  icon={<Icon name="host:new" className="cxc-toolbar-icon" />}
                  label={copy(locale, "create")}
                  onClick={() => onCreate()}
                />
              )
              : null}
            {canOpenSettings && onOpenSettings
              ? (
                <ToolbarIconAction
                  HostIconButton={HostIconButton}
                  icon={<Icon name="host:settings" className="cxc-toolbar-icon" />}
                  label={copy(locale, settingsLabelKey)}
                  onClick={onOpenSettings}
                />
              )
              : null}
            {onCollapseList
              ? (
                <ToolbarIconAction
                  HostIconButton={HostIconButton}
                  icon={<Icon name="host:sidebar-collapse" className="cxc-toolbar-icon" />}
                  label={copy(locale, "sidebar.collapse")}
                  onClick={onCollapseList}
                />
              )
              : null}
          </div>
        </header>
      )}

      {searchOpen
        ? (
          <div
            ref={searchPanelRef}
            className="cxc-list-search-panel"
            data-channel-sidebar-search="true"
            onKeyDown={event => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              event.stopPropagation();
              if (filterOpen) {
                setFilterOpen(false);
                return;
              }
              setSearchOpen(false);
            }}
          >
            <div className="cxc-list-search-row">
              <div className="cxc-list-search-field">
                <SearchField
                  value={query}
                  onChange={onQueryChange}
                  clearable
                  clearLabel={copy(locale, "search.clear")}
                  placeholder={copy(locale, "search.connections")}
                  aria-label={copy(locale, "search.connections")}
                />
              </div>
              <ToolbarIconAction
                HostIconButton={HostIconButton}
                icon={<Icon name="host:filter" className="cxc-toolbar-icon" />}
                label={copy(locale, "filter.state")}
                className="cxc-list-filter-toggle-btn"
                active={showStateSelect || hasStateFilter}
                ariaExpanded={showStateSelect}
                ariaPressed={showStateSelect || hasStateFilter}
                dataFilterActive={hasStateFilter}
                onClick={() => setFilterOpen(current => !current)}
              />
            </div>
            {showStateSelect
              ? (
                <div className="cxc-list-filter-tray">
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

      {!searchOpen && hasFilter
        ? (
          <div className="cxc-list-active-filter" data-channel-active-filter="true">
            <button
              type="button"
              className="cxc-active-filter-pill"
              aria-label={`${copy(locale, "filter.active")}: ${activeFilterSummary}`}
              title={`${copy(locale, "filter.active")}: ${activeFilterSummary}`}
              onClick={() => setSearchOpen(true)}
            >
              <Icon name="search" className="cxc-active-filter-icon" />
              <span className="cxc-active-filter-text">
                {copy(locale, "filter.active")}: {activeFilterSummary}
              </span>
            </button>
            <button
              type="button"
              className="cxc-active-filter-clear"
              aria-label={copy(locale, "filter.clear")}
              title={copy(locale, "filter.clear")}
              onClick={clearFilters}
            >
              <Icon name="host:close" className="cxc-active-filter-icon" />
            </button>
          </div>
        )
        : null}

      <div className="cxc-sidebar-list" data-channel-connection-list="true">
        {groupedByDevice && deviceGroups
          ? deviceGroups.length === 0
            ? (
              <div className="cxc-sidebar-empty" role="status">
                <p className="cxc-sidebar-empty-title">{copy(locale, "empty.search")}</p>
                {hasFilter
                  ? <Button variant="ghost" onClick={clearFilters}>{copy(locale, "filter.clear")}</Button>
                  : null}
              </div>
            )
            : renderTreeContainer(deviceGroups.map(renderDeviceGroup))
          : accounts.length === 0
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
          : renderTreeContainer(accounts.map(account => renderConnectionLeaf(account, undefined)))}
      </div>
    </aside>
  );
}
