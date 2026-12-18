import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import { type MouseEvent, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Icon } from "cordisx/ui";
import {
  formatChannelSenderName,
  formatChatMessageTime,
  type MeshChannelMessageItem,
  senderAvatarInitials,
  senderAvatarToneIndex,
} from "../channel-chat-api.js";
import { resolveMarkdownViewer } from "../host-workspace.js";
import { copy, type CopyKey } from "../locales.js";
import { channelPlatformIcon } from "../platform-icons.js";

function rasterDataUrl(mediaType: string, data: string): string {
  return `data:${mediaType};base64,${data}`;
}

function isModifiedLinkClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

function truncateSnippet(text: string, maxLength = 72): string {
  const singleLine = text.replace(/\s+/gu, " ").trim();
  if (singleLine.length <= maxLength) return singleLine;
  return `${singleLine.slice(0, maxLength - 1)}…`;
}

function messageStateLabel(locale: string, state: string | undefined): string | undefined {
  if (!state) return undefined;
  if (state === "sent" || state === "received") return undefined;
  const known: Readonly<Record<string, CopyKey>> = {
    sending: "tool.status.sending",
    queued: "activity.queued",
    processing: "activity.processing",
    retrying: "activity.retrying",
    "permission-pending": "activity.permission-pending",
    denied: "activity.denied",
    failed: "activity.failed",
    cancelled: "activity.cancelled",
    unknown: "activity.unknown",
  };
  const key = known[state];
  return key ? copy(locale, key) : undefined;
}

export interface ChannelMessageSourceLink {
  readonly url?: string;
  readonly bindingToken?: string;
  readonly label: string;
  readonly tooltip: string;
  readonly origin?: "cli" | "binding" | "manual";
}

export function ChannelSenderAvatar({
  message,
  account,
  senderLabel,
  isFallbackId,
  size = 28,
}: {
  readonly message: Pick<
    MeshChannelMessageItem,
    "direction" | "isBot" | "senderAvatar" | "senderId" | "senderName" | "senderRole"
  >;
  readonly account: ChannelManagerAccountV4;
  readonly senderLabel: string;
  readonly isFallbackId: boolean;
  readonly size?: 20 | 28;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const outbound = message.direction === "outbound" || message.isBot || message.senderRole === "bot";

  const avatarSrc = useMemo(() => {
    if (message.senderAvatar) return message.senderAvatar;
    if (outbound && account.accountAvatar) {
      return rasterDataUrl(account.accountAvatar.mediaType, account.accountAvatar.data);
    }
    return undefined;
  }, [message.senderAvatar, outbound, account.accountAvatar]);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarSrc]);

  const role = message.senderRole ?? (outbound ? "bot" : "user");
  const tone = senderAvatarToneIndex(message.senderId ?? message.senderName ?? senderLabel);

  if (avatarSrc && !imgFailed) {
    return (
      <span
        className="cxc-chat-avatar"
        data-sender-avatar="true"
        data-sender-role={role}
        data-size={size}
        aria-hidden="true"
      >
        <img
          className="cxc-chat-avatar-img"
          src={avatarSrc}
          alt=""
          draggable={false}
          onError={() => setImgFailed(true)}
        />
      </span>
    );
  }

  if (outbound) {
    const platformIcon = channelPlatformIcon(account.adapterKind);
    return (
      <span
        className="cxc-chat-avatar cxc-chat-avatar-bot"
        data-sender-avatar="true"
        data-sender-role="bot"
        data-size={size}
        aria-hidden="true"
      >
        {typeof platformIcon !== "string"
          ? (
            <img
              className="cxc-chat-avatar-platform"
              src={rasterDataUrl(platformIcon.image.mediaType, platformIcon.image.data)}
              alt=""
              draggable={false}
            />
          )
          : <Icon name={platformIcon} className="cxc-chat-avatar-icon" />}
      </span>
    );
  }

  const initials = senderAvatarInitials(senderLabel, isFallbackId);
  return (
    <span
      className="cxc-chat-avatar cxc-chat-avatar-monogram"
      data-sender-avatar="true"
      data-sender-role={role}
      data-avatar-tone={tone}
      data-size={size}
      aria-hidden="true"
    >
      {initials
        ? <span className="cxc-chat-avatar-initials">{initials}</span>
        : <Icon name="account" className="cxc-chat-avatar-icon" />}
    </span>
  );
}

