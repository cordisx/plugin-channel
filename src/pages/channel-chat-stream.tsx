import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import { type KeyboardEvent, type MouseEvent, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Button, EmptyState, Icon } from "cordisx/ui";
import {
  buildConversationDeepLink,
  formatChatMessageTime,
  formatCopy,
  type MeshChannelBindingItem,
  type MeshChannelConversationItem,
  type MeshChannelMessageItem,
} from "../channel-chat-api.js";
import { resolveIconButton } from "../host-workspace.js";
import { copy, type CopyKey } from "../locales.js";
import type { MeshChannelNode } from "../mesh-channels.js";
import { channelPlatformIcon } from "../platform-icons.js";
import { ChannelChatContextMenu, type ChannelChatContextMenuState } from "./channel-chat-context-menu.js";
import { DetailAccountAvatar, DetailDeviceIndicator, DetailLeadingNavButton } from "./detail-header.js";

export type ChannelChatEmptyStateKind =
  | "offline"
  | "unsupported"
  | "loading"
  | "failed"
  | "empty"
  | "select";

export interface ChannelChatStreamProps {
  readonly locale: string;
  readonly node: Pick<MeshChannelNode, "nodeId" | "isSelf" | "displayName" | "online">;
  readonly groupedByDevice: boolean;
  readonly account: ChannelManagerAccountV4;
  readonly botDisplayName: string;
  readonly selfNodeId?: string | undefined;
  readonly conversation: MeshChannelConversationItem | undefined;
  readonly emptyStateKind?: ChannelChatEmptyStateKind | undefined;
  readonly messages: readonly MeshChannelMessageItem[];
  readonly bindings: readonly MeshChannelBindingItem[];
  readonly loading: boolean;
  readonly loadingEarlier: boolean;
  readonly failed: boolean;
  readonly hasMoreEarlier: boolean;
  readonly sendEnabled: boolean;
  readonly sendDisabledReason?: CopyKey | undefined;
  readonly sending: boolean;
  readonly narrow: boolean;
  readonly listCollapsed: boolean;
  readonly onReturnToList: () => void;
  readonly onExpandList: () => void;
  readonly onOpenSettings: () => void;
  readonly onRetryConversations?: (() => void) | undefined;
  readonly onRetryLoad: () => void;
  readonly onLoadEarlier: () => void;
  readonly onSendMessage: (text: string, replyToMessageId?: string) => Promise<boolean>;
  readonly onRetrySend: (message: MeshChannelMessageItem) => void;
  readonly onDismissFailed: (messageId: string) => void;
  readonly onOpenSession: (deepLinkUrl: string | undefined, bindingToken: string | undefined) => void;
  readonly onOpenNewTab: (deepLinkUrl: string) => void;
  readonly onCopyLink: (deepLinkUrl: string) => void;
}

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

function BotIdentityMiniAvatar({ account }: { readonly account: ChannelManagerAccountV4 }) {
  const [failed, setFailed] = useState(false);
  const avatar = account.accountAvatar;
  if (avatar && !failed) {
    return (
      <img
        className="cxc-chat-composer-avatar"
        src={rasterDataUrl(avatar.mediaType, avatar.data)}
        alt=""
        draggable={false}
        onError={() => setFailed(true)}
      />
    );
  }
  const platformIcon = channelPlatformIcon(account.adapterKind);
  if (typeof platformIcon !== "string") {
    return (
      <img
        className="cxc-chat-composer-avatar"
        src={rasterDataUrl(platformIcon.image.mediaType, platformIcon.image.data)}
        alt=""
        draggable={false}
      />
    );
  }
  return <Icon name={platformIcon} className="cxc-chat-composer-avatar-icon" />;
}

