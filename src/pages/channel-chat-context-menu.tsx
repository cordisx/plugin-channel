import { useEffect, useRef } from "cordisx/react";
import { Icon } from "cordisx/ui";
import { copy } from "../locales.js";

export interface ChannelChatContextMenuState {
  readonly x: number;
  readonly y: number;
  readonly messageId?: string;
  readonly messageText?: string;
  readonly deepLinkUrl?: string;
  readonly bindingToken?: string;
  readonly canReply?: boolean;
}

export interface ChannelChatContextMenuProps {
  readonly menu: ChannelChatContextMenuState | undefined;
  readonly locale: string;
  readonly onClose: () => void;
  readonly onOpenSource?: (deepLinkUrl: string | undefined, bindingToken: string | undefined) => void;
  readonly onOpenNewTab?: (deepLinkUrl: string) => void;
  readonly onCopyLink?: (deepLinkUrl: string) => void;
  readonly onCopyMessage?: (text: string) => void;
  readonly onReply?: (messageId: string) => void;
}

function clampedPosition(x: number, y: number): { readonly left: number; readonly top: number } {
  const menuWidth = 208;
  const menuHeight = 168;
  const maxX = typeof window !== "undefined" && window.innerWidth > 0
    ? Math.max(8, window.innerWidth - menuWidth - 8)
    : x;
  const maxY = typeof window !== "undefined" && window.innerHeight > 0
    ? Math.max(8, window.innerHeight - menuHeight - 8)
    : y;
  return {
    left: Math.min(Math.max(8, x), maxX),
    top: Math.min(Math.max(8, y), maxY),
  };
}

export function ChannelChatContextMenu({
  menu,
  locale,
  onClose,
  onOpenSource,
  onOpenNewTab,
  onCopyLink,
  onCopyMessage,
  onReply,
}: ChannelChatContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu || typeof window === "undefined") return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    const handleDismiss = () => onClose();
    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("scroll", handleDismiss, true);
    window.addEventListener("resize", handleDismiss);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("scroll", handleDismiss, true);
      window.removeEventListener("resize", handleDismiss);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const hasSourceOpen = Boolean(menu.deepLinkUrl || menu.bindingToken);
  const hasLink = Boolean(menu.deepLinkUrl);
  const hasCopyMessage = Boolean(menu.messageText && menu.messageText.trim() !== "" && onCopyMessage);
  const hasReply = Boolean(menu.canReply && menu.messageId && onReply);
  if (!hasSourceOpen && !hasCopyMessage && !hasReply) return null;

  const pos = clampedPosition(menu.x, menu.y);

  return (
    <div
      ref={menuRef}
      role="menu"
      className="cxc-chat-context-menu"
      data-channel-chat-context-menu="true"
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      onContextMenu={event => event.preventDefault()}
    >
      {hasSourceOpen && onOpenSource
        ? (
          <button
            type="button"
            role="menuitem"
            className="cxc-chat-context-menu-item"
            data-context-action="open-source"
            onClick={() => {
              onClose();
              onOpenSource(menu.deepLinkUrl, menu.bindingToken);
            }}
          >
            <Icon name="host:open" className="cxc-chat-context-menu-icon" />
            <span>{copy(locale, "chat.menu.open-source")}</span>
          </button>
        )
        : null}
      {hasLink && menu.deepLinkUrl && onOpenNewTab
        ? (
          <button
            type="button"
            role="menuitem"
            className="cxc-chat-context-menu-item"
            data-context-action="open-new-tab"
            onClick={() => {
              const url = menu.deepLinkUrl!;
              onClose();
              onOpenNewTab(url);
            }}
          >
            <Icon name="host:external-link" className="cxc-chat-context-menu-icon" />
            <span>{copy(locale, "chat.menu.open-new-tab")}</span>
          </button>
        )
        : null}
      {hasLink && menu.deepLinkUrl && onCopyLink
        ? (
          <button
            type="button"
            role="menuitem"
            className="cxc-chat-context-menu-item"
            data-context-action="copy-link"
            onClick={() => {
              const url = menu.deepLinkUrl!;
              onClose();
              onCopyLink(url);
            }}
          >
            <Icon name="host:copy" className="cxc-chat-context-menu-icon" />
            <span>{copy(locale, "chat.menu.copy-link")}</span>
          </button>
        )
        : null}
      {hasSourceOpen && (hasCopyMessage || hasReply)
        ? <div className="cxc-chat-context-menu-divider" role="separator" />
        : null}
      {hasCopyMessage && menu.messageText && onCopyMessage
        ? (
          <button
            type="button"
            role="menuitem"
            className="cxc-chat-context-menu-item"
            data-context-action="copy-message"
            onClick={() => {
              const text = menu.messageText!;
              onClose();
              onCopyMessage(text);
            }}
          >
            <Icon name="host:copy" className="cxc-chat-context-menu-icon" />
            <span>{copy(locale, "chat.menu.copy-message")}</span>
          </button>
        )
        : null}
      {hasReply && menu.messageId && onReply
        ? (
          <button
            type="button"
            role="menuitem"
            className="cxc-chat-context-menu-item"
            data-context-action="reply"
            onClick={() => {
              const targetId = menu.messageId!;
              onClose();
              onReply(targetId);
            }}
          >
            <Icon name="host:chat" className="cxc-chat-context-menu-icon" />
            <span>{copy(locale, "chat.reply.this")}</span>
          </button>
        )
        : null}
    </div>
  );
}
