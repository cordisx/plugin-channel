import type { ChannelManagerV10 } from "@cordisx/protocol/channel-manager/v10";
import { useCallback, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Button, EmptyState, SearchField } from "cordisx/ui";
import { DEFAULT_AUTO_REVALIDATE_INTERVAL_MS, useAutoRevalidate } from "../auto-revalidate.js";
import {
  buildAbsoluteDeepLink,
  fetchChannelBindings,
  fetchChannelConversations,
  fetchChannelMessages,
  filterChatConversations,
  formatCopy,
  formatRelativeChatTime,
  mapLocalActivityMessage,
  mapLocalBindingItem,
  mapLocalConversationItem,
  mergeChatMessages,
  type MeshChannelBindingItem,
  type MeshChannelConversationItem,
  type MeshChannelMessageItem,
  resolveChannelChatTarget,
  sendChannelMessage,
} from "../channel-chat-api.js";
import { copy, type CopyKey } from "../locales.js";
import type { MeshChannelAccount, MeshChannelNode } from "../mesh-channels.js";
import type { ChannelPageProps } from "../page-types.js";
import { connectionDisplayName } from "../workspace-model.js";
import { ChannelChatStream, ConversationAvatar } from "./channel-chat-stream.js";
import { DetailAccountAvatar, DetailDeviceIndicator, DetailLeadingNavButton } from "./detail-header.js";

const CHAT_MESSAGE_REVALIDATE_MS = 7_000;

export interface ChannelChatPaneProps {
  readonly pageProps: ChannelPageProps;
  readonly node: MeshChannelNode;
  readonly selfNodeId?: string | undefined;
  readonly account: MeshChannelAccount;
  readonly meshOverviewLoading?: boolean;
  readonly groupedByDevice: boolean;
  readonly narrow: boolean;
  readonly listCollapsed: boolean;
  readonly onReturnToList: () => void;
  readonly onExpandList: () => void;
  readonly onOpenSettings: () => void;
  /** Optional pre-populated state for deterministic SSR / unit tests. */
  readonly initialConversations?: readonly MeshChannelConversationItem[];
  readonly initialSelectedConversationId?: string;
  readonly initialMessages?: readonly MeshChannelMessageItem[];
  readonly initialBindings?: readonly MeshChannelBindingItem[];
  readonly initialUnsupported?: boolean;
}

function initialCompactChatLayout(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.matchMedia === "function") return window.matchMedia("(max-width: 960px)").matches;
  return window.innerWidth > 0 && window.innerWidth <= 960;
}

