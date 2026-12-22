import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
            return createElement("div", { "data-host-workspace-columns": "true", "data-middle-collapsible": String(Boolean(props.middleCollapsible)), "data-narrow-view": props.narrowView }, props.middle, props.main);
          }`,
      };
    }
    return next(url, context);
  },
});

const workspaceModel = await import("../dist/workspace-model.js");
const hostWorkspace = await import("../dist/host-workspace.js");
const autoRevalidate = await import("../dist/auto-revalidate.js");
const formActions = await import("../dist/connection-form-actions.js");
const { ChannelList } = await import("../dist/pages/list.js");
const { ChannelSidebar } = await import("../dist/pages/channel-sidebar.js");
const { ChannelDetailPane } = await import("../dist/pages/channel-detail-pane.js");
const { ChannelConversationCatalog } = await import("../dist/conversation-catalog.js");
const { apply } = await import("../dist/channel.js");
hooks.deregister();

function extractDetailHeader(html) {
  const match = html.match(/<header class="cxc-detail-header">[\s\S]*?<\/header>/);
  assert.ok(match, "expected detail header in rendered HTML");
  return match[0];
}

function extractDetailBody(html) {
  const match = html.match(/<div[^>]*class="cxc-detail-body"[\s\S]*$/);
  assert.ok(match, "expected detail body in rendered HTML");
  return match[0];
}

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

test("workspace model filters accounts by display name, accountName, appId, platform, state label, and state filter", () => {
  const accountsWithAppId = [
    { ...sampleAccounts[0], appId: "cli_a999_feishu" },
    sampleAccounts[1],
    sampleAccounts[2],
  ];
  assert.equal(workspaceModel.filterChannelAccounts(accountsWithAppId, "zh-CN", "", "all").length, 3);
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(accountsWithAppId, "zh-CN", "联调", "all").map(a => a.connectionToken),
    ["conn-feishu-1"],
  );
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(accountsWithAppId, "zh-CN", "Bot One", "all").map(a => a.connectionToken),
    ["conn-feishu-1"],
  );
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(accountsWithAppId, "zh-CN", "cli_a999", "all").map(a => a.connectionToken),
    ["conn-feishu-1"],
  );
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(accountsWithAppId, "zh-CN", "飞书", "all").map(a => a.connectionToken),
    ["conn-feishu-1", "conn-pending-3"],
  );
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(accountsWithAppId, "en", "飞书", "all").map(a => a.connectionToken),
    ["conn-feishu-1", "conn-pending-3"],
  );
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(accountsWithAppId, "zh-CN", "待识别租户", "all").map(a => a.connectionToken),
    ["conn-pending-3"],
  );
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(accountsWithAppId, "zh-CN", "", "disabled").map(a => a.connectionToken),
    ["conn-lark-2"],
  );
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(accountsWithAppId, "zh-CN", "", "error").map(a => a.connectionToken),
    ["conn-pending-3"],
  );
  assert.deepEqual(
    workspaceModel.filterChannelAccounts(accountsWithAppId, "zh-CN", "lark", "disabled").map(a => a.connectionToken),
    ["conn-lark-2"],
  );
  assert.equal(workspaceModel.filterChannelAccounts(accountsWithAppId, "zh-CN", "nomatch", "all").length, 0);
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

  workspaceModel.writeCollapsedDevices({ "node-a": true, "node-b": false }, storage);
  assert.deepEqual(workspaceModel.readCollapsedDevices(storage), { "node-a": true });
  map.set("cordisx.channel.workspace.collapsed-devices/v1", "{bad");
  assert.deepEqual(workspaceModel.readCollapsedDevices(storage), {});

  workspaceModel.writeHiddenNodeIds(["node-a", "node-b", "node-a", " "], storage);
  assert.deepEqual(workspaceModel.readHiddenNodeIds(storage), ["node-a", "node-b"]);
  map.set(workspaceModel.HIDDEN_NODES_STORAGE_KEY, "{bad");
  assert.deepEqual(workspaceModel.readHiddenNodeIds(storage), []);
});

test("createChannelHeaderBridge binds toggle-search and openCreate dynamically and disposes cleanly", () => {
  const registered = new Map();
  let disposedCount = 0;
  const commands = {
    register(meta, handler) {
      registered.set(meta.id, { meta, handler });
      return () => {
        registered.delete(meta.id);
        disposedCount += 1;
      };
    },
  };
  const bridge = hostWorkspace.createChannelHeaderBridge(commands, { namespace: "channel", key: "search.connections" });
  assert.equal(registered.size, 0);
  assert.equal(bridge.tryOpenCreate(), false);

  let toggled = 0;
  let created = 0;
  const unbind = bridge.bind({
    toggleSearch: () => {
      toggled += 1;
    },
    openCreate: () => {
      created += 1;
      return true;
    },
  });
  assert.equal(registered.has("toggle-search"), true);
  registered.get("toggle-search").handler();
  assert.equal(toggled, 1);
  assert.equal(bridge.tryOpenCreate(), true);
  assert.equal(created, 1);

  unbind();
  assert.equal(registered.has("toggle-search"), false);
  assert.equal(disposedCount, 1);
  assert.equal(bridge.tryOpenCreate(), false);
  bridge.dispose();
});

test("ChannelList renders full-width 2-column IM-first chat workspace (no middle column), 2-level tree for multi-bot single device, and 1-level flattened tree for single-bot single device", () => {
  globalThis.__channelEnableWorkspaceColumns = true;
  try {
    const manager = createManager();
    const html = renderToStaticMarkup(createElement(ChannelList, basePageProps(manager)));
    assert.match(html, /data-channel-page="workspace"/);
    assert.match(html, /data-view="detail"/);
    assert.match(html, /data-host-workspace-columns="true"/);
    assert.match(html, /data-narrow-view="main"/);
    assert.match(html, /data-channel-sidebar="true"/);
    assert.match(html, /data-channel-tree-depth="2"/);
    assert.match(html, /data-channel-detail-pane="conn-feishu-1"/);
    assert.match(html, /data-channel-pane-mode="chat"/);
    assert.doesNotMatch(html, /data-channel-chat-conversations="true"/);
    assert.match(html, /data-channel-chat-stage="true"/);
    assert.match(html, /data-channel-open-settings="true"/);
    assert.match(html, /data-channel-bot-group="true"[^>]*data-connection-token="conn-feishu-1"/);
    assert.match(html, /data-channel-bot-settings="conn-feishu-1"/);
    assert.match(html, /aria-label="分组操作"/);
    assert.match(html, /CordisX Channel 联调/);
    // Full platform + state is provided in the compact bot tooltip (no bloated 2-line card subtitle).
    assert.match(html, /title="CordisX Channel 联调 · 飞书 · 已连接"/);
    assert.doesNotMatch(html, /cxc-connection-summary/);
    // Search/filter drawer is collapsed by default (opened via header search icon).
    assert.doesNotMatch(html, /data-channel-sidebar-search="true"/);
    // Zero manual refresh buttons anywhere in the IM-first workspace.
    assert.doesNotMatch(html, /data-icon="host:refresh"/);
    assert.doesNotMatch(html, /data-icon="refresh"/);
    // When WorkspaceColumns hosts the header, no duplicate inline sidebar header is rendered.
    assert.doesNotMatch(html, /cxc-sidebar-header"/);

    // Single-device, single-bot flattens to 1-level sidebar tree while retaining right-pane settings gear.
    const singleBotHtml = renderToStaticMarkup(
      createElement(ChannelList, basePageProps(createManager([sampleAccounts[0]]))),
    );
    assert.match(singleBotHtml, /data-channel-tree-depth="1"/);
    assert.doesNotMatch(singleBotHtml, /data-device-group=/);
    assert.doesNotMatch(singleBotHtml, /data-channel-bot-group="true"/);
    assert.match(singleBotHtml, /data-channel-open-settings="true"/);

    // Single incomplete bot still auto-opens Settings cleanly.
    const singleIncompleteHtml = renderToStaticMarkup(
      createElement(ChannelList, basePageProps(createManager([sampleAccounts[1]]))),
    );
    assert.match(singleIncompleteHtml, /data-channel-tree-depth="1"/);
    assert.match(singleIncompleteHtml, /data-channel-pane-mode="settings"/);
  } finally {
    delete globalThis.__channelEnableWorkspaceColumns;
  }
});

test("ChannelList auto-falls back to Settings mode for incomplete and tenant-pending bots (without back-to-chat button)", () => {
  globalThis.__channelEnableWorkspaceColumns = true;
  try {
    const manager = createManager();
    const incompleteHtml = renderToStaticMarkup(
      createElement(ChannelList, basePageProps(manager, { params: { connectionToken: "conn-lark-2" } })),
    );
    assert.match(incompleteHtml, /data-channel-detail-pane="conn-lark-2"/);
    assert.match(incompleteHtml, /data-channel-pane-mode="settings"/);
    assert.match(incompleteHtml, /data-channel-tab="configuration"/);
    assert.match(incompleteHtml, /data-channel-tab="runtime"/);
    assert.match(incompleteHtml, /data-channel-tab="logs"/);
    assert.doesNotMatch(incompleteHtml, /data-channel-tab="sessions"/);
    assert.doesNotMatch(incompleteHtml, /data-channel-back-to-chat="true"/);
    assert.match(incompleteHtml, /data-channel-action="connection\.enable"/);
    const header = extractDetailHeader(incompleteHtml);
    const body = extractDetailBody(incompleteHtml);
    assert.match(header, /aria-label="撤销修改"[^>]*data-channel-form-action="reset"/);
    assert.match(header, /data-channel-form-action="save"[^>]*>.*保存/);
    assert.doesNotMatch(body, /cxc-channel-actions/);

    const pendingHtml = renderToStaticMarkup(
      createElement(ChannelList, basePageProps(manager, { params: { connectionToken: "conn-pending-3" } })),
    );
    assert.match(pendingHtml, /data-channel-detail-pane="conn-pending-3"/);
    assert.match(pendingHtml, /data-channel-pane-mode="settings"/);
    assert.doesNotMatch(pendingHtml, /data-channel-back-to-chat="true"/);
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
    assert.doesNotMatch(emptyHtml, /data-channel-sidebar-search="true"/);
  } finally {
    delete globalThis.__channelEnableWorkspaceColumns;
  }
});

test("ChannelList opens chat mode for ready bots even in configurationOnly/snapshotOnly modes while enforcing restricted settings panes for incomplete bots", () => {
  globalThis.__channelEnableWorkspaceColumns = true;
  try {
    const manager = createManager();
    const readySnapshotHtml = renderToStaticMarkup(
      createElement(ChannelList, basePageProps(manager, { snapshotOnly: true })),
    );
    assert.match(readySnapshotHtml, /data-channel-pane-mode="chat"/);
    assert.match(readySnapshotHtml, /data-channel-open-settings="true"/);

    const incompleteSnapshotHtml = renderToStaticMarkup(
      createElement(
        ChannelList,
        basePageProps(manager, { snapshotOnly: true, params: { connectionToken: "conn-lark-2" } }),
      ),
    );
    assert.match(incompleteSnapshotHtml, /data-channel-pane-mode="settings"/);
    assert.match(incompleteSnapshotHtml, /data-channel-detail-tab="runtime"/);
    assert.doesNotMatch(incompleteSnapshotHtml, /data-channel-detail-tabs="true"/);
    assert.doesNotMatch(incompleteSnapshotHtml, /data-channel-action=/);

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
    const readyConfigHtml = renderToStaticMarkup(
      createElement(ChannelList, basePageProps(configManager, { configurationOnly: true })),
    );
    assert.match(readyConfigHtml, /data-channel-pane-mode="chat"/);
    assert.doesNotMatch(readyConfigHtml, /data-channel-chat-conversations="true"/);
    assert.match(readyConfigHtml, /data-channel-chat-stage="true"/);
    assert.match(readyConfigHtml, /data-channel-open-settings="true"/);

    const incompleteConfigHtml = renderToStaticMarkup(
      createElement(
        ChannelList,
        basePageProps(configManager, { configurationOnly: true, params: { connectionToken: "conn-lark-2" } }),
      ),
    );
    assert.match(incompleteConfigHtml, /data-channel-pane-mode="settings"/);
    assert.match(incompleteConfigHtml, /data-channel-tab="configuration"/);
    assert.match(incompleteConfigHtml, /data-channel-tab="runtime"/);
    assert.doesNotMatch(incompleteConfigHtml, /data-channel-tab="logs"/);
    assert.doesNotMatch(incompleteConfigHtml, /data-channel-tab="sessions"/);
    assert.doesNotMatch(incompleteConfigHtml, /data-channel-action=/);
  } finally {
    delete globalThis.__channelEnableWorkspaceColumns;
  }
});

test("ChannelSidebar renders inline header when headerHosted is false, collapsible search drawer, and active filter pill", () => {
  const collapsedActiveHtml = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [],
      totalCount: 2,
      selectedToken: "conn-feishu-1",
      locale: "zh-CN",
      query: "nonexistent",
      onQueryChange() {},
      stateFilter: "all",
      onStateFilterChange() {},
      searchOpen: false,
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
  assert.match(collapsedActiveHtml, /cxc-sidebar-header/);
  assert.match(collapsedActiveHtml, /data-icon="search"/);
  assert.doesNotMatch(collapsedActiveHtml, /data-channel-sidebar-search="true"/);
  assert.match(collapsedActiveHtml, /data-channel-active-filter="true"/);
  assert.match(collapsedActiveHtml, /筛选: nonexistent/);
  assert.match(collapsedActiveHtml, /没有匹配的连接/);
  assert.match(collapsedActiveHtml, /清除筛选/);

  const expandedSearchHtml = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: sampleAccounts,
      totalCount: 3,
      selectedToken: "conn-feishu-1",
      locale: "zh-CN",
      query: "",
      onQueryChange() {},
      stateFilter: "ready",
      onStateFilterChange() {},
      defaultFilterTrayOpen: true,
      searchOpen: true,
      headerHosted: true,
      canCreate: true,
      onCreate() {},
      canOpenSettings: true,
      settingsLabelKey: "settings.title",
      onSelect() {},
    }),
  );
  assert.doesNotMatch(expandedSearchHtml, /cxc-sidebar-header/);
  assert.match(expandedSearchHtml, /data-channel-sidebar-search="true"/);
  assert.match(expandedSearchHtml, /data-channel-filter-toggle="true"/);
  assert.match(expandedSearchHtml, /data-filter-glyph="filter"/);
  assert.match(expandedSearchHtml, /data-channel-filter-tray="true"/);
  assert.match(expandedSearchHtml, /data-channel-filter-reset="true"/);
  assert.match(expandedSearchHtml, /已连接/);

  const collapsedChipHtml = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [sampleAccounts[2]],
      totalCount: 3,
      selectedToken: "conn-pending-3",
      locale: "zh-CN",
      query: "",
      onQueryChange() {},
      stateFilter: "error",
      onStateFilterChange() {},
      searchOpen: false,
      headerHosted: true,
      canCreate: true,
      onCreate() {},
      canOpenSettings: true,
      settingsLabelKey: "settings.title",
      onSelect() {},
    }),
  );
  assert.doesNotMatch(collapsedChipHtml, /data-channel-sidebar-search="true"/);
  assert.match(collapsedChipHtml, /data-channel-active-filter-chips="true"/);
  assert.match(collapsedChipHtml, /data-active-filter-id="state"/);
  assert.match(collapsedChipHtml, /异常/);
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
  assert.match(narrowHtml, /data-icon="host:sidebar-expand"/);
  assert.match(narrowHtml, /aria-label="展开连接列表"/);
  assert.match(narrowHtml, /aria-expanded="false"/);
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

test("ChannelDetailPane uses icon-only status/device indicators with tooltips, puts Undo/Save in top-right header, and omits manual refresh across all tabs", () => {
  const manager = createManager();
  const accountWithAvatar = {
    ...sampleAccounts[0],
    accountAvatar: { mediaType: "image/png", data: "iVBORw0KGgo=" },
  };
  const configHtml = renderToStaticMarkup(
    createElement(ChannelDetailPane, {
      pageProps: basePageProps(manager),
      snapshot: manager.snapshot(),
      account: accountWithAvatar,
      activeTab: "configuration",
      availableTabs: ["configuration", "runtime", "logs"],
      onSelectTab() {},
      narrow: false,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      canCreate: true,
      allowConnectionControl: true,
      deviceNode: { isSelf: true, displayName: "C0M3WPP2CG", online: true },
    }),
  );
  const header = extractDetailHeader(configHtml);
  const body = extractDetailBody(configHtml);

  // Level-1 Connection Detail header has zero back-to-chat arrow and starts directly with the bot avatar.
  assert.doesNotMatch(header, /data-channel-back-to-chat="true"/);
  assert.doesNotMatch(header, /aria-label="返回聊天"/);
  assert.doesNotMatch(header, /data-icon="host:back"/);
  assert.match(header, /<div class="cxc-detail-header-leading"><span class="cxc-detail-avatar-wrap"/);

  // Icon-only status + platform + local device indicators with accessible tooltips.
  assert.match(header, /data-channel-status-indicator="true"/);
  assert.match(header, /data-status-tone="ready"/);
  assert.match(header, /data-has-avatar="true"/);
  assert.match(header, /title="飞书 · 已连接"/);
  assert.match(header, /aria-label="飞书 · 已连接"/);
  assert.match(header, /data-channel-device-indicator="true"/);
  assert.match(header, /data-device-kind="local"/);
  assert.match(header, /data-icon="host:monitor"/);
  assert.match(header, /title="本机 · C0M3WPP2CG"/);
  assert.match(header, /aria-label="本机 · C0M3WPP2CG"/);

  // Zero text pill badges or platform/status text labels in the header.
  assert.doesNotMatch(header, /cxc-detail-device-pill/);
  assert.doesNotMatch(header, /cxc-detail-platform/);
  assert.doesNotMatch(header, /data-badge-tone=/);
  const headerVisibleText = header.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  assert.doesNotMatch(headerVisibleText, /本机 · C0M3WPP2CG/);
  assert.doesNotMatch(headerVisibleText, /飞书/);
  assert.doesNotMatch(headerVisibleText, /已连接/);

  // Icon-only secondary actions (Disable / Undo) + icon-and-text primary Save CTA in header; no bottom footer.
  assert.match(header, /data-channel-detail-actions="true"/);
  assert.match(header, /aria-label="停用"[^>]*data-channel-action="connection\.disable"/);
  assert.match(header, /data-action-glyph="power"/);
  assert.match(header, /aria-label="撤销修改"[^>]*data-channel-form-action="reset"/);
  assert.match(header, /data-icon="reset"/);
  assert.match(header, /data-channel-form-action="save"[^>]*>.*data-icon="host:save".*保存/);
  assert.doesNotMatch(body, /cxc-channel-actions/);

  // Zero manual refresh buttons across configuration, runtime, logs, and sessions tabs.
  for (const tab of ["configuration", "runtime", "logs", "sessions"]) {
    const tabHtml = renderToStaticMarkup(
      createElement(ChannelDetailPane, {
        pageProps: basePageProps(manager),
        snapshot: manager.snapshot(),
        account: sampleAccounts[0],
        activeTab: tab,
        availableTabs: ["configuration", "runtime", "logs", "sessions"],
        onSelectTab() {},
        narrow: false,
        listCollapsed: false,
        onReturnToList() {},
        onExpandList() {},
        canCreate: true,
        allowConnectionControl: true,
      }),
    );
    assert.doesNotMatch(tabHtml, /data-icon="host:refresh"/);
    assert.doesNotMatch(tabHtml, /data-icon="refresh"/);
    const tabHeader = extractDetailHeader(tabHtml);
    assert.doesNotMatch(tabHeader, /data-channel-device-indicator=/);
    if (tab !== "configuration") {
      assert.doesNotMatch(tabHeader, /data-channel-form-action=/);
    }
  }
});

test("inspectHostedConnectionFormFooter mirrors Host Undo/Save state and triggers Host handlers without mutating DOM", () => {
  let resetClicks = 0;
  let formSubmits = 0;
  const resetBtn = {
    disabled: false,
    getAttribute: () => null,
    click() {
      resetClicks += 1;
    },
  };
  const submitBtn = {
    disabled: false,
    classList: { contains: () => false },
    form: {
      requestSubmit() {
        formSubmits += 1;
      },
    },
    getAttribute: () => null,
    click() {
      formSubmits += 100;
    },
  };
  const footer = {
    querySelector(selector) {
      if (selector.includes("type=\"button\"")) return resetBtn;
      if (selector.includes("type=\"submit\"")) return submitBtn;
      return null;
    },
  };
  let rootHidden = false;
  const rootPage = {
    hasAttribute: name => name === "hidden" && rootHidden,
    querySelector: selector => (selector.includes("cxf-form-page-footer") ? footer : null),
  };
  const seat = {
    querySelector: selector => (selector === ".cxf-form-page-root" ? rootPage : null),
  };

  const bound = formActions.inspectHostedConnectionFormFooter(seat);
  assert.equal(bound.bound, true);
  assert.equal(bound.actions?.canReset, true);
  assert.equal(bound.actions?.canSave, true);
  assert.equal(bound.actions?.busy, false);
  bound.actions?.onReset();
  bound.actions?.onSave();
  assert.equal(resetClicks, 1);
  assert.equal(formSubmits, 1);

  resetBtn.disabled = true;
  submitBtn.disabled = true;
  const clean = formActions.inspectHostedConnectionFormFooter(seat);
  assert.equal(clean.actions?.canReset, false);
  assert.equal(clean.actions?.canSave, false);

  rootHidden = true;
  const subpageOpen = formActions.inspectHostedConnectionFormFooter(seat);
  assert.equal(subpageOpen.bound, true);
  assert.equal(subpageOpen.actions, undefined);
});

test("startAutoRevalidation polls while visible, pauses when hidden, and revalidates on focus/visibilitychange", () => {
  let visible = true;
  let focusHandler;
  let visibilityHandler;
  let intervalCallback;
  let intervalMs;
  let cleared = 0;
  let calls = 0;

  const stop = autoRevalidate.startAutoRevalidation(
    {
      enabled: true,
      revalidateOnMount: true,
      onRevalidate: () => {
        calls += 1;
      },
    },
    {
      addWindowListener(_type, listener) {
        focusHandler = listener;
        return () => {
          focusHandler = undefined;
        };
      },
      addDocumentListener(_type, listener) {
        visibilityHandler = listener;
        return () => {
          visibilityHandler = undefined;
        };
      },
      isVisible: () => visible,
      setInterval(cb, ms) {
        intervalCallback = cb;
        intervalMs = ms;
        return 42;
      },
      clearInterval() {
        cleared += 1;
        intervalCallback = undefined;
      },
    },
  );

  assert.equal(calls, 1, "revalidates immediately on mount");
  assert.equal(intervalMs, autoRevalidate.DEFAULT_AUTO_REVALIDATE_INTERVAL_MS);
  assert.ok(intervalMs >= 10_000 && intervalMs <= 15_000);

  intervalCallback();
  assert.equal(calls, 2, "polls while visible");

  focusHandler();
  assert.equal(calls, 3, "revalidates on window focus");

  visible = false;
  visibilityHandler();
  assert.equal(cleared, 1, "pauses interval when hidden");
  assert.equal(intervalCallback, undefined);
  focusHandler();
  assert.equal(calls, 3, "skips revalidation while hidden");

  visible = true;
  visibilityHandler();
  assert.equal(calls, 4, "revalidates immediately upon returning visible");
  assert.equal(typeof intervalCallback, "function", "resumes polling when visible");

  stop();
  assert.equal(cleared, 2, "clears interval on cleanup");
  assert.equal(focusHandler, undefined);
  assert.equal(visibilityHandler, undefined);
});

test("settings page metadata declares contentInset none, search header action, and falls back when older Host rejects host:search", () => {
  const pages = new Map();
  const effects = [];
  let rejectSearchIcon = false;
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
        if (rejectSearchIcon && metadata.headerActions?.some(action => action.icon === "host:search")) {
          throw new Error("uses unknown host icon token host:search");
        }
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
    assert.deepEqual(pages.get("settings").headerActions.map(action => action.id), ["search", "create", "policy"]);
    assert.equal(pages.get("settings").headerActions[0].icon, "host:search");
    assert.equal(pages.get("settings").headerActions[0].command.id, "toggle-search");
    for (const dispose of effects.splice(0).reverse()) dispose();
    pages.clear();

    rejectSearchIcon = true;
    apply(ctx);
    assert.deepEqual(pages.get("settings").headerActions.map(action => action.id), ["create", "policy"]);
    for (const dispose of effects.splice(0).reverse()) dispose();
    pages.clear();

    // Standalone Web Manager / restricted service mode ALSO registers read-only search header action.
    rejectSearchIcon = false;
    const restrictedCtx = {
      ...ctx,
      channelManager: {
        forOwnPresentationService() {
          return {
            ...createManager(),
            presentationCapabilities: () => ({
              contract: "cordisx.channel-manager-presentation-capabilities/v1",
              schemaVersion: 1,
              mode: "snapshot-only",
            }),
          };
        },
      },
    };
    apply(restrictedCtx);
    assert.deepEqual(pages.get("settings").headerActions.map(action => action.id), ["search"]);
    assert.equal(pages.get("settings").headerActions[0].icon, "host:search");
    assert.equal(pages.get("settings").headerActions[0].command.id, "toggle-search");
    for (const dispose of effects.splice(0).reverse()) dispose();
    pages.clear();

    rejectSearchIcon = true;
    apply(restrictedCtx);
    assert.deepEqual(pages.get("settings").headerActions, []);
  } finally {
    for (const dispose of effects.reverse()) dispose();
  }
});

test("channel sidebar CSS uses canonical CordisX raised sidebar surface and aligns filter controls with Conversations #125", () => {
  const workspaceCss = readFileSync(new URL("../src/channel-workspace.css", import.meta.url), "utf8");
  const filterCss = readFileSync(new URL("../src/channel-sidebar-filter.css", import.meta.url), "utf8");

  // Canonical sidebar surface contract (aligned with Host .cxr-sidebar & Conversations)
  assert.match(workspaceCss, /\.cxc-sidebar\s*\{[^}]*background:\s*var\(--cx-surface-raised\);/s);
  assert.match(
    workspaceCss,
    /\.cxc-workspace-sidebar-shell\s*\{[^}]*border-inline-end:\s*1px solid var\(--cx-border\);/s,
  );
  assert.match(workspaceCss, /\.cxc-tree-status-dot\s*\{[^}]*var\(--cx-surface-raised,/s);
  assert.match(workspaceCss, /\.cxc-sidebar-icon-btn,\s*\.cxc-detail-icon-btn\s*\{[^}]*border:\s*0;/s);

  // Filter tray geometry aligned pixel-for-pixel with Conversations #125
  assert.match(filterCss, /\.cxc-sft-select-wrap\s*\{[^}]*display:\s*grid;[^}]*minmax\(0,\s*1fr\)/s);
  assert.match(filterCss, /\.cxc-sft-row-icon\s*\{[^}]*width:\s*var\(--cx-sidebar-icon-size,\s*16px\)/s);
  assert.match(
    filterCss,
    /\.cxc-sft-select-trigger\s*\{[^}]*height:\s*var\(--cx-header-control-size,\s*32px\)/s,
  );
  assert.match(
    filterCss,
    /\.cxc-sft-select-trigger\s*\{[^}]*padding-inline(?:-start)?:\s*calc\([^)]*--cx-sidebar-axis-start/s,
  );
  assert.match(filterCss, /\.cxc-sft-select-trigger\s*\{[^}]*width:\s*100%/s);
});