export interface ChannelChatMessageRowProps {
  readonly locale: string;
  readonly account: ChannelManagerAccountV4;
  readonly botDisplayName: string;
  readonly message: MeshChannelMessageItem;
  readonly repliedMessage?: MeshChannelMessageItem | undefined;
  readonly sourceLink?: ChannelMessageSourceLink | undefined;
  readonly highlighted?: boolean;
  readonly canReply: boolean;
  readonly onReply: (message: MeshChannelMessageItem) => void;
  readonly onCopyText: (text: string) => Promise<boolean> | boolean;
  readonly onRetrySend: (message: MeshChannelMessageItem) => void;
  readonly onDismissFailed: (messageId: string) => void;
  readonly onOpenSession: (deepLinkUrl: string | undefined, bindingToken: string | undefined) => void;
  readonly onContextMenu: (event: MouseEvent<HTMLElement>) => void;
  readonly onSourceLinkContextMenu: (event: MouseEvent<HTMLAnchorElement>) => void;
}

export function ChannelChatMessageRow({
  locale,
  account,
  botDisplayName,
  message,
  repliedMessage,
  sourceLink,
  highlighted = false,
  canReply,
  onReply,
  onCopyText,
  onRetrySend,
  onDismissFailed,
  onOpenSession,
  onContextMenu,
  onSourceLinkContextMenu,
}: ChannelChatMessageRowProps) {
  const HostMarkdownViewer = useMemo(() => resolveMarkdownViewer(), []);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => {
    if (copyTimerRef.current !== undefined) clearTimeout(copyTimerRef.current);
  }, []);

  const outbound = message.direction === "outbound" || message.isBot;
  const sender = formatChannelSenderName(message, { locale, botDisplayName });
  const stateText = messageStateLabel(locale, message.state);
  const displayText = message.text || copy(locale, "message.non-text");
  const repliedSender = repliedMessage
    ? formatChannelSenderName(repliedMessage, { locale, botDisplayName }).label
    : undefined;

  const handleCopy = async () => {
    const ok = await onCopyText(message.text || "");
    if (!ok) return;
    setCopied(true);
    if (copyTimerRef.current !== undefined) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      copyTimerRef.current = undefined;
      setCopied(false);
    }, 1600);
  };

  const avatarEl = (
    <ChannelSenderAvatar
      message={message}
      account={account}
      senderLabel={sender.label}
      isFallbackId={sender.isFallbackId}
      size={28}
    />
  );

  return (
    <article
      className="cxc-chat-msg-row"
      data-channel-message={message.messageId}
      data-direction={outbound ? "outbound" : "inbound"}
      data-highlighted={highlighted ? "true" : undefined}
      data-optimistic={message.optimistic ? "true" : undefined}
      data-failed={message.localError || message.state === "failed" ? "true" : undefined}
      onContextMenu={onContextMenu}
    >
      {!outbound ? avatarEl : null}

      <div className="cxc-chat-msg-stack">
        <div className="cxc-chat-msg-meta">
          <span
            className="cxc-chat-msg-author"
            title={sender.tooltip}
            data-channel-sender-name="true"
            data-sender-fallback={sender.isFallbackId ? "true" : undefined}
          >
            {sender.label}
          </span>
          <time className="cxc-chat-msg-time" dateTime={message.occurredAt}>
            {formatChatMessageTime(message.occurredAt, locale)}
          </time>
          {stateText
            ? (
              <span className="cxc-chat-msg-state" data-state={message.state}>
                {stateText}
              </span>
            )
            : null}
        </div>

        <div
          className={outbound
            ? "cxc-chat-bubble cxc-chat-bubble-outbound"
            : "cxc-chat-bubble cxc-chat-bubble-inbound"}
        >
          {message.replyToMessageId
            ? (
              <div className="cxc-chat-bubble-quote" data-reply-to={message.replyToMessageId}>
                {repliedMessage && repliedSender
                  ? `${repliedSender}: ${truncateSnippet(repliedMessage.text, 56)}`
                  : copy(locale, "chat.reply.reference")}
              </div>
            )
            : null}

          <div className="cxc-chat-bubble-body">
            {HostMarkdownViewer && message.text
              ? <HostMarkdownViewer source={message.text} className="cxc-chat-bubble-markdown" />
              : <div className="cxc-chat-bubble-text">{displayText}</div>}
          </div>

          {sourceLink
            ? (
              <div className="cxc-chat-bubble-footer">
                {sourceLink.url
                  ? (
                    <a
                      href={sourceLink.url}
                      className="cxc-chat-source-link"
                      title={sourceLink.tooltip}
                      data-channel-source-link="true"
                      data-source-origin={sourceLink.origin}
                      onClick={event => {
                        if (isModifiedLinkClick(event)) return;
                        event.preventDefault();
                        onOpenSession(sourceLink.url, sourceLink.bindingToken);
                      }}
                      onContextMenu={onSourceLinkContextMenu}
                    >
                      <span className="cxc-chat-source-arrow" aria-hidden="true">↗</span>
                      <span className="cxc-chat-source-label">{sourceLink.label}</span>
                    </a>
                  )
                  : (
                    <button
                      type="button"
                      className="cxc-chat-source-link"
                      title={sourceLink.tooltip}
                      data-channel-source-link="true"
                      data-source-origin={sourceLink.origin}
                      onClick={() => onOpenSession(undefined, sourceLink.bindingToken)}
                    >
                      <span className="cxc-chat-source-arrow" aria-hidden="true">↗</span>
                      <span className="cxc-chat-source-label">{sourceLink.label}</span>
                    </button>
                  )}
              </div>
            )
            : null}
        </div>

        <div className="cxc-chat-msg-actions" data-channel-msg-actions="true">
          <button
            type="button"
            className="cxc-msg-icon-btn"
            aria-label={copy(locale, copied ? "chat.action.copied" : "chat.action.copy")}
            title={copy(locale, copied ? "chat.action.copied" : "chat.action.copy")}
            data-channel-copy-btn={message.messageId}
            data-copied={copied ? "true" : undefined}
            onClick={() => void handleCopy()}
          >
            <Icon name={copied ? "host:check" : "host:copy"} className="cxc-msg-action-icon" />
          </button>

          {canReply
            ? (
              <button
                type="button"
                className="cxc-msg-icon-btn"
                aria-label={copy(locale, "chat.action.quote")}
                title={copy(locale, "chat.action.quote")}
                data-channel-reply-btn={message.messageId}
                onClick={() => onReply(message)}
              >
                <Icon name="host:chat" className="cxc-msg-action-icon" />
              </button>
            )
            : null}

          {sourceLink
            ? (
              <button
                type="button"
                className="cxc-msg-icon-btn"
                aria-label={sourceLink.tooltip || copy(locale, "chat.action.open-task")}
                title={sourceLink.tooltip || copy(locale, "chat.action.open-task")}
                data-channel-open-source-btn={message.messageId}
                onClick={() => onOpenSession(sourceLink.url, sourceLink.bindingToken)}
              >
                <Icon name="host:open" className="cxc-msg-action-icon" />
              </button>
            )
            : null}
        </div>

        {message.localError
          ? (
            <div className="cxc-chat-msg-error" role="alert" data-channel-msg-error="true">
              <span>{message.localError}</span>
              <button
                type="button"
                className="cxc-chat-msg-error-action"
                onClick={() => onRetrySend(message)}
              >
                {copy(locale, "chat.send.retry")}
              </button>
              <button
                type="button"
                className="cxc-chat-msg-error-action"
                onClick={() => onDismissFailed(message.messageId)}
              >
                {copy(locale, "chat.send.dismiss")}
              </button>
            </div>
          )
          : null}
      </div>

      {outbound ? avatarEl : null}
    </article>
  );
}
