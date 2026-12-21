import type { BrandIconV1 } from "@cordisx/protocol/brand-icon/v1";
import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import {
  Fragment,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "cordisx/react";
import { Icon } from "cordisx/ui";
import {
  formatRelativeChatTime,
  type MeshChannelConversationItem,
  senderAvatarInitials,
  senderAvatarToneIndex,
} from "../channel-chat-api.js";
import {
  type ChannelTreeOrder,
  readTreeOrder,
  reorderBucketIds,
  type TreeDropPosition,
  updateBotTreeOrder,
  updateDeviceTreeOrder,
  writeTreeOrder,
} from "../channel-tree-order.js";
import type { CollapsedSelectedPath } from "../channel-tree-conversations.js";
import type { HostBrandIconComponent, HostIconButtonComponent, HostNavTreePrimitives } from "../host-workspace.js";
import { copy } from "../locales.js";
import type { MeshChannelNode } from "../mesh-channels.js";
import { channelPlatformIcon } from "../platform-icons.js";
import { connectionStatusTone } from "../workspace-model.js";
import { PinIcon } from "./channel-device-visibility.js";

export interface ChannelTreeDragDescriptor {
  readonly kind: "device" | "bot";
  readonly id: string;
  readonly scopeNodeId?: string;
  readonly pinned: boolean;
}

type DivDragEvent = Parameters<NonNullable<HTMLAttributes<HTMLDivElement>["onDragStart"]>>[0];

export interface ChannelTreeRowDragBindings {
  readonly draggable: true;
  readonly dragging: boolean;
  readonly dropPosition?: TreeDropPosition | undefined;
  readonly onDragStart: (event: DivDragEvent) => void;
  readonly onDragOver: (event: DivDragEvent) => void;
  readonly onDragLeave: (event: DivDragEvent) => void;
  readonly onDrop: (event: DivDragEvent) => void;
  readonly onDragEnd: (event: DivDragEvent) => void;
}

function isActionTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const closest = Reflect.get(target, "closest");
  if (typeof closest !== "function") return false;
  return Boolean(
    (closest as (selector: string) => Element | null).call(
      target,
      ".cxc-group-actions-slot, .cxc-group-action-btn, .cxc-tree-menu-anchor, [role='menu']",
    ),
  );
}

function resolveDropPosition(event: DivDragEvent): TreeDropPosition {
  const current = event.currentTarget;
  const rect = typeof current?.getBoundingClientRect === "function" ? current.getBoundingClientRect() : undefined;
  if (!rect || rect.height <= 0) return "after";
  return event.clientY < rect.top + rect.height / 2 ? "before" : "after";
}

