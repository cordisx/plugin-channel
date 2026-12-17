import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const publicReact = pathToFileURL(require.resolve("cordisx/react")).href;
const publicJsxRuntime = pathToFileURL(require.resolve("cordisx/react/jsx-runtime")).href;
const publicUi = pathToFileURL(require.resolve("cordisx/ui")).href;
const react = pathToFileURL(require.resolve("react")).href;
const jsxRuntime = pathToFileURL(require.resolve("react/jsx-runtime")).href;

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith(".css?inline")) {
      return { url: "channel-workspace-test:inline.css", shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "channel-workspace-test:inline.css") {
      return { format: "module", shortCircuit: true, source: `export default "";` };
    }
    if (url === publicReact) {
      return {
        format: "module",
        shortCircuit: true,
        source: `export * from ${JSON.stringify(react)};
          export function defineReactPage(component) { return () => component; }`,
      };
    }
    if (url === publicJsxRuntime) {
      return {
        format: "module",
        shortCircuit: true,
        source: `export * from ${JSON.stringify(jsxRuntime)};`,
      };
    }
    if (url === publicUi) {
      return {
        format: "module",
        shortCircuit: true,
        source: `import { createElement } from ${JSON.stringify(react)};
          export function Button({ children, variant, presentation, ...rest }) {
            return createElement("button", { type: "button", "data-variant": variant, "data-presentation": presentation, ...rest }, children);
          }
          export function Card({ as = "div", children, ...rest }) {
            return createElement(as, rest, children);
          }
          export function Disclosure({ summary, children }) {
            return createElement("details", null, createElement("summary", null, summary), children);
          }
          export function EmptyState({ title, description, action }) {
            return createElement("div", { "data-empty-state": "true" }, title, description, action);
          }
          export function FieldList({ items = [] }) {
            return createElement("dl", { "data-field-list": "true" }, items.map(item =>
              createElement("div", { key: item.id, "data-field-id": item.id }, createElement("dt", null, item.label), createElement("dd", null, item.value))
            ));
          }
          export function FilterToolbar({ search, actions, ...rest }) {
            return createElement("div", { "data-filter-toolbar": "true", ...rest }, search, actions);
          }
          export function Heading({ level = 2, children, ...rest }) {
            return createElement("h" + level, rest, children);
          }
          export function Icon({ name, ...rest }) {
            return createElement("span", { "data-icon": name, ...rest });
          }
          export function IdentityVisual({ icon, avatar, size }) {
            return createElement("span", { "data-identity-visual": "true", "data-size": size, "data-has-avatar": avatar ? "true" : "false" });
          }
          export function SchemaForm({ identity }) {
            return createElement("div", { "data-schema-form": identity });
          }
          export function SearchField({ value, placeholder, ...rest }) {
            return createElement("input", { type: "search", value, readOnly: true, placeholder, "aria-label": rest["aria-label"] });
          }
          export function Select({ value, options = [], ...rest }) {
            return createElement("select", { value, readOnly: true, "aria-label": rest["aria-label"] }, options.map(opt =>
              createElement("option", { key: opt.value, value: opt.value }, opt.label)
            ));
          }
          export function Stack({ children, fill, direction, align, justify, wrap, gap, ...rest }) {
            return createElement("div", { ...(fill ? { "data-fill": "true" } : {}), ...rest }, children);
          }
          export function StatusBadge({ tone, children, ...rest }) {
            return createElement("span", { "data-badge-tone": tone, ...rest }, children);
          }
          export function Text({ as = "span", children, ...rest }) {
            return createElement(as, rest, children);
          }
          export function WorkspaceColumns(props) {
            if (!globalThis.__channelEnableWorkspaceColumns) return null;
            return createElement("div", { "data-host-workspace-columns": "true", "data-middle-collapsible": String(Boolean(props.middleCollapsible)) }, props.middle, props.main);
          }`,
      };
    }
    return next(url, context);
  },
});

const workspaceModel = await import("../dist/workspace-model.js");
const { ChannelList } = await import("../dist/pages/list.js");
const { ChannelSidebar } = await import("../dist/pages/channel-sidebar.js");
const { ChannelDetailPane } = await import("../dist/pages/channel-detail-pane.js");
const { ChannelConversationCatalog } = await import("../dist/conversation-catalog.js");
const { apply } = await import("../dist/channel.js");
hooks.deregister();

