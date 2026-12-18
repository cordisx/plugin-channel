import { type ReactElement, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Icon } from "cordisx/ui";
import { formatCopy } from "../channel-chat-api.js";
import { resolvePopover } from "../host-workspace.js";
import { copy } from "../locales.js";
import { formatDeviceGroupLabel, type MeshChannelNode } from "../mesh-channels.js";

/** Crisp 12x12 / 14x14 Lucide Pin glyph aligned to CordisX 1.75 stroke weight. */
export function PinIcon({ className = "cxc-tree-pin-icon" }: { readonly className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-pin-glyph="true"
      aria-hidden="true"
    >
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </svg>
  );
}

/** Crisp 16x16 Lucide EyeOff glyph aligned to CordisX 1.75 stroke weight. */
export function EyeOffIcon({ className = "cxc-tree-action-icon" }: { readonly className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-filter-glyph="eye-off"
      aria-hidden="true"
    >
      <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
      <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
      <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
      <path d="m2 2 20 20" />
    </svg>
  );
}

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

export interface DeviceContextMenuState {
  readonly x: number;
  readonly y: number;
  readonly nodeId: string;
  readonly canAdd: boolean;
  readonly pinned?: boolean;
}

export type ChannelTreeContextMenuState =
  | ({ readonly kind: "device" } & DeviceContextMenuState)
  | {
    readonly kind: "bot";
    readonly x: number;
    readonly y: number;
    readonly nodeId: string | undefined;
    readonly connectionToken: string;
    readonly pinned: boolean;
  }
  | {
    readonly kind: "conversation";
    readonly x: number;
    readonly y: number;
    readonly nodeId: string | undefined;
    readonly connectionToken: string;
    readonly conversationId: string;
    readonly pinned: boolean;
  };

/** Right-click / overflow menu for Level-1 Device folder rows (Pin, Hide, Add connection). */
export function DeviceFolderContextMenu({
  menu,
  locale,
  onClose,
  onTogglePinDevice,
  onHideDevice,
  onCreateOnDevice,
}: {
  readonly menu: DeviceContextMenuState | undefined;
  readonly locale: string;
  readonly onClose: () => void;
  readonly onTogglePinDevice?: ((nodeId: string) => void) | undefined;
  readonly onHideDevice: (nodeId: string) => void;
  readonly onCreateOnDevice?: ((nodeId: string) => void) | undefined;
}) {
  return (
    <ChannelTreeContextMenu
      menu={menu ? { kind: "device", ...menu } : undefined}
      locale={locale}
      onClose={onClose}
      onTogglePinDevice={onTogglePinDevice}
      onHideDevice={onHideDevice}
      onCreateOnDevice={onCreateOnDevice}
    />
  );
}

