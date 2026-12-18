import type { ChannelManagerV10 } from "@cordisx/protocol/channel-manager/v10";
import { useCallback, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { useAutoRevalidate } from "../auto-revalidate.js";
import {
  buildAbsoluteDeepLink,
  fetchChannelBindings,
  fetchChannelMessages,
  mapLocalActivityMessage,
  mapLocalBindingItem,
  mergeChatMessages,
  type MeshChannelBindingItem,
  type MeshChannelConversationItem,
  type MeshChannelMessageItem,
  resolveChannelChatTarget,
  sendChannelMessage,
} from "../channel-chat-api.js";
import {
  applyOptimisticReaction,
  type ChannelChatCapabilities,
  type ChannelMessageAttachmentInput,
  reconcileReactionId,
  toggleChannelMessageReaction,
} from "../channel-chat-features.js";
import { copy, type CopyKey } from "../locales.js";
import type { MeshChannelAccount, MeshChannelNode } from "../mesh-channels.js";
import type { ChannelPageProps } from "../page-types.js";
import { connectionDisplayName } from "../workspace-model.js";
import { ChannelChatSettingsPage } from "./channel-chat-settings-page.js";
import { type ChannelChatEmptyStateKind, ChannelChatStream } from "./channel-chat-stream.js";

const CHAT_MESSAGE_REVALIDATE_MS = 7_000;

export interface ChannelChatPaneProps {
  readonly pageProps: ChannelPageProps;
  readonly node: MeshChannelNode;
  readonly selfNodeId?: string | undefined;
  readonly account: MeshChannelAccount;
  readonly conversation?: MeshChannelConversationItem | undefined;
  readonly conversationsLoading?: boolean | undefined;
  readonly conversationsFailed?: boolean | undefined;
  readonly conversationsUnsupported?: boolean | undefined;
  readonly usingLocalFallback?: boolean | undefined;
  readonly hasAnyConversations?: boolean | undefined;
  readonly meshOverviewLoading?: boolean | undefined;
  readonly groupedByDevice: boolean;
  readonly narrow: boolean;
  readonly listCollapsed: boolean;
  readonly chatSettingsOpen?: boolean | undefined;
  readonly onChatSettingsOpenChange?: ((open: boolean) => void) | undefined;
  readonly onReturnToList: () => void;
  readonly onExpandList: () => void;
  readonly onOpenSettings: () => void;
  readonly onRetryConversations?: (() => void) | undefined;
  readonly onMessageSent?: (() => void) | undefined;
  /** Optional pre-populated state for deterministic SSR / unit tests. */
  readonly initialMessages?: readonly MeshChannelMessageItem[] | undefined;
  readonly initialCapabilities?: ChannelChatCapabilities | undefined;
  readonly initialBindings?: readonly MeshChannelBindingItem[] | undefined;
}

export function ChannelChatPane({
  pageProps,
  node,
  selfNodeId,
  account,
  conversation,
  conversationsLoading = false,
  conversationsFailed = false,
  conversationsUnsupported = false,
  usingLocalFallback = false,
  hasAnyConversations = false,
  meshOverviewLoading = false,
  groupedByDevice,
  narrow,
  listCollapsed,
  chatSettingsOpen: controlledChatSettingsOpen,
  onChatSettingsOpenChange,
  onReturnToList,
  onExpandList,
  onOpenSettings,
  onRetryConversations,
  onMessageSent,
  initialMessages,
  initialCapabilities,
  initialBindings,
}: ChannelChatPaneProps) {
  const { locale, manager } = pageProps;
  const localManager = manager as Partial<ChannelManagerV10>;
  const hasLocalFallback = node.isSelf && typeof localManager.conversationActivity === "function";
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

  const [messages, setMessages] = useState<readonly MeshChannelMessageItem[]>(() => initialMessages ?? []);
  const [capabilities, setCapabilities] = useState<ChannelChatCapabilities | undefined>(() => initialCapabilities);
  const [messagesCursor, setMessagesCursor] = useState<string | undefined>(undefined);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [messagesFailed, setMessagesFailed] = useState(false);
  const [bindings, setBindings] = useState<readonly MeshChannelBindingItem[]>(() => initialBindings ?? []);
  const [sending, setSending] = useState(false);
  const [sendUnsupported, setSendUnsupported] = useState(false);
  const [uncontrolledChatSettingsOpen, setUncontrolledChatSettingsOpen] = useState(false);
  const chatSettingsOpen = controlledChatSettingsOpen ?? uncontrolledChatSettingsOpen;
  const setChatSettingsOpen = useCallback((next: boolean) => {
    if (controlledChatSettingsOpen === undefined) setUncontrolledChatSettingsOpen(next);
    onChatSettingsOpenChange?.(next);
  }, [controlledChatSettingsOpen, onChatSettingsOpenChange]);

  const msgRequestRef = useRef<AbortController | undefined>(undefined);
  const bindRequestRef = useRef<AbortController | undefined>(undefined);
  const msgInFlightRef = useRef(false);
  const optimisticSeqRef = useRef(0);
  const optimisticAttachmentsRef = useRef(new Map<string, readonly ChannelMessageAttachmentInput[]>());
  const initialConversationIdRef = useRef(conversation?.conversationId);

  const canQueryNode = node.isSelf || node.online;
  const awaitingMeshOverview = chatTarget.mode === "awaiting-mesh";
  const canQueryMessages = chatTarget.mode === "http" || chatTarget.mode === "local-fallback";

  const loadMessages = useCallback(async (
    targetConversation: MeshChannelConversationItem,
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
          targetConversation.conversationId,
          {
            kind: targetConversation.kind,
            limit: 40,
            ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
            source: "auto",
            signal: controller.signal,
          },
        );
        if (controller.signal.aborted) return;
        if (!page.unsupported) {
          setMessages(current => mergeChatMessages(current, page.items, isEarlier ? "prepend" : "replace"));
          if (page.capabilities !== undefined) setCapabilities(page.capabilities);
          setMessagesCursor(page.nextCursor);
          setMessagesFailed(false);
          return;
        }
      }
      if (
        hasLocalFallback
        && targetConversation.localConversationToken
        && typeof localManager.conversationActivity === "function"
      ) {
        const page = await localManager.conversationActivity({
          conversationToken: targetConversation.localConversationToken,
          limit: 40,
          ...(options.cursor === undefined ? {} : { afterCursor: options.cursor }),
        }, controller.signal);
        if (controller.signal.aborted) return;
        const mapped = page.entries.map(mapLocalActivityMessage);
        setMessages(current => mergeChatMessages(current, mapped, isEarlier ? "prepend" : "replace"));
        setCapabilities(undefined);
        setMessagesCursor(page.nextCursor);
        setMessagesFailed(false);
        return;
      }
      setMessages([]);
      setCapabilities(undefined);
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

  const loadBindings = useCallback(async (targetConversation: MeshChannelConversationItem) => {
    if (chatTarget.mode === "offline" || chatTarget.mode === "awaiting-mesh") return;
    bindRequestRef.current?.abort();
    const controller = new AbortController();
    bindRequestRef.current = controller;
    try {
      if (!usingLocalFallback && chatTarget.mode === "http") {
        const page = await fetchChannelBindings(
          chatTarget.nodeId,
          chatTarget.connectionToken,
          targetConversation.conversationId,
          { kind: targetConversation.kind, signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        if (!page.unsupported) {
          setBindings(page.items);
          return;
        }
      }
      if (
        hasLocalFallback
        && targetConversation.localConversationToken
        && typeof localManager.conversationBindings === "function"
      ) {
        const page = await localManager.conversationBindings({
          conversationToken: targetConversation.localConversationToken,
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
    setSendUnsupported(false);
    if (controlledChatSettingsOpen === undefined) setUncontrolledChatSettingsOpen(false);
  }, [connectionKey, controlledChatSettingsOpen]);

  useEffect(() => {
    if (!conversation) {
      if (controlledChatSettingsOpen === undefined) setUncontrolledChatSettingsOpen(false);
      msgRequestRef.current?.abort();
      bindRequestRef.current?.abort();
      msgInFlightRef.current = false;
      setMessages([]);
      setCapabilities(undefined);
      setMessagesCursor(undefined);
      setMessagesFailed(false);
      setBindings([]);
      return;
    }
    if (initialMessages !== undefined && conversation.conversationId === initialConversationIdRef.current) {
      return;
    }
    setMessages([]);
    setCapabilities(undefined);
    setMessagesCursor(undefined);
    setMessagesFailed(false);
    setBindings([]);
    if (canQueryMessages) {
      void loadMessages(conversation);
      void loadBindings(conversation);
    }
    return () => {
      msgRequestRef.current?.abort();
      bindRequestRef.current?.abort();
    };
  }, [
    conversation?.conversationId,
    connectionKey,
    canQueryMessages,
    loadMessages,
    loadBindings,
    initialMessages,
    controlledChatSettingsOpen,
  ]);

  useAutoRevalidate(
    Boolean(
      conversation && !chatSettingsOpen && canQueryMessages && !conversationsUnsupported
        && initialMessages === undefined,
    ),
    () => {
      if (conversation) void loadMessages(conversation, { silent: true });
    },
    { intervalMs: CHAT_MESSAGE_REVALIDATE_MS, revalidateOnMount: false },
  );

  const performSend = useCallback(async (
    text: string,
    replyToMessageId?: string,
    attachments?: readonly ChannelMessageAttachmentInput[],
    replaceOptimisticId?: string,
  ): Promise<boolean> => {
    if (!conversation || chatTarget.mode !== "http") return false;
    const optimisticId = replaceOptimisticId ?? `optimistic-${++optimisticSeqRef.current}-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const attachmentSummary = attachments && attachments.length > 0
      ? attachments
        .map(att => `${copy(locale, att.kind === "image" ? "tool.content.image" : "tool.content.file")} ${att.name}`)
        .join(" ")
      : "";
    const optimisticText = text || attachmentSummary;

    if (attachments && attachments.length > 0) {
      optimisticAttachmentsRef.current.set(optimisticId, attachments);
    }

    const optimisticMessage: MeshChannelMessageItem = {
      messageId: optimisticId,
      direction: "outbound",
      isBot: true,
      senderName: botDisplayName,
      text: optimisticText,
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
        conversation.conversationId,
        {
          kind: conversation.kind,
          ...(text ? { text } : {}),
          ...(replyToMessageId === undefined ? {} : { replyToMessageId }),
          ...(attachments && attachments.length > 0 ? { attachments } : {}),
        },
      );
      if (result.ok) {
        optimisticAttachmentsRef.current.delete(optimisticId);
        const confirmedReplyTo = result.replyToMessageId ?? replyToMessageId;
        const confirmed: MeshChannelMessageItem = {
          messageId: result.messageId ?? result.sentAttachments?.[0]?.messageId ?? optimisticId,
          direction: "outbound",
          isBot: true,
          senderName: botDisplayName,
          text: result.text ?? optimisticText,
          occurredAt: result.occurredAt ?? nowIso,
          state: result.state ?? "sent",
          ...(confirmedReplyTo === undefined ? {} : { replyToMessageId: confirmedReplyTo }),
        };
        setMessages(current => {
          const withoutOptimistic = current.filter(item => item.messageId !== optimisticId);
          return mergeChatMessages(withoutOptimistic, [confirmed], "append");
        });
        void loadMessages(conversation, { silent: true });
        onMessageSent?.();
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
    conversation,
    botDisplayName,
    chatTarget,
    locale,
    loadMessages,
    onMessageSent,
  ]);

  const handleToggleReaction = useCallback((
    targetMessage: MeshChannelMessageItem,
    emojiType: string,
    existingSelfReactionId?: string,
  ) => {
    if (!conversation || chatTarget.mode !== "http" || targetMessage.optimistic) return;
    const isRemove = Boolean(existingSelfReactionId);
    const previousReactions = targetMessage.reactions;
    const action: "add" | "remove" = isRemove ? "remove" : "add";

    setMessages(current =>
      current.map(item => {
        if (item.messageId !== targetMessage.messageId) return item;
        const nextReactions = applyOptimisticReaction(item.reactions, action, emojiType, existingSelfReactionId);
        return { ...item, reactions: nextReactions };
      })
    );

    void toggleChannelMessageReaction(
      chatTarget.nodeId,
      chatTarget.connectionToken,
      conversation.conversationId,
      targetMessage.messageId,
      isRemove
        ? { action: "remove", reactionId: existingSelfReactionId!, kind: conversation.kind }
        : { action: "add", emojiType, kind: conversation.kind },
    ).then(result => {
      if (result.ok) {
        if (action === "add" && result.reactionId) {
          setMessages(current =>
            current.map(item =>
              item.messageId === targetMessage.messageId
                ? { ...item, reactions: reconcileReactionId(item.reactions, emojiType, result.reactionId) }
                : item
            )
          );
        }
        return;
      }
      setMessages(current =>
        current.map(item =>
          item.messageId === targetMessage.messageId
            ? {
              ...item,
              ...(previousReactions === undefined ? { reactions: [] } : { reactions: previousReactions }),
            }
            : item
        )
      );
      pageProps.notifications.show({
        kind: "channel.reaction.failed",
        type: "error",
        message: result.unsupported
          ? copy(locale, "chat.reaction.unsupported")
          : result.error || copy(locale, "chat.reaction.failed"),
      });
    });
  }, [conversation, chatTarget, locale, pageProps.notifications]);

  const handleAttachmentError = useCallback((message: string) => {
    pageProps.notifications.show({
      kind: "channel.attachment.rejected",
      type: "error",
      message,
    });
  }, [pageProps.notifications]);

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

  const handleCopyMessage = useCallback(async (text: string): Promise<boolean> => {
    const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
    if (!clipboard || typeof clipboard.writeText !== "function") return false;
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleSettingsNotify = useCallback((type: "success" | "error", message: string) => {
    pageProps.notifications.show({
      kind: type === "success" ? "channel.chat-settings.saved" : "channel.chat-settings.failed",
      type,
      message,
    });
  }, [pageProps.notifications]);

  const sendDisabledReason: CopyKey | undefined = !node.online && !node.isSelf
    ? "chat.composer.offline"
    : account.connectionState === "disabled" || account.connectionState === "stopped"
    ? "chat.composer.disabled"
    : usingLocalFallback || chatTarget.mode === "local-fallback" || sendUnsupported || conversationsUnsupported
    ? "chat.composer.unsupported"
    : undefined;
  const sendEnabled = sendDisabledReason === undefined && conversation !== undefined
    && chatTarget.mode === "http";

  const emptyStateKind: ChannelChatEmptyStateKind = !canQueryNode
    ? "offline"
    : conversationsUnsupported
    ? "unsupported"
    : conversationsLoading || awaitingMeshOverview
    ? "loading"
    : conversationsFailed
    ? "failed"
    : hasAnyConversations
    ? "select"
    : "empty";

  const showingChatSettings = Boolean(conversation && chatSettingsOpen);

  return (
    <main
      className="cxc-detail-main cxc-chat-workspace"
      aria-label={conversation?.title ?? botDisplayName}
      data-channel-detail-pane={account.connectionToken}
      data-channel-detail-node={node.nodeId}
      data-channel-detail-remote={node.isSelf ? undefined : "true"}
      data-channel-pane-mode={showingChatSettings ? "chat-settings" : "chat"}
    >
      {showingChatSettings && conversation
        ? (
          <ChannelChatSettingsPage
            locale={locale}
            node={node}
            selfNodeId={selfNodeId}
            connectionToken={chatTarget.mode === "http"
              ? chatTarget.connectionToken
              : (account.meshConnectionToken ?? account.connectionToken)}
            conversation={conversation}
            canQueryHttp={chatTarget.mode === "http"}
            narrow={narrow}
            listCollapsed={listCollapsed}
            onReturnToList={onReturnToList}
            onExpandList={onExpandList}
            onBack={() => setChatSettingsOpen(false)}
            onOpenBotSettings={() => {
              setChatSettingsOpen(false);
              onOpenSettings();
            }}
            onOpenSession={handleOpenSession}
            onSaved={() => {
              void loadBindings(conversation);
            }}
            onNotify={handleSettingsNotify}
          />
        )
        : (
          <ChannelChatStream
            locale={locale}
            node={node}
            groupedByDevice={groupedByDevice}
            account={account}
            botDisplayName={botDisplayName}
            selfNodeId={selfNodeId}
            conversation={conversation}
            emptyStateKind={emptyStateKind}
            messages={messages}
            capabilities={capabilities}
            bindings={bindings}
            loading={messagesLoading}
            loadingEarlier={loadingEarlier}
            failed={messagesFailed}
            hasMoreEarlier={messagesCursor !== undefined}
            sendEnabled={sendEnabled}
            sendDisabledReason={sendDisabledReason}
            sending={sending}
            narrow={narrow}
            listCollapsed={listCollapsed}
            chatSettingsOpen={chatSettingsOpen}
            onReturnToList={onReturnToList}
            onExpandList={onExpandList}
            onOpenSettings={onOpenSettings}
            onOpenChatSettings={conversation ? () => setChatSettingsOpen(true) : undefined}
            onRetryConversations={onRetryConversations}
            onRetryLoad={() => {
              if (conversation) void loadMessages(conversation);
            }}
            onLoadEarlier={() => {
              if (conversation && messagesCursor) {
                void loadMessages(conversation, { cursor: messagesCursor });
              }
            }}
            onSendMessage={(text, replyToMessageId, attachments) => performSend(text, replyToMessageId, attachments)}
            onToggleReaction={handleToggleReaction}
            onAttachmentError={handleAttachmentError}
            onRetrySend={message => {
              const savedAtts = optimisticAttachmentsRef.current.get(message.messageId);
              void performSend(message.text, message.replyToMessageId, savedAtts, message.messageId);
            }}
            onDismissFailed={messageId => {
              optimisticAttachmentsRef.current.delete(messageId);
              setMessages(current => current.filter(item => item.messageId !== messageId));
            }}
            onOpenSession={handleOpenSession}
            onOpenNewTab={handleOpenNewTab}
            onCopyLink={handleCopyLink}
            onCopyMessage={handleCopyMessage}
          />
        )}
    </main>
  );
}