const sampleAccounts = [
  {
    connectionToken: "conn-feishu-1",
    adapterKind: "feishu",
    displayName: "CordisX Channel 联调",
    accountName: "Bot One",
    connectionState: "ready",
    configurationState: "ready",
    implementationStatus: "implemented",
    generation: 2,
    lastGoodRevision: 5,
    inbound: { pending: 1, retrying: 0, deadLetter: 0 },
    outbound: { pending: 0, retrying: 0, deadLetter: 0 },
    availableOperations: ["connection.update", "connection.disable", "connection.reconnect", "logs.query"],
  },
  {
    connectionToken: "conn-lark-2",
    adapterKind: "lark",
    displayName: "Ops Alerts",
    connectionState: "disabled",
    configurationState: "incomplete",
    implementationStatus: "implemented",
    generation: 1,
    lastGoodRevision: 3,
    inbound: { pending: 0, retrying: 0, deadLetter: 0 },
    outbound: { pending: 0, retrying: 0, deadLetter: 0 },
    availableOperations: ["connection.update", "connection.enable"],
  },
  {
    connectionToken: "conn-pending-3",
    adapterKind: "feishu",
    displayName: "Pending Bot",
    connectionState: "unavailable",
    configurationState: "incomplete",
    lastErrorCode: "TENANT_IDENTIFICATION_PENDING",
    implementationStatus: "implemented",
    generation: 1,
    lastGoodRevision: 1,
    inbound: { pending: 0, retrying: 0, deadLetter: 0 },
    outbound: { pending: 0, retrying: 0, deadLetter: 0 },
    availableOperations: [],
  },
];

function createManager(accounts = sampleAccounts, extras = {}) {
  const snapshot = {
    contract: "cordisx.channel-runtime-snapshot/v3",
    schemaVersion: 3,
    profileId: "profile-1",
    hostGeneration: "gen-1",
    revision: 10,
    observedAt: "2026-01-01T00:00:00.000Z",
    accounts,
    bindings: [],
    pendingAuthorizations: [],
    availableOperations: ["target.credential.capture.create", "target.connection.create.simulator"],
    ...extras.snapshotOverrides,
  };
  return {
    snapshot: () => snapshot,
    subscribe: () => ({ dispose() {} }),
    issue: async () => ({ status: "unavailable" }),
    execute: async request => {
      extras.onExecute?.(request);
      return { status: "applied", revision: snapshot.revision + 1 };
    },
    queryLogs: async () => ({ entries: [] }),
    exportLogs: async () => ({ status: "created" }),
    ...extras.methods,
  };
}

function basePageProps(manager, overrides = {}) {
  return {
    routeId: "channel:settings",
    params: {},
    signal: new AbortController().signal,
    navigation: { navigate: async () => {}, back: async () => {} },
    localization: { getSnapshot: () => ({ locale: "zh-CN" }) },
    controls: { setHeaderActionLabel() {} },
    manager,
    notifications: { show() {} },
    conversations: new ChannelConversationCatalog(),
    locale: "zh-CN",
    summaryAvailable: false,
    snapshotOnly: false,
    configurationOnly: false,
    ...overrides,
  };
}

test("workspace model auto-selects first connection, respects explicit/stored selection, and handles empty list", () => {
  assert.equal(
    workspaceModel.resolveSelectedConnectionToken(sampleAccounts, undefined, undefined),
    "conn-feishu-1",
  );
  assert.equal(
    workspaceModel.resolveSelectedConnectionToken(sampleAccounts, "conn-lark-2", "conn-feishu-1"),
    "conn-lark-2",
  );
  assert.equal(
    workspaceModel.resolveSelectedConnectionToken(sampleAccounts, "removed-token", "conn-lark-2"),
    "conn-lark-2",
  );
  assert.equal(
    workspaceModel.resolveSelectedConnectionToken(sampleAccounts, "removed-token", "also-removed"),
    "conn-feishu-1",
  );
  assert.equal(workspaceModel.resolveSelectedConnectionToken([], undefined, "conn-feishu-1"), undefined);
});

test("workspace model filters accounts by display name, platform, state label, and state filter", () => {
  assert.equal(workspaceModel.filterChannelAccounts(sampleAccounts, "zh-CN", "", "all").length, 3);
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(sampleAccounts, "zh-CN", "联调", "all").map(a => a.connectionToken),
    ["conn-feishu-1"],
  );
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(sampleAccounts, "zh-CN", "飞书", "all").map(a => a.connectionToken),
    ["conn-feishu-1", "conn-pending-3"],
  );
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(sampleAccounts, "zh-CN", "待识别租户", "all").map(a => a.connectionToken),
    ["conn-pending-3"],
  );
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(sampleAccounts, "zh-CN", "", "disabled").map(a => a.connectionToken),
    ["conn-lark-2"],
  );
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(sampleAccounts, "zh-CN", "lark", "disabled").map(a => a.connectionToken),
    ["conn-lark-2"],
  );
  assert.equal(workspaceModel.filterChannelAccounts(sampleAccounts, "zh-CN", "nomatch", "all").length, 0);
});

