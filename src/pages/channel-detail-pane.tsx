import type { ChannelManagerSnapshotV3 } from "@cordisx/protocol/channel-manager/v2";
import type { ChannelManagerAccountV4, ChannelManagerSnapshotV4 } from "@cordisx/protocol/channel-manager/v3";
import type { ChannelManagerV8 } from "@cordisx/protocol/channel-manager/v8";
import { type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from "cordisx/react";
import { Button, Icon, type IconName } from "cordisx/ui";
import type { DetailFormActions } from "../connection-form-actions.js";
import { copy, type CopyKey } from "../locales.js";
import type { MeshChannelNode } from "../mesh-channels.js";
import { operationFence } from "../model.js";
import { notifyResult } from "../notifications.js";
import type { ChannelPageProps } from "../page-types.js";
import { type ChannelDetailTab, connectionDisplayName, connectionToggleOperation } from "../workspace-model.js";
import { ChannelConfiguration } from "./configuration.js";
import {
  DetailAccountAvatar,
  DetailBackToChatButton,
  DetailDeviceIndicator,
  DetailHeaderActions,
  DetailLeadingNavButton,
} from "./detail-header.js";
import { ChannelLogs } from "./logs.js";
import { ChannelRuntime } from "./runtime.js";
import { ChannelSessions } from "./sessions.js";

const TAB_META: Readonly<Record<ChannelDetailTab, { readonly label: CopyKey; readonly icon: IconName }>> = {
  configuration: { label: "tab.configuration", icon: "host:settings" },
  runtime: { label: "tab.runtime", icon: "host:open" },
  logs: { label: "tab.logs", icon: "host:history" },
  sessions: { label: "tab.sessions", icon: "host:layers" },
};

const IDLE_FORM_ACTIONS: DetailFormActions = {
  canReset: false,
  canSave: false,
  busy: false,
  onReset: () => {},
  onSave: () => {},
};

type FormActionsState = "pending" | "unavailable" | DetailFormActions;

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
  readonly allowConnectionReconnect?: boolean;
  readonly deviceNode?: Pick<MeshChannelNode, "isSelf" | "displayName" | "online"> | undefined;
  readonly onBackToChat?: (() => void) | undefined;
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
  deviceNode,
  onBackToChat,
}: ChannelDetailPaneProps) {
  const { locale, manager } = pageProps;
  const panelId = useId();
  const tabRefs = useRef(new Map<ChannelDetailTab, HTMLButtonElement>());
  const [busy, setBusy] = useState(false);
  const scopeKey = account ? `${account.connectionToken}:${activeTab}` : "";
  const [scopedFormActions, setScopedFormActions] = useState<{
    readonly scope: string;
    readonly state: FormActionsState;
  }>({ scope: scopeKey, state: "pending" });
  const lifetime = useRef(new AbortController());

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);

  const handleFormActionsChange = useCallback((next: DetailFormActions | undefined) => {
    setScopedFormActions(current => {
      if (next === undefined && current.scope !== scopeKey) return current;
      return { scope: scopeKey, state: next ?? "unavailable" };
    });
  }, [scopeKey]);

  const formActionsState: FormActionsState = scopedFormActions.scope === scopeKey
    ? scopedFormActions.state
    : "pending";

  const runAction = async (operation: "connection.enable" | "connection.disable") => {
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

  if (account === undefined) {
    return (
      <main className="cxc-detail-main" aria-label={copy(locale, "accounts")} data-channel-detail-pane="empty">
        {leadingNav
          ? (
            <header className="cxc-detail-header">
              <div className="cxc-detail-header-leading">{leadingNav}</div>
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
  const hasHostedForm = typeof (manager as Partial<ChannelManagerV8>).mountConnectionConfigurationForm === "function";
  const canEditConfig = activeTab === "configuration"
    && !(pageProps.snapshotOnly ?? false)
    && (hasHostedForm
      || (!(pageProps.configurationOnly ?? false) && account.availableOperations.includes("connection.update")));
  const headerFormActions = !canEditConfig
    ? undefined
    : formActionsState === "unavailable"
    ? undefined
    : formActionsState === "pending"
    ? IDLE_FORM_ACTIONS
    : formActionsState;
  const fillTab = activeTab === "logs" || activeTab === "sessions";

  const detailPageProps: ChannelPageProps = {
    ...pageProps,
    params: { ...pageProps.params, connectionToken: account.connectionToken },
    summaryAvailable: false,
    embedded: true,
    ...(activeTab === "configuration" ? { onFormActionsChange: handleFormActionsChange } : {}),
  };

  return (
    <main
      className="cxc-detail-main"
      aria-label={title}
      data-channel-detail-pane={account.connectionToken}
      data-channel-pane-mode="settings"
      data-channel-detail-tab={activeTab}
    >
      <header className="cxc-detail-header">
        <div className="cxc-detail-header-leading">
          {leadingNav}
          {onBackToChat
            ? (
              <>
                <DetailBackToChatButton locale={locale} onBackToChat={onBackToChat} />
                <span className="cxc-detail-header-divider" aria-hidden="true" />
              </>
            )
            : null}
          <DetailAccountAvatar account={account} locale={locale} />
          <div className="cxc-detail-header-identity">
            <h2 className="cxc-detail-title">{title}</h2>
            {deviceNode ? <DetailDeviceIndicator node={deviceNode} locale={locale} /> : null}
          </div>
        </div>

        <DetailHeaderActions
          locale={locale}
          canToggle={canToggle}
          toggleOp={toggleOp}
          toggleBusy={busy}
          onToggle={() => void runAction(toggleOp)}
          formActions={headerFormActions}
        />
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
