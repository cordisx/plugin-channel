import type { ChannelManagerV2 } from "@cordisx/protocol/channel-manager/v2";
import type { CordisXReactPageProps, NotificationsV1 } from "cordisx/contracts";
import type { DetailFormActions } from "./connection-form-actions.js";
import type { ChannelHeaderBridge } from "./host-workspace.js";

export interface ChannelPageProps extends CordisXReactPageProps {
  readonly conversations: import("./conversation-catalog.js").ChannelConversationCatalog;
  readonly notifications: NotificationsV1;
  readonly manager: ChannelManagerV2;
  readonly locale: string;
  readonly summaryAvailable?: boolean;
  readonly snapshotOnly?: boolean;
  readonly configurationOnly?: boolean;
  readonly embedded?: boolean;
  readonly hasHostSearchAction?: boolean;
  readonly headerBridge?: ChannelHeaderBridge;
  readonly onFormActionsChange?: (actions: DetailFormActions | undefined) => void;
}