export function ConversationAvatar({
  conversation,
  size = 28,
}: {
  readonly conversation: Pick<MeshChannelConversationItem, "kind" | "avatar" | "avatarUrl" | "title">;
  readonly size?: 28 | 32;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = conversation.avatar
    ? rasterDataUrl(conversation.avatar.mediaType, conversation.avatar.data)
    : conversation.avatarUrl;
  const iconName = conversation.kind === "direct" ? "account" : "host:chat";
  return (
    <span
      className="cxc-chat-conv-avatar"
      data-kind={conversation.kind}
      data-size={size}
      aria-hidden="true"
    >
      {src && !imgFailed
        ? (
          <img
            className="cxc-chat-conv-avatar-img"
            src={src}
            alt=""
            draggable={false}
            onError={() => setImgFailed(true)}
          />
        )
        : <Icon name={iconName} className="cxc-chat-conv-avatar-icon" />}
    </span>
  );
}

export function ChannelChatStream({
  locale,
  node,
  groupedByDevice,
  account,
  botDisplayName,
  selfNodeId,
  conversation,
  emptyStateKind = "select",
  messages,
  bindings,
  loading,
  loadingEarlier,
  failed,
  hasMoreEarlier,
  sendEnabled,
  sendDisabledReason,
  sending,
  narrow,
  listCollapsed,
  onReturnToList,
  onExpandList,
  onOpenSettings,
  onRetryConversations,
  onRetryLoad,
  onLoadEarlier,
  onSendMessage,
  onRetrySend,
  onDismissFailed,
  onOpenSession,
  onOpenNewTab,
  onCopyLink,
}: ChannelChatStreamProps) {
  const HostIconButton = useMemo(() => resolveIconButton(), []);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<MeshChannelMessageItem | undefined>(undefined);
  const [contextMenu, setContextMenu] = useState<ChannelChatContextMenuState | undefined>(undefined);
  const streamRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastConversationRef = useRef<string | undefined>(undefined);
  const lastMessageIdRef = useRef<string | undefined>(undefined);
  const nodeId = node.nodeId;
  const isRemoteNode = !node.isSelf;

  // Clear reply target when switching conversations.
  useEffect(() => {
    setReplyTo(undefined);
    setContextMenu(undefined);
  }, [conversation?.conversationId]);

  // Smoothly auto-scroll to bottom on conversation switch or new latest message.
  useEffect(() => {
    const el = streamRef.current;
    if (!el || !conversation) return;
    const latestId = messages.at(-1)?.messageId;
    const switched = lastConversationRef.current !== conversation.conversationId;
    const appended = latestId !== undefined && latestId !== lastMessageIdRef.current;
    lastConversationRef.current = conversation.conversationId;
    lastMessageIdRef.current = latestId;
    if (switched || appended) {
      if (typeof el.scrollTo === "function") {
        el.scrollTo({ top: el.scrollHeight, behavior: switched ? "auto" : "smooth" });
      } else {
        el.scrollTop = el.scrollHeight;
      }
    }
  }, [conversation?.conversationId, messages]);

  const messageMap = useMemo(
    () => new Map(messages.map(item => [item.messageId, item])),
    [messages],
  );

  const resolveMessageLink = (message: MeshChannelMessageItem): {
    readonly url?: string;
    readonly bindingToken?: string;
    readonly label: string;
    readonly tooltip: string;
    readonly origin?: "cli" | "binding" | "manual";
  } | undefined => {
    const src = message.sourceSession;
    if (!src) return undefined;
    const targetNodeId = src.nodeId ?? nodeId;
    const targetIsRemote = src.nodeId
      ? (selfNodeId !== undefined ? src.nodeId !== selfNodeId : isRemoteNode)
      : isRemoteNode;
    const url = buildConversationDeepLink({
      sessionId: src.sessionId,
      providerId: src.providerId,
      nodeId: targetNodeId,
      selfNodeId,
      isRemoteNode: targetIsRemote,
      turnId: src.turnId,
      messageId: src.messageId,
    });
    if (!url && !src.bindingToken) return undefined;
    const title = src.title ?? message.sessionName;
    const label = title || copy(locale, "chat.source-task");
    const tooltip = src.origin === "cli"
      ? formatCopy(locale, "chat.source-task.cli", { title: label })
      : formatCopy(locale, "chat.source-task.binding", { title: label });
    return {
      ...(url === undefined ? {} : { url }),
      ...(src.bindingToken === undefined ? {} : { bindingToken: src.bindingToken }),
      label,
      tooltip,
      ...(src.origin === undefined ? {} : { origin: src.origin }),
    };
  };

  const resolveBindingLink = (binding: MeshChannelBindingItem): string | undefined =>
    buildConversationDeepLink({
      sessionId: binding.sessionId,
      providerId: binding.providerId,
      nodeId: binding.nodeId ?? nodeId,
      selfNodeId,
      isRemoteNode: binding.nodeId
        ? (selfNodeId !== undefined ? binding.nodeId !== selfNodeId : isRemoteNode)
        : isRemoteNode,
    });

  const handleReplySelect = (message: MeshChannelMessageItem) => {
    setReplyTo(message);
    textareaRef.current?.focus();
  };

  const handleSubmit = async () => {
    const trimmed = draft.trim();
    if (!trimmed || !sendEnabled || sending || !conversation) return;
    const replyId = replyTo?.messageId;
    setDraft("");
    setReplyTo(undefined);
    if (textareaRef.current) textareaRef.current.style.height = "";
    const ok = await onSendMessage(trimmed, replyId);
    if (!ok) {
      textareaRef.current?.focus();
    }
  };

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const native = event.nativeEvent as { isComposing?: boolean; keyCode?: number } | undefined;
    if (native?.isComposing || native?.keyCode === 229) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSubmit();
    }
  };

  const settingsLabel = copy(locale, "chat.open-settings");
  const settingsButton = HostIconButton
    ? (
      <HostIconButton
        icon={<Icon name="host:settings" className="cxc-toolbar-icon" />}
        label={settingsLabel}
        data-channel-open-settings="true"
        onClick={onOpenSettings}
      />
    )
    : (
      <button
        type="button"
        className="cxc-detail-icon-btn"
        aria-label={settingsLabel}
        title={settingsLabel}
        data-channel-open-settings="true"
        onClick={onOpenSettings}
      >
        <Icon name="host:settings" className="cxc-toolbar-icon" />
      </button>
    );

  const leadingNav = narrow || listCollapsed
    ? (
      <DetailLeadingNavButton
        locale={locale}
        narrow={narrow}
        listCollapsed={listCollapsed}
        onReturnToList={onReturnToList}
        onExpandList={onExpandList}
      />
    )
    : null;

  const activeBindings = bindings.filter(binding => binding.state !== "archived").slice(0, 3);
  const canSendNow = sendEnabled && !sending && draft.trim().length > 0 && conversation !== undefined;

  const renderEmptyStage = () => {
    if (emptyStateKind === "offline") {
      return (
        <div className="cxc-chat-empty-stage">
          <EmptyState
            title={copy(locale, "device.offline")}
            description={copy(locale, "chat.conversations.offline")}
          />
        </div>
      );
    }
    if (emptyStateKind === "unsupported") {
      return (
        <div className="cxc-chat-empty-stage" data-channel-chat-upgrade="true">
          <EmptyState
            title={copy(locale, "chat.conversations.upgrade")}
            action={
              <Button variant="secondary" onClick={onOpenSettings}>
                {copy(locale, "chat.open-settings")}
              </Button>
            }
          />
        </div>
      );
    }
    if (emptyStateKind === "loading") {
      return (
        <div className="cxc-chat-empty-stage" aria-busy="true">
          <EmptyState title={copy(locale, "conversation.loading")} />
        </div>
      );
    }
    if (emptyStateKind === "failed") {
      return (
        <div className="cxc-chat-empty-stage">
          <EmptyState
            title={copy(locale, "conversation.failed")}
            action={onRetryConversations
              ? <Button onClick={onRetryConversations}>{copy(locale, "configuration.retry")}</Button>
              : undefined}
          />
        </div>
      );
    }
    if (emptyStateKind === "empty") {
      return (
        <div className="cxc-chat-empty-stage">
          <EmptyState
            title={copy(locale, "chat.conversations.empty")}
            description={copy(locale, "chat.conversations.empty.description")}
          />
        </div>
      );
    }
    return (
      <div className="cxc-chat-empty-stage">
        <EmptyState title={copy(locale, "chat.select-prompt")} />
      </div>
    );
  };

  return (
    <section
      className="cxc-chat-stage"
      aria-label={conversation?.title ?? botDisplayName}
      data-channel-chat-stage="true"
      data-conversation-id={conversation?.conversationId}
    >
      <header className="cxc-detail-header cxc-chat-header" data-channel-chat-header="true">
        <div className="cxc-detail-header-leading cxc-chat-header-leading">
          {leadingNav}
          {conversation
            ? (
              <>
                <ConversationAvatar conversation={conversation} size={28} />
                <div className="cxc-chat-header-title-wrap">
                  <h2 className="cxc-detail-title">{conversation.title}</h2>
                  <span className="cxc-chat-kind-tag" data-kind={conversation.kind}>
                    {copy(locale, `conversation.kind.${conversation.kind}`)}
                  </span>
                </div>
                {activeBindings.length > 0
                  ? (
                    <div className="cxc-chat-binding-chips" data-channel-binding-chips="true">
                      {activeBindings.map(binding => {
                        const title = binding.title || copy(locale, "binding.session");
                        const deepLink = resolveBindingLink(binding);
                        const aria = formatCopy(locale, "chat.bindings.open", { title });
                        if (deepLink) {
                          return (
                            <a
                              key={binding.bindingToken}
                              href={deepLink}
                              className="cxc-chat-binding-chip"
                              title={aria}
                              aria-label={aria}
                              data-channel-binding-chip="true"
                              onClick={event => {
                                if (isModifiedLinkClick(event)) return;
                                event.preventDefault();
                                onOpenSession(deepLink, binding.bindingToken);
                              }}
                              onContextMenu={event => {
                                event.preventDefault();
                                setContextMenu({
                                  x: event.clientX,
                                  y: event.clientY,
                                  deepLinkUrl: deepLink,
                                  bindingToken: binding.bindingToken,
                                  canReply: false,
                                });
                              }}
                            >
                              <Icon name="host:chat" className="cxc-chat-binding-chip-icon" />
                              <span className="cxc-chat-binding-chip-label">{title}</span>
                            </a>
                          );
                        }
                        return (
                          <button
                            key={binding.bindingToken}
                            type="button"
                            className="cxc-chat-binding-chip"
                            title={aria}
                            aria-label={aria}
                            data-channel-binding-chip="true"
                            onClick={() => onOpenSession(undefined, binding.bindingToken)}
                          >
                            <Icon name="host:chat" className="cxc-chat-binding-chip-icon" />
                            <span className="cxc-chat-binding-chip-label">{title}</span>
                          </button>
                        );
                      })}
                    </div>
                  )
                  : null}
              </>
            )
            : (
              <>
                <DetailAccountAvatar account={account} locale={locale} />
                <div className="cxc-detail-header-identity">
                  <h2 className="cxc-detail-title">{botDisplayName}</h2>
                  {groupedByDevice ? <DetailDeviceIndicator node={node} locale={locale} /> : null}
                </div>
              </>
            )}
        </div>
        <div className="cxc-detail-header-actions">{settingsButton}</div>
      </header>

      {!conversation
        ? renderEmptyStage()
        : (
          <>
            <div
              ref={streamRef}
              className="cxc-chat-stream"
              role="log"
              aria-live="polite"
              aria-busy={loading}
              data-channel-chat-stream="true"
            >
              {hasMoreEarlier
                ? (
                  <div className="cxc-chat-load-earlier">
                    <Button
                      variant="ghost"
                      className="cxc-chat-load-earlier-btn"
                      disabled={loadingEarlier}
                      data-channel-load-earlier="true"
                      onClick={onLoadEarlier}
                    >
                      {copy(locale, loadingEarlier ? "chat.loading-earlier" : "chat.load-earlier")}
                    </Button>
                  </div>
                )
                : null}

              {messages.length === 0
                ? (
                  <div className="cxc-chat-stream-empty">
                    <EmptyState
                      title={copy(
                        locale,
                        loading
                          ? "conversation.loading"
                          : failed
                          ? "conversation.failed"
                          : "chat.messages.empty",
                      )}
                      description={!loading && !failed ? copy(locale, "chat.messages.empty.description") : undefined}
                      action={failed
                        ? <Button onClick={onRetryLoad}>{copy(locale, "configuration.retry")}</Button>
                        : undefined}
                    />
                  </div>
                )
                : (
                  <div className="cxc-chat-messages-list">
                    {messages.map(message => {
                      const outbound = message.direction === "outbound" || message.isBot;
                      const author = outbound
                        ? (message.senderName || botDisplayName || copy(locale, "chat.bot-label"))
                        : (message.senderName || message.senderId || copy(locale, "conversation.received"));
                      const repliedMessage = message.replyToMessageId
                        ? messageMap.get(message.replyToMessageId)
                        : undefined;
                      const sourceLink = resolveMessageLink(message);
                      const stateText = messageStateLabel(locale, message.state);
                      const canReplyThis = sendEnabled && !message.optimistic;

                      return (
                        <article
                          key={message.messageId}
                          className="cxc-chat-msg-row"
                          data-channel-message={message.messageId}
                          data-direction={outbound ? "outbound" : "inbound"}
                          data-optimistic={message.optimistic ? "true" : undefined}
                          data-failed={message.localError || message.state === "failed" ? "true" : undefined}
                          onContextMenu={event => {
                            if (!sourceLink && !canReplyThis) return;
                            event.preventDefault();
                            setContextMenu({
                              x: event.clientX,
                              y: event.clientY,
                              messageId: message.messageId,
                              ...(sourceLink?.url === undefined ? {} : { deepLinkUrl: sourceLink.url }),
                              ...(sourceLink?.bindingToken === undefined
                                ? {}
                                : { bindingToken: sourceLink.bindingToken }),
                              canReply: canReplyThis,
                            });
                          }}
                        >
                          <div className="cxc-chat-msg-stack">
                            <div className="cxc-chat-msg-meta">
                              <span className="cxc-chat-msg-author">{author}</span>
                              <time className="cxc-chat-msg-time" dateTime={message.occurredAt}>
                                {formatChatMessageTime(message.occurredAt, locale)}
                              </time>
                              {stateText
                                ? (
                                  <span
                                    className="cxc-chat-msg-state"
                                    data-state={message.state}
                                  >
                                    {stateText}
                                  </span>
                                )
                                : null}
                            </div>

                            <div className="cxc-chat-bubble-line">
                              {outbound && canReplyThis
                                ? (
                                  <button
                                    type="button"
                                    className="cxc-chat-reply-btn"
                                    aria-label={copy(locale, "chat.reply")}
                                    title={copy(locale, "chat.reply")}
                                    data-channel-reply-btn={message.messageId}
                                    onClick={() => handleReplySelect(message)}
                                  >
                                    {copy(locale, "chat.reply")}
                                  </button>
                                )
                                : null}

                              <div
                                className={outbound
                                  ? "cxc-chat-bubble cxc-chat-bubble-outbound"
                                  : "cxc-chat-bubble cxc-chat-bubble-inbound"}
                              >
                                {message.replyToMessageId
                                  ? (
                                    <div className="cxc-chat-bubble-quote" data-reply-to={message.replyToMessageId}>
                                      {repliedMessage
                                        ? `${
                                          repliedMessage.senderName
                                          || (repliedMessage.isBot
                                            ? botDisplayName
                                            : copy(locale, "conversation.received"))
                                        }: ${truncateSnippet(repliedMessage.text, 56)}`
                                        : copy(locale, "chat.reply.reference")}
                                    </div>
                                  )
                                  : null}

                                <div className="cxc-chat-bubble-text">
                                  {message.text || copy(locale, "message.non-text")}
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
                                            onContextMenu={event => {
                                              event.preventDefault();
                                              event.stopPropagation();
                                              setContextMenu({
                                                x: event.clientX,
                                                y: event.clientY,
                                                messageId: message.messageId,
                                                deepLinkUrl: sourceLink.url!,
                                                ...(sourceLink.bindingToken === undefined
                                                  ? {}
                                                  : { bindingToken: sourceLink.bindingToken }),
                                                canReply: canReplyThis,
                                              });
                                            }}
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

                              {!outbound && canReplyThis
                                ? (
                                  <button
                                    type="button"
                                    className="cxc-chat-reply-btn"
                                    aria-label={copy(locale, "chat.reply")}
                                    title={copy(locale, "chat.reply")}
                                    data-channel-reply-btn={message.messageId}
                                    onClick={() => handleReplySelect(message)}
                                  >
                                    {copy(locale, "chat.reply")}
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
                        </article>
                      );
                    })}
                  </div>
                )}
            </div>

            <div className="cxc-chat-composer-wrap">
              <div
                className="cxc-chat-composer-card"
                data-channel-chat-composer="true"
                data-disabled={!sendEnabled ? "true" : undefined}
              >
                {replyTo
                  ? (
                    <div className="cxc-chat-reply-bar" data-channel-reply-bar="true">
                      <span className="cxc-chat-reply-bar-text">
                        <strong>
                          {formatCopy(locale, "chat.reply.preview", {
                            sender: replyTo.senderName
                              || (replyTo.isBot ? botDisplayName : copy(locale, "conversation.received")),
                          })}
                        </strong>
                        {": "}
                        {truncateSnippet(replyTo.text || copy(locale, "message.non-text"))}
                      </span>
                      <button
                        type="button"
                        className="cxc-chat-reply-cancel"
                        aria-label={copy(locale, "chat.reply.cancel")}
                        title={copy(locale, "chat.reply.cancel")}
                        onClick={() => setReplyTo(undefined)}
                      >
                        <Icon name="host:close" className="cxc-chat-reply-cancel-icon" />
                      </button>
                    </div>
                  )
                  : null}

                <textarea
                  ref={textareaRef}
                  className="cxc-chat-composer-input"
                  rows={2}
                  value={draft}
                  disabled={!sendEnabled}
                  placeholder={sendEnabled
                    ? formatCopy(locale, "chat.composer.placeholder", { bot: botDisplayName })
                    : copy(locale, sendDisabledReason ?? "chat.composer.disabled")}
                  aria-label={formatCopy(locale, "chat.composer.placeholder", { bot: botDisplayName })}
                  data-channel-chat-input="true"
                  onChange={event => {
                    setDraft(event.target.value);
                    const target = event.target;
                    target.style.height = "auto";
                    target.style.height = `${Math.min(target.scrollHeight, 160)}px`;
                  }}
                  onKeyDown={handleTextareaKeyDown}
                />

                <div className="cxc-chat-composer-footer">
                  <div className="cxc-chat-composer-identity" data-channel-bot-identity="true">
                    <BotIdentityMiniAvatar account={account} />
                    <span className="cxc-chat-composer-identity-text">
                      {sendEnabled
                        ? formatCopy(locale, "chat.composer.identity", { bot: botDisplayName })
                        : copy(locale, sendDisabledReason ?? "chat.composer.disabled")}
                    </span>
                  </div>
                  <Button
                    variant="primary"
                    className="cxc-chat-send-btn"
                    disabled={!canSendNow}
                    data-channel-chat-send="true"
                    onClick={() => void handleSubmit()}
                  >
                    {copy(locale, sending ? "chat.composer.sending" : "chat.composer.send")}
                  </Button>
                </div>
              </div>
            </div>
          </>
        )}

      <ChannelChatContextMenu
        menu={contextMenu}
        locale={locale}
        onClose={() => setContextMenu(undefined)}
        onOpenSource={onOpenSession}
        onOpenNewTab={onOpenNewTab}
        onCopyLink={onCopyLink}
        onReply={messageId => {
          const target = messageMap.get(messageId);
          if (target) handleReplySelect(target);
        }}
      />
    </section>
  );
}
