import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import {
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "cordisx/react";
import {
  formatChannelSenderName,
  formatChatMessageTime,
  formatCopy,
  type MeshChannelMessageItem,
} from "../channel-chat-api.js";
import { copy } from "../locales.js";
import { ChannelSenderAvatar } from "./channel-chat-message.js";

export type ChannelTimelineTickTier = "0" | "1" | "2" | "3" | "rest";

const HOVER_CLOSE_DELAY_MS = 140;

/** Resolve the visual wave tier for a timeline tick based on distance from the previewed index. */
export function resolveChannelTimelineTickTier(
  index: number,
  previewIndex: number | null,
): ChannelTimelineTickTier {
  if (previewIndex === null || previewIndex < 0) return "rest";
  const distance = Math.abs(index - previewIndex);
  if (distance === 0) return "0";
  if (distance === 1) return "1";
  if (distance === 2) return "2";
  if (distance === 3) return "3";
  return "rest";
}

/** Clamp floating preview card vertical offset strictly within the chat stage bounds. */
export function clampChannelTimelineCardTop(input: {
  readonly anchorY: number;
  readonly cardHeight: number;
  readonly stageHeight: number;
  readonly padding?: number;
}): number {
  const padding = input.padding ?? 10;
  const maxTop = Math.max(padding, input.stageHeight - input.cardHeight - padding);
  const centered = input.anchorY - input.cardHeight / 2;
  return Math.round(Math.max(padding, Math.min(centered, maxTop)));
}

function timelineSnippet(text: string, locale: string): string {
  const collapsed = text.replace(/\s+/gu, " ").trim();
  if (!collapsed) return copy(locale, "message.non-text");
  return collapsed.length > 140 ? `${collapsed.slice(0, 139)}…` : collapsed;
}

export interface ChannelChatTimelineProps {
  readonly locale: string;
  readonly account: ChannelManagerAccountV4;
  readonly botDisplayName: string;
  readonly messages: readonly MeshChannelMessageItem[];
  readonly activeMessageId?: string | undefined;
  readonly narrow: boolean;
  readonly onSelectMessage: (messageId: string) => void;
}

export function ChannelChatTimeline({
  locale,
  account,
  botDisplayName,
  messages,
  activeMessageId,
  narrow,
  onSelectMessage,
}: ChannelChatTimelineProps) {
  const previewId = useId();
  const overlayRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const escapeDismissedIdRef = useRef<string | undefined>(undefined);

  const [previewMessageId, setPreviewMessageId] = useState<string | undefined>(undefined);
  const [focusedMessageId, setFocusedMessageId] = useState<string | undefined>(undefined);
  const [cardTop, setCardTop] = useState<number | null>(null);

  const visible = messages.length > 0;
  const previewIndex = previewMessageId
    ? messages.findIndex(item => item.messageId === previewMessageId)
    : -1;
  const effectivePreviewIndex = previewIndex >= 0 ? previewIndex : null;
  const previewMessage = effectivePreviewIndex !== null ? messages[effectivePreviewIndex] : undefined;

  const cancelScheduledClose = () => {
    if (closeTimerRef.current !== undefined) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = undefined;
    }
  };

  const closePreview = () => {
    cancelScheduledClose();
    setPreviewMessageId(undefined);
  };

  const scheduleClose = () => {
    cancelScheduledClose();
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = undefined;
      setPreviewMessageId(undefined);
    }, HOVER_CLOSE_DELAY_MS);
  };

  const openPreview = (messageId: string) => {
    cancelScheduledClose();
    escapeDismissedIdRef.current = undefined;
    setPreviewMessageId(messageId);
  };

  useEffect(() => () => {
    cancelScheduledClose();
  }, []);

  useEffect(() => {
    if (previewMessageId && previewIndex < 0) {
      setPreviewMessageId(undefined);
    }
  }, [previewMessageId, previewIndex]);

  useEffect(() => {
    const list = listRef.current;
    if (!visible || !activeMessageId || !list || list.scrollHeight <= list.clientHeight) return;
    const activeBtn = Array.from(list.querySelectorAll<HTMLButtonElement>("button[data-timeline-entry]"))
      .find(btn => btn.dataset.timelineEntry === activeMessageId);
    if (!activeBtn) return;
    const btnTop = activeBtn.offsetTop;
    const btnBottom = btnTop + activeBtn.offsetHeight;
    if (btnTop < list.scrollTop + 12) {
      list.scrollTop = Math.max(0, btnTop - 12);
    } else if (btnBottom > list.scrollTop + list.clientHeight - 12) {
      list.scrollTop = btnBottom - list.clientHeight + 12;
    }
  }, [activeMessageId, visible]);

  const measurePreviewCardTop = () => {
    if (!previewMessage || !overlayRef.current || !listRef.current) {
      setCardTop(null);
      return;
    }
    const tickBtn = Array.from(listRef.current.querySelectorAll<HTMLButtonElement>("button[data-timeline-entry]"))
      .find(btn => btn.dataset.timelineEntry === previewMessage.messageId);
    if (!tickBtn) {
      setCardTop(null);
      return;
    }
    const overlayRect = overlayRef.current.getBoundingClientRect();
    const tickRect = tickBtn.getBoundingClientRect();
    const anchorY = tickRect.top + tickRect.height / 2 - overlayRect.top;
    const cardHeight = cardRef.current?.getBoundingClientRect().height || 92;
    const nextTop = clampChannelTimelineCardTop({
      anchorY,
      cardHeight,
      stageHeight: overlayRect.height,
      padding: narrow ? 8 : 10,
    });
    setCardTop(prev => (prev !== null && Math.abs(prev - nextTop) < 0.5 ? prev : nextTop));
  };

  useLayoutEffect(() => {
    measurePreviewCardTop();
  }, [narrow, previewMessage?.messageId, previewMessage?.text, messages.length]);

  useEffect(() => {
    if (!previewMessage || typeof document === "undefined" || typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        escapeDismissedIdRef.current = previewMessage.messageId;
        closePreview();
      }
    };
    const onPointerDownOutside = (event: Event) => {
      if (!(event.target instanceof Node)) return;
      if (navRef.current?.contains(event.target) || cardRef.current?.contains(event.target)) return;
      closePreview();
    };
    const onResize = () => {
      measurePreviewCardTop();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDownOutside);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDownOutside);
      window.removeEventListener("resize", onResize);
    };
  }, [previewMessage?.messageId, narrow]);

  if (messages.length === 0) return null;

  const tabStopId = (focusedMessageId && messages.some(item => item.messageId === focusedMessageId)
    ? focusedMessageId
    : undefined)
    ?? (activeMessageId && messages.some(item => item.messageId === activeMessageId) ? activeMessageId : undefined)
    ?? messages[0]?.messageId;

  const handleListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && previewMessage) {
      event.preventDefault();
      event.stopPropagation();
      escapeDismissedIdRef.current = previewMessage.messageId;
      closePreview();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-timeline-entry]"),
    );
    if (buttons.length === 0) return;
    event.preventDefault();
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home"
      ? 0
      : event.key === "End"
      ? buttons.length - 1
      : event.key === "ArrowDown"
      ? (current < 0 ? 0 : (current + 1) % buttons.length)
      : (current <= 0 ? buttons.length - 1 : current - 1);
    escapeDismissedIdRef.current = undefined;
    buttons[next]?.focus();
  };

  const handleNavBlur = (event: ReactFocusEvent<HTMLElement>) => {
    const nextFocused = event.relatedTarget;
    if (
      nextFocused instanceof Node
      && (navRef.current?.contains(nextFocused) || cardRef.current?.contains(nextFocused))
    ) {
      return;
    }
    escapeDismissedIdRef.current = undefined;
    closePreview();
  };

  const handleTickClick = (messageId: string) => {
    closePreview();
    onSelectMessage(messageId);
  };

  const handlePreviewCardClick = () => {
    if (!previewMessage) return;
    const targetId = previewMessage.messageId;
    closePreview();
    onSelectMessage(targetId);
  };

  const previewSender = previewMessage
    ? formatChannelSenderName(previewMessage, { locale, botDisplayName })
    : undefined;
  const previewTime = previewMessage ? formatChatMessageTime(previewMessage.occurredAt, locale) : "";
  const previewSnippet = previewMessage ? timelineSnippet(previewMessage.text, locale) : "";

  return (
    <div
      ref={overlayRef}
      className="cxc-timeline-overlay"
      data-channel-chat-timeline="true"
      data-narrow={narrow ? "true" : undefined}
    >
      <nav
        ref={navRef}
        className="cxc-timeline-nav"
        data-expanded={effectivePreviewIndex !== null ? "true" : undefined}
        aria-label={copy(locale, "chat.timeline.nav")}
        onPointerEnter={event => {
          if (event.pointerType !== "touch") cancelScheduledClose();
        }}
        onPointerLeave={event => {
          if (event.pointerType !== "touch") scheduleClose();
        }}
        onBlur={handleNavBlur}
      >
        <div
          ref={listRef}
          className="cxc-timeline-list"
          onKeyDown={handleListKeyDown}
          onScroll={() => {
            if (previewMessage) measurePreviewCardTop();
          }}
        >
          {messages.map((message, idx) => {
            const isCurrent = message.messageId === activeMessageId;
            const isPreviewed = message.messageId === previewMessage?.messageId;
            const tier = resolveChannelTimelineTickTier(idx, effectivePreviewIndex);
            const outbound = message.direction === "outbound" || message.isBot;
            const sender = formatChannelSenderName(message, { locale, botDisplayName });
            const accessibleName = `${formatCopy(locale, "chat.timeline.jump", { sender: sender.label })}: ${
              timelineSnippet(message.text, locale)
            }`;
            return (
              <button
                key={message.messageId}
                type="button"
                className="cxc-timeline-btn"
                tabIndex={message.messageId === tabStopId ? 0 : -1}
                data-timeline-entry={message.messageId}
                data-direction={outbound ? "outbound" : "inbound"}
                data-current={isCurrent ? "true" : undefined}
                data-preview={isPreviewed ? "true" : undefined}
                data-distance={tier}
                aria-current={isCurrent ? "location" : undefined}
                aria-describedby={isPreviewed ? previewId : undefined}
                aria-label={accessibleName}
                onPointerEnter={event => {
                  if (event.pointerType !== "touch") openPreview(message.messageId);
                }}
                onFocus={() => {
                  setFocusedMessageId(message.messageId);
                  if (escapeDismissedIdRef.current !== message.messageId) {
                    openPreview(message.messageId);
                  }
                }}
                onClick={() => handleTickClick(message.messageId)}
              >
                <span className="cxc-timeline-tick" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </nav>
      {previewMessage && previewSender
        ? (
          <button
            ref={cardRef}
            id={previewId}
            type="button"
            tabIndex={-1}
            className="cxc-timeline-preview"
            data-channel-timeline-preview="true"
            data-direction={previewMessage.direction === "outbound" || previewMessage.isBot ? "outbound" : "inbound"}
            data-positioned={cardTop !== null ? "true" : undefined}
            style={{ top: `${cardTop ?? 10}px` }}
            aria-label={formatCopy(locale, "chat.timeline.jump", { sender: previewSender.label })}
            onPointerEnter={event => {
              if (event.pointerType !== "touch") cancelScheduledClose();
            }}
            onPointerLeave={event => {
              if (event.pointerType !== "touch") scheduleClose();
            }}
            onClick={handlePreviewCardClick}
          >
            <span className="cxc-timeline-preview-head">
              <ChannelSenderAvatar
                message={previewMessage}
                account={account}
                senderLabel={previewSender.label}
                isFallbackId={previewSender.isFallbackId}
                size={20}
              />
              <span className="cxc-timeline-preview-sender">{previewSender.label}</span>
              {previewTime ? <span className="cxc-timeline-preview-time">{previewTime}</span> : null}
            </span>
            <span className="cxc-timeline-preview-summary">{previewSnippet}</span>
          </button>
        )
        : null}
    </div>
  );
}
