import type { BrandIconV1 } from "@cordisx/protocol/brand-icon/v1";
import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import { type KeyboardEvent, type ReactNode, useState } from "cordisx/react";
import { Icon } from "cordisx/ui";
import { formatRelativeChatTime, type MeshChannelConversationItem } from "../channel-chat-api.js";
import type { HostBrandIconComponent, HostIconButtonComponent, HostNavTreePrimitives } from "../host-workspace.js";
import { copy } from "../locales.js";
import type { MeshChannelNode } from "../mesh-channels.js";
import { channelPlatformIcon } from "../platform-icons.js";
import { connectionStatusTone } from "../workspace-model.js";
import { PinIcon } from "./channel-device-visibility.js";

function rasterDataUrl(mediaType: string, data: string): string {
  return `data:${mediaType};base64,${data}`;
}

export function ConnectionBotVisual({
  account,
  HostBrandIcon,
}: {
  readonly account: ChannelManagerAccountV4;
  readonly HostBrandIcon: HostBrandIconComponent | undefined;
}) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const avatar = account.accountAvatar;
  const showAvatar = avatar !== undefined && !avatarFailed;
  const platformIcon: BrandIconV1 = channelPlatformIcon(account.adapterKind);
  const tone = connectionStatusTone(account);

  const glyph = showAvatar
    ? (
      <img
        className="cxc-tree-avatar"
        src={rasterDataUrl(avatar.mediaType, avatar.data)}
        alt=""
        draggable={false}
        onError={() => setAvatarFailed(true)}
      />
    )
    : HostBrandIcon
    ? <HostBrandIcon kind="provider" id={account.adapterKind} icon={platformIcon} size={16} />
    : typeof platformIcon === "string"
    ? <Icon name={platformIcon} className="cxc-tree-glyph" />
    : (
      <img
        className="cxc-tree-platform-img"
        src={rasterDataUrl(platformIcon.image.mediaType, platformIcon.image.data)}
        alt=""
        draggable={false}
      />
    );

  return (
    <span className="cxc-tree-visual">
      {glyph}
      <span className="cxc-tree-status-dot" data-tone={tone} aria-hidden="true" />
    </span>
  );
}