export function useChannelTreeDrag(options: {
  readonly controlledOrder?: ChannelTreeOrder | undefined;
  readonly onOrderChange?: ((next: ChannelTreeOrder) => void) | undefined;
}) {
  const [uncontrolledOrder, setUncontrolledOrder] = useState<ChannelTreeOrder>(() => readTreeOrder());
  const treeOrder = options.controlledOrder ?? uncontrolledOrder;
  const [dragging, setDragging] = useState<ChannelTreeDragDescriptor | undefined>(undefined);
  const [dropTarget, setDropTarget] = useState<
    { readonly key: string; readonly position: TreeDropPosition } | undefined
  >(undefined);
  const activeDragRef = useRef<ChannelTreeDragDescriptor | undefined>(undefined);

  const commitOrder = (next: ChannelTreeOrder) => {
    if (options.controlledOrder === undefined) setUncontrolledOrder(next);
    writeTreeOrder(next);
    options.onOrderChange?.(next);
  };

  const clearDrag = () => {
    activeDragRef.current = undefined;
    setDragging(undefined);
    setDropTarget(undefined);
  };

  const dragKey = (desc: ChannelTreeDragDescriptor): string => `${desc.kind}::${desc.scopeNodeId ?? ""}::${desc.id}`;

  const canDropOnto = (
    source: ChannelTreeDragDescriptor | undefined,
    target: ChannelTreeDragDescriptor,
  ): boolean =>
    Boolean(
      source
        && source.kind === target.kind
        && source.scopeNodeId === target.scopeNodeId
        && source.pinned === target.pinned
        && source.id !== target.id,
    );

  const bindGroupDrag = (
    desc: ChannelTreeDragDescriptor,
    bucketOrderedIds: readonly string[],
    isIdPinned: (id: string) => boolean,
  ): ChannelTreeRowDragBindings => {
    const key = dragKey(desc);
    return {
      draggable: true,
      dragging: dragging !== undefined && dragKey(dragging) === key,
      dropPosition: dropTarget?.key === key ? dropTarget.position : undefined,
      onDragStart: event => {
        if (isActionTarget(event.target)) {
          event.preventDefault();
          return;
        }
        event.stopPropagation();
        activeDragRef.current = desc;
        setDragging(desc);
        setDropTarget(undefined);
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData?.("text/plain", key);
        }
      },
      onDragOver: event => {
        const source = activeDragRef.current;
        if (!canDropOnto(source, desc)) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
        const position = resolveDropPosition(event);
        setDropTarget(current => current?.key === key && current.position === position ? current : { key, position });
      },
      onDragLeave: event => {
        const related = event.relatedTarget as Node | null;
        if (related && event.currentTarget?.contains?.(related)) return;
        setDropTarget(current => (current?.key === key ? undefined : current));
      },
      onDrop: event => {
        const source = activeDragRef.current;
        if (!canDropOnto(source, desc) || !source) return;
        event.preventDefault();
        event.stopPropagation();
        const position = resolveDropPosition(event);
        const existingSaved = desc.kind === "device"
          ? treeOrder.devices
          : (treeOrder.botsByDevice[desc.scopeNodeId ?? "local"] ?? []);
        const nextIds = reorderBucketIds({
          visibleOrderedIds: bucketOrderedIds,
          existingSavedIds: existingSaved,
          draggedId: source.id,
          targetId: desc.id,
          position,
          isPinned: isIdPinned,
        });
        if (nextIds) {
          const nextOrder = desc.kind === "device"
            ? updateDeviceTreeOrder(treeOrder, nextIds)
            : updateBotTreeOrder(treeOrder, desc.scopeNodeId ?? "local", nextIds);
          commitOrder(nextOrder);
        }
        clearDrag();
      },
      onDragEnd: event => {
        event.stopPropagation();
        clearDrag();
      },
    };
  };

  return { treeOrder, bindGroupDrag };
}

function rasterDataUrl(mediaType: string, data: string): string {
  return `data:${mediaType};base64,${data}`;
}

function TreeCornerPinBadge({ locale }: { readonly locale: string }) {
  return (
    <span
      className="cxc-tree-corner-pin"
      title={copy(locale, "pin.pinned")}
      aria-label={copy(locale, "pin.pinned")}
      data-channel-pinned-icon="true"
    >
      <PinIcon className="cxc-tree-corner-pin-icon" />
    </span>
  );
}

export function ConnectionBotVisual({
  account,
  HostBrandIcon,
  pinned = false,
  locale = "en",
}: {
  readonly account: ChannelManagerAccountV4;
  readonly HostBrandIcon: HostBrandIconComponent | undefined;
  readonly pinned?: boolean;
  readonly locale?: string;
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
    <span className="cxc-tree-visual" data-pinned={pinned ? "true" : undefined}>
      {glyph}
      {pinned ? <TreeCornerPinBadge locale={locale} /> : null}
      <span className="cxc-tree-status-dot" data-tone={tone} aria-hidden="true" />
    </span>
  );
}

