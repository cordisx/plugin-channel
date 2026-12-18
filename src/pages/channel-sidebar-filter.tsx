import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Icon, SearchField } from "cordisx/ui";
import { type HostPopoverProps, resolvePopover } from "../host-workspace.js";
import { copy } from "../locales.js";
import { formatDeviceGroupLabel, type MeshChannelNode } from "../mesh-channels.js";
import {
  CHANNEL_STATE_FILTER_OPTIONS,
  type ChannelConnectionDotTone,
  type ChannelDeviceFilter,
  type ChannelStateFilter,
  stateFilterLabel,
} from "../workspace-model.js";
import { DeviceVisibilityTrayRow, HiddenDevicesIndicator } from "./channel-device-visibility.js";

/** Lucide SlidersHorizontal filter icon matching CordisX sidebar 16x16 stroke weight (1.75). */
export function ChannelFilterIcon({ className = "cxc-toolbar-icon" }: { readonly className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-filter-glyph="filter"
      aria-hidden="true"
    >
      <path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4" />
    </svg>
  );
}

/** Crisp 16x16 device monitor glyph matching Conversations sidebar device filter row. */
function DeviceMonitorIcon({ className }: { readonly className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-filter-glyph="device"
      aria-hidden="true"
    >
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8" />
      <path d="M12 17v4" />
    </svg>
  );
}

/** Crisp 16x16 connection-state activity glyph aligned to CordisX 1.75 stroke weight. */
function ConnectionStateIcon({ className }: { readonly className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-filter-glyph="state"
      aria-hidden="true"
    >
      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
    </svg>
  );
}

