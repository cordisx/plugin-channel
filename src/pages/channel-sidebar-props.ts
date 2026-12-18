import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import type {
  BotConversationsState,
  ChannelTreeDepth,
  FilteredBotTreeNode,
  FilteredDeviceTreeGroup,
} from "../channel-tree-conversations.js";
import type { ChannelTreeOrder } from "../channel-tree-order.js";
import type { MeshChannelNode } from "../mesh-channels.js";
import type {
  ChannelDeviceFilter,
  ChannelPinnedItems,
  ChannelStateFilter,
  FilteredDeviceGroup,
} from "../workspace-model.js";

export interface ChannelSidebarProps {
  readonly accounts: readonly ChannelManagerAccountV4[];
  readonly totalCount: number;
  readonly selectedToken: string | undefined;
  readonly selectedNodeId?: string | undefined;
  readonly selectedConversationId?: string | undefined;
  readonly paneMode?: "chat" | "settings" | undefined;
  readonly devices?: readonly MeshChannelNode[] | undefined;
  readonly allDevices?: readonly MeshChannelNode[] | undefined;
  readonly hiddenNodeIds?: readonly string[] | undefined;
  readonly pinnedItems?: ChannelPinnedItems | undefined;
  readonly treeOrder?: ChannelTreeOrder | undefined;
  readonly onTreeOrderChange?: ((next: ChannelTreeOrder) => void) | undefined;
  readonly onTogglePinDevice?: ((nodeId: string) => void) | undefined;
  readonly onTogglePinBot?: ((connectionToken: string, nodeId?: string) => void) | undefined;
  readonly onTogglePinConversation?:
    | ((connectionToken: string, conversationId: string, nodeId?: string) => void)
    | undefined;
  readonly onHideDevice?: ((nodeId: string) => void) | undefined;
  readonly onToggleDeviceHidden?: ((nodeId: string) => void) | undefined;
  readonly onShowAllDevices?: (() => void) | undefined;
  readonly deviceGroups?: readonly FilteredDeviceGroup[] | undefined;
  readonly treeGroups?: readonly FilteredDeviceTreeGroup[] | undefined;
  readonly flatBotNodes?: readonly FilteredBotTreeNode[] | undefined;
  readonly groupedByDevice?: boolean | undefined;
  readonly treeDepth?: ChannelTreeDepth | undefined;
  readonly conversationsByBot?: Readonly<Record<string, BotConversationsState>> | undefined;
  readonly expandedBots?: Readonly<Record<string, boolean>> | undefined;
  readonly onBotExpandedChange?: ((connectionToken: string, expanded: boolean, nodeId?: string) => void) | undefined;
  readonly onSelectConversation?:
    | ((connectionToken: string, conversationId: string, nodeId?: string) => void)
    | undefined;
  readonly onOpenBotSettings?: ((connectionToken: string, nodeId?: string) => void) | undefined;
  readonly onReconnectBot?: ((connectionToken: string, nodeId?: string) => void) | undefined;
  readonly onToggleBotConnection?:
    | ((connectionToken: string, operation: "connection.enable" | "connection.disable", nodeId?: string) => void)
    | undefined;
  readonly canReconnectBot?:
    | ((account: ChannelManagerAccountV4, node: MeshChannelNode | undefined) => boolean)
    | undefined;
  readonly botToggleOperation?:
    | ((
      account: ChannelManagerAccountV4,
      node: MeshChannelNode | undefined,
    ) => "connection.enable" | "connection.disable" | undefined)
    | undefined;
  readonly onOpenConversationSettings?:
    | ((connectionToken: string, conversationId: string, nodeId?: string) => void)
    | undefined;
  readonly onRetryBotConversations?: ((botKey: string) => void) | undefined;
  readonly onLoadMoreBotConversations?: ((botKey: string) => void) | undefined;
  readonly locale: string;
  readonly query: string;
  readonly onQueryChange: (next: string) => void;
  readonly stateFilter: ChannelStateFilter;
  readonly onStateFilterChange: (next: ChannelStateFilter) => void;
  readonly deviceFilter?: ChannelDeviceFilter | undefined;
  readonly onDeviceFilterChange?: ((next: ChannelDeviceFilter) => void) | undefined;
  readonly defaultFilterTrayOpen?: boolean | undefined;
  readonly searchOpen?: boolean | undefined;
  readonly onSearchOpenChange?: ((open: boolean) => void) | undefined;
  readonly headerHosted: boolean;
  readonly canCreate: boolean;
  readonly onCreate?: ((nodeId?: string) => void) | undefined;
  readonly canCreateOnDevice?: ((node: MeshChannelNode) => boolean) | undefined;
  readonly canOpenSettings: boolean;
  readonly settingsLabelKey: "settings.title" | "policy.configure";
  readonly onOpenSettings?: (() => void) | undefined;
  readonly onSelect: (connectionToken: string, nodeId?: string) => void;
  readonly onCollapseList?: (() => void) | undefined;
}