export function ConversationTreeVisual({
  conversation,
  pinned = false,
  locale = "en",
}: {
  readonly conversation:
    & Pick<MeshChannelConversationItem, "kind" | "avatar" | "avatarUrl">
    & Partial<Pick<MeshChannelConversationItem, "conversationId" | "title">>;
  readonly pinned?: boolean;
  readonly locale?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = conversation.avatar
    ? rasterDataUrl(conversation.avatar.mediaType, conversation.avatar.data)
    : conversation.avatarUrl;
  useEffect(() => {
    setImgFailed(false);
  }, [src]);
  const showImage = Boolean(src && !imgFailed);
  const initials = conversation.kind === "direct"
    ? senderAvatarInitials(conversation.title ?? "", false)
    : undefined;
  const monogram = initials ? Array.from(initials)[0] : undefined;
  const showMonogram = !showImage && Boolean(monogram);
  const tone = showMonogram
    ? senderAvatarToneIndex(conversation.conversationId || conversation.title || "")
    : undefined;

  return (
    <span
      className="cxc-tree-visual cxc-tree-conv-visual"
      data-conversation-kind={conversation.kind}
      data-pinned={pinned ? "true" : undefined}
      data-avatar-monogram={showMonogram ? "true" : undefined}
      data-avatar-tone={showMonogram ? tone : undefined}
    >
      {showImage
        ? (
          <img
            className="cxc-tree-avatar"
            src={src}
            alt=""
            draggable={false}
            onError={() => setImgFailed(true)}
          />
        )
        : showMonogram
        ? <span className="cxc-tree-conv-monogram">{monogram}</span>
        : <Icon name="host:chat" className="cxc-tree-glyph cxc-tree-conv-icon" />}
      {pinned ? <TreeCornerPinBadge locale={locale} /> : null}
    </span>
  );
}

export function DeviceFolderVisual({
  node,
  locale,
  pinned = false,
}: {
  readonly node: MeshChannelNode;
  readonly locale: string;
  readonly pinned?: boolean;
}) {
  return (
    <span className="cxc-tree-visual" data-device-visual="true" data-pinned={pinned ? "true" : undefined}>
      <Icon name={node.isSelf ? "host:monitor" : "host:cluster"} className="cxc-tree-glyph" />
      {pinned ? <TreeCornerPinBadge locale={locale} /> : null}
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

export function ChannelSidebarHeader({
  HostIconButton,
  locale,
  searchOpen,
  hasFilter,
  canCreate,
  canOpenSettings,
  settingsLabelKey,
  onToggleSearch,
  onCreate,
  onOpenSettings,
  onCollapseList,
}: {
  readonly HostIconButton: HostIconButtonComponent | undefined;
  readonly locale: string;
  readonly searchOpen: boolean;
  readonly hasFilter: boolean;
  readonly canCreate: boolean;
  readonly canOpenSettings: boolean;
  readonly settingsLabelKey: "settings.title" | "policy.configure";
  readonly onToggleSearch: () => void;
  readonly onCreate?: (() => void) | undefined;
  readonly onOpenSettings?: (() => void) | undefined;
  readonly onCollapseList?: (() => void) | undefined;
}) {
  return (
    <header className="cxc-sidebar-header">
      <div className="cxc-sidebar-header-leading">
        <span className="cxc-sidebar-title-icon-slot" aria-hidden="true">
          <Icon name="host:hierarchy" className="cxc-sidebar-title-icon" />
        </span>
        <h2 className="cxc-pane-title">{copy(locale, "accounts.short")}</h2>
      </div>
      <div className="cxc-sidebar-header-actions">
        <ToolbarIconAction
          HostIconButton={HostIconButton}
          icon={<Icon name="search" className="cxc-toolbar-icon" />}
          label={copy(locale, "search.connections")}
          active={searchOpen || hasFilter}
          ariaExpanded={searchOpen}
          ariaPressed={searchOpen || hasFilter}
          dataFilterActive={!searchOpen && hasFilter}
          onClick={onToggleSearch}
        />
        {canCreate && onCreate
          ? (
            <ToolbarIconAction
              HostIconButton={HostIconButton}
              icon={<Icon name="host:new" className="cxc-toolbar-icon" />}
              label={copy(locale, "create")}
              onClick={onCreate}
            />
          )
          : null}
        {canOpenSettings && onOpenSettings
          ? (
            <ToolbarIconAction
              HostIconButton={HostIconButton}
              icon={<Icon name="host:settings" className="cxc-toolbar-icon" />}
              label={copy(locale, settingsLabelKey)}
              onClick={onOpenSettings}
            />
          )
          : null}
        {onCollapseList
          ? (
            <ToolbarIconAction
              HostIconButton={HostIconButton}
              icon={<Icon name="host:sidebar-collapse" className="cxc-toolbar-icon" />}
              label={copy(locale, "sidebar.collapse")}
              onClick={onCollapseList}
            />
          )
          : null}
      </div>
    </header>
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
  const visual = <ConversationTreeVisual conversation={conversation} pinned={pinned} locale={locale} />;
  const trailing = relTime
    ? (
      <span className="cxc-tree-conv-rest">
        <time className="cxc-tree-conv-time" dateTime={conversation.lastActivityAt}>
          {relTime}
        </time>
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

function CollapsedPathLabel({ path }: { readonly path: CollapsedSelectedPath }) {
  const lastIndex = path.segments.length - 1;
  return (
    <span className="cxc-tree-collapsed-path" title={path.fullTitle}>
      {path.segments.map((segment, index) => (
        <Fragment key={`${index}:${segment}`}>
          {index > 0 ? <span className="cxc-tree-collapsed-path-sep" aria-hidden="true">{" / "}</span> : null}
          <span
            className={index === lastIndex
              ? "cxc-tree-collapsed-path-segment cxc-tree-collapsed-path-leaf"
              : "cxc-tree-collapsed-path-segment"}
            data-path-segment={index === lastIndex ? "leaf" : "ancestor"}
          >
            {segment}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

export function ChannelTreeGroupRow({
  HostNavTree,
  id,
  label,
  title,
  icon,
  expanded,
  active,
  collapsedPath,
  pinned = false,
  actions,
  actionCount = 0,
  menuOpen = false,
  className,
  headerClassName,
  toggleClassName,
  dataAttributes,
  toggleDataAttributes,
  dragBindings,
  onExpandedChange,
  onContextMenu,
  children,
}: {
  readonly HostNavTree: HostNavTreePrimitives | undefined;
  readonly locale?: string;
  readonly id: string;
  readonly label: string;
  readonly title?: string;
  readonly icon: ReactNode;
  readonly expanded: boolean;
  readonly active: boolean;
  readonly collapsedPath?: CollapsedSelectedPath | undefined;
  readonly pinned?: boolean;
  readonly actions?: ReactNode;
  readonly actionCount?: number;
  readonly menuOpen?: boolean;
  readonly className?: string;
  readonly headerClassName?: string;
  readonly toggleClassName?: string;
  readonly dataAttributes: Readonly<Record<string, string | undefined>>;
  readonly toggleDataAttributes?: Readonly<Record<string, string | undefined>>;
  readonly dragBindings?: ChannelTreeRowDragBindings | undefined;
  readonly onExpandedChange: (next: boolean) => void;
  readonly onContextMenu?:
    | ((event: { preventDefault: () => void; stopPropagation: () => void; clientX: number; clientY: number }) => void)
    | undefined;
  readonly children: ReactNode;
}) {
  const showCollapsedPath = !expanded && collapsedPath !== undefined && collapsedPath.segments.length >= 2;
  const containsSelected = showCollapsedPath;
  const resolvedTitle = showCollapsedPath ? collapsedPath.fullTitle : title;
  const displayLabel: ReactNode = showCollapsedPath ? <CollapsedPathLabel path={collapsedPath} /> : label;
  const toggleLabel = showCollapsedPath ? collapsedPath.fullTitle : label;
  const dragProps = dragBindings
    ? {
      draggable: dragBindings.draggable,
      "data-dragging": dragBindings.dragging ? "true" : undefined,
      "data-drop-position": dragBindings.dropPosition,
      onDragStart: dragBindings.onDragStart,
      onDragOver: dragBindings.onDragOver,
      onDragLeave: dragBindings.onDragLeave,
      onDrop: dragBindings.onDrop,
      onDragEnd: dragBindings.onDragEnd,
    }
    : {};

  if (HostNavTree) {
    const { NavTreeGroup } = HostNavTree;
    return (
      <NavTreeGroup
        id={id}
        label={displayLabel}
        {...(showCollapsedPath ? { toggleLabel } : {})}
        icon={icon}
        expanded={expanded}
        active={active}
        {...(className === undefined ? {} : { className })}
        {...(resolvedTitle === undefined ? {} : { title: resolvedTitle })}
        {...(actions === undefined ? {} : { actions })}
        {...(onContextMenu === undefined ? {} : { onContextMenu })}
        {...(actionCount > 0 ? { "data-action-count": String(actionCount) } : {})}
        {...(menuOpen ? { "data-menu-open": "true" } : {})}
        {...(pinned ? { "data-pinned": "true" } : {})}
        {...(containsSelected ? { "data-contains-selected": "true" } : {})}
        {...dragProps}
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
      aria-label={toggleLabel}
      data-expanded={expanded ? "true" : "false"}
      data-has-active={active ? "true" : undefined}
      data-contains-selected={containsSelected ? "true" : undefined}
      data-action-count={actionCount > 0 ? String(actionCount) : undefined}
      data-menu-open={menuOpen ? "true" : undefined}
      data-pinned={pinned ? "true" : undefined}
      {...dragProps}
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
          title={resolvedTitle}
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
            <span className="cxc-tree-group-label">{displayLabel}</span>
            <span className="cxc-tree-chevron" data-collapsed={!expanded ? "true" : undefined} aria-hidden="true">
              <Icon name="host:chevron-right" className="cxc-tree-chevron-icon" />
            </span>
          </span>
        </button>
        {actions ? <div className="cxc-tree-group-actions">{actions}</div> : null}
      </div>
      {expanded ? <div className="cxc-tree-children">{children}</div> : null}
    </div>
  );
}