/** Unified floating context / overflow menu for Level-1 Device, Level-2 Bot, and Level-3 Conversation rows. */
export function ChannelTreeContextMenu({
  menu,
  locale,
  onClose,
  onTogglePinDevice,
  onTogglePinBot,
  onTogglePinConversation,
  onHideDevice,
  onCreateOnDevice,
  onOpenBotSettings,
}: {
  readonly menu: ChannelTreeContextMenuState | undefined;
  readonly locale: string;
  readonly onClose: () => void;
  readonly onTogglePinDevice?: ((nodeId: string) => void) | undefined;
  readonly onTogglePinBot?: ((connectionToken: string, nodeId?: string) => void) | undefined;
  readonly onTogglePinConversation?:
    | ((connectionToken: string, conversationId: string, nodeId?: string) => void)
    | undefined;
  readonly onHideDevice?: ((nodeId: string) => void) | undefined;
  readonly onCreateOnDevice?: ((nodeId: string) => void) | undefined;
  readonly onOpenBotSettings?: ((connectionToken: string, nodeId?: string) => void) | undefined;
}) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu || typeof document === "undefined") return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && event.target instanceof Node && !menuRef.current.contains(event.target)) {
        onClose();
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", onClose, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1280;
  const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 720;
  const left = Math.max(8, Math.min(menu.x, viewportWidth - 200));
  const top = Math.max(8, Math.min(menu.y, viewportHeight - 144));

  return (
    <div
      ref={menuRef}
      className="cxc-chat-context-menu"
      role="menu"
      style={{ left: `${left}px`, top: `${top}px` }}
      data-channel-tree-context-menu={menu.kind}
      {...(menu.kind === "device" ? { "data-channel-device-context-menu": menu.nodeId } : {})}
      {...(menu.kind === "bot" ? { "data-channel-bot-context-menu": menu.connectionToken } : {})}
      {...(menu.kind === "conversation" ? { "data-channel-conv-context-menu": menu.conversationId } : {})}
    >
      {menu.kind === "device"
        ? (
          <>
            {onTogglePinDevice
              ? (
                <button
                  type="button"
                  role="menuitem"
                  className="cxc-chat-context-menu-item"
                  data-pin-action="device"
                  data-pinned={menu.pinned ? "true" : "false"}
                  onClick={() => {
                    onTogglePinDevice(menu.nodeId);
                    onClose();
                  }}
                >
                  <PinIcon className="cxc-chat-context-menu-icon" />
                  <span>{copy(locale, menu.pinned ? "pin.unpin" : "pin.device")}</span>
                </button>
              )
              : null}
            {onHideDevice
              ? (
                <button
                  type="button"
                  role="menuitem"
                  className="cxc-chat-context-menu-item"
                  data-device-context-action="hide"
                  onClick={() => {
                    onHideDevice(menu.nodeId);
                    onClose();
                  }}
                >
                  <EyeOffIcon className="cxc-chat-context-menu-icon" />
                  <span>{copy(locale, "device.hide")}</span>
                </button>
              )
              : null}
            {menu.canAdd && onCreateOnDevice
              ? (
                <button
                  type="button"
                  role="menuitem"
                  className="cxc-chat-context-menu-item"
                  data-device-context-action="add"
                  onClick={() => {
                    onCreateOnDevice(menu.nodeId);
                    onClose();
                  }}
                >
                  <Icon name="host:new" className="cxc-chat-context-menu-icon" />
                  <span>{copy(locale, "device.add-connection")}</span>
                </button>
              )
              : null}
          </>
        )
        : menu.kind === "bot"
        ? (
          <>
            {onTogglePinBot
              ? (
                <button
                  type="button"
                  role="menuitem"
                  className="cxc-chat-context-menu-item"
                  data-pin-action="bot"
                  data-pinned={menu.pinned ? "true" : "false"}
                  onClick={() => {
                    onTogglePinBot(menu.connectionToken, menu.nodeId);
                    onClose();
                  }}
                >
                  <PinIcon className="cxc-chat-context-menu-icon" />
                  <span>{copy(locale, menu.pinned ? "pin.unpin" : "pin.bot")}</span>
                </button>
              )
              : null}
            {onOpenBotSettings
              ? (
                <button
                  type="button"
                  role="menuitem"
                  className="cxc-chat-context-menu-item"
                  data-bot-context-action="settings"
                  onClick={() => {
                    onOpenBotSettings(menu.connectionToken, menu.nodeId);
                    onClose();
                  }}
                >
                  <Icon name="host:settings" className="cxc-chat-context-menu-icon" />
                  <span>{copy(locale, "chat.open-settings")}</span>
                </button>
              )
              : null}
          </>
        )
        : (
          onTogglePinConversation
            ? (
              <button
                type="button"
                role="menuitem"
                className="cxc-chat-context-menu-item"
                data-pin-action="conversation"
                data-pinned={menu.pinned ? "true" : "false"}
                onClick={() => {
                  onTogglePinConversation(menu.connectionToken, menu.conversationId, menu.nodeId);
                  onClose();
                }}
              >
                <PinIcon className="cxc-chat-context-menu-icon" />
                <span>{copy(locale, menu.pinned ? "pin.unpin" : "pin.conversation")}</span>
              </button>
            )
            : null
        )}
    </div>
  );
}