function FilterChevronGlyph() {
  return (
    <span className="cxc-sft-chevron-slot" aria-hidden="true">
      <svg className="cxc-sft-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M4.25 6.25L8 10L11.75 6.25"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

function SelectedCheckGlyph() {
  return (
    <svg
      className="cxc-sft-check"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.5 8.5L6.5 11.5L12.5 5" />
    </svg>
  );
}

function FilterPopover({
  open,
  onOpenChange,
  trigger,
  content,
  placement = "bottom",
  align = "start",
  role = "menu",
  className,
  "aria-label": ariaLabel,
}: HostPopoverProps) {
  const HostPopover = useMemo(() => resolvePopover(), []);
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || HostPopover !== undefined || typeof document === "undefined") return;
    const onPointerDown = (event: PointerEvent) => {
      if (anchorRef.current && event.target instanceof Node && !anchorRef.current.contains(event.target)) {
        onOpenChange(false);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [HostPopover, onOpenChange, open]);

  if (HostPopover !== undefined) {
    return (
      <HostPopover
        open={open}
        onOpenChange={onOpenChange}
        trigger={trigger}
        content={content}
        placement={placement}
        align={align}
        role={role}
        {...(ariaLabel === undefined ? {} : { "aria-label": ariaLabel })}
        {...(className === undefined ? {} : { className })}
      />
    );
  }

  return (
    <div ref={anchorRef} className="cxc-sft-menu-anchor">
      {trigger}
      {open
        ? (
          <div
            className={className ? `cxc-sft-popover-fallback ${className}` : "cxc-sft-popover-fallback"}
            role={role}
            aria-label={ariaLabel}
          >
            {content}
          </div>
        )
        : null}
    </div>
  );
}

interface FilterSelectOption {
  readonly value: string;
  readonly label: string;
  readonly tone?: ChannelConnectionDotTone;
  readonly badge?: string;
}

function stateOptionTone(state: ChannelStateFilter): ChannelConnectionDotTone | undefined {
  if (state === "ready") return "ready";
  if (state === "starting") return "starting";
  if (state === "retrying") return "retrying";
  if (state === "error" || state === "unavailable") return "unavailable";
  if (state === "disabled" || state === "stopped") return "inactive";
  return undefined;
}

function ChannelFilterSelect({
  filterId,
  label,
  allLabel,
  value,
  options,
  icon,
  onChange,
}: {
  readonly filterId: "state" | "device";
  readonly label: string;
  readonly allLabel: string;
  readonly value: string;
  readonly options: readonly FilterSelectOption[];
  readonly icon: ReactNode;
  readonly onChange: (next: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const active = value !== "all";
  const selectedOption = options.find(opt => opt.value === value);
  const displayLabel = active ? (selectedOption?.label ?? value) : allLabel;

  const handleSelect = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  };

  return (
    <div
      className="cxc-sft-row"
      data-filter-id={filterId}
      data-embedded-icon="true"
      data-active={active ? "true" : undefined}
    >
      <div className="cxc-sft-row-control">
        <div className="cxc-sft-select-wrap">
          <FilterPopover
            open={open}
            onOpenChange={setOpen}
            role="menu"
            aria-label={label}
            className="cxc-sft-popover"
            placement="bottom"
            align="start"
            trigger={
              <button
                ref={triggerRef}
                type="button"
                className="cxc-sft-select-trigger"
                data-channel-filter-control="select"
                data-filter-id={filterId}
                data-active={active ? "true" : undefined}
                aria-label={`${label}: ${displayLabel}`}
                title={label}
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen(current => !current)}
              >
                <span className="cxc-sft-row-icon" role="img" title={label} aria-label={label}>
                  {icon}
                </span>
                <span className="cxc-sft-select-main">
                  {active && selectedOption?.tone
                    ? <span className="cxc-sft-status-dot" data-tone={selectedOption.tone} aria-hidden="true" />
                    : null}
                  <span className="cxc-sft-select-value">{displayLabel}</span>
                </span>
                <FilterChevronGlyph />
              </button>
            }
            content={
              <div className="cxc-sft-menu-list">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={!active}
                  className="cxc-sft-menu-item"
                  data-filter-option="all"
                  data-selected={!active ? "true" : undefined}
                  onClick={() => handleSelect("all")}
                >
                  <span className="cxc-sft-menu-item-main">
                    <span className="cxc-sft-menu-label">{allLabel}</span>
                  </span>
                  {!active ? <SelectedCheckGlyph /> : null}
                </button>
                {options.map(option => {
                  const selected = active && value === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      className="cxc-sft-menu-item"
                      data-filter-option={option.value}
                      data-selected={selected ? "true" : undefined}
                      onClick={() => handleSelect(option.value)}
                    >
                      <span className="cxc-sft-menu-item-main">
                        {option.tone
                          ? <span className="cxc-sft-status-dot" data-tone={option.tone} aria-hidden="true" />
                          : null}
                        <span className="cxc-sft-menu-label">{option.label}</span>
                        {option.badge ? <span className="cxc-sft-menu-badge">{option.badge}</span> : null}
                      </span>
                      {selected ? <SelectedCheckGlyph /> : null}
                    </button>
                  );
                })}
              </div>
            }
          />
        </div>
      </div>
    </div>
  );
}

export interface ChannelSidebarSearchPanelProps {
  readonly locale: string;
  readonly query: string;
  readonly onQueryChange: (next: string) => void;
  readonly stateFilter: ChannelStateFilter;
  readonly onStateFilterChange: (next: ChannelStateFilter) => void;
  readonly devices?: readonly MeshChannelNode[] | undefined;
  readonly allDevices?: readonly MeshChannelNode[] | undefined;
  readonly hiddenNodeIds?: readonly string[] | undefined;
  readonly onToggleDeviceHidden?: ((nodeId: string) => void) | undefined;
  readonly onShowAllDevices?: (() => void) | undefined;
  readonly groupedByDevice: boolean;
  readonly deviceFilter: ChannelDeviceFilter;
  readonly onDeviceFilterChange?: ((next: ChannelDeviceFilter) => void) | undefined;
  readonly filterTrayOpen: boolean;
  readonly onFilterTrayOpenChange: (open: boolean) => void;
  readonly onCloseSearch: () => void;
  readonly searchPanelRef: RefObject<HTMLDivElement | null>;
}

export function ChannelSidebarSearchPanel({
  locale,
  query,
  onQueryChange,
  stateFilter,
  onStateFilterChange,
  devices,
  allDevices,
  hiddenNodeIds = [],
  onToggleDeviceHidden,
  onShowAllDevices,
  groupedByDevice,
  deviceFilter,
  onDeviceFilterChange,
  filterTrayOpen,
  onFilterTrayOpenChange,
  onCloseSearch,
  searchPanelRef,
}: ChannelSidebarSearchPanelProps) {
  const filterToggleRef = useRef<HTMLButtonElement>(null);
  const showDeviceFilter = groupedByDevice && devices !== undefined && devices.length >= 2
    && onDeviceFilterChange !== undefined;
  const visibilityDevices = allDevices ?? devices;
  const showDeviceVisibility = visibilityDevices !== undefined && visibilityDevices.length >= 2
    && onToggleDeviceHidden !== undefined;
  const hasStateFilter = stateFilter !== "all";
  const hasDeviceFilter = showDeviceFilter && deviceFilter !== "all";
  const activeTrayFilterCount = (hasStateFilter ? 1 : 0) + (hasDeviceFilter ? 1 : 0);

  const stateOptions: readonly FilterSelectOption[] = CHANNEL_STATE_FILTER_OPTIONS.map(state => {
    const tone = stateOptionTone(state);
    return {
      value: state,
      label: stateFilterLabel(locale, state),
      ...(tone === undefined ? {} : { tone }),
    };
  });

  const deviceOptions: readonly FilterSelectOption[] = showDeviceFilter
    ? devices.map(node => ({
      value: node.nodeId,
      label: formatDeviceGroupLabel(node, locale),
      tone: node.online ? "ready" : "inactive",
      ...(!node.online ? { badge: copy(locale, "device.offline") } : {}),
    }))
    : [];

  const resetTrayFilters = () => {
    onStateFilterChange("all");
    onDeviceFilterChange?.("all");
  };

  const closeTray = () => {
    onFilterTrayOpenChange(false);
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => filterToggleRef.current?.focus());
    }
  };

  return (
    <div
      ref={searchPanelRef}
      className="cxc-list-search-panel"
      data-channel-sidebar-search="true"
      onKeyDown={event => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        if (filterTrayOpen) {
          closeTray();
          return;
        }
        onCloseSearch();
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
        <button
          ref={filterToggleRef}
          type="button"
          className="cxc-sidebar-icon-btn cxc-list-filter-toggle-btn"
          data-channel-filter-toggle="true"
          data-filter-active={activeTrayFilterCount > 0 ? "true" : undefined}
          data-active-count={activeTrayFilterCount > 0 ? String(activeTrayFilterCount) : undefined}
          aria-label={copy(locale, "filter.toggle")}
          title={copy(locale, "filter.toggle")}
          aria-expanded={filterTrayOpen}
          aria-pressed={filterTrayOpen || activeTrayFilterCount > 0}
          onClick={() => onFilterTrayOpenChange(!filterTrayOpen)}
        >
          <ChannelFilterIcon className="cxc-toolbar-icon" />
          {activeTrayFilterCount > 0
            ? <span className="cxc-list-filter-count" aria-hidden="true">{activeTrayFilterCount}</span>
            : null}
        </button>
      </div>

      {filterTrayOpen
        ? (
          <div
            className="cxc-list-filter-tray"
            role="region"
            aria-label={copy(locale, "filter.toggle")}
            data-channel-filter-tray="true"
          >
            <div className="cxc-sft-rows">
              <ChannelFilterSelect
                filterId="state"
                label={copy(locale, "filter.state")}
                allLabel={copy(locale, "filter.all-states")}
                value={stateFilter}
                options={stateOptions}
                icon={<ConnectionStateIcon className="cxc-sft-row-icon-glyph" />}
                onChange={next => onStateFilterChange(next as ChannelStateFilter)}
              />
              {showDeviceFilter
                ? (
                  <ChannelFilterSelect
                    filterId="device"
                    label={copy(locale, "filter.device")}
                    allLabel={copy(locale, "filter.all-devices")}
                    value={deviceFilter}
                    options={deviceOptions}
                    icon={<DeviceMonitorIcon className="cxc-sft-row-icon-glyph" />}
                    onChange={next => onDeviceFilterChange(next as ChannelDeviceFilter)}
                  />
                )
                : null}
              {showDeviceVisibility
                ? (
                  <DeviceVisibilityTrayRow
                    locale={locale}
                    devices={visibilityDevices}
                    hiddenNodeIds={hiddenNodeIds}
                    onToggleDeviceHidden={onToggleDeviceHidden}
                    onShowAllDevices={onShowAllDevices}
                  />
                )
                : null}
            </div>
            {activeTrayFilterCount > 0
              ? (
                <div className="cxc-sft-footer">
                  <button
                    type="button"
                    className="cxc-sft-reset-btn"
                    data-channel-filter-reset="true"
                    onClick={resetTrayFilters}
                  >
                    <Icon name="host:reset" className="cxc-sft-reset-icon" />
                    <span>{copy(locale, "filter.reset")}</span>
                  </button>
                </div>
              )
              : null}
          </div>
        )
        : null}
    </div>
  );
}

