import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import { type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Button, EmptyState, Icon, type MarkdownEditorHandle } from "cordisx/ui";
import {
  buildConversationDeepLink,
  formatCopy,
  type MeshChannelBindingItem,
  type MeshChannelConversationItem,
  type MeshChannelMessageItem,
} from "../channel-chat-api.js";
import { resolveIconButton } from "../host-workspace.js";
import { copy, type CopyKey } from "../locales.js";
import type { MeshChannelNode } from "../mesh-channels.js";
import { ChannelChatComposer } from "./channel-chat-composer.js";
import { ChannelChatContextMenu, type ChannelChatContextMenuState } from "./channel-chat-context-menu.js";
import { ChannelChatMessageRow, type ChannelMessageSourceLink } from "./channel-chat-message.js";
import { ChannelChatTimeline } from "./channel-chat-timeline.js";
import { DetailAccountAvatar, DetailDeviceIndicator, DetailLeadingNavButton } from "./detail-header.js";

const JUMP_LOCK_MS = 700;
const HIGHLIGHT_MS = 1_800;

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
  readonly chatSettingsOpen?: boolean | undefined;
  readonly onReturnToList: () => void;
  readonly onExpandList: () => void;
  readonly onOpenSettings: () => void;
  readonly onOpenChatSettings?: (() => void) | undefined;
  readonly onRetryConversations?: (() => void) | undefined;
  readonly onRetryLoad: () => void;
  readonly onLoadEarlier: () => void;
  readonly onSendMessage: (text: string, replyToMessageId?: string) => Promise<boolean>;
  readonly onRetrySend: (message: MeshChannelMessageItem) => void;
  readonly onDismissFailed: (messageId: string) => void;
  readonly onOpenSession: (deepLinkUrl: string | undefined, bindingToken: string | undefined) => void;
  readonly onOpenNewTab: (deepLinkUrl: string) => void;
  readonly onCopyLink: (deepLinkUrl: string) => void;
  readonly onCopyMessage?: ((text: string) => Promise<boolean>) | undefined;
}

function rasterDataUrl(mediaType: string, data: string): string {
  return `data:${mediaType};base64,${data}`;
}

function isModifiedLinkClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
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