test("workspace model enforces visible tabs and status formatting across presentation modes", () => {
  assert.deepEqual(workspaceModel.visibleDetailTabs(sampleAccounts[0], {}), [
    "configuration",
    "runtime",
    "logs",
    "sessions",
  ]);
  assert.deepEqual(workspaceModel.visibleDetailTabs(sampleAccounts[0], { snapshotOnly: true }), ["runtime"]);
  assert.deepEqual(workspaceModel.visibleDetailTabs(sampleAccounts[0], { configurationOnly: true }), [
    "configuration",
    "runtime",
  ]);
  assert.deepEqual(workspaceModel.visibleDetailTabs(sampleAccounts[2], { configurationOnly: true }), ["runtime"]);
  assert.deepEqual(
    workspaceModel.visibleDetailTabs(sampleAccounts[2], { configurationOnly: true, pendingResolution: true }),
    ["configuration", "runtime"],
  );
  assert.equal(workspaceModel.resolveDetailTab(["runtime"], "logs"), "runtime");
  assert.equal(workspaceModel.resolveDetailTab(["configuration", "runtime"], "runtime"), "runtime");

  assert.equal(workspaceModel.connectionSummaryText(sampleAccounts[0], "zh-CN"), "飞书 · 已连接");
  assert.equal(workspaceModel.connectionSummaryText(sampleAccounts[2], "zh-CN"), "飞书 · 待识别租户 ID");
  assert.equal(workspaceModel.connectionStatusTone(sampleAccounts[0]), "ready");
  assert.equal(workspaceModel.connectionStatusTone(sampleAccounts[1]), "inactive");
  assert.equal(workspaceModel.connectionStatusTone(sampleAccounts[2]), "retrying");
  assert.equal(workspaceModel.connectionToggleOperation(sampleAccounts[0]), "connection.disable");
  assert.equal(workspaceModel.connectionToggleOperation(sampleAccounts[1]), "connection.enable");
});

test("workspace selection storage persists and safely ignores malformed entries", () => {
  const map = new Map();
  const storage = {
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
  };
  workspaceModel.writeStoredSelection({ connectionToken: "conn-lark-2", tab: "logs" }, storage);
  assert.deepEqual(workspaceModel.readStoredSelection(storage), { connectionToken: "conn-lark-2", tab: "logs" });

  map.set("cordisx.channel.workspace.selection/v1", "{bad json");
  assert.deepEqual(workspaceModel.readStoredSelection(storage), {});

  map.set("cordisx.channel.workspace.selection/v1", JSON.stringify({ connectionToken: "c1", tab: "invalid" }));
  assert.deepEqual(workspaceModel.readStoredSelection(storage), { connectionToken: "c1" });
});