export interface ChannelSidebarActiveFiltersProps {
  readonly locale: string;
  readonly searchOpen: boolean;
  readonly filterTrayOpen: boolean;
  readonly query: string;
  readonly onClearQuery: () => void;
  readonly stateFilter: ChannelStateFilter;
  readonly onClearStateFilter: () => void;
  readonly deviceFilter: ChannelDeviceFilter;
  readonly devices?: readonly MeshChannelNode[] | undefined;
  readonly allDevices?: readonly MeshChannelNode[] | undefined;
  readonly hiddenNodeIds?: readonly string[] | undefined;
  readonly onToggleDeviceHidden?: ((nodeId: string) => void) | undefined;
  readonly onShowAllDevices?: (() => void) | undefined;
  readonly groupedByDevice: boolean;
  readonly onClearDeviceFilter?: (() => void) | undefined;
  readonly onOpenSearch: () => void;
  readonly onOpenFilterTray: () => void;
}

export function ChannelSidebarActiveFilters({
  locale,
  searchOpen,
  filterTrayOpen,
  query,
  onClearQuery,
  stateFilter,
  onClearStateFilter,
  deviceFilter,
  devices,
  allDevices,
  hiddenNodeIds = [],
  onToggleDeviceHidden,
  onShowAllDevices,
  groupedByDevice,
  onClearDeviceFilter,
  onOpenSearch,
  onOpenFilterTray,
}: ChannelSidebarActiveFiltersProps) {
  const trimmedQuery = query.trim();
  const hasTextFilter = trimmedQuery !== "";
  const hasStateFilter = stateFilter !== "all";
  const selectedDevice = groupedByDevice && deviceFilter !== "all"
    ? devices?.find(node => node.nodeId === deviceFilter)
    : undefined;
  const hasDeviceFilter = groupedByDevice && deviceFilter !== "all";
  const showChips = (!searchOpen || !filterTrayOpen) && (hasStateFilter || hasDeviceFilter);
  const visibilityDevices = allDevices ?? devices ?? [];
  const hiddenSet = new Set(hiddenNodeIds);
  const hasHiddenDevices = visibilityDevices.some(device => hiddenSet.has(device.nodeId));

  if ((!searchOpen && hasTextFilter) || showChips || hasHiddenDevices) {
    const stateLabelText = hasStateFilter ? stateFilterLabel(locale, stateFilter) : "";
    const stateTone = hasStateFilter ? stateOptionTone(stateFilter) : undefined;
    const deviceLabelText = selectedDevice ? formatDeviceGroupLabel(selectedDevice, locale) : deviceFilter;

    return (
      <>
        {hasHiddenDevices
          ? (
            <HiddenDevicesIndicator
              locale={locale}
              devices={visibilityDevices}
              hiddenNodeIds={hiddenNodeIds}
              onToggleDeviceHidden={onToggleDeviceHidden}
              onShowAllDevices={onShowAllDevices}
            />
          )
          : null}
        {!searchOpen && hasTextFilter
          ? (
            <div className="cxc-list-active-filter" data-channel-active-filter="true">
              <button
                type="button"
                className="cxc-active-filter-pill"
                aria-label={`${copy(locale, "filter.active")}: ${trimmedQuery}`}
                title={`${copy(locale, "filter.active")}: ${trimmedQuery}`}
                onClick={onOpenSearch}
              >
                <Icon name="search" className="cxc-active-filter-icon" />
                <span className="cxc-active-filter-text">
                  {copy(locale, "filter.active")}: {trimmedQuery}
                </span>
              </button>
              <button
                type="button"
                className="cxc-active-filter-clear"
                aria-label={copy(locale, "search.clear")}
                title={copy(locale, "search.clear")}
                onClick={onClearQuery}
              >
                <Icon name="host:close" className="cxc-active-filter-icon" />
              </button>
            </div>
          )
          : null}

        {showChips
          ? (
            <div className="cxc-sidebar-active-chips" data-channel-active-filter-chips="true">
              {hasStateFilter
                ? (
                  <span className="cxc-sidebar-active-chip" data-active-filter-id="state">
                    <button
                      type="button"
                      className="cxc-sidebar-active-chip-btn"
                      title={stateLabelText}
                      onClick={onOpenFilterTray}
                    >
                      {stateTone
                        ? <span className="cxc-sft-status-dot" data-tone={stateTone} aria-hidden="true" />
                        : null}
                      <span className="cxc-sidebar-active-chip-text">{stateLabelText}</span>
                    </button>
                    <button
                      type="button"
                      className="cxc-sidebar-active-chip-clear"
                      aria-label={`${copy(locale, "filter.clear")}: ${stateLabelText}`}
                      title={`${copy(locale, "filter.clear")}: ${stateLabelText}`}
                      onClick={onClearStateFilter}
                    >
                      <Icon name="host:close" className="cxc-active-filter-icon" />
                    </button>
                  </span>
                )
                : null}

              {hasDeviceFilter
                ? (
                  <span className="cxc-sidebar-active-chip" data-active-filter-id="device">
                    <button
                      type="button"
                      className="cxc-sidebar-active-chip-btn"
                      title={deviceLabelText}
                      onClick={onOpenFilterTray}
                    >
                      <DeviceMonitorIcon className="cxc-sft-option-icon" />
                      <span className="cxc-sidebar-active-chip-text">{deviceLabelText}</span>
                    </button>
                    <button
                      type="button"
                      className="cxc-sidebar-active-chip-clear"
                      aria-label={`${copy(locale, "filter.clear")}: ${deviceLabelText}`}
                      title={`${copy(locale, "filter.clear")}: ${deviceLabelText}`}
                      onClick={() => onClearDeviceFilter?.()}
                    >
                      <Icon name="host:close" className="cxc-active-filter-icon" />
                    </button>
                  </span>
                )
                : null}
            </div>
          )
          : null}
      </>
    );
  }

  return null;
}
