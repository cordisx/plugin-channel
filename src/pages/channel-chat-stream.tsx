import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import { Fragment, type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Button, EmptyState, Icon, type MarkdownEditorHandle } from "cordisx/ui";
import {
  buildConversationDeepLink,
  formatCopy,
  type MeshChannelBindingItem,
  type MeshChannelConversationItem,
  type MeshChannelMessageItem,
  senderAvatarInitials,
  senderAvatarToneIndex,
} from "../channel-chat-api.js";
import {
  type ChannelChatCapabilities,
  type ChannelMessageAttachmentInput,
  type ChannelPendingAttachment,
  encodeAttachmentFile,
  groupConsecutiveMessages,
} from "../channel-chat-features.js";
import { resolveIconButton, resolvePopover } from "../host-workspace.js";
import { copy, type CopyKey } from "../locales.js";
import { formatDeviceGroupLabel, type MeshChannelNode } from "../mesh-channels.js";
import { ChannelChatComposer } from "./channel-chat-composer.js";
import { ChannelChatContextMenu, type ChannelChatContextMenuState } from "./channel-chat-context-menu.js";
import { ChannelChatMessageGroup, type ChannelMessageSourceLink } from "./channel-chat-message.js";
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
  readonly capabilities?: ChannelChatCapabilities | undefined;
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
  readonly onSendMessage: (
    text: string,
    replyToMessageId?: string,
    attachments?: readonly ChannelMessageAttachmentInput[],
  ) => Promise<boolean>;
  readonly onToggleReaction?:
    | ((message: MeshChannelMessageItem, emojiType: string, existingSelfReactionId?: string) => void)
    | undefined;
  readonly onAttachmentError?: ((message: string) => void) | undefined;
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

function isModifiedLinkClick(event: MouseEvent<HTMLElement>): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

function hasActiveTextSelection(): boolean {
  if (typeof window === "undefined" || typeof window.getSelection !== "function") return false;
  const selectedText = window.getSelection()?.toString().trim() ?? "";
  return selectedText.length > 0;
}

function isInsideSourceLink(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const closest = Reflect.get(target, "closest");
  if (typeof closest !== "function") return false;
  return Boolean((closest as (selector: string) => Element | null).call(target, "[data-channel-source-link]"));
}

