import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import { useMemo } from "cordisx/react";
import { Button, Icon, IdentityVisual } from "cordisx/ui";
import type { DetailFormActions } from "../connection-form-actions.js";
import { resolveIconButton } from "../host-workspace.js";
import { copy, type CopyKey } from "../locales.js";
import { formatDeviceGroupLabel, type MeshChannelNode } from "../mesh-channels.js";
import { stateLabel } from "../model.js";
import { channelPlatformIcon } from "../platform-icons.js";
import { platformLabel } from "../presentation.js";
import { connectionStatusTone } from "../workspace-model.js";

export function detailStatusTooltip(
  account: Pick<ChannelManagerAccountV4, "adapterKind" | "connectionState" | "configurationState" | "lastErrorCode">,
  locale: string,
): string {
  const platform = platformLabel(locale, account.adapterKind);
  const state = stateLabel(locale, account.connectionState);
  if (account.lastErrorCode === "TENANT_IDENTIFICATION_PENDING") {
    return `${platform} · ${state} · ${copy(locale, "configuration.tenant-pending")}`;
  }
  if (account.configurationState !== "ready") {
    const configKey: CopyKey = `configuration.${account.configurationState}`;
    return `${platform} · ${state} · ${copy(locale, configKey)}`;
  }
  return `${platform} · ${state}`;
}

export function detailDeviceTooltip(
  node: Pick<MeshChannelNode, "isSelf" | "displayName" | "online">,
  locale: string,
): string {
  if (node.isSelf) return formatDeviceGroupLabel(node, locale);
  const base = `${copy(locale, "device.remote-prefix")}${node.displayName}`;
  return node.online ? base : `${base} · ${copy(locale, "device.offline")}`;
}

export function DetailLeadingNavButton({
  locale,
  narrow,
  listCollapsed,
  onReturnToList,
  onExpandList,
}: {
  readonly locale: string;
  readonly narrow: boolean;
  readonly listCollapsed: boolean;
  readonly onReturnToList: () => void;
  readonly onExpandList: () => void;
}) {
  const HostIconButton = useMemo(() => resolveIconButton(), []);
  if (narrow) {
    const label = copy(locale, "sidebar.back");
    return HostIconButton
      ? (
        <HostIconButton
          icon={<Icon name="host:back" className="cxc-toolbar-icon" />}
          label={label}
          onClick={onReturnToList}
        />
      )
      : (
        <button
          type="button"
          className="cxc-detail-icon-btn"
          aria-label={label}
          title={label}
          onClick={onReturnToList}
        >
          <Icon name="host:back" className="cxc-toolbar-icon" />
        </button>
      );
  }
  if (listCollapsed) {
    const label = copy(locale, "sidebar.expand");
    return HostIconButton
      ? (
        <HostIconButton
          icon={<Icon name="host:sidebar-expand" className="cxc-toolbar-icon" />}
          label={label}
          aria-expanded="false"
          onClick={onExpandList}
        />
      )
      : (
        <button
          type="button"
          className="cxc-detail-icon-btn"
          aria-label={label}
          title={label}
          aria-expanded="false"
          onClick={onExpandList}
        >
          <Icon name="host:sidebar-expand" className="cxc-toolbar-icon" />
        </button>
      );
  }
  return null;
}

export function DetailBackToChatButton({
  locale,
  onBackToChat,
}: {
  readonly locale: string;
  readonly onBackToChat: () => void;
}) {
  const label = copy(locale, "chat.back-to-chat");
  return (
    <Button
      variant="ghost"
      className="cxc-detail-back-to-chat-btn"
      data-channel-back-to-chat="true"
      aria-label={label}
      onClick={onBackToChat}
    >
      <Icon name="host:back" className="cxc-detail-header-btn-icon" />
      <span>{label}</span>
    </Button>
  );
}

export function DetailAccountAvatar({
  account,
  locale,
}: {
  readonly account: ChannelManagerAccountV4;
  readonly locale: string;
}) {
  const tone = connectionStatusTone(account);
  const tooltip = detailStatusTooltip(account, locale);
  const hasAvatar = account.accountAvatar !== undefined;
  return (
    <span
      className="cxc-detail-avatar-wrap"
      role="img"
      aria-label={tooltip}
      title={tooltip}
      data-channel-status-indicator="true"
      data-status-tone={tone}
      data-platform={account.adapterKind}
      data-has-avatar={hasAvatar ? "true" : undefined}
    >
      <IdentityVisual
        size={32}
        icon={channelPlatformIcon(account.adapterKind)}
        {...(account.accountAvatar === undefined ? {} : { avatar: account.accountAvatar })}
      />
      <span className="cxc-detail-status-dot" data-tone={tone} aria-hidden="true" />
    </span>
  );
}

export function DetailDeviceIndicator({
  node,
  locale,
}: {
  readonly node: Pick<MeshChannelNode, "isSelf" | "displayName" | "online">;
  readonly locale: string;
}) {
  const tooltip = detailDeviceTooltip(node, locale);
  return (
    <span
      className="cxc-detail-device-indicator"
      role="img"
      aria-label={tooltip}
      title={tooltip}
      data-channel-device-indicator="true"
      data-device-kind={node.isSelf ? "local" : "remote"}
      data-online={node.online ? "true" : "false"}
    >
      <Icon name={node.isSelf ? "host:monitor" : "host:cluster"} className="cxc-detail-device-icon" />
    </span>
  );
}

export function DetailHeaderActions({
  locale,
  canToggle,
  toggleOp,
  toggleBusy,
  onToggle,
  formActions,
}: {
  readonly locale: string;
  readonly canToggle: boolean;
  readonly toggleOp: "connection.enable" | "connection.disable";
  readonly toggleBusy: boolean;
  readonly onToggle: () => void;
  readonly formActions?: DetailFormActions | undefined;
}) {
  if (!canToggle && formActions === undefined) return null;
  return (
    <div className="cxc-detail-header-actions" data-channel-detail-actions="true">
      {canToggle
        ? (
          <Button
            variant="secondary"
            className="cxc-detail-header-btn"
            disabled={toggleBusy}
            data-channel-action={toggleOp}
            onClick={onToggle}
          >
            {copy(locale, toggleOp)}
          </Button>
        )
        : null}
      {canToggle && formActions !== undefined
        ? <span className="cxc-detail-header-divider" aria-hidden="true" />
        : null}
      {formActions !== undefined
        ? (
          <>
            <Button
              variant="secondary"
              className="cxc-detail-header-btn"
              disabled={!formActions.canReset || formActions.busy}
              data-channel-form-action="reset"
              onClick={formActions.onReset}
            >
              <Icon name="reset" className="cxc-detail-header-btn-icon" />
              <span>{copy(locale, "configuration.reset")}</span>
            </Button>
            <Button
              variant="primary"
              className="cxc-detail-header-btn"
              disabled={!formActions.canSave || formActions.busy}
              data-channel-form-action="save"
              onClick={formActions.onSave}
            >
              <Icon name="host:save" className="cxc-detail-header-btn-icon" />
              <span>{copy(locale, "configuration.save")}</span>
            </Button>
          </>
        )
        : null}
    </div>
  );
}
