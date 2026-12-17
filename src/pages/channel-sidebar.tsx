import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import { type KeyboardEvent, useRef, useState } from "cordisx/react";
import { Button, Icon, IdentityVisual, SearchField, Select } from "cordisx/ui";
import { copy } from "../locales.js";
import { channelPlatformIcon } from "../platform-icons.js";
import {
  CHANNEL_CONNECTION_STATES,
  type ChannelStateFilter,
  connectionDisplayName,
  connectionStatusTone,
  connectionSummaryText,
} from "../workspace-model.js";

export interface ChannelSidebarProps {
  readonly accounts: readonly ChannelManagerAccountV4[];
  readonly totalCount: number;
  readonly selectedToken: string | undefined;
  readonly locale: string;
  readonly query: string;
  readonly onQueryChange: (next: string) => void;
  readonly stateFilter: ChannelStateFilter;
  readonly onStateFilterChange: (next: ChannelStateFilter) => void;
  readonly headerHosted: boolean;
  readonly canCreate: boolean;
  readonly onCreate?: () => void;
  readonly canOpenSettings: boolean;
  readonly settingsLabelKey: "settings.title" | "policy.configure";
  readonly onOpenSettings?: () => void;
  readonly onSelect: (connectionToken: string) => void;
  readonly onCollapseList?: (() => void) | undefined;
}

export function ChannelSidebar({
  accounts,
  totalCount,
  selectedToken,
  locale,
  query,
  onQueryChange,
  stateFilter,
  onStateFilterChange,
  headerHosted,
  canCreate,
  onCreate,
  canOpenSettings,
  settingsLabelKey,
  onOpenSettings,
  onSelect,
  onCollapseList,
}: ChannelSidebarProps) {
  const [filterOpen, setFilterOpen] = useState(false);
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());
  const hasFilter = query.trim() !== "" || stateFilter !== "all";
  const showControls = totalCount > 0 || hasFilter;
  const showStateSelect = filterOpen || stateFilter !== "all";

  const stateOptions = [
    { value: "all", label: copy(locale, "filter.all-states") },
    ...CHANNEL_CONNECTION_STATES.map(state => ({
      value: state,
      label: copy(locale, `state.${state}`),
    })),
  ];

  const handleRowKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (accounts.length <= 1) return;
    const nextIndex = event.key === "ArrowDown"
      ? (index + 1) % accounts.length
      : event.key === "ArrowUp"
      ? (index - 1 + accounts.length) % accounts.length
      : event.key === "Home"
      ? 0
      : event.key === "End"
      ? accounts.length - 1
      : undefined;
    if (nextIndex === undefined) return;
    event.preventDefault();
    const target = accounts[nextIndex];
    if (!target) return;
    rowRefs.current.get(target.connectionToken)?.focus({ preventScroll: true });
    onSelect(target.connectionToken);
  };

  return (
    <aside className="cxc-sidebar" aria-label={copy(locale, "accounts")} data-channel-sidebar="true">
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
                  onClick={onCreate}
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

      <div className="cxc-sidebar-list" role="list" data-channel-connection-list="true">
        {accounts.length === 0
          ? (
            <div className="cxc-sidebar-empty" role="status">
              <p className="cxc-sidebar-empty-title">
                {copy(locale, totalCount === 0 ? "accounts.empty" : "empty.search")}
              </p>
              {totalCount === 0 && canCreate && onCreate
                ? (
                  <Button variant="secondary" onClick={onCreate}>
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
          : accounts.map((account, index) => {
            const isSelected = account.connectionToken === selectedToken;
            const title = connectionDisplayName(account, locale);
            const summary = connectionSummaryText(account, locale);
            return (
              <div
                key={account.connectionToken}
                className="cxc-connection-item"
                role="listitem"
              >
                <button
                  ref={node => {
                    if (node === null) rowRefs.current.delete(account.connectionToken);
                    else rowRefs.current.set(account.connectionToken, node);
                  }}
                  type="button"
                  className="cxc-connection-row"
                  aria-current={isSelected ? "page" : undefined}
                  aria-pressed={isSelected}
                  data-selected={isSelected ? "true" : undefined}
                  data-connection-token={account.connectionToken}
                  onClick={() => onSelect(account.connectionToken)}
                  onKeyDown={event => handleRowKeyDown(event, index)}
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
          })}
      </div>
    </aside>
  );
}
