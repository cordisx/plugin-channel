import { type ReactElement, useEffect, useMemo, useRef } from "cordisx/react";
import { Icon } from "cordisx/ui";
import { type ChannelMessageReaction, QUICK_REACTION_EMOJIS, reactionEmojiDisplay } from "../channel-chat-features.js";
import { resolvePopover } from "../host-workspace.js";
import { copy } from "../locales.js";
import type { ChannelMessageSourceLink } from "./channel-chat-message.js";

/** Crisp 14x14 Lucide SmilePlus glyph aligned to CordisX 1.75 stroke weight. */
export function SmilePlusIcon({ className = "cxc-msg-action-icon" }: { readonly className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-action-glyph="smile-plus"
      aria-hidden="true"
    >
      <path d="M22 11v1a10 10 0 1 1-9-10" />
      <path d="M8 14s1.5 2 4 2 4-2 4-2" />
      <line x1="9" x2="9.01" y1="9" y2="9" />
      <line x1="15" x2="15.01" y1="9" y2="9" />
      <path d="M16 5h6" />
      <path d="M19 2v6" />
    </svg>
  );
}

function useFallbackPopoverDismiss(
  open: boolean,
  enabled: boolean,
  anchorRef: { readonly current: HTMLElement | null },
  onClose: () => void,
) {
  useEffect(() => {
    if (!open || !enabled || typeof document === "undefined") return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      const NodeCtor = typeof Node === "function" ? Node : undefined;
      if (NodeCtor !== undefined && target instanceof NodeCtor && anchorRef.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, enabled, anchorRef, onClose]);
}

export function ChannelReactionPickerPopover({
  open,
  onOpenChange,
  trigger,
  locale,
  messageId,
  outbound,
  existingReactions,
  onSelectEmoji,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly trigger: ReactElement;
  readonly locale: string;
  readonly messageId: string;
  readonly outbound: boolean;
  readonly existingReactions?: readonly ChannelMessageReaction[] | undefined;
  readonly onSelectEmoji: (emojiType: string) => void;
}) {
  const HostPopover = useMemo(() => resolvePopover(), []);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const isZh = locale.startsWith("zh");
  const label = copy(locale, "chat.action.react");

  useFallbackPopoverDismiss(open, HostPopover === undefined, anchorRef, () => onOpenChange(false));

  const selfSet = useMemo(
    () => new Set((existingReactions ?? []).filter(item => item.bySelf).map(item => item.emojiType.toUpperCase())),
    [existingReactions],
  );

  const content = (
    <div
      className="cxc-chat-reaction-picker"
      data-channel-reaction-picker={messageId}
      role="listbox"
      aria-label={label}
    >
      {QUICK_REACTION_EMOJIS.map(item => {
        const active = selfSet.has(item.emojiType);
        const itemLabel = isZh ? item.labelZh : item.labelEn;
        return (
          <button
            key={item.emojiType}
            type="button"
            role="option"
            aria-selected={active}
            aria-label={itemLabel}
            title={itemLabel}
            className="cxc-chat-reaction-option"
            data-reaction-pick={item.emojiType}
            data-active={active ? "true" : undefined}
            onClick={event => {
              event.stopPropagation();
              onSelectEmoji(item.emojiType);
              onOpenChange(false);
            }}
          >
            <span
              className="cxc-chat-reaction-option-glyph"
              data-text-badge={item.emojiType === "JIAYI" ? "true" : undefined}
            >
              {item.symbol}
            </span>
          </button>
        );
      })}
    </div>
  );

  if (HostPopover !== undefined) {
    return (
      <HostPopover
        open={open}
        onOpenChange={onOpenChange}
        trigger={trigger}
        content={content}
        placement="top"
        align={outbound ? "end" : "start"}
        role="listbox"
        aria-label={label}
        className="cxc-chat-reaction-popover"
      />
    );
  }

  return (
    <span ref={anchorRef} className="cxc-msg-popover-anchor">
      {trigger}
      {open
        ? (
          <div
            className="cxc-msg-popover-fallback cxc-chat-reaction-popover"
            data-align={outbound ? "end" : "start"}
            onPointerDown={event => event.stopPropagation()}
            onClick={event => event.stopPropagation()}
          >
            {content}
          </div>
        )
        : null}
    </span>
  );
}

export function ChannelMessageMoreMenuPopover({
  open,
  onOpenChange,
  trigger,
  locale,
  messageId,
  messageText,
  outbound,
  canReply,
  sourceLink,
  onCopyMessage,
  onReply,
  onOpenSource,
  onOpenNewTab,
  onCopyLink,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly trigger: ReactElement;
  readonly locale: string;
  readonly messageId: string;
  readonly messageText: string;
  readonly outbound: boolean;
  readonly canReply: boolean;
  readonly sourceLink?: ChannelMessageSourceLink | undefined;
  readonly onCopyMessage: () => void;
  readonly onReply: () => void;
  readonly onOpenSource: (deepLinkUrl: string | undefined, bindingToken: string | undefined) => void;
  readonly onOpenNewTab?: ((deepLinkUrl: string) => void) | undefined;
  readonly onCopyLink?: ((deepLinkUrl: string) => void) | undefined;
}) {
  const HostPopover = useMemo(() => resolvePopover(), []);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const label = copy(locale, "chat.action.more");

  useFallbackPopoverDismiss(open, HostPopover === undefined, anchorRef, () => onOpenChange(false));

  const hasCopy = messageText.trim() !== "";
  const hasSource = Boolean(sourceLink && (sourceLink.url || sourceLink.bindingToken));
  const hasSourceUrl = Boolean(sourceLink?.url);
  if (!hasCopy && !canReply && !hasSource) return null;

  const content = (
    <div className="cxc-tree-menu-list" data-channel-msg-more-menu={messageId}>
      {hasCopy
        ? (
          <button
            type="button"
            role="menuitem"
            className="cxc-chat-context-menu-item"
            data-msg-more-action="copy-message"
            onClick={event => {
              event.stopPropagation();
              onOpenChange(false);
              onCopyMessage();
            }}
          >
            <Icon name="host:copy" className="cxc-chat-context-menu-icon" />
            <span>{copy(locale, "chat.menu.copy-message")}</span>
          </button>
        )
        : null}
      {canReply
        ? (
          <button
            type="button"
            role="menuitem"
            className="cxc-chat-context-menu-item"
            data-msg-more-action="reply"
            onClick={event => {
              event.stopPropagation();
              onOpenChange(false);
              onReply();
            }}
          >
            <Icon name="host:chat" className="cxc-chat-context-menu-icon" />
            <span>{copy(locale, "chat.reply.this")}</span>
          </button>
        )
        : null}
      {hasSource && (hasCopy || canReply)
        ? <div className="cxc-chat-context-menu-divider" role="separator" />
        : null}
      {hasSource && sourceLink
        ? (
          <button
            type="button"
            role="menuitem"
            className="cxc-chat-context-menu-item"
            data-msg-more-action="open-source"
            onClick={event => {
              event.stopPropagation();
              onOpenChange(false);
              onOpenSource(sourceLink.url, sourceLink.bindingToken);
            }}
          >
            <Icon name="host:open" className="cxc-chat-context-menu-icon" />
            <span>{copy(locale, "chat.menu.open-source")}</span>
          </button>
        )
        : null}
      {hasSourceUrl && sourceLink?.url && onOpenNewTab
        ? (
          <button
            type="button"
            role="menuitem"
            className="cxc-chat-context-menu-item"
            data-msg-more-action="open-new-tab"
            onClick={event => {
              event.stopPropagation();
              onOpenChange(false);
              onOpenNewTab(sourceLink.url!);
            }}
          >
            <Icon name="host:external-link" className="cxc-chat-context-menu-icon" />
            <span>{copy(locale, "chat.menu.open-new-tab")}</span>
          </button>
        )
        : null}
      {hasSourceUrl && sourceLink?.url && onCopyLink
        ? (
          <button
            type="button"
            role="menuitem"
            className="cxc-chat-context-menu-item"
            data-msg-more-action="copy-link"
            onClick={event => {
              event.stopPropagation();
              onOpenChange(false);
              onCopyLink(sourceLink.url!);
            }}
          >
            <Icon name="host:copy" className="cxc-chat-context-menu-icon" />
            <span>{copy(locale, "chat.menu.copy-link")}</span>
          </button>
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
        placement="top"
        align={outbound ? "end" : "start"}
        role="menu"
        aria-label={label}
        className="cxc-tree-menu-popover"
      />
    );
  }

  return (
    <span ref={anchorRef} className="cxc-msg-popover-anchor">
      {trigger}
      {open
        ? (
          <div
            className="cxc-msg-popover-fallback cxc-tree-menu-popover"
            role="menu"
            aria-label={label}
            data-align={outbound ? "end" : "start"}
            onPointerDown={event => event.stopPropagation()}
            onClick={event => event.stopPropagation()}
          >
            {content}
          </div>
        )
        : null}
    </span>
  );
}

export function ChannelReactionPills({
  messageId,
  reactions,
  canReact,
  onToggleReaction,
}: {
  readonly messageId: string;
  readonly reactions: readonly ChannelMessageReaction[] | undefined;
  readonly canReact: boolean;
  readonly onToggleReaction?: ((emojiType: string, existingSelfReactionId?: string) => void) | undefined;
}) {
  if (!reactions || reactions.length === 0) return null;
  return (
    <div className="cxc-chat-reactions" data-channel-reactions={messageId}>
      {reactions.map(reaction => {
        const display = reactionEmojiDisplay(reaction.emojiType);
        const bySelf = reaction.bySelf === true;
        return (
          <button
            key={reaction.emojiType}
            type="button"
            className="cxc-chat-reaction-pill"
            data-channel-reaction-pill={reaction.emojiType}
            data-by-self={bySelf ? "true" : undefined}
            aria-pressed={bySelf}
            disabled={!canReact || !onToggleReaction}
            onClick={event => {
              event.stopPropagation();
              onToggleReaction?.(reaction.emojiType, bySelf ? reaction.reactionId : undefined);
            }}
          >
            <span
              className="cxc-chat-reaction-emoji"
              data-text-badge={reaction.emojiType.toUpperCase() === "JIAYI" ? "true" : undefined}
            >
              {display}
            </span>
            <span className="cxc-chat-reaction-count">{reaction.count}</span>
          </button>
        );
      })}
    </div>
  );
}
