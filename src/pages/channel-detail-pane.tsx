import type { ChannelManagerSnapshotV3 } from "@cordisx/protocol/channel-manager/v2";
import type { ChannelManagerAccountV4, ChannelManagerSnapshotV4 } from "@cordisx/protocol/channel-manager/v3";
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "cordisx/react";
import { Button, Icon, type IconName, IdentityVisual, StatusBadge } from "cordisx/ui";
import { resolveIconButton } from "../host-workspace.js";
import { copy, type CopyKey } from "../locales.js";
import { operationFence, stateLabel } from "../model.js";
import { notifyResult } from "../notifications.js";
import type { ChannelPageProps } from "../page-types.js";
import { channelPlatformIcon } from "../platform-icons.js";
import { platformLabel, stateTone } from "../presentation.js";
import { type ChannelDetailTab, connectionDisplayName, connectionToggleOperation } from "../workspace-model.js";
import { ChannelConfiguration } from "./configuration.js";
import { ChannelLogs } from "./logs.js";
import { ChannelRuntime } from "./runtime.js";
import { ChannelSessions } from "./sessions.js";

const TAB_META: Readonly<Record<ChannelDetailTab, { readonly label: CopyKey; readonly icon: IconName }>> = {
  configuration: { label: "tab.configuration", icon: "host:settings" },
  runtime: { label: "tab.runtime", icon: "host:open" },
  logs: { label: "tab.logs", icon: "host:history" },
  sessions: { label: "tab.sessions", icon: "host:layers" },
};

export interface ChannelDetailPaneProps {
  readonly pageProps: ChannelPageProps;
  readonly snapshot: ChannelManagerSnapshotV3 | ChannelManagerSnapshotV4;
  readonly account: ChannelManagerAccountV4 | undefined;
  readonly activeTab: ChannelDetailTab;
  readonly availableTabs: readonly ChannelDetailTab[];
  readonly onSelectTab: (tab: ChannelDetailTab) => void;
  readonly narrow: boolean;
  readonly listCollapsed: boolean;
  readonly onReturnToList: () => void;
  readonly onExpandList: () => void;
  readonly canCreate: boolean;
  readonly onCreate?: () => void;
  readonly allowConnectionControl: boolean;
  readonly allowConnectionReconnect: boolean;
  readonly deviceLabel?: string | undefined;
}

