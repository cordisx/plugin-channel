import type { ReactNode } from "cordisx/react";
import styles from "./channel.css?inline";
import workspaceStyles from "./channel-workspace.css?inline";
import filterStyles from "./channel-sidebar-filter.css?inline";
import meshStyles from "./channel-mesh.css?inline";
import chatStyles from "./channel-chat.css?inline";
import chatComposerStyles from "./channel-chat-composer.css?inline";
import chatSettingsStyles from "./channel-chat-settings.css?inline";

declare const __CORDISX_GRAPH_STYLES__: boolean | undefined;

const COMBINED_STYLES =
  `${styles}\n${workspaceStyles}\n${filterStyles}\n${meshStyles}\n${chatStyles}\n${chatComposerStyles}\n${chatSettingsStyles}`;

export function ChannelShell(props: {
  readonly children: ReactNode;
  readonly status: string;
  readonly embedded?: boolean | undefined;
}) {
  const omitStyle = props.embedded === true
    || (typeof __CORDISX_GRAPH_STYLES__ !== "undefined" && __CORDISX_GRAPH_STYLES__);
  return (
    <section
      className="cxc-channel-react"
      data-channel-manager="mounted"
      data-channel-status={props.status}
    >
      {omitStyle ? null : <style>{COMBINED_STYLES}</style>}
      {props.children}
    </section>
  );
}
