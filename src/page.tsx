import type { ChannelManagerV2 } from "@cordisx/protocol/channel-manager/v2";
import type { CordisXReactPageProps, NotificationsV1 } from "cordisx/contracts";
import type { ChannelConversationCatalog } from "./conversation-catalog.js";
import type { ChannelHeaderBridge } from "./host-workspace.js";
import { ChannelConfiguration } from "./pages/configuration.js";
import { ChannelConversationDetail } from "./pages/conversation-detail.js";
import { ChannelCreate } from "./pages/create.js";
import { ChannelList } from "./pages/list.js";
import { ChannelLogs } from "./pages/logs.js";
import { ChannelPolicy } from "./pages/policy.js";
import { ChannelRuntime } from "./pages/runtime.js";
import { ChannelSessions } from "./pages/sessions.js";
import { channelSettingsSection } from "./settings.js";

export function createChannelPage(
  manager: ChannelManagerV2,
  notifications: NotificationsV1,
  conversations: ChannelConversationCatalog,
  summaryAvailable = false,
  snapshotOnly = false,
  configurationOnly = false,
  headerBridge?: ChannelHeaderBridge,
  hasHostSearchAction = false,
) {
  return function ChannelPage(props: CordisXReactPageProps) {
    const shared = {
      ...props,
      manager,
      notifications,
      summaryAvailable,
      snapshotOnly,
      configurationOnly,
      conversations,
      locale: props.localization.getSnapshot().locale,
      hasHostSearchAction,
      ...(headerBridge === undefined ? {} : { headerBridge }),
    };
    const settingsSection = channelSettingsSection(props.routeId);
    if (settingsSection) return <ChannelPolicy key={props.routeId} {...shared} settingsSection={settingsSection} />;
    if (props.routeId.endsWith(":policy")) {
      const settings = typeof (manager as { mountSettingsForm?: unknown }).mountSettingsForm === "function";
      return <ChannelPolicy {...shared} {...(settings ? { settingsSection: "new-chats" as const } : {})} />;
    }
    if (props.routeId.endsWith(":settings")) return <ChannelList {...shared} />;
    if (props.routeId.endsWith(":create")) return <ChannelCreate {...shared} />;
    if (props.routeId.endsWith(":runtime")) return <ChannelRuntime {...shared} />;
    if (props.routeId.endsWith(":logs")) return <ChannelLogs {...shared} />;
    if (props.routeId.endsWith(":sessions")) {
      return <ChannelSessions key={String(props.params.connectionToken)} {...shared} />;
    }
    if (props.routeId.endsWith(":conversation-messages") || props.routeId.endsWith(":conversation-bindings")) {
      return <ChannelConversationDetail key={String(props.params.conversationToken)} {...shared} />;
    }
    return <ChannelConfiguration {...shared} />;
  };
}
