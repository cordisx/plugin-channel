import type { ChannelManagerLogEntryV2 } from "@cordisx/protocol/channel-manager/v2";
import { type FormEvent, type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "cordisx/react";
import {
  Button,
  Card,
  Disclosure,
  EmptyState,
  FieldList,
  FilterToolbar,
  Icon,
  type IconName,
  IdentityVisual,
  SchemaForm,
  SearchField,
  Stack,
  StatusBadge,
  Text,
} from "cordisx/ui";
import { remoteConfigurationSchema } from "../forms.js";
import { resolveIconButton } from "../host-workspace.js";
import { copy, type CopyKey } from "../locales.js";
import {
  formatDeviceGroupLabel,
  type MeshChannelAccount,
  type MeshChannelNode,
  queryRemoteChannelLogs,
  runRemoteChannelAction,
  updateRemoteChannelConnection,
} from "../mesh-channels.js";
import { receiveSelectors, stateLabel } from "../model.js";
import { notifyResult } from "../notifications.js";
import type { ChannelPageProps } from "../page-types.js";
import { channelPlatformIcon } from "../platform-icons.js";
import { configurationLabel, logEventLabel, platformLabel, searchText, stateTone } from "../presentation.js";
import { type ChannelDetailTab, connectionDisplayName, connectionToggleOperation } from "../workspace-model.js";

type RemoteDetailTab = Exclude<ChannelDetailTab, "sessions">;

const REMOTE_TAB_META: Readonly<Record<RemoteDetailTab, { readonly label: CopyKey; readonly icon: IconName }>> = {
  configuration: { label: "tab.configuration", icon: "host:settings" },
  runtime: { label: "tab.runtime", icon: "host:open" },
  logs: { label: "tab.logs", icon: "host:history" },
};

function groupModeFromSelectors(selectors: MeshChannelAccount["selectors"]): "all" | "mentions" | "none" {
  if (selectors?.includes("group")) return "all";
  if (selectors?.includes("mentions")) return "mentions";
  return "none";
}

export interface RemoteChannelDetailPaneProps {
  readonly pageProps: ChannelPageProps;
  readonly node: MeshChannelNode;
  readonly account: MeshChannelAccount;
  readonly activeTab: ChannelDetailTab;
  readonly onSelectTab: (tab: ChannelDetailTab) => void;
  readonly narrow: boolean;
  readonly listCollapsed: boolean;
  readonly onReturnToList: () => void;
  readonly onExpandList: () => void;
  readonly onMutated: () => void;
}

export function RemoteChannelDetailPane({
  pageProps,
  node,
  account,
  activeTab,
  onSelectTab,
  narrow,
  listCollapsed,
  onReturnToList,
  onExpandList,
  onMutated,
}: RemoteChannelDetailPaneProps) {
  const { locale, snapshotOnly = false } = pageProps;
  const HostIconButton = useMemo(() => resolveIconButton(), []);
  const panelId = useId();
  const tabRefs = useRef(new Map<RemoteDetailTab, HTMLButtonElement>());
  const [busy, setBusy] = useState(false);
  const lifetime = useRef(new AbortController());

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);

  const availableTabs: readonly RemoteDetailTab[] = snapshotOnly
    ? ["runtime"]
    : ["configuration", "runtime", "logs"];
  const effectiveTab: RemoteDetailTab = availableTabs.includes(activeTab as RemoteDetailTab)
    ? (activeTab as RemoteDetailTab)
    : availableTabs[0]!;

  const title = connectionDisplayName(account, locale);
  const deviceLabel = formatDeviceGroupLabel(node, locale);
  const toggleOp = connectionToggleOperation(account);
  const canMutate = !snapshotOnly && node.online && node.remoteWritable !== false;
  const canToggle = canMutate && (
    account.availableOperations.length === 0 || account.availableOperations.includes(toggleOp)
  );
  const canReconnect = canMutate && (
    account.availableOperations.length === 0 || account.availableOperations.includes("connection.reconnect")
  );
  const showConfigBadge = account.lastErrorCode === "TENANT_IDENTIFICATION_PENDING"
    || account.configurationState !== "ready";
  const configBadgeKey: CopyKey = account.lastErrorCode === "TENANT_IDENTIFICATION_PENDING"
    ? "configuration.tenant-pending"
    : `configuration.${account.configurationState}`;
  const fillTab = effectiveTab === "logs";

  const runAction = async (operation: "connection.enable" | "connection.disable" | "connection.reconnect") => {
    if (busy || !canMutate) return;
    setBusy(true);
    try {
      const result = await runRemoteChannelAction(
        node.nodeId,
        account.connectionToken,
        operation,
        lifetime.current.signal,
      );
      if (!lifetime.current.signal.aborted) {
        notifyResult(pageProps, operation, result.ok, result.code);
        if (result.ok) onMutated();
      }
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

  return (
    <main
      className="cxc-detail-main"
      aria-label={title}
      data-channel-detail-pane={account.connectionToken}
      data-channel-detail-node={node.nodeId}
      data-channel-detail-remote="true"
      data-channel-detail-tab={effectiveTab}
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
              <span className="cxc-detail-device-pill" data-online={node.online ? "true" : "false"}>
                <span className="cxc-device-dot" data-online={node.online ? "true" : "false"} aria-hidden="true" />
                <span>{deviceLabel}</span>
              </span>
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
              const meta = REMOTE_TAB_META[tab];
              const selected = tab === effectiveTab;
              return (
                <button
                  key={tab}
                  id={`${panelId}-tab-${tab}`}
                  ref={el => {
                    if (el === null) tabRefs.current.delete(tab);
                    else tabRefs.current.set(tab, el);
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
        aria-labelledby={availableTabs.length > 1 ? `${panelId}-tab-${effectiveTab}` : undefined}
        data-fill-tab={fillTab ? "true" : undefined}
      >
        <div className="cxc-detail-body-inner" data-fill-tab={fillTab ? "true" : undefined}>
          {!node.online
            ? <p className="cxc-remote-offline-note" role="status">{copy(locale, "device.offline.notice")}</p>
            : null}
          {effectiveTab === "configuration"
            ? (
              <RemoteConnectionConfiguration
                key={`${node.nodeId}:${account.connectionToken}`}
                pageProps={pageProps}
                node={node}
                account={account}
                writable={canMutate}
                onSaved={onMutated}
              />
            )
            : effectiveTab === "runtime"
            ? <RemoteConnectionRuntime node={node} account={account} locale={locale} />
            : (
              <RemoteConnectionLogs
                key={`${node.nodeId}:${account.connectionToken}`}
                node={node}
                account={account}
                pageProps={pageProps}
              />
            )}
        </div>
      </div>
    </main>
  );
}

function RemoteConnectionConfiguration({
  pageProps,
  node,
  account,
  writable,
  onSaved,
}: {
  readonly pageProps: ChannelPageProps;
  readonly node: MeshChannelNode;
  readonly account: MeshChannelAccount;
  readonly writable: boolean;
  readonly onSaved: () => void;
}) {
  const { locale } = pageProps;
  const credentialed = account.adapterKind !== "simulator";
  const schema = useMemo(() => remoteConfigurationSchema(locale, credentialed), [locale, credentialed]);
  const initialGroupMode = groupModeFromSelectors(account.selectors);
  const [draft, setDraft] = useState<Record<string, unknown>>(() => ({
    displayName: account.displayName ?? "",
    groupMode: initialGroupMode,
    ...(credentialed
      ? {
        appId: account.appId ?? "",
        appSecret: "",
        tenantId: account.tenantId ?? "",
      }
      : {}),
  }));
  const [valid, setValid] = useState(true);
  const [busy, setBusy] = useState(false);

  const name = typeof draft.displayName === "string" ? draft.displayName.trim() : "";
  const secret = typeof draft.appSecret === "string" ? draft.appSecret.trim() : "";
  const appId = typeof draft.appId === "string" ? draft.appId.trim() : "";
  const tenantId = typeof draft.tenantId === "string" ? draft.tenantId.trim() : "";
  const dirty = name !== (account.displayName ?? "").trim()
    || draft.groupMode !== initialGroupMode
    || (credentialed && (
      appId !== (account.appId ?? "").trim()
      || tenantId !== (account.tenantId ?? "").trim()
      || secret !== ""
    ));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !writable || !valid || !dirty || name === "") return;
    setBusy(true);
    try {
      const result = await updateRemoteChannelConnection(node.nodeId, account.connectionToken, {
        displayName: name,
        selectors: receiveSelectors(draft.groupMode),
        ...(credentialed
          ? {
            ...(appId === "" ? {} : { appId }),
            ...(secret === "" ? {} : { appSecret: secret }),
            ...(tenantId === "" ? {} : { tenantId }),
          }
          : {}),
      });
      notifyResult(pageProps, "connection.update", result.ok, result.code);
      if (result.ok) {
        setDraft(current => ({ ...current, appSecret: "" }));
        onSaved();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="cxc-channel-form"
      data-channel-page="remote-configuration"
      data-channel-detail={account.connectionToken}
      onSubmit={event => void submit(event)}
    >
      <SchemaForm
        identity={`${node.nodeId}:${account.connectionToken}`}
        schema={schema}
        value={draft}
        locale={locale}
        disabled={busy || !writable}
        onChange={next => {
          setDraft({ ...next.value });
          setValid(next.valid);
        }}
        onValidationChange={next => setValid(next.valid)}
      />
      <div className="cxc-channel-actions">
        <Button variant="primary" type="submit" disabled={busy || !writable || !valid || !dirty || name === ""}>
          {copy(locale, "configuration.save")}
        </Button>
      </div>
    </form>
  );
}

function RemoteConnectionRuntime({
  node,
  account,
  locale,
}: {
  readonly node: MeshChannelNode;
  readonly account: MeshChannelAccount;
  readonly locale: string;
}) {
  const queueItems = [
    {
      id: "inbound",
      label: copy(locale, "status.inbound"),
      value: account.inbound.pending + account.inbound.retrying,
    },
    {
      id: "outbound",
      label: copy(locale, "status.outbound"),
      value: account.outbound.pending + account.outbound.retrying,
    },
    { id: "inbound-failed", label: copy(locale, "status.inbound-failed"), value: account.inbound.deadLetter },
    { id: "outbound-failed", label: copy(locale, "status.outbound-failed"), value: account.outbound.deadLetter },
  ];
  const diagnostics = [
    { id: "node", label: copy(locale, "remote.node-id"), value: formatDeviceGroupLabel(node, locale) },
    { id: "generation", label: copy(locale, "status.generation"), value: account.generation },
    { id: "revision", label: copy(locale, "status.revision"), value: account.lastGoodRevision },
    ...(account.cursorUpdatedAt === undefined ? [] : [{
      id: "cursor",
      label: copy(locale, "status.cursor"),
      value: new Date(account.cursorUpdatedAt).toLocaleString(locale),
    }]),
    ...(account.lastErrorCode === undefined ? [] : [{
      id: "error",
      label: copy(locale, "status.error"),
      value: account.lastErrorCode,
    }]),
  ];
  return (
    <Stack gap="medium" data-channel-page="remote-runtime" data-channel-detail={account.connectionToken}>
      <FieldList
        density="compact"
        items={[
          {
            id: "state",
            label: copy(locale, "status.state"),
            value: (
              <StatusBadge tone={stateTone(account.connectionState)}>
                {stateLabel(locale, account.connectionState)}
              </StatusBadge>
            ),
          },
          {
            id: "configuration",
            label: copy(locale, "status.configuration"),
            value: account.lastErrorCode === "TENANT_IDENTIFICATION_PENDING"
              ? copy(locale, "configuration.tenant-pending")
              : configurationLabel(locale, account.configurationState),
          },
          ...queueItems,
        ]}
      />
      <Disclosure summary={copy(locale, "diagnostics")}>
        <FieldList density="compact" items={diagnostics} />
      </Disclosure>
    </Stack>
  );
}

function RemoteConnectionLogs({
  node,
  account,
  pageProps,
}: {
  readonly node: MeshChannelNode;
  readonly account: MeshChannelAccount;
  readonly pageProps: ChannelPageProps;
}) {
  const { locale } = pageProps;
  const [entries, setEntries] = useState<readonly ChannelManagerLogEntryV2[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const requestRef = useRef(0);
  const canQuery = node.online && node.remoteWritable !== false;

  const load = async (next?: string) => {
    if (!canQuery) return;
    const id = ++requestRef.current;
    setLoading(true);
    try {
      const page = await queryRemoteChannelLogs(node.nodeId, account.connectionToken, {
        limit: 25,
        ...(next === undefined ? {} : { cursor: next }),
      });
      if (requestRef.current !== id) return;
      setEntries(current =>
        next === undefined
          ? page.entries
          : [...new Map([...current, ...page.entries].map(entry => [entry.entryId, entry])).values()]
      );
      setCursor(page.nextCursor);
      setFailed(false);
    } catch {
      if (requestRef.current === id) setFailed(true);
    } finally {
      if (requestRef.current === id) setLoading(false);
    }
  };

  useEffect(() => {
    if (canQuery) void load();
    return () => {
      requestRef.current += 1;
    };
  }, [node.nodeId, account.connectionToken, canQuery]);

  const needle = searchText(query);
  const filtered = entries.filter(entry =>
    searchText([
      logEventLabel(locale, entry.event),
      entry.event,
      entry.code,
      entry.occurredAt,
    ].join(" ")).includes(needle)
  );

  return (
    <Stack fill gap="small" data-channel-page="remote-logs" data-channel-detail={account.connectionToken}>
      <FilterToolbar
        aria-label={copy(locale, "logs")}
        search={
          <SearchField
            value={query}
            onChange={setQuery}
            clearable
            clearLabel={copy(locale, "search.clear")}
            placeholder={copy(locale, "search.logs")}
            aria-label={copy(locale, "search.logs")}
          />
        }
        actions={
          <Button
            presentation="icon"
            aria-label={copy(locale, "logs.refresh")}
            title={copy(locale, "logs.refresh")}
            disabled={!canQuery || loading}
            onClick={() => void load()}
          >
            <Icon name="refresh" />
          </Button>
        }
      />
      <div className="cxc-channel-results" aria-busy={loading}>
        {filtered.length === 0
          ? (
            <EmptyState
              title={copy(
                locale,
                !canQuery
                  ? "logs.unavailable"
                  : loading
                  ? "logs.loading"
                  : failed
                  ? "logs.failed"
                  : needle === ""
                  ? "logs.empty"
                  : "logs.no-match",
              )}
            />
          )
          : filtered.map(entry => (
            <Card key={entry.entryId} as="article" className="cxc-channel-log-entry" data-level={entry.level}>
              <span className="cxc-channel-log-icon">
                <Icon name={entry.level === "error" || entry.level === "warn" ? "health" : "host:clock"} />
              </span>
              <Stack gap="small" className="cxc-channel-log-copy">
                <Stack direction="row" align="center" justify="space-between" wrap gap="small">
                  <Text as="span">{logEventLabel(locale, entry.event)}</Text>
                  <StatusBadge
                    tone={entry.level === "error" ? "danger" : entry.level === "warn" ? "warning" : "neutral"}
                  >
                    {copy(locale, `logs.level.${entry.level}`)}
                  </StatusBadge>
                </Stack>
                <div className="cxc-channel-log-meta">
                  <time dateTime={entry.occurredAt}>
                    {new Date(entry.occurredAt).toLocaleString(locale, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </time>
                  {entry.code ? <code>{entry.code}</code> : null}
                </div>
              </Stack>
            </Card>
          ))}
      </div>
      {cursor === undefined ? null : (
        <div className="cxc-channel-actions">
          <Button disabled={loading || !canQuery} onClick={() => void load(cursor)}>
            {copy(locale, loading ? "logs.loading-more" : "logs.load-more")}
          </Button>
        </div>
      )}
    </Stack>
  );
}