/** Resolve which message ID should be highlighted as active in the left timeline rail for the current scroll geometry. */
export function resolveActiveChannelMessageId(
  container: Pick<
    HTMLElement,
    "scrollHeight" | "scrollTop" | "clientHeight" | "getBoundingClientRect" | "querySelectorAll"
  >,
  messages: readonly Pick<MeshChannelMessageItem, "messageId">[],
): string | undefined {
  if (messages.length === 0) return undefined;
  const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight <= 8;
  if (nearBottom) return messages.at(-1)?.messageId;
  const containerTop = container.getBoundingClientRect().top;
  const nodes = Array.from(container.querySelectorAll<HTMLElement>("[data-channel-message]"));
  let activeId = messages[0]?.messageId;
  for (const el of nodes) {
    const id = el.dataset.channelMessage;
    if (!id) continue;
    if (el.getBoundingClientRect().top - containerTop <= 72) {
      activeId = id;
    } else {
      break;
    }
  }
  return activeId;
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
  chatSettingsOpen = false,
  onReturnToList,
  onExpandList,
  onOpenSettings,
  onOpenChatSettings,
  onRetryConversations,
  onRetryLoad,
  onLoadEarlier,
  onSendMessage,
  onRetrySend,
  onDismissFailed,
  onOpenSession,
  onOpenNewTab,
  onCopyLink,
  onCopyMessage,
}: ChannelChatStreamProps) {
  const HostIconButton = useMemo(() => resolveIconButton(), []);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<MeshChannelMessageItem | undefined>(undefined);
  const [contextMenu, setContextMenu] = useState<ChannelChatContextMenuState | undefined>(undefined);
  const [activeMessageId, setActiveMessageId] = useState<string | undefined>(() => messages.at(-1)?.messageId);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | undefined>(undefined);

  const streamRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<MarkdownEditorHandle>(null);
  const fallbackTextareaRef = useRef<HTMLTextAreaElement>(null);
  const lastConversationRef = useRef<string | undefined>(undefined);
  const lastMessageIdRef = useRef<string | undefined>(undefined);
  const scrollRafRef = useRef<number | undefined>(undefined);
  const jumpLockRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const nodeId = node.nodeId;
  const isRemoteNode = !node.isSelf;

  const clearJumpLock = useCallback(() => {
    if (jumpLockRef.current !== undefined) {
      clearTimeout(jumpLockRef.current);
      jumpLockRef.current = undefined;
    }
  }, []);

  useEffect(() => () => {
    clearJumpLock();
    if (highlightTimerRef.current !== undefined) clearTimeout(highlightTimerRef.current);
    if (scrollRafRef.current !== undefined && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(scrollRafRef.current);
    }
  }, [clearJumpLock]);

  useEffect(() => {
    setReplyTo(undefined);
    setContextMenu(undefined);
    setHighlightedMessageId(undefined);
    clearJumpLock();
  }, [conversation?.conversationId, clearJumpLock]);

  useEffect(() => {
    const el = streamRef.current;
    const latestId = messages.at(-1)?.messageId;
    if (!el || !conversation) {
      setActiveMessageId(latestId);
      return;
    }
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
      setActiveMessageId(latestId);
    } else if (activeMessageId && !messages.some(item => item.messageId === activeMessageId)) {
      setActiveMessageId(latestId);
    }
  }, [conversation?.conversationId, messages, activeMessageId]);

  const handleStreamScroll = useCallback(() => {
    if (jumpLockRef.current !== undefined) return;
    if (scrollRafRef.current !== undefined) return;
    const measure = () => {
      scrollRafRef.current = undefined;
      const el = streamRef.current;
      if (!el) return;
      const next = resolveActiveChannelMessageId(el, messages);
      if (next !== undefined) setActiveMessageId(next);
    };
    if (typeof requestAnimationFrame === "function") {
      scrollRafRef.current = requestAnimationFrame(measure);
    } else {
      measure();
    }
  }, [messages]);

  const jumpToMessage = useCallback((messageId: string) => {
    setActiveMessageId(messageId);
    setHighlightedMessageId(messageId);
    if (highlightTimerRef.current !== undefined) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => {
      highlightTimerRef.current = undefined;
      setHighlightedMessageId(current => (current === messageId ? undefined : current));
    }, HIGHLIGHT_MS);

    clearJumpLock();
    jumpLockRef.current = setTimeout(() => {
      jumpLockRef.current = undefined;
    }, JUMP_LOCK_MS);

    const container = streamRef.current;
    if (!container) return;
    const targetEl = Array.from(container.querySelectorAll<HTMLElement>("[data-channel-message]"))
      .find(el => el.dataset.channelMessage === messageId);
    const isLast = messages.at(-1)?.messageId === messageId;
    targetEl?.scrollIntoView?.({ behavior: "smooth", block: isLast ? "end" : "center" });
  }, [clearJumpLock, messages]);

  const messageMap = useMemo(
    () => new Map(messages.map(item => [item.messageId, item])),
    [messages],
  );

  const resolveMessageLink = (message: MeshChannelMessageItem): ChannelMessageSourceLink | undefined => {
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

  const focusComposer = () => {
    editorRef.current?.focus();
    fallbackTextareaRef.current?.focus();
  };

  const handleReplySelect = (message: MeshChannelMessageItem) => {
    setReplyTo(message);
    focusComposer();
  };

  const handleCopyText = useCallback(async (text: string): Promise<boolean> => {
    if (onCopyMessage) return onCopyMessage(text);
    const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
    if (!clipboard || typeof clipboard.writeText !== "function") return false;
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }, [onCopyMessage]);

  const handleSubmit = async () => {
    const trimmed = draft.trim();
    if (!trimmed || !sendEnabled || sending || !conversation) return;
    const replyId = replyTo?.messageId;
    setDraft("");
    setReplyTo(undefined);
    if (fallbackTextareaRef.current) fallbackTextareaRef.current.style.height = "";
    const ok = await onSendMessage(trimmed, replyId);
    if (!ok) {
      focusComposer();
    }
  };

  const hasConversationChatSettings = Boolean(conversation && onOpenChatSettings);
  const settingsLabel = copy(
    locale,
    hasConversationChatSettings ? "chat.open-chat-settings" : "chat.open-settings",
  );
  const handleHeaderSettingsClick = hasConversationChatSettings ? onOpenChatSettings! : onOpenSettings;
  const settingsButton = HostIconButton
    ? (
      <HostIconButton
        icon={<Icon name="host:settings" className="cxc-toolbar-icon" />}
        label={settingsLabel}
        active={hasConversationChatSettings && chatSettingsOpen}
        aria-pressed={hasConversationChatSettings ? chatSettingsOpen : undefined}
        data-channel-open-settings="true"
        data-channel-open-chat-settings={hasConversationChatSettings ? "true" : undefined}
        onClick={handleHeaderSettingsClick}
      />
    )
    : (
      <button
        type="button"
        className="cxc-detail-icon-btn"
        aria-label={settingsLabel}
        title={settingsLabel}
        aria-pressed={hasConversationChatSettings ? chatSettingsOpen : undefined}
        data-active={hasConversationChatSettings && chatSettingsOpen ? "true" : undefined}
        data-channel-open-settings="true"
        data-channel-open-chat-settings={hasConversationChatSettings ? "true" : undefined}
        onClick={handleHeaderSettingsClick}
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
  const hasTimeline = messages.length > 0;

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
              className="cxc-chat-body"
              data-has-timeline={hasTimeline ? "true" : undefined}
              data-timeline-narrow={hasTimeline && narrow ? "true" : undefined}
            >
              {hasTimeline
                ? (
                  <ChannelChatTimeline
                    locale={locale}
                    account={account}
                    botDisplayName={botDisplayName}
                    messages={messages}
                    activeMessageId={activeMessageId ?? messages.at(-1)?.messageId}
                    narrow={narrow}
                    onSelectMessage={jumpToMessage}
                  />
                )
                : null}

              <div
                ref={streamRef}
                className="cxc-chat-stream"
                role="log"
                aria-live="polite"
                aria-busy={loading}
                data-channel-chat-stream="true"
                onScroll={handleStreamScroll}
                onWheel={clearJumpLock}
                onPointerDown={clearJumpLock}
                onTouchStart={clearJumpLock}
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
                        const repliedMessage = message.replyToMessageId
                          ? messageMap.get(message.replyToMessageId)
                          : undefined;
                        const sourceLink = resolveMessageLink(message);
                        const canReplyThis = sendEnabled && !message.optimistic;
                        return (
                          <ChannelChatMessageRow
                            key={message.messageId}
                            locale={locale}
                            account={account}
                            botDisplayName={botDisplayName}
                            message={message}
                            repliedMessage={repliedMessage}
                            sourceLink={sourceLink}
                            highlighted={highlightedMessageId === message.messageId}
                            canReply={canReplyThis}
                            onReply={handleReplySelect}
                            onCopyText={handleCopyText}
                            onRetrySend={onRetrySend}
                            onDismissFailed={onDismissFailed}
                            onOpenSession={onOpenSession}
                            onContextMenu={event => {
                              const hasCopy = message.text.trim() !== "";
                              if (!sourceLink && !canReplyThis && !hasCopy) return;
                              event.preventDefault();
                              setContextMenu({
                                x: event.clientX,
                                y: event.clientY,
                                messageId: message.messageId,
                                ...(hasCopy ? { messageText: message.text } : {}),
                                ...(sourceLink?.url === undefined ? {} : { deepLinkUrl: sourceLink.url }),
                                ...(sourceLink?.bindingToken === undefined
                                  ? {}
                                  : { bindingToken: sourceLink.bindingToken }),
                                canReply: canReplyThis,
                              });
                            }}
                            onSourceLinkContextMenu={event => {
                              if (!sourceLink?.url) return;
                              event.preventDefault();
                              event.stopPropagation();
                              const hasCopy = message.text.trim() !== "";
                              setContextMenu({
                                x: event.clientX,
                                y: event.clientY,
                                messageId: message.messageId,
                                ...(hasCopy ? { messageText: message.text } : {}),
                                deepLinkUrl: sourceLink.url,
                                ...(sourceLink.bindingToken === undefined
                                  ? {}
                                  : { bindingToken: sourceLink.bindingToken }),
                                canReply: canReplyThis,
                              });
                            }}
                          />
                        );
                      })}
                    </div>
                  )}
              </div>
            </div>

            <ChannelChatComposer
              locale={locale}
              account={account}
              botDisplayName={botDisplayName}
              value={draft}
              onValueChange={setDraft}
              onSubmit={handleSubmit}
              sendEnabled={sendEnabled}
              sendDisabledReason={sendDisabledReason}
              sending={sending}
              replyTo={replyTo}
              onCancelReply={() => setReplyTo(undefined)}
              editorRef={editorRef}
              fallbackTextareaRef={fallbackTextareaRef}
            />
          </>
        )}

      <ChannelChatContextMenu
        menu={contextMenu}
        locale={locale}
        onClose={() => setContextMenu(undefined)}
        onOpenSource={onOpenSession}
        onOpenNewTab={onOpenNewTab}
        onCopyLink={onCopyLink}
        onCopyMessage={text => {
          void handleCopyText(text);
        }}
        onReply={messageId => {
          const target = messageMap.get(messageId);
          if (target) handleReplySelect(target);
        }}
      />
    </section>
  );
}