export function ChannelChatPane({
  pageProps,
  node,
  selfNodeId,
  account,
  meshOverviewLoading = false,
  groupedByDevice,
  narrow,
  listCollapsed,
  onReturnToList,
  onExpandList,
  onOpenSettings,
  initialConversations,
  initialSelectedConversationId,
  initialMessages,
  initialBindings,
  initialUnsupported = false,
}: ChannelChatPaneProps) {
  const { locale, manager } = pageProps;
  const localManager = manager as Partial<ChannelManagerV10>;
  const hasLocalFallback = node.isSelf && typeof localManager.conversationPage === "function";
  const botDisplayName = connectionDisplayName(account, locale);
  const needsMeshResolution = node.isSelf
    && (node.nodeId === "local"
      || (account.meshConnectionToken === undefined && account.connectionToken.startsWith("chm1_")));
  const effectiveMeshOverviewLoading = needsMeshResolution && meshOverviewLoading;
  const chatTarget = useMemo(
    () => resolveChannelChatTarget(node, account, { meshOverviewLoading: effectiveMeshOverviewLoading }),
    [
      node.nodeId,
      node.isSelf,
      node.online,
      account.connectionToken,
      account.meshConnectionToken,
      effectiveMeshOverviewLoading,
    ],
  );
  const chatTargetKey = chatTarget.mode === "http"
    ? `http::${chatTarget.nodeId}::${chatTarget.connectionToken}`
    : chatTarget.mode === "local-fallback"
    ? `local::${chatTarget.connectionToken}`
    : chatTarget.mode;
  const connectionKey = `${node.nodeId}::${account.connectionToken}::${chatTargetKey}`;

  const [conversations, setConversations] = useState<readonly MeshChannelConversationItem[]>(
    () => initialConversations ?? [],
  );
  const [conversationsCursor, setConversationsCursor] = useState<string | undefined>(undefined);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [conversationsFailed, setConversationsFailed] = useState(false);
  const [conversationsUnsupported, setConversationsUnsupported] = useState(initialUnsupported);
  const [usingLocalFallback, setUsingLocalFallback] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedConversationId, setSelectedConversationId] = useState<string | undefined>(
    () => initialSelectedConversationId ?? initialConversations?.[0]?.conversationId,
  );

  const [messages, setMessages] = useState<readonly MeshChannelMessageItem[]>(() => initialMessages ?? []);
  const [messagesCursor, setMessagesCursor] = useState<string | undefined>(undefined);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [messagesFailed, setMessagesFailed] = useState(false);
  const [bindings, setBindings] = useState<readonly MeshChannelBindingItem[]>(() => initialBindings ?? []);
  const [sending, setSending] = useState(false);
  const [sendUnsupported, setSendUnsupported] = useState(false);

  const [compactChat, setCompactChat] = useState<boolean>(initialCompactChatLayout);
  const [mobileShowStream, setMobileShowStream] = useState<boolean>(
    () => Boolean(initialSelectedConversationId || initialConversations?.[0]),
  );

  const convRequestRef = useRef<AbortController | undefined>(undefined);
  const msgRequestRef = useRef<AbortController | undefined>(undefined);
  const bindRequestRef = useRef<AbortController | undefined>(undefined);
  const convInFlightRef = useRef(false);
  const msgInFlightRef = useRef(false);
  const optimisticSeqRef = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(max-width: 960px)");
    const sync = () => setCompactChat(media.matches);
    sync();
    media.addEventListener?.("change", sync);
    return () => media.removeEventListener?.("change", sync);
  }, []);

  const canQueryNode = node.isSelf || node.online;
  const awaitingMeshOverview = initialConversations === undefined && chatTarget.mode === "awaiting-mesh";
  const canQueryConversations = chatTarget.mode === "http" || chatTarget.mode === "local-fallback";

  const loadLocalConversations = useCallback(async (
    cursor: string | undefined,
    signal: AbortSignal,
  ): Promise<boolean> => {
    if (!hasLocalFallback || typeof localManager.conversationPage !== "function") return false;
    const localPage = await localManager.conversationPage({
      connectionToken: account.connectionToken,
      limit: 50,
      ...(cursor === undefined ? {} : { afterCursor: cursor }),
    }, signal);
    if (signal.aborted) return true;
    const mapped = localPage.conversations.map(mapLocalConversationItem);
    setUsingLocalFallback(true);
    setConversationsUnsupported(false);
    setConversations(current =>
      cursor
        ? [...new Map([...current, ...mapped].map(item => [item.conversationId, item])).values()]
        : mapped
    );
    setConversationsCursor(localPage.nextCursor);
    setConversationsFailed(false);
    return true;
  }, [hasLocalFallback, localManager, account.connectionToken]);

  const loadConversations = useCallback(async (cursor?: string, silent = false) => {
    if (chatTarget.mode === "offline" || chatTarget.mode === "awaiting-mesh") return;
    if (silent && convInFlightRef.current) return;
    if (!silent) convRequestRef.current?.abort();
    const controller = new AbortController();
    convRequestRef.current = controller;
    convInFlightRef.current = true;
    if (!silent) setConversationsLoading(true);
    try {
      if (chatTarget.mode === "local-fallback") {
        const loaded = await loadLocalConversations(cursor, controller.signal);
        if (!controller.signal.aborted && !loaded) {
          setConversationsUnsupported(true);
          setConversations([]);
          setConversationsCursor(undefined);
          setConversationsFailed(false);
        }
        return;
      }
      const page = await fetchChannelConversations(chatTarget.nodeId, chatTarget.connectionToken, {
        limit: 30,
        ...(cursor === undefined ? {} : { cursor }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (page.unsupported) {
        const loaded = await loadLocalConversations(cursor, controller.signal);
        if (controller.signal.aborted) return;
        if (!loaded) {
          setConversationsUnsupported(true);
          setConversations([]);
          setConversationsCursor(undefined);
          setConversationsFailed(false);
        }
        return;
      }
      setUsingLocalFallback(false);
      setConversationsUnsupported(false);
      setConversations(current =>
        cursor
          ? [...new Map([...current, ...page.items].map(item => [item.conversationId, item])).values()]
          : page.items
      );
      setConversationsCursor(page.nextCursor);
      setConversationsFailed(false);
    } catch {
      if (!controller.signal.aborted && !silent) setConversationsFailed(true);
    } finally {
      if (convRequestRef.current === controller) {
        convInFlightRef.current = false;
        if (!silent) setConversationsLoading(false);
      }
    }
  }, [chatTarget, loadLocalConversations]);

  // Reset state cleanly when switching connections.
  useEffect(() => {
    convRequestRef.current?.abort();
    msgRequestRef.current?.abort();
    bindRequestRef.current?.abort();
    convInFlightRef.current = false;
    msgInFlightRef.current = false;
    setQuery("");
    setConversationsCursor(undefined);
    setConversationsFailed(false);
    setConversationsUnsupported(initialUnsupported);
    setUsingLocalFallback(false);
    setSendUnsupported(false);
    setMessages([]);
    setMessagesCursor(undefined);
    setMessagesFailed(false);
    setBindings([]);
    if (initialConversations === undefined) {
      setConversations([]);
      setSelectedConversationId(undefined);
      if (canQueryConversations) void loadConversations();
    }
    return () => {
      convRequestRef.current?.abort();
      msgRequestRef.current?.abort();
      bindRequestRef.current?.abort();
    };
  }, [connectionKey, canQueryConversations, loadConversations]);

  useAutoRevalidate(
    canQueryConversations && !conversationsUnsupported && initialConversations === undefined,
    () => void loadConversations(undefined, true),
    { intervalMs: DEFAULT_AUTO_REVALIDATE_INTERVAL_MS, revalidateOnMount: false },
  );

  // Auto-select first conversation when none is selected or the previous selection disappeared.
  useEffect(() => {
    if (conversations.length === 0) {
      if (selectedConversationId !== undefined) setSelectedConversationId(undefined);
      return;
    }
    if (!selectedConversationId || !conversations.some(item => item.conversationId === selectedConversationId)) {
      setSelectedConversationId(conversations[0]!.conversationId);
    }
  }, [conversations, selectedConversationId]);

  const activeConversation = useMemo(
    () => conversations.find(item => item.conversationId === selectedConversationId),
    [conversations, selectedConversationId],
  );

  const loadMessages = useCallback(async (
    conversation: MeshChannelConversationItem,
    options: { readonly cursor?: string; readonly silent?: boolean } = {},
  ) => {
    if (chatTarget.mode === "offline" || chatTarget.mode === "awaiting-mesh") return;
    if (options.silent && msgInFlightRef.current) return;
    if (!options.silent) msgRequestRef.current?.abort();
    const controller = new AbortController();
    msgRequestRef.current = controller;
    msgInFlightRef.current = true;
    const isEarlier = options.cursor !== undefined;
    if (!options.silent) {
      if (isEarlier) setLoadingEarlier(true);
      else setMessagesLoading(true);
    }
    try {
      if (!usingLocalFallback && chatTarget.mode === "http") {
        const page = await fetchChannelMessages(
          chatTarget.nodeId,
          chatTarget.connectionToken,
          conversation.conversationId,
          {
            kind: conversation.kind,
            limit: 40,
            ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
            source: "auto",
            signal: controller.signal,
          },
        );
        if (controller.signal.aborted) return;
        if (!page.unsupported) {
          setMessages(current => mergeChatMessages(current, page.items, isEarlier ? "prepend" : "replace"));
          setMessagesCursor(page.nextCursor);
          setMessagesFailed(false);
          return;
        }
      }
      if (
        hasLocalFallback
        && conversation.localConversationToken
        && typeof localManager.conversationActivity === "function"
      ) {
        const page = await localManager.conversationActivity({
          conversationToken: conversation.localConversationToken,
          limit: 40,
          ...(options.cursor === undefined ? {} : { afterCursor: options.cursor }),
        }, controller.signal);
        if (controller.signal.aborted) return;
        const mapped = page.entries.map(mapLocalActivityMessage);
        setMessages(current => mergeChatMessages(current, mapped, isEarlier ? "prepend" : "replace"));
        setMessagesCursor(page.nextCursor);
        setMessagesFailed(false);
        return;
      }
      setMessages([]);
      setMessagesCursor(undefined);
    } catch {
      if (!controller.signal.aborted && !options.silent) setMessagesFailed(true);
    } finally {
      if (msgRequestRef.current === controller) {
        msgInFlightRef.current = false;
        if (!options.silent) {
          setMessagesLoading(false);
          setLoadingEarlier(false);
        }
      }
    }
  }, [chatTarget, usingLocalFallback, hasLocalFallback, localManager]);

  const loadBindings = useCallback(async (conversation: MeshChannelConversationItem) => {
    if (chatTarget.mode === "offline" || chatTarget.mode === "awaiting-mesh") return;
    bindRequestRef.current?.abort();
    const controller = new AbortController();
    bindRequestRef.current = controller;
    try {
      if (!usingLocalFallback && chatTarget.mode === "http") {
        const page = await fetchChannelBindings(
          chatTarget.nodeId,
          chatTarget.connectionToken,
          conversation.conversationId,
          { kind: conversation.kind, signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        if (!page.unsupported) {
          setBindings(page.items);
          return;
        }
      }
      if (
        hasLocalFallback
        && conversation.localConversationToken
        && typeof localManager.conversationBindings === "function"
      ) {
        const page = await localManager.conversationBindings({
          conversationToken: conversation.localConversationToken,
          limit: 20,
        }, controller.signal);
        if (controller.signal.aborted) return;
        setBindings(page.bindings.map(mapLocalBindingItem));
        return;
      }
      setBindings([]);
    } catch {
      if (!controller.signal.aborted) setBindings([]);
    }
  }, [chatTarget, usingLocalFallback, hasLocalFallback, localManager]);

  useEffect(() => {
    if (!activeConversation) {
      setMessages([]);
      setMessagesCursor(undefined);
      setBindings([]);
      return;
    }
    if (initialMessages !== undefined && activeConversation.conversationId === initialSelectedConversationId) {
      return;
    }
    setMessages([]);
    setMessagesCursor(undefined);
    setMessagesFailed(false);
    setBindings([]);
    void loadMessages(activeConversation);
    void loadBindings(activeConversation);
    return () => {
      msgRequestRef.current?.abort();
      bindRequestRef.current?.abort();
    };
  }, [activeConversation?.conversationId, connectionKey, loadMessages, loadBindings]);

  useAutoRevalidate(
    Boolean(activeConversation && canQueryConversations && !conversationsUnsupported && initialMessages === undefined),
    () => {
      if (activeConversation) void loadMessages(activeConversation, { silent: true });
    },
    { intervalMs: CHAT_MESSAGE_REVALIDATE_MS, revalidateOnMount: false },
  );

  const performSend = useCallback(async (
    text: string,
    replyToMessageId?: string,
    replaceOptimisticId?: string,
  ): Promise<boolean> => {
    if (!activeConversation || chatTarget.mode !== "http") return false;
    const optimisticId = replaceOptimisticId ?? `optimistic-${++optimisticSeqRef.current}-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const optimisticMessage: MeshChannelMessageItem = {
      messageId: optimisticId,
      direction: "outbound",
      isBot: true,
      senderName: botDisplayName,
      text,
      occurredAt: nowIso,
      state: "sending",
      optimistic: true,
      ...(replyToMessageId === undefined ? {} : { replyToMessageId }),
    };

    setMessages(current => {
      const withoutPrev = current.filter(item => item.messageId !== optimisticId);
      return mergeChatMessages(withoutPrev, [optimisticMessage], "append");
    });
    setSending(true);
    try {
      const result = await sendChannelMessage(
        chatTarget.nodeId,
        chatTarget.connectionToken,
        activeConversation.conversationId,
        {
          kind: activeConversation.kind,
          text,
          ...(replyToMessageId === undefined ? {} : { replyToMessageId }),
        },
      );
      if (result.ok) {
        const confirmedReplyTo = result.replyToMessageId ?? replyToMessageId;
        const confirmed: MeshChannelMessageItem = {
          messageId: result.messageId ?? optimisticId,
          direction: "outbound",
          isBot: true,
          senderName: botDisplayName,
          text: result.text ?? text,
          occurredAt: result.occurredAt ?? nowIso,
          state: result.state ?? "sent",
          ...(confirmedReplyTo === undefined ? {} : { replyToMessageId: confirmedReplyTo }),
        };
        setMessages(current => {
          const withoutOptimistic = current.filter(item => item.messageId !== optimisticId);
          return mergeChatMessages(withoutOptimistic, [confirmed], "append");
        });
        void loadMessages(activeConversation, { silent: true });
        void loadConversations(undefined, true);
        return true;
      }
      if (result.unsupported) setSendUnsupported(true);
      const errorText = result.unsupported
        ? copy(locale, "chat.composer.unsupported")
        : result.error || copy(locale, "chat.send.failed");
      setMessages(current =>
        current.map(item =>
          item.messageId === optimisticId
            ? { ...item, state: "failed", localError: errorText }
            : item
        )
      );
      return false;
    } finally {
      setSending(false);
    }
  }, [
    activeConversation,
    botDisplayName,
    chatTarget,
    locale,
    loadMessages,
    loadConversations,
  ]);

  const handleOpenSession = useCallback((deepLinkUrl: string | undefined, bindingToken: string | undefined) => {
    const hasFragment = Boolean(deepLinkUrl && deepLinkUrl.includes("#"));
    if (
      !hasFragment
      && node.isSelf
      && bindingToken
      && typeof localManager.openBindingConversation === "function"
    ) {
      void localManager.openBindingConversation(bindingToken, pageProps.signal).then(result => {
        if (result.status !== "opened" && deepLinkUrl && typeof window !== "undefined") {
          window.location.assign(deepLinkUrl);
        }
      }).catch(() => {
        if (deepLinkUrl && typeof window !== "undefined") window.location.assign(deepLinkUrl);
      });
      return;
    }
    if (deepLinkUrl && typeof window !== "undefined") {
      window.location.assign(deepLinkUrl);
    }
  }, [node.isSelf, localManager, pageProps.signal]);

  const handleOpenNewTab = useCallback((deepLinkUrl: string) => {
    if (typeof window !== "undefined") {
      window.open(deepLinkUrl, "_blank", "noopener,noreferrer");
    }
  }, []);

  const handleCopyLink = useCallback((deepLinkUrl: string) => {
    const absoluteUrl = buildAbsoluteDeepLink(deepLinkUrl);
    const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
    if (!clipboard || typeof clipboard.writeText !== "function") {
      pageProps.notifications.show({
        kind: "channel.link.copy-failed",
        type: "error",
        message: copy(locale, "chat.menu.link-copy-failed"),
      });
      return;
    }
    void clipboard.writeText(absoluteUrl).then(() => {
      pageProps.notifications.show({
        kind: "channel.link.copied",
        type: "success",
        message: copy(locale, "chat.menu.link-copied"),
      });
    }).catch(() => {
      pageProps.notifications.show({
        kind: "channel.link.copy-failed",
        type: "error",
        message: copy(locale, "chat.menu.link-copy-failed"),
      });
    });
  }, [locale, pageProps.notifications]);

  const filteredConversations = useMemo(
    () => filterChatConversations(conversations, query, locale),
    [conversations, query, locale],
  );

  const sendDisabledReason: CopyKey | undefined = !node.online && !node.isSelf
    ? "chat.composer.offline"
    : account.connectionState === "disabled" || account.connectionState === "stopped"
    ? "chat.composer.disabled"
    : usingLocalFallback || chatTarget.mode === "local-fallback" || sendUnsupported || conversationsUnsupported
    ? "chat.composer.unsupported"
    : undefined;
  const sendEnabled = sendDisabledReason === undefined && activeConversation !== undefined
    && chatTarget.mode === "http";
  const isConversationsLoading = conversationsLoading || awaitingMeshOverview;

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

  return (
    <main
      className="cxc-detail-main cxc-chat-workspace"
      aria-label={botDisplayName}
      data-channel-detail-pane={account.connectionToken}
      data-channel-detail-node={node.nodeId}
      data-channel-detail-remote={node.isSelf ? undefined : "true"}
      data-channel-pane-mode="chat"
      data-compact-chat={compactChat ? "true" : undefined}
      data-mobile-chat-view={compactChat ? (mobileShowStream ? "stream" : "list") : undefined}
    >
      <aside
        className="cxc-chat-conv-column"
        aria-label={copy(locale, "conversations")}
        data-channel-chat-conversations="true"
      >
        <header className="cxc-detail-header cxc-chat-conv-header">
          <div className="cxc-detail-header-leading">
            {leadingNav}
            <DetailAccountAvatar account={account} locale={locale} />
            <div className="cxc-detail-header-identity">
              <h2 className="cxc-detail-title">{botDisplayName}</h2>
              {groupedByDevice ? <DetailDeviceIndicator node={node} locale={locale} /> : null}
            </div>
          </div>
        </header>

        <div className="cxc-chat-conv-search">
          <SearchField
            value={query}
            onChange={setQuery}
            clearable
            clearLabel={copy(locale, "search.clear")}
            placeholder={copy(locale, "chat.conversations.search")}
            aria-label={copy(locale, "chat.conversations.search")}
          />
        </div>

        <div className="cxc-chat-conv-list" aria-busy={isConversationsLoading}>
          {!canQueryNode
            ? (
              <div className="cxc-chat-conv-empty">
                <EmptyState
                  title={copy(locale, "device.offline")}
                  description={copy(locale, "chat.conversations.offline")}
                />
              </div>
            )
            : conversationsUnsupported
            ? (
              <div className="cxc-chat-conv-empty" data-channel-chat-upgrade="true">
                <EmptyState
                  title={copy(locale, "chat.conversations.upgrade")}
                  action={
                    <Button variant="secondary" onClick={onOpenSettings}>
                      {copy(locale, "chat.open-settings")}
                    </Button>
                  }
                />
              </div>
            )
            : filteredConversations.length === 0
            ? (
              <div className="cxc-chat-conv-empty">
                <EmptyState
                  title={copy(
                    locale,
                    isConversationsLoading
                      ? "conversation.loading"
                      : conversationsFailed
                      ? "conversation.failed"
                      : conversations.length === 0
                      ? "chat.conversations.empty"
                      : "chat.conversations.no-match",
                  )}
                  description={!isConversationsLoading && !conversationsFailed && conversations.length === 0
                    ? copy(locale, "chat.conversations.empty.description")
                    : undefined}
                  action={conversationsFailed && !isConversationsLoading
                    ? <Button onClick={() => void loadConversations()}>{copy(locale, "configuration.retry")}</Button>
                    : undefined}
                />
              </div>
            )
            : (
              <>
                {filteredConversations.map(item => {
                  const selected = item.conversationId === activeConversation?.conversationId;
                  const relTime = formatRelativeChatTime(item.lastActivityAt, locale);
                  return (
                    <button
                      key={item.conversationId}
                      type="button"
                      className="cxc-chat-conv-row"
                      aria-pressed={selected}
                      data-selected={selected ? "true" : undefined}
                      data-channel-conversation-row={item.conversationId}
                      data-conversation-kind={item.kind}
                      onClick={() => {
                        setSelectedConversationId(item.conversationId);
                        if (compactChat) setMobileShowStream(true);
                      }}
                    >
                      <ConversationAvatar conversation={item} size={32} />
                      <div className="cxc-chat-conv-row-body">
                        <div className="cxc-chat-conv-row-top">
                          <span className="cxc-chat-conv-row-title">{item.title}</span>
                          {relTime
                            ? (
                              <time className="cxc-chat-conv-row-time" dateTime={item.lastActivityAt}>
                                {relTime}
                              </time>
                            )
                            : null}
                        </div>
                        <div className="cxc-chat-conv-row-bottom">
                          <span className="cxc-chat-conv-row-preview">
                            <span className="cxc-chat-conv-kind-pill" data-kind={item.kind}>
                              {copy(locale, `conversation.kind.${item.kind}`)}
                            </span>
                            {item.lastMessagePreview
                              ? <span className="cxc-chat-conv-preview-text">{item.lastMessagePreview}</span>
                              : null}
                          </span>
                          {item.bindingCount > 0
                            ? (
                              <span
                                className="cxc-chat-conv-binding-badge"
                                data-channel-conv-binding-count={item.bindingCount}
                              >
                                {formatCopy(locale, "chat.bindings.count", { count: item.bindingCount })}
                              </span>
                            )
                            : null}
                        </div>
                      </div>
                    </button>
                  );
                })}
                {conversationsCursor
                  ? (
                    <div className="cxc-chat-conv-more">
                      <Button
                        variant="ghost"
                        disabled={conversationsLoading}
                        onClick={() => void loadConversations(conversationsCursor)}
                      >
                        {copy(locale, conversationsLoading ? "logs.loading-more" : "logs.load-more")}
                      </Button>
                    </div>
                  )
                  : null}
              </>
            )}
        </div>
      </aside>

      <ChannelChatStream
        locale={locale}
        account={account}
        botDisplayName={botDisplayName}
        nodeId={node.nodeId}
        isRemoteNode={!node.isSelf}
        selfNodeId={selfNodeId}
        conversation={activeConversation}
        messages={messages}
        bindings={bindings}
        loading={messagesLoading}
        loadingEarlier={loadingEarlier}
        failed={messagesFailed}
        hasMoreEarlier={messagesCursor !== undefined}
        sendEnabled={sendEnabled}
        sendDisabledReason={sendDisabledReason}
        sending={sending}
        showConversationListToggle={compactChat}
        narrow={narrow}
        listCollapsed={listCollapsed}
        onToggleConversationList={() => setMobileShowStream(current => !current)}
        onReturnToList={onReturnToList}
        onExpandList={onExpandList}
        onOpenSettings={onOpenSettings}
        onRetryLoad={() => {
          if (activeConversation) void loadMessages(activeConversation);
        }}
        onLoadEarlier={() => {
          if (activeConversation && messagesCursor) {
            void loadMessages(activeConversation, { cursor: messagesCursor });
          }
        }}
        onSendMessage={(text, replyToMessageId) => performSend(text, replyToMessageId)}
        onRetrySend={message => {
          void performSend(message.text, message.replyToMessageId, message.messageId);
        }}
        onDismissFailed={messageId => {
          setMessages(current => current.filter(item => item.messageId !== messageId));
        }}
        onOpenSession={handleOpenSession}
        onOpenNewTab={handleOpenNewTab}
        onCopyLink={handleCopyLink}
      />
    </main>
  );
}