export function ConversationTreeVisual({
  conversation,
}: {
  readonly conversation: Pick<MeshChannelConversationItem, "kind" | "avatar" | "avatarUrl">;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = conversation.avatar
    ? rasterDataUrl(conversation.avatar.mediaType, conversation.avatar.data)
    : conversation.avatarUrl;
  const iconName = conversation.kind === "direct" ? "account" : "host:chat";

  return (
    <span className="cxc-tree-visual cxc-tree-conv-visual" data-conversation-kind={conversation.kind}>
      {src && !imgFailed
        ? (
          <img
            className="cxc-tree-avatar"
            src={src}
            alt=""
            draggable={false}
            onError={() => setImgFailed(true)}
          />
        )
        : <Icon name={iconName} className="cxc-tree-glyph cxc-tree-conv-icon" />}
    </span>
  );
}

export function DeviceFolderVisual({
  node,
  locale,
}: {
  readonly node: MeshChannelNode;
  readonly locale: string;
}) {
  return (
    <span className="cxc-tree-visual" data-device-visual="true">
      <Icon name={node.isSelf ? "host:monitor" : "host:cluster"} className="cxc-tree-glyph" />
      <span
        className="cxc-tree-status-dot"
        data-online={node.online ? "true" : "false"}
        title={copy(locale, node.online ? "device.online" : "device.offline")}
        aria-hidden="true"
      />
    </span>
  );
}

export function TreeRowActionButton({
  icon,
  label,
  className,
  active,
  disabled,
  ariaHaspopup,
  ariaExpanded,
  dataDeviceAdd,
  dataDeviceMore,
  dataBotSettings,
  dataBotMore,
  dataConversationMore,
  dataNodeId,
  title,
  onClick,
}: {
  readonly icon: ReactNode;
  readonly label: string;
  readonly className?: string;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly ariaHaspopup?: "menu";
  readonly ariaExpanded?: boolean;
  readonly dataDeviceAdd?: string;
  readonly dataDeviceMore?: string;
  readonly dataBotSettings?: string;
  readonly dataBotMore?: string;
  readonly dataConversationMore?: string;
  readonly dataNodeId?: string;
  readonly title?: string;
  readonly onClick: (event: {
    stopPropagation: () => void;
    currentTarget: HTMLButtonElement;
  }) => void;
}) {
  return (
    <button
      type="button"
      className={className ? `cxc-group-action-btn ${className}` : "cxc-group-action-btn"}
      aria-label={label}
      title={title ?? label}
      disabled={disabled}
      aria-haspopup={ariaHaspopup}
      aria-expanded={ariaExpanded}
      data-active={active ? "true" : undefined}
      {...(dataDeviceAdd === undefined ? {} : { "data-device-add": dataDeviceAdd })}
      {...(dataDeviceMore === undefined ? {} : { "data-device-more": dataDeviceMore })}
      {...(dataBotSettings === undefined ? {} : { "data-channel-bot-settings": dataBotSettings })}
      {...(dataBotMore === undefined ? {} : { "data-bot-more": dataBotMore })}
      {...(dataConversationMore === undefined ? {} : { "data-conversation-more": dataConversationMore })}
      {...(dataNodeId === undefined ? {} : { "data-node-id": dataNodeId })}
      onPointerDown={event => event.stopPropagation()}
      onClick={onClick}
    >
      {icon}
    </button>
  );
}

export function ToolbarIconAction({
  HostIconButton,
  icon,
  label,
  className,
  active,
  disabled,
  ariaExpanded,
  ariaPressed,
  dataFilterActive,
  dataDeviceAdd,
  dataDeviceHide,
  dataBotSettings,
  dataNodeId,
  title,
  onClick,
  onPointerDown,
}: {
  readonly HostIconButton: HostIconButtonComponent | undefined;
  readonly icon: ReactNode;
  readonly label: string;
  readonly className?: string;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly ariaExpanded?: boolean;
  readonly ariaPressed?: boolean;
  readonly dataFilterActive?: boolean;
  readonly dataDeviceAdd?: string;
  readonly dataDeviceHide?: string;
  readonly dataBotSettings?: string;
  readonly dataNodeId?: string;
  readonly title?: string;
  readonly onClick: (event: { stopPropagation: () => void }) => void;
  readonly onPointerDown?: (event: { stopPropagation: () => void }) => void;
}) {
  const sharedData = {
    ...(dataFilterActive ? { "data-filter-active": "true" } : {}),
    ...(dataDeviceAdd === undefined ? {} : { "data-device-add": dataDeviceAdd }),
    ...(dataDeviceHide === undefined ? {} : { "data-device-hide": dataDeviceHide }),
    ...(dataBotSettings === undefined ? {} : { "data-channel-bot-settings": dataBotSettings }),
    ...(dataNodeId === undefined ? {} : { "data-node-id": dataNodeId }),
  };

  if (HostIconButton) {
    return (
      <HostIconButton
        icon={icon}
        label={label}
        {...(title === undefined ? {} : { title })}
        {...(className === undefined ? {} : { className })}
        {...(active ? { active: true } : {})}
        {...(disabled ? { disabled: true } : {})}
        {...(ariaExpanded === undefined ? {} : { "aria-expanded": ariaExpanded })}
        {...(ariaPressed === undefined ? {} : { "aria-pressed": ariaPressed })}
        {...sharedData}
        onPointerDown={onPointerDown}
        onClick={onClick}
      />
    );
  }

  return (
    <button
      type="button"
      className={className ? `cxc-sidebar-icon-btn ${className}` : "cxc-sidebar-icon-btn"}
      aria-label={label}
      title={title ?? label}
      disabled={disabled}
      aria-expanded={ariaExpanded}
      aria-pressed={ariaPressed}
      data-active={active ? "true" : undefined}
      {...sharedData}
      onPointerDown={onPointerDown}
      onClick={onClick}
    >
      {icon}
    </button>
  );
}

export function ChannelConversationTreeLeaf({
  HostNavTree,
  locale,
  account,
  conversation,
  nodeId,
  selected,
  pinned = false,
  menuOpen = false,
  onRef,
  onSelect,
  onKeyDown,
  moreAction,
  onOpenMore,
  onContextMenu,
}: {
  readonly HostNavTree: HostNavTreePrimitives | undefined;
  readonly locale: string;
  readonly account: ChannelManagerAccountV4;
  readonly conversation: MeshChannelConversationItem;
  readonly nodeId: string | undefined;
  readonly selected: boolean;
  readonly pinned?: boolean;
  readonly menuOpen?: boolean;
  readonly onRef: (node: HTMLButtonElement | null) => void;
  readonly onSelect: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  readonly moreAction?: ReactNode;
  readonly onOpenMore?:
    | ((event: { stopPropagation: () => void; currentTarget: HTMLButtonElement }) => void)
    | undefined;
  readonly onContextMenu?:
    | ((event: { preventDefault: () => void; stopPropagation: () => void; clientX: number; clientY: number }) => void)
    | undefined;
}) {
  const kindLabel = copy(locale, `conversation.kind.${conversation.kind}`);
  const tooltip = [conversation.title, kindLabel, conversation.lastMessagePreview]
    .filter((part): part is string => Boolean(part && part.trim() !== ""))
    .join(" · ");
  const relTime = formatRelativeChatTime(conversation.lastActivityAt, locale);
  const visual = <ConversationTreeVisual conversation={conversation} />;
  const pinBadge = pinned
    ? (
      <span
        className="cxc-tree-pin-indicator"
        title={copy(locale, "pin.pinned")}
        aria-label={copy(locale, "pin.pinned")}
        data-channel-pinned-icon="true"
      >
        <PinIcon className="cxc-tree-pin-icon" />
      </span>
    )
    : null;
  const trailing = pinBadge || relTime
    ? (
      <span className="cxc-tree-conv-rest">
        {pinBadge}
        {relTime
          ? (
            <time className="cxc-tree-conv-time" dateTime={conversation.lastActivityAt}>
              {relTime}
            </time>
          )
          : null}
      </span>
    )
    : undefined;

  const leafControl = HostNavTree
    ? (
      <HostNavTree.NavTreeItem
        ref={onRef}
        className="cxc-conversation-leaf"
        label={conversation.title}
        icon={visual}
        {...(trailing === undefined ? {} : { trailing })}
        active={selected}
        title={tooltip}
        aria-pressed={selected}
        data-selected={selected ? "true" : undefined}
        data-pinned={pinned ? "true" : undefined}
        data-channel-conversation-leaf={conversation.conversationId}
        data-conversation-kind={conversation.kind}
        data-connection-token={account.connectionToken}
        {...(nodeId === undefined ? {} : { "data-node-id": nodeId })}
        onSelect={onSelect}
        onKeyDown={onKeyDown}
      />
    )
    : (
      <button
        ref={onRef}
        type="button"
        className="cxc-tree-item-fallback cxc-conversation-leaf"
        title={tooltip}
        aria-current={selected ? "page" : undefined}
        aria-pressed={selected}
        data-active={selected ? "true" : undefined}
        data-selected={selected ? "true" : undefined}
        data-pinned={pinned ? "true" : undefined}
        data-channel-conversation-leaf={conversation.conversationId}
        data-conversation-kind={conversation.kind}
        data-connection-token={account.connectionToken}
        {...(nodeId === undefined ? {} : { "data-node-id": nodeId })}
        onClick={onSelect}
        onKeyDown={onKeyDown}
      >
        <span className="cxc-tree-item-icon" aria-hidden="true">{visual}</span>
        <span className="cxc-tree-item-label">{conversation.title}</span>
        {trailing ? <span className="cxc-tree-item-trailing">{trailing}</span> : null}
      </button>
    );

  const hasMoreAction = moreAction !== undefined || onOpenMore !== undefined;
  if (!hasMoreAction && !onContextMenu) return leafControl;

  return (
    <div
      className="cxc-tree-conv-row"
      data-pinned={pinned ? "true" : undefined}
      data-menu-open={menuOpen ? "true" : undefined}
      data-has-actions={hasMoreAction ? "true" : undefined}
      onContextMenu={onContextMenu}
    >
      {leafControl}
      {hasMoreAction
        ? (
          <div
            className="cxc-tree-conv-actions"
            role="group"
            aria-label={copy(locale, "tree.group-actions")}
            data-open={menuOpen ? "true" : undefined}
          >
            {moreAction ?? (
              <TreeRowActionButton
                icon={<Icon name="host:more" className="cxc-tree-action-icon" />}
                label={`${copy(locale, "tree.group-actions")}: ${conversation.title}`}
                title={copy(locale, "tree.group-actions")}
                ariaHaspopup="menu"
                ariaExpanded={menuOpen}
                dataConversationMore={conversation.conversationId}
                {...(nodeId === undefined ? {} : { dataNodeId: nodeId })}
                onClick={onOpenMore!}
              />
            )}
          </div>
        )
        : null}
    </div>
  );
}

export function ChannelTreeGroupRow({
  HostNavTree,
  locale,
  id,
  label,
  title,
  icon,
  expanded,
  active,
  pinned = false,
  actions,
  actionCount = 0,
  menuOpen = false,
  className,
  headerClassName,
  toggleClassName,
  dataAttributes,
  toggleDataAttributes,
  onExpandedChange,
  onContextMenu,
  children,
}: {
  readonly HostNavTree: HostNavTreePrimitives | undefined;
  readonly locale: string;
  readonly id: string;
  readonly label: string;
  readonly title?: string;
  readonly icon: ReactNode;
  readonly expanded: boolean;
  readonly active: boolean;
  readonly pinned?: boolean;
  readonly actions?: ReactNode;
  readonly actionCount?: number;
  readonly menuOpen?: boolean;
  readonly className?: string;
  readonly headerClassName?: string;
  readonly toggleClassName?: string;
  readonly dataAttributes: Readonly<Record<string, string | undefined>>;
  readonly toggleDataAttributes?: Readonly<Record<string, string | undefined>>;
  readonly onExpandedChange: (next: boolean) => void;
  readonly onContextMenu?:
    | ((event: { preventDefault: () => void; stopPropagation: () => void; clientX: number; clientY: number }) => void)
    | undefined;
  readonly children: ReactNode;
}) {
  const pinBadge = pinned
    ? (
      <span
        className="cxc-tree-pin-indicator"
        title={copy(locale, "pin.pinned")}
        aria-label={copy(locale, "pin.pinned")}
        data-channel-pinned-icon="true"
      >
        <PinIcon className="cxc-tree-pin-icon" />
      </span>
    )
    : null;

  const renderedLabel: ReactNode = pinBadge
    ? (
      <span className="cxc-tree-label-with-pin">
        <span className="cxc-tree-label-text">{label}</span>
        {pinBadge}
      </span>
    )
    : label;

  if (HostNavTree) {
    const { NavTreeGroup } = HostNavTree;
    return (
      <NavTreeGroup
        id={id}
        label={renderedLabel}
        icon={icon}
        expanded={expanded}
        active={active}
        {...(className === undefined ? {} : { className })}
        {...(title === undefined ? {} : { title })}
        {...(actions === undefined ? {} : { actions })}
        {...(onContextMenu === undefined ? {} : { onContextMenu })}
        {...(menuOpen ? { "data-menu-open": "true" } : {})}
        {...(pinned ? { "data-pinned": "true" } : {})}
        {...dataAttributes}
        onExpandedChange={onExpandedChange}
      >
        {children}
      </NavTreeGroup>
    );
  }

  return (
    <div
      className={className ? `cxc-tree-group-fallback ${className}` : "cxc-tree-group-fallback"}
      role="group"
      aria-label={label}
      data-expanded={expanded ? "true" : "false"}
      data-has-active={active ? "true" : undefined}
      data-menu-open={menuOpen ? "true" : undefined}
      data-pinned={pinned ? "true" : undefined}
      {...dataAttributes}
    >
      <div
        className={headerClassName ? `cxc-tree-group-header ${headerClassName}` : "cxc-tree-group-header"}
        data-has-actions={actions ? "true" : undefined}
        data-action-count={actionCount > 0 ? String(actionCount) : undefined}
        data-menu-open={menuOpen ? "true" : undefined}
        data-selected={active ? "true" : undefined}
        data-pinned={pinned ? "true" : undefined}
        onContextMenu={onContextMenu}
      >
        <button
          type="button"
          className={toggleClassName ? `cxc-tree-group-toggle ${toggleClassName}` : "cxc-tree-group-toggle"}
          title={title}
          aria-expanded={expanded}
          {...toggleDataAttributes}
          onClick={() => onExpandedChange(!expanded)}
          onKeyDown={event => {
            if (event.key === "ArrowLeft" && expanded) {
              event.preventDefault();
              onExpandedChange(false);
            } else if (event.key === "ArrowRight" && !expanded) {
              event.preventDefault();
              onExpandedChange(true);
            }
          }}
        >
          <span className="cxc-tree-group-icon" aria-hidden="true">{icon}</span>
          <span className="cxc-tree-group-heading">
            <span className="cxc-tree-group-label">{label}</span>
            <span className="cxc-tree-chevron" data-collapsed={!expanded ? "true" : undefined} aria-hidden="true">
              <Icon name="host:chevron-right" className="cxc-tree-chevron-icon" />
            </span>
          </span>
          {pinBadge}
        </button>
        {actions ? <div className="cxc-tree-group-actions">{actions}</div> : null}
      </div>
      {expanded ? <div className="cxc-tree-children">{children}</div> : null}
    </div>
  );
}