test("ChannelList renders master-detail split layout with Host WorkspaceColumns and auto-selects first connection", () => {
  globalThis.__channelEnableWorkspaceColumns = true;
  try {
    const manager = createManager();
    const html = renderToStaticMarkup(createElement(ChannelList, basePageProps(manager)));
    assert.match(html, /data-channel-page="workspace"/);
    assert.match(html, /data-host-workspace-columns="true"/);
    assert.match(html, /data-channel-sidebar="true"/);
    assert.match(html, /data-channel-detail-pane="conn-feishu-1"/);
    assert.match(html, /data-selected="true" data-connection-token="conn-feishu-1"/);
    assert.match(html, /CordisX Channel 联调/);
    assert.match(html, /飞书 · 已连接/);
    assert.match(html, /data-channel-tab="configuration"/);
    assert.match(html, /data-channel-tab="runtime"/);
    assert.match(html, /data-channel-tab="logs"/);
    assert.match(html, /data-channel-tab="sessions"/);
    assert.match(html, /data-channel-action="connection\.disable"/);
    assert.match(html, /data-channel-action="connection\.reconnect"/);
    // When WorkspaceColumns hosts the header, no duplicate inline sidebar header is rendered.
    assert.doesNotMatch(html, /cxc-sidebar-header"/);
  } finally {
    delete globalThis.__channelEnableWorkspaceColumns;
  }
});

test("ChannelList respects explicit connectionToken param and renders clean empty onboarding state when 0 connections", () => {
  globalThis.__channelEnableWorkspaceColumns = true;
  try {
    const manager = createManager();
    const selectedHtml = renderToStaticMarkup(
      createElement(ChannelList, basePageProps(manager, { params: { connectionToken: "conn-lark-2" } })),
    );
    assert.match(selectedHtml, /data-channel-detail-pane="conn-lark-2"/);
    assert.match(selectedHtml, /data-channel-action="connection\.enable"/);

    const emptyManager = createManager([]);
    const emptyHtml = renderToStaticMarkup(createElement(ChannelList, basePageProps(emptyManager)));
    assert.match(emptyHtml, /data-channel-detail-pane="empty"/);
    assert.match(emptyHtml, /暂无渠道连接/);
    assert.match(emptyHtml, /新建渠道/);
    // Hide search/filter clutter when there are zero connections.
    assert.doesNotMatch(emptyHtml, /data-channel-sidebar-controls="true"/);
  } finally {
    delete globalThis.__channelEnableWorkspaceColumns;
  }
});

test("ChannelList enforces read-only snapshot-only and restricted configuration-only detail panes", () => {
  globalThis.__channelEnableWorkspaceColumns = true;
  try {
    const manager = createManager();
    const snapshotHtml = renderToStaticMarkup(
      createElement(ChannelList, basePageProps(manager, { snapshotOnly: true })),
    );
    assert.match(snapshotHtml, /data-channel-detail-tab="runtime"/);
    assert.doesNotMatch(snapshotHtml, /data-channel-detail-tabs="true"/);
    assert.doesNotMatch(snapshotHtml, /data-channel-action=/);

    const configManager = createManager(sampleAccounts, {
      methods: {
        configurationPresentationCapabilities: () => ({
          contract: "cordisx.channel-manager-configuration-presentation-capabilities/v1",
          schemaVersion: 1,
          mode: "configuration-only",
        }),
        mountConnectionConfigurationForm() {},
      },
    });
    const configHtml = renderToStaticMarkup(
      createElement(ChannelList, basePageProps(configManager, { configurationOnly: true })),
    );
    assert.match(configHtml, /data-channel-tab="configuration"/);
    assert.match(configHtml, /data-channel-tab="runtime"/);
    assert.doesNotMatch(configHtml, /data-channel-tab="logs"/);
    assert.doesNotMatch(configHtml, /data-channel-tab="sessions"/);
    assert.doesNotMatch(configHtml, /data-channel-action=/);
  } finally {
    delete globalThis.__channelEnableWorkspaceColumns;
  }
});

test("ChannelSidebar renders inline header when headerHosted is false and clear-filter CTA on no search matches", () => {
  const inlineHtml = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [],
      totalCount: 2,
      selectedToken: "conn-feishu-1",
      locale: "zh-CN",
      query: "nonexistent",
      onQueryChange() {},
      stateFilter: "all",
      onStateFilterChange() {},
      headerHosted: false,
      canCreate: true,
      onCreate() {},
      canOpenSettings: true,
      settingsLabelKey: "settings.title",
      onOpenSettings() {},
      onSelect() {},
      onCollapseList() {},
    }),
  );
  assert.match(inlineHtml, /cxc-sidebar-header/);
  assert.match(inlineHtml, /没有匹配的连接/);
  assert.match(inlineHtml, /清除筛选/);
});

test("ChannelDetailPane renders narrow back button, desktop expand button, and embedded child body without duplicate styles", () => {
  const manager = createManager();
  const narrowHtml = renderToStaticMarkup(
    createElement(ChannelDetailPane, {
      pageProps: basePageProps(manager),
      snapshot: manager.snapshot(),
      account: sampleAccounts[0],
      activeTab: "runtime",
      availableTabs: ["configuration", "runtime", "logs", "sessions"],
      onSelectTab() {},
      narrow: true,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      canCreate: true,
      allowConnectionControl: true,
      allowConnectionReconnect: true,
    }),
  );
  assert.match(narrowHtml, /data-icon="host:back"/);
  assert.match(narrowHtml, /data-field-list="true"/);
  assert.doesNotMatch(narrowHtml, /<style>/);

  const collapsedHtml = renderToStaticMarkup(
    createElement(ChannelDetailPane, {
      pageProps: basePageProps(manager),
      snapshot: manager.snapshot(),
      account: sampleAccounts[0],
      activeTab: "configuration",
      availableTabs: ["configuration", "runtime", "logs", "sessions"],
      onSelectTab() {},
      narrow: false,
      listCollapsed: true,
      onReturnToList() {},
      onExpandList() {},
      canCreate: true,
      allowConnectionControl: true,
      allowConnectionReconnect: true,
    }),
  );
  assert.match(collapsedHtml, /data-icon="host:sidebar-expand"/);
  assert.doesNotMatch(collapsedHtml, /<style>/);
});

test("settings page metadata declares contentInset none for edge-to-edge split layout", () => {
  const pages = new Map();
  const effects = [];
  const ctx = {
    i18n: { define() {} },
    notifications: {},
    channelManager: {
      forOwnService() {
        return createManager();
      },
    },
    pages: {
      register(metadata) {
        pages.set(metadata.id, metadata);
        return () => pages.delete(metadata.id);
      },
    },
    routes: { register() {} },
    commands: { register() {} },
    managerContent: { replaceProjection: () => () => {} },
    effect: setup => effects.push(setup()),
    slots: { register() {} },
  };
  try {
    apply(ctx);
    assert.equal(pages.get("settings").contentInset, "none");
  } finally {
    for (const dispose of effects.reverse()) dispose();
  }
});
