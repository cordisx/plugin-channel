import { type CSSProperties, type ReactElement, useEffect, useMemo, useRef } from "cordisx/react";
import { Icon } from "cordisx/ui";
import { resolvePopover } from "../host-workspace.js";
import { copy } from "../locales.js";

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

/** Crisp 14x14 Lucide Power glyph aligned to CordisX 1.75 stroke weight for connection enable/disable. */
function MenuPowerIcon({ className = "cxc-chat-context-menu-icon" }: { readonly className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-action-glyph="power"
      aria-hidden="true"
    >
      <path d="M12 2v10" />
      <path d="M18.4 6.6a9 9 0 1 1-12.77.04" />
    </svg>
  );
}

export interface DeviceContextMenuState {
  readonly x: number;
  readonly y: number;
  readonly anchorX?: number | undefined;
  readonly anchorY?: number | undefined;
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
    readonly anchorX?: number | undefined;
    readonly anchorY?: number | undefined;
    readonly nodeId: string | undefined;
    readonly connectionToken: string;
    readonly pinned: boolean;
    readonly canReconnect?: boolean;
    readonly toggleOperation?: "connection.enable" | "connection.disable" | undefined;
  }
  | {
    readonly kind: "conversation";
    readonly x: number;
    readonly y: number;
    readonly anchorX?: number | undefined;
    readonly anchorY?: number | undefined;
    readonly nodeId: string | undefined;
    readonly connectionToken: string;
    readonly conversationId: string;
    readonly pinned: boolean;
  };

export type ChannelTreeMenuSpec =
  | {
    readonly kind: "device";
    readonly nodeId: string;
    readonly canAdd: boolean;
    readonly pinned: boolean;
  }
  | {
    readonly kind: "bot";
    readonly nodeId: string | undefined;
    readonly connectionToken: string;
    readonly pinned: boolean;
    readonly canReconnect?: boolean;
    readonly toggleOperation?: "connection.enable" | "connection.disable" | undefined;
  }
  | {
    readonly kind: "conversation";
    readonly nodeId: string | undefined;
    readonly connectionToken: string;
    readonly conversationId: string;
    readonly pinned: boolean;
  };

export interface ChannelTreeMenuHandlers {
  readonly onTogglePinDevice?: ((nodeId: string) => void) | undefined;
  readonly onTogglePinBot?: ((connectionToken: string, nodeId?: string) => void) | undefined;
  readonly onTogglePinConversation?:
    | ((connectionToken: string, conversationId: string, nodeId?: string) => void)
    | undefined;
  readonly onHideDevice?: ((nodeId: string) => void) | undefined;
  readonly onCreateOnDevice?: ((nodeId: string) => void) | undefined;
  readonly onReconnectBot?: ((connectionToken: string, nodeId?: string) => void) | undefined;
  readonly onToggleBotConnection?:
    | ((connectionToken: string, operation: "connection.enable" | "connection.disable", nodeId?: string) => void)
    | undefined;
  readonly onOpenConversationSettings?:
    | ((connectionToken: string, conversationId: string, nodeId?: string) => void)
    | undefined;
}

function menuDataAttributes(spec: ChannelTreeMenuSpec): Readonly<Record<string, string>> {
  return {
    "data-channel-tree-context-menu": spec.kind,
    ...(spec.kind === "device" ? { "data-channel-device-context-menu": spec.nodeId } : {}),
    ...(spec.kind === "bot" ? { "data-channel-bot-context-menu": spec.connectionToken } : {}),
    ...(spec.kind === "conversation" ? { "data-channel-conv-context-menu": spec.conversationId } : {}),
  };
}

function menuSpecFromState(menu: ChannelTreeContextMenuState): ChannelTreeMenuSpec {
  if (menu.kind === "device") {
    return {
      kind: "device",
      nodeId: menu.nodeId,
      canAdd: menu.canAdd,
      pinned: Boolean(menu.pinned),
    };
  }
  if (menu.kind === "bot") {
    return {
      kind: "bot",
      nodeId: menu.nodeId,
      connectionToken: menu.connectionToken,
      pinned: menu.pinned,
      ...(menu.canReconnect ? { canReconnect: true } : {}),
      ...(menu.toggleOperation === undefined ? {} : { toggleOperation: menu.toggleOperation }),
    };
  }
  return {
    kind: "conversation",
    nodeId: menu.nodeId,
    connectionToken: menu.connectionToken,
    conversationId: menu.conversationId,
    pinned: menu.pinned,
  };
}

