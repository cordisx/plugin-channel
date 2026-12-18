import type { ChannelManagerLogEntryV2 } from "@cordisx/protocol/channel-manager/v2";
import {
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "cordisx/react";
import {
  Button,
  Card,
  Disclosure,
  EmptyState,
  FieldList,
  FilterToolbar,
  Icon,
  type IconName,
  SchemaForm,
  SearchField,
  Stack,
  StatusBadge,
  Text,
} from "cordisx/ui";
import { useAutoRevalidate } from "../auto-revalidate.js";
import type { DetailFormActions } from "../connection-form-actions.js";
import { remoteConfigurationSchema } from "../forms.js";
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
import { configurationLabel, logEventLabel, searchText, stateTone } from "../presentation.js";
import { type ChannelDetailTab, connectionDisplayName, connectionToggleOperation } from "../workspace-model.js";
import {
  DetailAccountAvatar,
  DetailBackToChatButton,
  DetailDeviceIndicator,
  DetailHeaderActions,
  DetailLeadingNavButton,
} from "./detail-header.js";

type RemoteDetailTab = Exclude<ChannelDetailTab, "sessions">;

const REMOTE_TAB_META: Readonly<Record<RemoteDetailTab, { readonly label: CopyKey; readonly icon: IconName }>> = {
  configuration: { label: "tab.configuration", icon: "host:settings" },
  runtime: { label: "tab.runtime", icon: "host:open" },
  logs: { label: "tab.logs", icon: "host:history" },
};

const IDLE_FORM_ACTIONS: DetailFormActions = {
  canReset: false,
  canSave: false,
  busy: false,
  onReset: () => {},
  onSave: () => {},
};

function groupModeFromSelectors(selectors: MeshChannelAccount["selectors"]): "all" | "mentions" | "none" {
  if (selectors?.includes("group")) return "all";
  if (selectors?.includes("mentions")) return "mentions";
  return "none";
}

function initialRemoteDraft(account: MeshChannelAccount, credentialed: boolean): Record<string, unknown> {
  return {
    displayName: account.displayName ?? "",
    groupMode: groupModeFromSelectors(account.selectors),
    ...(credentialed
      ? {
        appId: account.appId ?? "",
        appSecret: "",
        tenantId: account.tenantId ?? "",
      }
      : {}),
  };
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
  readonly onBackToChat?: (() => void) | undefined;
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
  onBackToChat,
}: RemoteChannelDetailPaneProps) {
  const { locale, snapshotOnly = false } = pageProps;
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

  const scopeKey = `${node.nodeId}:${account.connectionToken}:${effectiveTab}`;
  const [scopedFormActions, setScopedFormActions] = useState<{
    readonly scope: string;
    readonly actions: DetailFormActions | undefined;
  }>({ scope: scopeKey, actions: undefined });

  const handleFormActionsChange = useCallback((next: DetailFormActions | undefined) => {
    setScopedFormActions(current => {
      if (next === undefined && current.scope !== scopeKey) return current;
      return { scope: scopeKey, actions: next };
    });
  }, [scopeKey]);

  const formActions = scopedFormActions.scope === scopeKey ? scopedFormActions.actions : undefined;

  const title = connectionDisplayName(account, locale);
  const toggleOp = connectionToggleOperation(account);
  const canMutate = !snapshotOnly && node.online && node.remoteWritable !== false;
  const canToggle = canMutate && (
    account.availableOperations.length === 0 || account.availableOperations.includes(toggleOp)
  );
  const headerFormActions = effectiveTab === "configuration" && canMutate
    ? (formActions ?? IDLE_FORM_ACTIONS)
    : undefined;
  const fillTab = effectiveTab === "logs";

  const runAction = async (operation: "connection.enable" | "connection.disable") => {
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

  return (
    <main
      className="cxc-detail-main"
      aria-label={title}
      data-channel-detail-pane={account.connectionToken}
      data-channel-detail-node={node.nodeId}
      data-channel-detail-remote="true"
      data-channel-pane-mode="settings"
      data-channel-detail-tab={effectiveTab}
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
            <DetailDeviceIndicator node={node} locale={locale} />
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
                onFormActionsChange={handleFormActionsChange}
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
  onFormActionsChange,
}: {
  readonly pageProps: ChannelPageProps;
  readonly node: MeshChannelNode;
  readonly account: MeshChannelAccount;
  readonly writable: boolean;
  readonly onSaved: () => void;
  readonly onFormActionsChange: (actions: DetailFormActions | undefined) => void;
}) {
  const { locale } = pageProps;
  const credentialed = account.adapterKind !== "simulator";
  const schema = useMemo(() => remoteConfigurationSchema(locale, credentialed), [locale, credentialed]);
  const initialGroupMode = groupModeFromSelectors(account.selectors);
  const [draft, setDraft] = useState<Record<string, unknown>>(() => initialRemoteDraft(account, credentialed));
  const [resetVersion, setResetVersion] = useState(0);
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
  const canReset = !busy && writable && dirty;
  const canSave = !busy && writable && valid && dirty && name !== "";

  const resetDraft = () => {
    if (!canReset) return;
    setDraft(initialRemoteDraft(account, credentialed));
    setValid(true);
    setResetVersion(value => value + 1);
  };

  const save = async () => {
    if (!canSave) return;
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

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void save();
  };

  const resetRef = useRef(resetDraft);
  resetRef.current = resetDraft;
  const saveRef = useRef(() => void save());
  saveRef.current = () => void save();
  const reportRef = useRef(onFormActionsChange);
  reportRef.current = onFormActionsChange;

  useEffect(() => {
    if (!writable) {
      reportRef.current(undefined);
      return;
    }
    reportRef.current({
      canReset,
      canSave,
      busy,
      onReset: () => resetRef.current(),
      onSave: () => saveRef.current(),
    });
  }, [writable, canReset, canSave, busy]);

  useEffect(() => () => {
    reportRef.current(undefined);
  }, []);

  const formIdentity = resetVersion === 0
    ? `${node.nodeId}:${account.connectionToken}`
    : `${node.nodeId}:${account.connectionToken}:${resetVersion}`;

  return (
    <form
      className="cxc-channel-form"
      data-channel-page="remote-configuration"
      data-channel-detail={account.connectionToken}
      onSubmit={submit}
    >
      <SchemaForm
        identity={formIdentity}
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
  const inFlightRef = useRef(false);
  const canQuery = node.online && node.remoteWritable !== false;

  const load = useCallback(async (next?: string, silent = false) => {
    if (!canQuery) return;
    if (silent && inFlightRef.current) return;
    const id = ++requestRef.current;
    inFlightRef.current = true;
    if (!silent) setLoading(true);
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
      if (requestRef.current === id && !silent) setFailed(true);
    } finally {
      if (requestRef.current === id) {
        inFlightRef.current = false;
        if (!silent) setLoading(false);
      }
    }
  }, [canQuery, node.nodeId, account.connectionToken]);

  useEffect(() => {
    if (canQuery) void load();
    return () => {
      requestRef.current += 1;
      inFlightRef.current = false;
    };
  }, [load, canQuery]);

  useAutoRevalidate(canQuery, () => void load(undefined, true));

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
              action={failed && canQuery
                ? <Button onClick={() => void load()}>{copy(locale, "configuration.retry")}</Button>
                : undefined}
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
