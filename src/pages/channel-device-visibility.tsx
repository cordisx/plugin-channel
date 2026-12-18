import { type ReactElement, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Icon } from "cordisx/ui";
import { formatCopy } from "../channel-chat-api.js";
import { resolvePopover } from "../host-workspace.js";
import { copy } from "../locales.js";
import { formatDeviceGroupLabel, type MeshChannelNode } from "../mesh-channels.js";
import { EyeOffIcon } from "./channel-tree-menu.js";

function VisibilityCheckGlyph() {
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

function VisibilityChevronGlyph() {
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

export function DeviceVisibilityMenuPopover({
  locale,
  devices,
  hiddenNodeIds,
  onToggleDeviceHidden,
  onShowAllDevices,
  open,
  onOpenChange,
  trigger,
}: {
  readonly locale: string;
  readonly devices: readonly MeshChannelNode[];
  readonly hiddenNodeIds: readonly string[];
  readonly onToggleDeviceHidden: (nodeId: string) => void;
  readonly onShowAllDevices?: (() => void) | undefined;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly trigger: ReactElement;
}) {
  const HostPopover = useMemo(() => resolvePopover(), []);
  const anchorRef = useRef<HTMLDivElement>(null);
  const hiddenSet = useMemo(() => new Set(hiddenNodeIds), [hiddenNodeIds]);
  const hiddenCount = devices.filter(device => hiddenSet.has(device.nodeId)).length;
  const label = copy(locale, "device.visibility");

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

  const content = (
    <div className="cxc-sft-menu-list" data-channel-device-visibility-menu="true">
      {devices.map(node => {
        const visible = !hiddenSet.has(node.nodeId);
        const deviceLabel = formatDeviceGroupLabel(node, locale);
        return (
          <button
            key={node.nodeId}
            type="button"
            role="menuitemcheckbox"
            aria-checked={visible}
            className="cxc-sft-menu-item"
            data-device-visibility-option={node.nodeId}
            data-visible={visible ? "true" : "false"}
            data-selected={visible ? "true" : undefined}
            onClick={() => onToggleDeviceHidden(node.nodeId)}
          >
            <span className="cxc-sft-menu-item-main">
              <span
                className="cxc-sft-status-dot"
                data-tone={node.online ? "ready" : "inactive"}
                aria-hidden="true"
              />
              <span className="cxc-sft-menu-label">{deviceLabel}</span>
              {!node.online
                ? <span className="cxc-sft-menu-badge">{copy(locale, "device.offline")}</span>
                : null}
            </span>
            {visible ? <VisibilityCheckGlyph /> : null}
          </button>
        );
      })}
      {hiddenCount > 0 && onShowAllDevices
        ? (
          <div className="cxc-sft-menu-footer">
            <button
              type="button"
              className="cxc-sft-reset-btn"
              data-channel-show-all-devices="true"
              onClick={() => {
                onShowAllDevices();
                onOpenChange(false);
              }}
            >
              <span>{copy(locale, "device.show-all")}</span>
            </button>
          </div>
        )
        : null}
    </div>
  );

  if (HostPopover !== undefined) {
    return (
      <HostPopover
        open={open}
        onOpenChange={onOpenChange}
        trigger={trigger}
        content={content}
        placement="bottom"
        align="start"
        role="menu"
        aria-label={label}
        className="cxc-sft-popover"
      />
    );
  }

  return (
    <div ref={anchorRef} className="cxc-sft-menu-anchor">
      {trigger}
      {open
        ? (
          <div className="cxc-sft-popover-fallback cxc-sft-popover" role="menu" aria-label={label}>
            {content}
          </div>
        )
        : null}
    </div>
  );
}

/** Filter tray row to toggle visibility of any discovered Mesh device. */
export function DeviceVisibilityTrayRow({
  locale,
  devices,
  hiddenNodeIds,
  onToggleDeviceHidden,
  onShowAllDevices,
}: {
  readonly locale: string;
  readonly devices: readonly MeshChannelNode[];
  readonly hiddenNodeIds: readonly string[];
  readonly onToggleDeviceHidden: (nodeId: string) => void;
  readonly onShowAllDevices?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const hiddenSet = useMemo(() => new Set(hiddenNodeIds), [hiddenNodeIds]);
  const hiddenCount = devices.filter(device => hiddenSet.has(device.nodeId)).length;
  const visibleCount = devices.length - hiddenCount;
  const label = copy(locale, "device.visibility");
  const displayLabel = hiddenCount === 0
    ? copy(locale, "device.visibility.all")
    : formatCopy(locale, "device.visibility.partial", { visible: visibleCount, total: devices.length });

  return (
    <div
      className="cxc-sft-row"
      data-filter-id="visibility"
      data-embedded-icon="true"
      data-active={hiddenCount > 0 ? "true" : undefined}
    >
      <div className="cxc-sft-row-control">
        <div className="cxc-sft-select-wrap">
          <DeviceVisibilityMenuPopover
            locale={locale}
            devices={devices}
            hiddenNodeIds={hiddenNodeIds}
            onToggleDeviceHidden={onToggleDeviceHidden}
            onShowAllDevices={onShowAllDevices}
            open={open}
            onOpenChange={setOpen}
            trigger={
              <button
                type="button"
                className="cxc-sft-select-trigger"
                data-channel-filter-control="visibility"
                data-filter-id="visibility"
                data-active={hiddenCount > 0 ? "true" : undefined}
                aria-label={`${label}: ${displayLabel}`}
                title={label}
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen(current => !current)}
              >
                <span className="cxc-sft-row-icon" role="img" title={label} aria-label={label}>
                  <EyeOffIcon className="cxc-sft-row-icon-glyph" />
                </span>
                <span className="cxc-sft-select-main">
                  <span className="cxc-sft-select-value">{displayLabel}</span>
                </span>
                <VisibilityChevronGlyph />
              </button>
            }
          />
        </div>
      </div>
    </div>
  );
}

/** Compact subtle indicator when >= 1 discovered device is hidden, with click-to-manage popover & 1-click restore. */
export function HiddenDevicesIndicator({
  locale,
  devices,
  hiddenNodeIds,
  onToggleDeviceHidden,
  onShowAllDevices,
}: {
  readonly locale: string;
  readonly devices: readonly MeshChannelNode[];
  readonly hiddenNodeIds: readonly string[];
  readonly onToggleDeviceHidden?: ((nodeId: string) => void) | undefined;
  readonly onShowAllDevices?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const hiddenSet = useMemo(() => new Set(hiddenNodeIds), [hiddenNodeIds]);
  const hiddenCount = devices.filter(device => hiddenSet.has(device.nodeId)).length;
  if (hiddenCount === 0) return null;

  const badgeText = hiddenCount === 1
    ? copy(locale, "device.hidden.badge.one")
    : formatCopy(locale, "device.hidden.badge", { count: hiddenCount });

  const pillTrigger = (
    <button
      type="button"
      className="cxc-active-filter-pill"
      aria-label={badgeText}
      title={copy(locale, "device.visibility")}
      aria-haspopup={onToggleDeviceHidden ? "menu" : undefined}
      aria-expanded={onToggleDeviceHidden ? open : undefined}
      data-channel-hidden-devices-trigger="true"
      onClick={() => {
        if (onToggleDeviceHidden) setOpen(current => !current);
        else onShowAllDevices?.();
      }}
    >
      <EyeOffIcon className="cxc-active-filter-icon" />
      <span className="cxc-active-filter-text">{badgeText}</span>
    </button>
  );

  return (
    <div className="cxc-list-active-filter" data-channel-hidden-devices-pill="true" data-hidden-count={hiddenCount}>
      {onToggleDeviceHidden
        ? (
          <DeviceVisibilityMenuPopover
            locale={locale}
            devices={devices}
            hiddenNodeIds={hiddenNodeIds}
            onToggleDeviceHidden={onToggleDeviceHidden}
            onShowAllDevices={onShowAllDevices}
            open={open}
            onOpenChange={setOpen}
            trigger={pillTrigger}
          />
        )
        : pillTrigger}
      {onShowAllDevices
        ? (
          <button
            type="button"
            className="cxc-active-filter-clear"
            aria-label={copy(locale, "device.show-all")}
            title={copy(locale, "device.show-all")}
            data-channel-show-all-devices="true"
            onClick={onShowAllDevices}
          >
            <Icon name="host:close" className="cxc-active-filter-icon" />
          </button>
        )
        : null}
    </div>
  );
}

export {
  ChannelTreeActionMenuPopover,
  ChannelTreeContextMenu,
  type ChannelTreeContextMenuState,
  type ChannelTreeMenuHandlers,
  type ChannelTreeMenuSpec,
  ChannelTreeMoreButton,
  type DeviceContextMenuState,
  DeviceFolderContextMenu,
  EyeOffIcon,
  PinIcon,
} from "./channel-tree-menu.js";