function fallbackAnchoredStyle(anchor: HTMLElement | null): CSSProperties {
  const viewportWidth = typeof window !== "undefined" && window.innerWidth > 0 ? window.innerWidth : 1280;
  const viewportHeight = typeof window !== "undefined" && window.innerHeight > 0 ? window.innerHeight : 720;
  const menuWidth = 188;
  const menuHeight = 140;
  const rect = anchor?.getBoundingClientRect?.();
  if (!rect || (rect.width === 0 && rect.height === 0 && rect.left === 0 && rect.top === 0)) {
    return { left: "120px", top: "120px" };
  }
  const desiredLeft = rect.right - menuWidth;
  const left = Math.max(8, Math.min(desiredLeft, viewportWidth - menuWidth - 8));
  const openBelowTop = rect.bottom + 6;
  const fitsBelow = openBelowTop + menuHeight <= viewportHeight - 8;
  const top = fitsBelow
    ? openBelowTop
    : Math.max(8, rect.top - menuHeight - 6);
  return { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` };
}

function ChannelTreeMenuItems({
  spec,
  locale,
  onClose,
  handlers,
}: {
  readonly spec: ChannelTreeMenuSpec;
  readonly locale: string;
  readonly onClose: () => void;
  readonly handlers: ChannelTreeMenuHandlers;
}) {
  if (spec.kind === "device") {
    return (
      <>
        {handlers.onTogglePinDevice
          ? (
            <button
              type="button"
              role="menuitem"
              className="cxc-chat-context-menu-item"
              data-pin-action="device"
              data-pinned={spec.pinned ? "true" : "false"}
              onClick={event => {
                event.stopPropagation();
                handlers.onTogglePinDevice?.(spec.nodeId);
                onClose();
              }}
            >
              <PinIcon className="cxc-chat-context-menu-icon" />
              <span>{copy(locale, spec.pinned ? "pin.unpin" : "pin.device")}</span>
            </button>
          )
          : null}
        {handlers.onHideDevice
          ? (
            <button
              type="button"
              role="menuitem"
              className="cxc-chat-context-menu-item"
              data-device-context-action="hide"
              onClick={event => {
                event.stopPropagation();
                handlers.onHideDevice?.(spec.nodeId);
                onClose();
              }}
            >
              <EyeOffIcon className="cxc-chat-context-menu-icon" />
              <span>{copy(locale, "device.hide")}</span>
            </button>
          )
          : null}
        {spec.canAdd && handlers.onCreateOnDevice
          ? (
            <button
              type="button"
              role="menuitem"
              className="cxc-chat-context-menu-item"
              data-device-context-action="add"
              onClick={event => {
                event.stopPropagation();
                handlers.onCreateOnDevice?.(spec.nodeId);
                onClose();
              }}
            >
              <Icon name="host:new" className="cxc-chat-context-menu-icon" />
              <span>{copy(locale, "device.add-connection")}</span>
            </button>
          )
          : null}
      </>
    );
  }

  if (spec.kind === "bot") {
    return (
      <>
        {handlers.onTogglePinBot
          ? (
            <button
              type="button"
              role="menuitem"
              className="cxc-chat-context-menu-item"
              data-pin-action="bot"
              data-pinned={spec.pinned ? "true" : "false"}
              onClick={event => {
                event.stopPropagation();
                handlers.onTogglePinBot?.(spec.connectionToken, spec.nodeId);
                onClose();
              }}
            >
              <PinIcon className="cxc-chat-context-menu-icon" />
              <span>{copy(locale, spec.pinned ? "pin.unpin" : "pin.bot")}</span>
            </button>
          )
          : null}
        {spec.canReconnect && handlers.onReconnectBot
          ? (
            <button
              type="button"
              role="menuitem"
              className="cxc-chat-context-menu-item"
              data-bot-context-action="reconnect"
              onClick={event => {
                event.stopPropagation();
                handlers.onReconnectBot?.(spec.connectionToken, spec.nodeId);
                onClose();
              }}
            >
              <Icon name="host:refresh" className="cxc-chat-context-menu-icon" />
              <span>{copy(locale, "connection.reconnect")}</span>
            </button>
          )
          : null}
        {spec.toggleOperation && handlers.onToggleBotConnection
          ? (
            <button
              type="button"
              role="menuitem"
              className="cxc-chat-context-menu-item"
              data-bot-context-action="toggle"
              data-bot-operation={spec.toggleOperation}
              onClick={event => {
                event.stopPropagation();
                handlers.onToggleBotConnection?.(spec.connectionToken, spec.toggleOperation!, spec.nodeId);
                onClose();
              }}
            >
              <MenuPowerIcon className="cxc-chat-context-menu-icon" />
              <span>
                {copy(
                  locale,
                  spec.toggleOperation === "connection.disable"
                    ? "connection.disable-action"
                    : "connection.enable-action",
                )}
              </span>
            </button>
          )
          : null}
      </>
    );
  }

  return (
    <>
      {handlers.onTogglePinConversation
        ? (
          <button
            type="button"
            role="menuitem"
            className="cxc-chat-context-menu-item"
            data-pin-action="conversation"
            data-pinned={spec.pinned ? "true" : "false"}
            onClick={event => {
              event.stopPropagation();
              handlers.onTogglePinConversation?.(spec.connectionToken, spec.conversationId, spec.nodeId);
              onClose();
            }}
          >
            <PinIcon className="cxc-chat-context-menu-icon" />
            <span>{copy(locale, spec.pinned ? "pin.unpin" : "pin.conversation")}</span>
          </button>
        )
        : null}
      {handlers.onOpenConversationSettings
        ? (
          <button
            type="button"
            role="menuitem"
            className="cxc-chat-context-menu-item"
            data-conv-context-action="settings"
            onClick={event => {
              event.stopPropagation();
              handlers.onOpenConversationSettings?.(spec.connectionToken, spec.conversationId, spec.nodeId);
              onClose();
            }}
          >
            <Icon name="host:settings" className="cxc-chat-context-menu-icon" />
            <span>{copy(locale, "chat.open-chat-settings")}</span>
          </button>
        )
        : null}
    </>
  );
}

/**
 * Anchored overflow `[•••]` menu for Level-1 Device, Level-2 Bot, and Level-3 Conversation rows.
 * Uses Host `Popover` (portaled outside transformed/overflow-clipped sidebar columns with HostThemeProjection)
 * and degrades cleanly to a viewport-fixed anchored menu on legacy Hosts.
 */
export function ChannelTreeActionMenuPopover({
  open,
  onOpenChange,
  trigger,
  label,
  spec,
  locale,
  handlers,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly trigger: ReactElement;
  readonly label: string;
  readonly spec: ChannelTreeMenuSpec;
  readonly locale: string;
  readonly handlers: ChannelTreeMenuHandlers;
}) {
  const HostPopover = useMemo(() => resolvePopover(), []);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || HostPopover !== undefined || typeof document === "undefined") return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      const NodeCtor = typeof Node === "function" ? Node : undefined;
      if (NodeCtor !== undefined && target instanceof NodeCtor) {
        if (anchorRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      }
      onOpenChange(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onOpenChange(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [HostPopover, onOpenChange, open]);

  const dataAttrs = menuDataAttributes(spec);
  const menuBody = (
    <div className="cxc-tree-menu-list" {...dataAttrs}>
      <ChannelTreeMenuItems
        spec={spec}
        locale={locale}
        onClose={() => onOpenChange(false)}
        handlers={handlers}
      />
    </div>
  );

  if (HostPopover !== undefined) {
    return (
      <HostPopover
        open={open}
        onOpenChange={onOpenChange}
        trigger={trigger}
        content={menuBody}
        placement="bottom"
        align="end"
        role="menu"
        aria-label={label}
        className="cxc-tree-menu-popover"
      />
    );
  }

  return (
    <span ref={anchorRef} className="cxc-tree-menu-anchor">
      {trigger}
      {open
        ? (
          <div
            ref={menuRef}
            className="cxc-chat-context-menu cxc-tree-menu-fallback"
            role="menu"
            aria-label={label}
            style={fallbackAnchoredStyle(anchorRef.current)}
            onPointerDown={event => event.stopPropagation()}
            onClick={event => event.stopPropagation()}
          >
            {menuBody}
          </div>
        )
        : null}
    </span>
  );
}

/** Shared `[•••]` row overflow trigger paired with `ChannelTreeActionMenuPopover`. */
export function ChannelTreeMoreButton({
  open,
  expanded = open,
  onOpenChange,
  itemLabel,
  spec,
  locale,
  handlers,
  dataDeviceMore,
  dataBotMore,
  dataConversationMore,
  dataNodeId,
}: {
  readonly open: boolean;
  readonly expanded?: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly itemLabel: string;
  readonly spec: ChannelTreeMenuSpec;
  readonly locale: string;
  readonly handlers: ChannelTreeMenuHandlers;
  readonly dataDeviceMore?: string | undefined;
  readonly dataBotMore?: string | undefined;
  readonly dataConversationMore?: string | undefined;
  readonly dataNodeId?: string | undefined;
}) {
  const groupActionsLabel = copy(locale, "tree.group-actions");
  const fullLabel = `${groupActionsLabel}: ${itemLabel}`;
  return (
    <ChannelTreeActionMenuPopover
      open={open}
      onOpenChange={onOpenChange}
      label={fullLabel}
      spec={spec}
      locale={locale}
      handlers={handlers}
      trigger={
        <button
          type="button"
          className="cxc-group-action-btn"
          aria-label={fullLabel}
          title={groupActionsLabel}
          aria-haspopup="menu"
          aria-expanded={expanded}
          {...(dataDeviceMore === undefined ? {} : { "data-device-more": dataDeviceMore })}
          {...(dataBotMore === undefined ? {} : { "data-bot-more": dataBotMore })}
          {...(dataConversationMore === undefined ? {} : { "data-conversation-more": dataConversationMore })}
          {...(dataNodeId === undefined ? {} : { "data-node-id": dataNodeId })}
          onPointerDown={event => event.stopPropagation()}
          onClick={event => {
            event.stopPropagation();
            event.currentTarget.focus?.({ preventScroll: true });
            onOpenChange(!open);
          }}
        >
          <Icon name="host:more" className="cxc-tree-action-icon" />
        </button>
      }
    />
  );
}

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

/** Unified floating right-click context menu for Level-1 Device, Level-2 Bot, and Level-3 Conversation rows. */
export function ChannelTreeContextMenu({
  menu,
  locale,
  onClose,
  onTogglePinDevice,
  onTogglePinBot,
  onTogglePinConversation,
  onHideDevice,
  onCreateOnDevice,
  onReconnectBot,
  onToggleBotConnection,
  onOpenConversationSettings,
}: {
  readonly menu: ChannelTreeContextMenuState | undefined;
  readonly locale: string;
  readonly onClose: () => void;
} & ChannelTreeMenuHandlers) {
  const HostPopover = useMemo(() => resolvePopover(), []);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu || HostPopover !== undefined || typeof document === "undefined") return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      const NodeCtor = typeof Node === "function" ? Node : undefined;
      if (
        menuRef.current && NodeCtor !== undefined && target instanceof NodeCtor && !menuRef.current.contains(target)
      ) {
        onClose();
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [HostPopover, menu, onClose]);

  if (!menu) return null;

  const spec = menuSpecFromState(menu);
  const dataAttrs = menuDataAttributes(spec);
  const handlers: ChannelTreeMenuHandlers = {
    onTogglePinDevice,
    onTogglePinBot,
    onTogglePinConversation,
    onHideDevice,
    onCreateOnDevice,
    onReconnectBot,
    onToggleBotConnection,
    onOpenConversationSettings,
  };

  if (HostPopover !== undefined) {
    const anchorLeft = menu.anchorX ?? menu.x;
    const anchorTop = menu.anchorY ?? menu.y;
    const menuBody = (
      <div className="cxc-tree-menu-list" {...dataAttrs}>
        <ChannelTreeMenuItems spec={spec} locale={locale} onClose={onClose} handlers={handlers} />
      </div>
    );
    return (
      <div
        className="cxc-context-menu-anchor"
        style={{ left: `${anchorLeft}px`, top: `${anchorTop}px` }}
      >
        <HostPopover
          open
          onOpenChange={nextOpen => {
            if (!nextOpen) onClose();
          }}
          trigger={<span aria-hidden="true" />}
          content={menuBody}
          placement="bottom"
          align="start"
          role="menu"
          aria-label={copy(locale, "tree.group-actions")}
          className="cxc-tree-menu-popover"
        />
      </div>
    );
  }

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
      onPointerDown={event => event.stopPropagation()}
      onClick={event => event.stopPropagation()}
      {...dataAttrs}
    >
      <ChannelTreeMenuItems spec={spec} locale={locale} onClose={onClose} handlers={handlers} />
    </div>
  );
}