function revokeAttachmentPreviews(items: readonly ChannelPendingAttachment[]): void {
  if (typeof URL === "undefined" || typeof URL.revokeObjectURL !== "function") return;
  for (const item of items) {
    if (item.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(item.previewUrl);
  }
}

export function ConversationAvatar({
  conversation,
  fallbackAvatarUrl,
  size = 28,
}: {
  readonly conversation:
    & Pick<MeshChannelConversationItem, "kind" | "avatar" | "avatarUrl" | "title">
    & Partial<Pick<MeshChannelConversationItem, "conversationId">>;
  readonly fallbackAvatarUrl?: string | undefined;
  readonly size?: 28 | 32;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = conversation.avatar
    ? rasterDataUrl(conversation.avatar.mediaType, conversation.avatar.data)
    : (conversation.avatarUrl ?? fallbackAvatarUrl);
  useEffect(() => {
    setImgFailed(false);
  }, [src]);
  const showImage = Boolean(src && !imgFailed);
  const monogram = conversation.kind === "direct"
    ? senderAvatarInitials(conversation.title, false)
    : undefined;
  const showMonogram = !showImage && Boolean(monogram);
  const tone = showMonogram
    ? senderAvatarToneIndex(conversation.conversationId || conversation.title)
    : undefined;
  return (
    <span
      className={showMonogram ? "cxc-chat-conv-avatar cxc-chat-avatar-monogram" : "cxc-chat-conv-avatar"}
      data-kind={conversation.kind}
      data-size={size}
      data-avatar-monogram={showMonogram ? "true" : undefined}
      data-avatar-tone={showMonogram ? tone : undefined}
      aria-hidden="true"
    >
      {showImage
        ? (
          <img
            className="cxc-chat-conv-avatar-img"
            src={src}
            alt=""
            draggable={false}
            onError={() => setImgFailed(true)}
          />
        )
        : showMonogram
        ? <span className="cxc-chat-avatar-initials">{monogram}</span>
        : <Icon name="host:chat" className="cxc-chat-conv-avatar-icon" />}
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
  capabilities,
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
  onToggleReaction,
  onAttachmentError,
  onRetrySend,
  onDismissFailed,
  onOpenSession,
  onOpenNewTab,
  onCopyLink,
  onCopyMessage,
}: ChannelChatStreamProps) {
  const HostIconButton = useMemo(() => resolveIconButton(), []);
  const HostPopover = useMemo(() => resolvePopover(), []);
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<readonly ChannelPendingAttachment[]>([]);
  const [replyTo, setReplyTo] = useState<MeshChannelMessageItem | undefined>(undefined);
  const [contextMenu, setContextMenu] = useState<ChannelChatContextMenuState | undefined>(undefined);
  const [bindingMenuOpen, setBindingMenuOpen] = useState(false);

  const streamRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<MarkdownEditorHandle>(null);
  const fallbackTextareaRef = useRef<HTMLTextAreaElement>(null);
  const bindingMenuWrapRef = useRef<HTMLSpanElement>(null);
  const lastConversationRef = useRef<string | undefined>(undefined);
  const lastMessageIdRef = useRef<string | undefined>(undefined);
  const attachmentsRef = useRef<readonly ChannelPendingAttachment[]>(attachments);
  attachmentsRef.current = attachments;

  const nodeId = node.nodeId;
  const isRemoteNode = !node.isSelf;

  useEffect(() => () => {
    revokeAttachmentPreviews(attachmentsRef.current);
  }, []);

  useEffect(() => {
    setReplyTo(undefined);
    setContextMenu(undefined);
    setBindingMenuOpen(false);
    setAttachments(current => {
      revokeAttachmentPreviews(current);
      return [];
    });
  }, [conversation?.conversationId]);

  useEffect(() => {
    if (!bindingMenuOpen || HostPopover !== undefined || typeof document === "undefined") return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      const NodeCtor = typeof Node === "function" ? Node : undefined;
      if (NodeCtor !== undefined && target instanceof NodeCtor && bindingMenuWrapRef.current?.contains(target)) {
        return;
      }
      setBindingMenuOpen(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setBindingMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [bindingMenuOpen, HostPopover]);

  useEffect(() => {
    const el = streamRef.current;
    const latestId = messages.at(-1)?.messageId;
    if (!el || !conversation) return;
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

  const messageGroups = useMemo(
    () => groupConsecutiveMessages(messages),
    [messages],
  );

  const resolveMessageLink = useCallback(
    (message: MeshChannelMessageItem): ChannelMessageSourceLink | undefined => {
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
    },
    [nodeId, selfNodeId, isRemoteNode, locale],
  );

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

  const handleRemoveAttachment = (attachmentId: string) => {
    setAttachments(current => {
      const removed = current.filter(item => item.id === attachmentId);
      revokeAttachmentPreviews(removed);
      return current.filter(item => item.id !== attachmentId);
    });
  };

  const handleSubmit = async () => {
    const trimmed = draft.trim();
    const pendingFiles = attachments;
    if ((!trimmed && pendingFiles.length === 0) || !sendEnabled || sending || !conversation) return;
    const replyId = replyTo?.messageId;

    let encodedAttachments: ChannelMessageAttachmentInput[] | undefined;
    if (pendingFiles.length > 0) {
      try {
        encodedAttachments = await Promise.all(pendingFiles.map(encodeAttachmentFile));
      } catch {
        onAttachmentError?.(copy(locale, "chat.send.failed"));
        return;
      }
    }

    setDraft("");
    setReplyTo(undefined);
    setAttachments(current => {
      revokeAttachmentPreviews(current);
      return [];
    });
    if (fallbackTextareaRef.current) fallbackTextareaRef.current.style.height = "";
    const ok = await onSendMessage(trimmed, replyId, encodedAttachments);
    if (!ok) {
      focusComposer();
    }
  };

  const handleMessageContextMenu = (
    event: MouseEvent<HTMLElement>,
    message: MeshChannelMessageItem,
    sourceLink: ChannelMessageSourceLink | undefined,
    canReply: boolean,
  ) => {
    if (hasActiveTextSelection() && !isInsideSourceLink(event.target)) {
      return;
    }
    const hasCopy = message.text.trim() !== "";
    if (!sourceLink && !canReply && !hasCopy) return;
    event.preventDefault();
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      messageId: message.messageId,
      ...(hasCopy ? { messageText: message.text } : {}),
      ...(sourceLink?.url === undefined ? {} : { deepLinkUrl: sourceLink.url }),
      ...(sourceLink?.bindingToken === undefined ? {} : { bindingToken: sourceLink.bindingToken }),
      canReply,
    });
  };

  const handleSourceLinkContextMenu = (
    event: MouseEvent<HTMLAnchorElement>,
    message: MeshChannelMessageItem,
    sourceLink: ChannelMessageSourceLink | undefined,
    canReply: boolean,
  ) => {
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
      ...(sourceLink.bindingToken === undefined ? {} : { bindingToken: sourceLink.bindingToken }),
      canReply,
    });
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

  const dmHeaderAvatarFallback = useMemo(() => {
    if (!conversation || conversation.kind !== "direct") return undefined;
    if (conversation.avatar || conversation.avatarUrl) return undefined;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i]!;
      const outbound = msg.direction === "outbound" || msg.isBot || msg.senderRole === "bot";
      if (!outbound && msg.senderRole !== "system" && msg.senderAvatar) {
        return msg.senderAvatar;
      }
    }
    return undefined;
  }, [conversation, messages]);

  const showBreadcrumb = Boolean(conversation && (listCollapsed || narrow));
  const breadcrumbBackLabel = copy(locale, narrow ? "sidebar.back" : "sidebar.expand");
  const handleBreadcrumbNavigate = narrow ? onReturnToList : onExpandList;
  const breadcrumbPrefixes = useMemo(() => {
    if (!conversation || !showBreadcrumb) return [];
    const segments: Array<{ readonly kind: "device" | "bot"; readonly label: string }> = [];
    if (groupedByDevice) {
      const nodeLabel = node.isSelf ? formatDeviceGroupLabel(node, locale) : node.displayName;
      if (nodeLabel.trim() !== "") segments.push({ kind: "device", label: nodeLabel });
    }
    if (botDisplayName.trim() !== "") segments.push({ kind: "bot", label: botDisplayName });
    return segments;
  }, [conversation, showBreadcrumb, groupedByDevice, node, locale, botDisplayName]);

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
  const effectiveBindingMenuOpen = bindingMenuOpen && activeBindings.length > 1;
  const openBinding = (
    event: MouseEvent<HTMLButtonElement>,
    binding: MeshChannelBindingItem,
    deepLink: string | undefined,
  ) => {
    if (deepLink && isModifiedLinkClick(event)) {
      if (typeof window !== "undefined") {
        window.open(deepLink, "_blank", "noopener,noreferrer");
      }
      return;
    }
    onOpenSession(deepLink, binding.bindingToken);
  };
  const openBindingContextMenu = (
    event: MouseEvent<HTMLElement>,
    binding: MeshChannelBindingItem,
    deepLink: string | undefined,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      ...(deepLink === undefined ? {} : { deepLinkUrl: deepLink }),
      bindingToken: binding.bindingToken,
      canReply: false,
    });
  };
  const bindingActionButton = (() => {
    if (!conversation || activeBindings.length === 0) return null;
    if (activeBindings.length === 1) {
      const binding = activeBindings[0]!;
      const title = binding.title || copy(locale, "binding.session");
      const deepLink = resolveBindingLink(binding);
      const aria = formatCopy(locale, "chat.bindings.open", { title });
      const button = HostIconButton
        ? (
          <HostIconButton
            icon={<Icon name="host:chat" className="cxc-toolbar-icon" />}
            label={aria}
            data-channel-binding-action="true"
            onClick={event => openBinding(event, binding, deepLink)}
          />
        )
        : (
          <button
            type="button"
            className="cxc-detail-icon-btn"
            aria-label={aria}
            title={aria}
            data-channel-binding-action="true"
            onClick={event => openBinding(event, binding, deepLink)}
          >
            <Icon name="host:chat" className="cxc-toolbar-icon" />
          </button>
        );
      return (
        <span
          className="cxc-chat-binding-action-wrap"
          onContextMenu={event => openBindingContextMenu(event, binding, deepLink)}
        >
          {button}
        </span>
      );
    }

    const multiLabel = formatCopy(locale, "chat.bindings.count", { count: activeBindings.length });
    const triggerButton = HostIconButton
      ? (
        <HostIconButton
          icon={<Icon name="host:chat" className="cxc-toolbar-icon" />}
          label={multiLabel}
          active={effectiveBindingMenuOpen}
          aria-expanded={effectiveBindingMenuOpen}
          aria-haspopup="menu"
          data-channel-binding-action="true"
          onClick={event => {
            event.stopPropagation();
            setBindingMenuOpen(current => !current);
          }}
        />
      )
      : (
        <button
          type="button"
          className="cxc-detail-icon-btn"
          aria-label={multiLabel}
          title={multiLabel}
          aria-expanded={effectiveBindingMenuOpen}
          aria-haspopup="menu"
          data-active={effectiveBindingMenuOpen ? "true" : undefined}
          data-channel-binding-action="true"
          onClick={event => {
            event.stopPropagation();
            setBindingMenuOpen(current => !current);
          }}
        >
          <Icon name="host:chat" className="cxc-toolbar-icon" />
        </button>
      );

    const menuList = (
      <div className="cxc-chat-binding-menu-list" data-channel-binding-menu="true">
        {activeBindings.map(binding => {
          const title = binding.title || copy(locale, "binding.session");
          const deepLink = resolveBindingLink(binding);
          const aria = formatCopy(locale, "chat.bindings.open", { title });
          return (
            <button
              key={binding.bindingToken}
              type="button"
              role="menuitem"
              className="cxc-chat-binding-menu-item"
              data-channel-binding-menu-item={binding.bindingToken}
              title={aria}
              aria-label={aria}
              onClick={event => {
                setBindingMenuOpen(false);
                openBinding(event, binding, deepLink);
              }}
              onContextMenu={event => {
                setBindingMenuOpen(false);
                openBindingContextMenu(event, binding, deepLink);
              }}
            >
              <Icon name="host:chat" className="cxc-chat-binding-menu-icon" />
              <span className="cxc-chat-binding-menu-label">{title}</span>
            </button>
          );
        })}
      </div>
    );

    if (HostPopover !== undefined) {
      return (
        <span className="cxc-chat-binding-action-wrap">
          <HostPopover
            open={effectiveBindingMenuOpen}
            onOpenChange={setBindingMenuOpen}
            trigger={triggerButton}
            content={menuList}
            placement="bottom"
            align="end"
            role="menu"
            aria-label={multiLabel}
            className="cxc-chat-binding-menu"
          />
        </span>
      );
    }

    return (
      <span ref={bindingMenuWrapRef} className="cxc-chat-binding-action-wrap">
        {triggerButton}
        {effectiveBindingMenuOpen
          ? (
            <div
              className="cxc-chat-binding-menu cxc-chat-binding-menu-fallback"
              role="menu"
              aria-label={multiLabel}
              onPointerDown={event => event.stopPropagation()}
              onClick={event => event.stopPropagation()}
            >
              {menuList}
            </div>
          )
          : null}
      </span>
    );
  })();

  const canReplyGlobal = sendEnabled && capabilities?.reply !== false;
  const canReactGlobal = sendEnabled && capabilities?.reactions === true && onToggleReaction !== undefined;
  const mediaUploadSupported = capabilities?.mediaUpload === true;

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
                <ConversationAvatar
                  conversation={conversation}
                  fallbackAvatarUrl={dmHeaderAvatarFallback}
                  size={28}
                />
                {showBreadcrumb
                  ? (
                    <nav
                      className="cxc-chat-header-breadcrumb"
                      data-channel-breadcrumb="true"
                      aria-label={copy(locale, "chat.breadcrumb")}
                    >
                      {breadcrumbPrefixes.map(segment => (
                        <Fragment key={segment.kind}>
                          <button
                            type="button"
                            className="cxc-chat-breadcrumb-btn"
                            data-channel-breadcrumb-segment={segment.kind}
                            title={`${segment.label} · ${breadcrumbBackLabel}`}
                            onClick={handleBreadcrumbNavigate}
                          >
                            {segment.label}
                          </button>
                          <span className="cxc-chat-breadcrumb-sep" aria-hidden="true">/</span>
                        </Fragment>
                      ))}
                      <h2 className="cxc-detail-title">{conversation.title}</h2>
                    </nav>
                  )
                  : (
                    <div className="cxc-chat-header-title-wrap">
                      <h2 className="cxc-detail-title">{conversation.title}</h2>
                    </div>
                  )}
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
        <div className="cxc-detail-header-actions">
          {bindingActionButton}
          {settingsButton}
        </div>
      </header>

      {!conversation
        ? renderEmptyStage()
        : (
          <>
            <div className="cxc-chat-body">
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
                      {messageGroups.map(group => (
                        <ChannelChatMessageGroup
                          key={group.key}
                          group={group}
                          locale={locale}
                          account={account}
                          botDisplayName={botDisplayName}
                          messageMap={messageMap}
                          resolveSourceLink={resolveMessageLink}
                          canReplyForMessage={msg => canReplyGlobal && !msg.optimistic}
                          canReactForMessage={msg => canReactGlobal && !msg.optimistic && Boolean(msg.messageId)}
                          onReply={handleReplySelect}
                          onCopyText={handleCopyText}
                          onToggleReaction={onToggleReaction}
                          onRetrySend={onRetrySend}
                          onDismissFailed={onDismissFailed}
                          onOpenSession={onOpenSession}
                          onOpenNewTab={onOpenNewTab}
                          onCopyLink={onCopyLink}
                          onMessageContextMenu={handleMessageContextMenu}
                          onSourceLinkContextMenu={handleSourceLinkContextMenu}
                        />
                      ))}
                    </div>
                  )}
              </div>
            </div>

            <ChannelChatComposer
              locale={locale}
              botDisplayName={botDisplayName}
              value={draft}
              onValueChange={setDraft}
              onSubmit={handleSubmit}
              sendEnabled={sendEnabled}
              sendDisabledReason={sendDisabledReason}
              sending={sending}
              mediaUploadSupported={mediaUploadSupported}
              attachments={attachments}
              onAddAttachments={next => setAttachments(current => [...current, ...next])}
              onRemoveAttachment={handleRemoveAttachment}
              onAttachmentError={onAttachmentError}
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