export function ChannelDetailPane({
  pageProps,
  snapshot,
  account,
  activeTab,
  availableTabs,
  onSelectTab,
  narrow,
  listCollapsed,
  onReturnToList,
  onExpandList,
  canCreate,
  onCreate,
  allowConnectionControl,
  allowConnectionReconnect,
  deviceLabel,
}: ChannelDetailPaneProps) {
  const { locale, manager } = pageProps;
  const HostIconButton = useMemo(() => resolveIconButton(), []);
  const panelId = useId();
  const tabRefs = useRef(new Map<ChannelDetailTab, HTMLButtonElement>());
  const [busy, setBusy] = useState(false);
  const lifetime = useRef(new AbortController());

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);

  const runAction = async (operation: "connection.enable" | "connection.disable" | "connection.reconnect") => {
    if (!account || busy || !account.availableOperations.includes(operation)) return;
    setBusy(true);
    try {
      const result = await manager.execute({
        ...operationFence(snapshot),
        operation,
        target: { kind: "connection", connectionToken: account.connectionToken },
      });
      if (!lifetime.current.signal.aborted) {
        notifyResult(pageProps, operation, result.status === "applied");
      }
    } catch {
      if (!lifetime.current.signal.aborted) notifyResult(pageProps, operation, false);
    } finally {
      if (!lifetime.current.signal.aborted) setBusy(false);
    }
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (availableTabs.length <= 1) return;
    const next = event.key === "ArrowRight"
      ? (index + 1) % availableTabs.length
      : event.key === "ArrowLeft"
      ? (index - 1 + availableTabs.length) % availableTabs.length
      : event.key === "Home"
      ? 0
      : event.key === "End"
      ? availableTabs.length - 1
      : undefined;
    if (next === undefined) return;
    event.preventDefault();
    const tab = availableTabs[next];
    if (!tab) return;
    tabRefs.current.get(tab)?.focus({ preventScroll: true });
    onSelectTab(tab);
  };

  const leadingNavButton = narrow
    ? HostIconButton
      ? (
        <HostIconButton
          icon={<Icon name="host:back" className="cxc-toolbar-icon" />}
          label={copy(locale, "sidebar.back")}
          onClick={onReturnToList}
        />
      )
      : (
        <button
          type="button"
          className="cxc-detail-icon-btn"
          aria-label={copy(locale, "sidebar.back")}
          title={copy(locale, "sidebar.back")}
          onClick={onReturnToList}
        >
          <Icon name="host:back" className="cxc-toolbar-icon" />
        </button>
      )
    : listCollapsed
    ? HostIconButton
      ? (
        <HostIconButton
          icon={<Icon name="host:sidebar-expand" className="cxc-toolbar-icon" />}
          label={copy(locale, "sidebar.expand")}
          aria-expanded="false"
          onClick={onExpandList}
        />
      )
      : (
        <button
          type="button"
          className="cxc-detail-icon-btn"
          aria-label={copy(locale, "sidebar.expand")}
          title={copy(locale, "sidebar.expand")}
          aria-expanded="false"
          onClick={onExpandList}
        >
          <Icon name="host:sidebar-expand" className="cxc-toolbar-icon" />
        </button>
      )
    : null;

  if (account === undefined) {
    return (
      <main className="cxc-detail-main" aria-label={copy(locale, "accounts")} data-channel-detail-pane="empty">
        {leadingNavButton
          ? (
            <header className="cxc-detail-header">
              <div className="cxc-detail-header-leading">{leadingNavButton}</div>
            </header>
          )
          : null}
        <div className="cxc-detail-empty">
          <div className="cxc-detail-empty-card">
            <span className="cxc-detail-empty-icon" aria-hidden="true">
              <Icon name="host:hierarchy" />
            </span>
            <h2 className="cxc-detail-empty-title">{copy(locale, "accounts.empty")}</h2>
            <p className="cxc-detail-empty-desc">{copy(locale, "accounts.empty.description")}</p>
            {canCreate && onCreate
              ? (
                <Button variant="primary" onClick={onCreate}>
                  {copy(locale, "create")}
                </Button>
              )
              : null}
          </div>
        </div>
      </main>
    );
  }

  const title = connectionDisplayName(account, locale);
  const toggleOp = connectionToggleOperation(account);
  const canToggle = allowConnectionControl && account.availableOperations.includes(toggleOp);
  const canReconnect = allowConnectionReconnect && account.availableOperations.includes("connection.reconnect");
  const showConfigBadge = account.lastErrorCode === "TENANT_IDENTIFICATION_PENDING"
    || account.configurationState !== "ready";
  const configBadgeKey: CopyKey = account.lastErrorCode === "TENANT_IDENTIFICATION_PENDING"
    ? "configuration.tenant-pending"
    : `configuration.${account.configurationState}`;
  const fillTab = activeTab === "logs" || activeTab === "sessions";

  const detailPageProps: ChannelPageProps = {
    ...pageProps,
    params: { ...pageProps.params, connectionToken: account.connectionToken },
    summaryAvailable: false,
    embedded: true,
  };

  return (
    <main
      className="cxc-detail-main"
      aria-label={title}
      data-channel-detail-pane={account.connectionToken}
      data-channel-detail-tab={activeTab}
    >
      <header className="cxc-detail-header">
        <div className="cxc-detail-header-leading">
          {leadingNavButton}
          <IdentityVisual
            size={32}
            icon={channelPlatformIcon(account.adapterKind)}
            {...(account.accountAvatar === undefined ? {} : { avatar: account.accountAvatar })}
          />
          <div className="cxc-detail-header-identity">
            <h2 className="cxc-detail-title">{title}</h2>
            <div className="cxc-detail-meta">
              {deviceLabel
                ? (
                  <span className="cxc-detail-device-pill" data-online="true">
                    <span className="cxc-device-dot" data-online="true" aria-hidden="true" />
                    <span>{deviceLabel}</span>
                  </span>
                )
                : null}
              <span className="cxc-detail-platform">{platformLabel(locale, account.adapterKind)}</span>
              <StatusBadge tone={stateTone(account.connectionState)}>
                {stateLabel(locale, account.connectionState)}
              </StatusBadge>
              {showConfigBadge
                ? <StatusBadge tone="warning">{copy(locale, configBadgeKey)}</StatusBadge>
                : null}
            </div>
          </div>
        </div>

        {canToggle || canReconnect
          ? (
            <div className="cxc-detail-header-actions">
              {canToggle
                ? (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    data-channel-action={toggleOp}
                    onClick={() => void runAction(toggleOp)}
                  >
                    {copy(locale, toggleOp)}
                  </Button>
                )
                : null}
              {canReconnect
                ? (
                  <Button
                    presentation="icon"
                    disabled={busy}
                    aria-label={copy(locale, "connection.reconnect")}
                    title={copy(locale, "connection.reconnect")}
                    data-channel-action="connection.reconnect"
                    onClick={() => void runAction("connection.reconnect")}
                  >
                    <Icon name="host:refresh" />
                  </Button>
                )
                : null}
            </div>
          )
          : null}
      </header>

      {availableTabs.length > 1
        ? (
          <div className="cxc-detail-tabs" role="tablist" aria-label={title} data-channel-detail-tabs="true">
            {availableTabs.map((tab, index) => {
              const meta = TAB_META[tab];
              const selected = tab === activeTab;
              return (
                <button
                  key={tab}
                  id={`${panelId}-tab-${tab}`}
                  ref={node => {
                    if (node === null) tabRefs.current.delete(tab);
                    else tabRefs.current.set(tab, node);
                  }}
                  type="button"
                  role="tab"
                  className="cxc-detail-tab"
                  aria-selected={selected}
                  aria-controls={`${panelId}-panel`}
                  tabIndex={selected ? 0 : -1}
                  data-channel-tab={tab}
                  onClick={() => onSelectTab(tab)}
                  onKeyDown={event => handleTabKeyDown(event, index)}
                >
                  <Icon name={meta.icon} className="cxc-detail-tab-icon" />
                  <span>{copy(locale, meta.label)}</span>
                </button>
              );
            })}
          </div>
        )
        : null}

      <div
        id={`${panelId}-panel`}
        className="cxc-detail-body"
        role={availableTabs.length > 1 ? "tabpanel" : undefined}
        aria-labelledby={availableTabs.length > 1 ? `${panelId}-tab-${activeTab}` : undefined}
        data-fill-tab={fillTab ? "true" : undefined}
      >
        <div className="cxc-detail-body-inner" data-fill-tab={fillTab ? "true" : undefined}>
          {activeTab === "configuration"
            ? <ChannelConfiguration key={account.connectionToken} {...detailPageProps} />
            : activeTab === "runtime"
            ? <ChannelRuntime key={account.connectionToken} {...detailPageProps} />
            : activeTab === "logs"
            ? <ChannelLogs key={account.connectionToken} {...detailPageProps} />
            : <ChannelSessions key={account.connectionToken} {...detailPageProps} />}
        </div>
      </div>
    </main>
  );
}
