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
      return { url: "channel-mesh-test:inline.css", shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "channel-mesh-test:inline.css") {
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
          export function Icon({ name, ...rest }) {
            return createElement("span", { "data-icon": name, ...rest });
          }
          export function IdentityVisual({ size, avatar }) {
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
          }`,
      };
    }
    return next(url, context);
  },
});

const mesh = await import("../dist/mesh-channels.js");
const workspaceModel = await import("../dist/workspace-model.js");
const treeConversations = await import("../dist/channel-tree-conversations.js");
const { ChannelSidebar } = await import("../dist/pages/channel-sidebar.js");
const { RemoteChannelDetailPane } = await import("../dist/pages/remote-channel-detail-pane.js");
const { ChannelCreate } = await import("../dist/pages/create.js");
const { ChannelConversationCatalog } = await import("../dist/conversation-catalog.js");
hooks.deregister();

const localAccount = {
  connectionToken: "conn-shared-id",
  adapterKind: "feishu",
  displayName: "CordisX Channel 联调",
  connectionState: "ready",
  configurationState: "ready",
  implementationStatus: "implemented",
  generation: 2,
  lastGoodRevision: 5,
  inbound: { pending: 0, retrying: 0, deadLetter: 0 },
  outbound: { pending: 0, retrying: 0, deadLetter: 0 },
  availableOperations: ["connection.update", "connection.disable", "connection.reconnect"],
};

const remoteAccount = {
  connectionToken: "conn-shared-id",
  adapterKind: "feishu",
  displayName: "Gear Feishu Bot",
  connectionState: "ready",
  configurationState: "ready",
  implementationStatus: "implemented",
  generation: 4,
  lastGoodRevision: 9,
  selectors: ["direct", "mentions"],
  appId: "cli_gear_123",
  inbound: { pending: 2, retrying: 0, deadLetter: 0 },
  outbound: { pending: 1, retrying: 0, deadLetter: 0 },
  availableOperations: ["connection.update", "connection.disable", "connection.reconnect", "logs.query"],
};

const multiNodes = [
  {
    nodeId: "node-local",
    displayName: "MacBook",
    isSelf: true,
    online: true,
    revision: 10,
    availableOperations: ["target.credential.capture.create", "target.connection.create.simulator"],
    accounts: [localAccount],
    remoteWritable: true,
  },
  {
    nodeId: "node-gear",
    displayName: "gear-dev",
    isSelf: false,
    online: true,
    revision: 4,
    availableOperations: ["target.credential.capture.create"],
    accounts: [remoteAccount],
    remoteWritable: true,
  },
  {
    nodeId: "node-offline",
    displayName: "二介",
    isSelf: false,
    online: false,
    revision: 0,
    availableOperations: [],
    accounts: [],
    remoteWritable: false,
  },
];

function createManagerStub() {
  const snapshot = {
    contract: "cordisx.channel-runtime-snapshot/v3",
    schemaVersion: 3,
    profileId: "profile-1",
    hostGeneration: "gen-1",
    revision: 10,
    observedAt: "2026-01-01T00:00:00.000Z",
    accounts: [localAccount],
    bindings: [],
    pendingAuthorizations: [],
    availableOperations: ["target.credential.capture.create", "target.connection.create.simulator"],
  };
  return {
    snapshot: () => snapshot,
    subscribe: () => ({ dispose() {} }),
    issue: async () => ({ status: "unavailable" }),
    execute: async () => ({ status: "applied", revision: 11 }),
    queryLogs: async () => ({ entries: [] }),
    exportLogs: async () => ({ status: "created" }),
  };
}

function baseProps(overrides = {}) {
  return {
    routeId: "channel:settings",
    params: {},
    signal: new AbortController().signal,
    navigation: { navigate: async () => {}, back: async () => {} },
    localization: { getSnapshot: () => ({ locale: "zh-CN" }) },
    controls: { setHeaderActionLabel() {} },
    manager: createManagerStub(),
    notifications: { show() {} },
    conversations: new ChannelConversationCatalog(),
    locale: "zh-CN",
    summaryAvailable: false,
    snapshotOnly: false,
    configurationOnly: false,
    ...overrides,
  };
}

test("buildDeviceNodes merges authoritative local snapshot and orders local first, online peers next, offline last", () => {
  const overview = mesh.parseMeshChannelsOverview({
    ok: true,
    selfNodeId: "node-local",
    nodes: [
      { nodeId: "node-offline", displayName: "二介", isSelf: false, online: false, accounts: [] },
      { nodeId: "node-gear", displayName: "gear-dev", isSelf: false, online: true, accounts: [remoteAccount] },
      { nodeId: "node-local", displayName: "MacBook", isSelf: true, online: true, accounts: [] },
    ],
  });
  const nodes = mesh.buildDeviceNodes(
    [localAccount],
    { revision: 10, availableOperations: ["target.connection.create.simulator"] },
    overview,
    "zh-CN",
  );
  assert.deepEqual(nodes.map(node => node.nodeId), ["node-local", "node-gear", "node-offline"]);
  assert.equal(nodes[0].accounts.length, 1);
  assert.equal(nodes[0].accounts[0].displayName, "CordisX Channel 联调");
  assert.equal(mesh.formatDeviceGroupLabel(nodes[0], "zh-CN"), "本机 · MacBook");
  assert.equal(mesh.formatDeviceGroupLabel(nodes[1], "zh-CN"), "gear-dev");
});

test("buildDeviceNodes preserves server meshConnectionToken (chm_...) alongside local connectionToken (chm1_...) on self accounts", () => {
  const localUnnamedFeishu = {
    ...localAccount,
    connectionToken: "chm1_ephemeral_unnamed",
    adapterKind: "feishu",
    displayName: undefined,
    accountName: undefined,
  };
  const localNamedFeishu = {
    ...localAccount,
    connectionToken: "chm1_ephemeral_named",
    adapterKind: "feishu",
    displayName: "Ops Feishu Bot",
    accountName: "Ops Bot",
  };
  const localAccountNameFeishu = {
    ...localAccount,
    connectionToken: "chm1_ephemeral_acct",
    adapterKind: "feishu",
    displayName: undefined,
    accountName: "Release Bot",
  };
  const localSimulator = {
    ...localAccount,
    connectionToken: "chm1_ephemeral_sim",
    adapterKind: "simulator",
    displayName: "Local Sim",
    accountName: undefined,
  };
  const localUnmatchedSlack = {
    ...localAccount,
    connectionToken: "chm1_ephemeral_unmatched",
    adapterKind: "dingtalk",
    displayName: "No Match",
    accountName: undefined,
  };

  const overview = mesh.parseMeshChannelsOverview({
    ok: true,
    selfNodeId: "node-mac",
    nodes: [
      {
        nodeId: "node-mac",
        displayName: "MacBook",
        isSelf: true,
        online: true,
        accounts: [
          // Intentionally out-of-order relative to localAccounts to verify exact matches win before order fallback.
          { ...localNamedFeishu, connectionToken: "chm_server_named" },
          { ...localAccountNameFeishu, connectionToken: "chm_server_acct" },
          { ...localUnnamedFeishu, connectionToken: "chm_server_unnamed" },
          { ...localSimulator, connectionToken: "chm_server_sim" },
        ],
      },
      { nodeId: "node-gear", displayName: "gear-dev", isSelf: false, online: true, accounts: [remoteAccount] },
    ],
  });

  const nodes = mesh.buildDeviceNodes(
    [localUnnamedFeishu, localNamedFeishu, localAccountNameFeishu, localSimulator, localUnmatchedSlack],
    { revision: 12, availableOperations: ["target.connection.create.simulator"] },
    overview,
    "zh-CN",
  );

  const selfNode = nodes.find(node => node.isSelf);
  assert.ok(selfNode);
  assert.equal(selfNode.nodeId, "node-mac");
  assert.deepEqual(
    selfNode.accounts.map(account => ({
      connectionToken: account.connectionToken,
      meshConnectionToken: account.meshConnectionToken,
    })),
    [
      { connectionToken: "chm1_ephemeral_unnamed", meshConnectionToken: "chm_server_unnamed" },
      { connectionToken: "chm1_ephemeral_named", meshConnectionToken: "chm_server_named" },
      { connectionToken: "chm1_ephemeral_acct", meshConnectionToken: "chm_server_acct" },
      { connectionToken: "chm1_ephemeral_sim", meshConnectionToken: "chm_server_sim" },
      { connectionToken: "chm1_ephemeral_unmatched", meshConnectionToken: undefined },
    ],
  );
});

test("parseMeshChannelsOverview preserves valid remote accountAvatar and strips invalid payloads", () => {
  const pngBuffer = readFileSync(new URL("../assets/platforms/feishu.png", import.meta.url));
  const validAvatar = {
    $schema:
      "https://raw.githubusercontent.com/cordisx/cordisx-protocol/main/schemas/raster-image-snapshot.v1.schema.json",
    contract: "cordisx.raster-image-snapshot/v1",
    schemaVersion: 1,
    mediaType: "image/png",
    encoding: "base64",
    data: pngBuffer.toString("base64"),
    width: pngBuffer.readUInt32BE(16),
    height: pngBuffer.readUInt32BE(20),
  };

  const overview = mesh.parseMeshChannelsOverview({
    ok: true,
    selfNodeId: "node-local",
    nodes: [
      {
        nodeId: "node-gear",
        displayName: "gear-dev",
        isSelf: false,
        online: true,
        accounts: [
          { ...remoteAccount, connectionToken: "conn-valid-avatar", accountAvatar: validAvatar },
          {
            ...remoteAccount,
            connectionToken: "conn-bad-png",
            accountAvatar: { ...validAvatar, data: "not-valid-png!!" },
          },
          {
            ...remoteAccount,
            connectionToken: "conn-bad-fields",
            accountAvatar: { ...validAvatar, extra: "forged" },
          },
          {
            ...remoteAccount,
            connectionToken: "conn-bad-type",
            accountAvatar: "https://evil.example/avatar.png",
          },
        ],
      },
    ],
  });

  assert.ok(overview);
  const accounts = overview.nodes[0].accounts;
  assert.equal(accounts.length, 4);
  assert.deepEqual(accounts[0].accountAvatar, validAvatar);
  assert.equal(accounts[1].accountAvatar, undefined);
  assert.equal(accounts[2].accountAvatar, undefined);
  assert.equal(accounts[3].accountAvatar, undefined);

  // Sidebar leaf & remote detail header both render the preserved remote bot avatar.
  const sidebarHtml = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [localAccount],
      totalCount: 2,
      selectedToken: "conn-valid-avatar",
      selectedNodeId: "node-gear",
      deviceGroups: [{ node: { ...multiNodes[1], accounts: [accounts[0]] }, accounts: [accounts[0]] }],
      groupedByDevice: true,
      locale: "zh-CN",
      query: "",
      onQueryChange() {},
      stateFilter: "all",
      onStateFilterChange() {},
      headerHosted: true,
      canCreate: true,
      onCreate() {},
      canOpenSettings: true,
      settingsLabelKey: "settings.title",
      onSelect() {},
    }),
  );
  assert.match(sidebarHtml, /class="cxc-tree-avatar" src="data:image\/png;base64,/);

  const detailHtml = renderToStaticMarkup(
    createElement(RemoteChannelDetailPane, {
      pageProps: baseProps(),
      node: multiNodes[1],
      account: accounts[0],
      activeTab: "configuration",
      onSelectTab() {},
      narrow: false,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      onMutated() {},
    }),
  );
  assert.match(detailHtml, /data-has-avatar="true"/);
  assert.doesNotMatch(detailHtml, /data-channel-back-to-chat="true"/);
  assert.doesNotMatch(detailHtml, /aria-label="返回聊天"/);
  assert.doesNotMatch(detailHtml, /data-icon="host:back"/);
});

test("device grouping activates only when >= 2 devices exist and disambiguates identical tokens across nodes", () => {
  assert.equal(workspaceModel.shouldGroupByDevice([multiNodes[0]]), false);
  assert.equal(workspaceModel.shouldGroupByDevice(multiNodes), true);

  assert.deepEqual(
    workspaceModel.resolveSelectedDeviceConnection(multiNodes, undefined, undefined),
    { nodeId: "node-local", connectionToken: "conn-shared-id" },
  );
  assert.deepEqual(
    workspaceModel.resolveSelectedDeviceConnection(multiNodes, {
      nodeId: "node-gear",
      connectionToken: "conn-shared-id",
    }),
    { nodeId: "node-gear", connectionToken: "conn-shared-id" },
  );

  // Searching by device name matches that device's connections cleanly.
  const byDevice = workspaceModel.filterDeviceNodes(multiNodes, "zh-CN", "gear-dev", "all");
  assert.deepEqual(byDevice.map(group => group.node.nodeId), ["node-gear"]);
  assert.equal(byDevice[0].accounts.length, 1);

  // Searching by Chinese Mesh device name ("二介") matches that server cleanly.
  const byChineseDevice = workspaceModel.filterDeviceNodes(multiNodes, "zh-CN", "二介", "all");
  assert.deepEqual(byChineseDevice.map(group => group.node.nodeId), ["node-offline"]);

  // Searching by appId matches the remote account cleanly.
  const byAppId = workspaceModel.filterDeviceNodes(multiNodes, "zh-CN", "cli_gear_123", "all");
  assert.deepEqual(byAppId.map(group => group.node.nodeId), ["node-gear"]);
  assert.equal(byAppId[0].accounts[0].displayName, "Gear Feishu Bot");

  // Filtering by explicit deviceFilter isolates that device cleanly, and composes with stateFilter.
  const onlyGear = workspaceModel.filterDeviceNodes(multiNodes, "zh-CN", "", "all", "node-gear");
  assert.deepEqual(onlyGear.map(group => group.node.nodeId), ["node-gear"]);
  assert.equal(onlyGear[0].accounts.length, 1);
  const onlyGearDisabled = workspaceModel.filterDeviceNodes(multiNodes, "zh-CN", "", "disabled", "node-gear");
  assert.equal(onlyGearDisabled.length, 0);

  // Unfiltered keeps all device groups including offline / empty peers for visibility and '+' creation.
  const unfiltered = workspaceModel.filterDeviceNodes(multiNodes, "zh-CN", "", "all");
  assert.equal(unfiltered.length, 3);
});

test("fetchMeshChannelsOverview uses /api/mesh/channels/overview and falls back cleanly to /api/mesh/nodes on 404", async () => {
  const calls = [];
  const overviewFetch = async url => {
    calls.push(url);
    if (url === "/api/mesh/channels/overview") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          selfNodeId: "node-local",
          nodes: [
            { nodeId: "node-local", displayName: "MacBook", isSelf: true, online: true, accounts: [] },
            { nodeId: "node-gear", displayName: "gear-dev", isSelf: false, online: true, accounts: [remoteAccount] },
          ],
        }),
      };
    }
    throw new Error("unexpected");
  };
  const overview = await mesh.fetchMeshChannelsOverview(undefined, overviewFetch);
  assert.equal(overview?.supportsRemoteApi, true);
  assert.equal(overview?.nodes.length, 2);
  assert.deepEqual(calls, ["/api/mesh/channels/overview"]);

  const fallbackCalls = [];
  const fallbackFetch = async url => {
    fallbackCalls.push(url);
    if (url === "/api/mesh/channels/overview") return { ok: false, status: 404, json: async () => ({}) };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        nodes: [
          { nodeId: "node-local", displayName: "MacBook", isSelf: true, online: true },
          { nodeId: "node-gear", displayName: "gear-dev", isSelf: false, online: true },
        ],
      }),
    };
  };
  const fallback = await mesh.fetchMeshChannelsOverview(undefined, fallbackFetch);
  assert.equal(fallback?.supportsRemoteApi, false);
  assert.equal(fallback?.nodes.length, 2);
  assert.deepEqual(fallbackCalls, ["/api/mesh/channels/overview", "/api/mesh/nodes"]);
});

test("remote Mesh mutation helpers send exact endpoints, methods, and payloads", async () => {
  const requests = [];
  const mockFetch = async (url, init) => {
    requests.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined });
    if (url.includes("/logs?")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          entries: [{ entryId: "log-1", event: "connection.ready", level: "info", occurredAt: "2026-01-01T00:00:00Z" }],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true, status: "applied", connectionToken: "conn-new-1", revision: 12 }),
    };
  };

  const created = await mesh.createRemoteChannelConnection(
    "node-gear",
    {
      platform: "feishu",
      displayName: "Remote Bot",
      selectors: ["direct", "mentions"],
      appId: "cli_1",
      appSecret: "sec_1",
    },
    undefined,
    mockFetch,
  );
  assert.equal(created.ok, true);
  assert.equal(created.connectionToken, "conn-new-1");
  assert.equal(requests[0].url, "/api/mesh/nodes/node-gear/channels/connections");
  assert.equal(requests[0].method, "POST");
  assert.equal(requests[0].body.appId, "cli_1");

  const updated = await mesh.updateRemoteChannelConnection(
    "node-gear",
    "conn-new-1",
    { displayName: "Renamed Bot", selectors: ["direct", "group"] },
    undefined,
    mockFetch,
  );
  assert.equal(updated.ok, true);
  assert.equal(requests[1].url, "/api/mesh/nodes/node-gear/channels/connections/conn-new-1");
  assert.equal(requests[1].method, "PATCH");
  assert.equal("appSecret" in requests[1].body, false);

  const action = await mesh.runRemoteChannelAction(
    "node-gear",
    "conn-new-1",
    "connection.reconnect",
    undefined,
    mockFetch,
  );
  assert.equal(action.ok, true);
  assert.equal(requests[2].url, "/api/mesh/nodes/node-gear/channels/connections/conn-new-1/action");
  assert.deepEqual(requests[2].body, { operation: "connection.reconnect" });

  const logs = await mesh.queryRemoteChannelLogs("node-gear", "conn-new-1", { limit: 10 }, mockFetch);
  assert.equal(logs.entries.length, 1);
  assert.equal(requests[3].url, "/api/mesh/nodes/node-gear/channels/connections/conn-new-1/logs?limit=10");
});

test("ChannelSidebar renders 3-level tree (Device -> Bot -> Conversation), 2-level tree (Bot -> Conversation), and 1-level flat conversations, with hover actions and device hide rules", () => {
  const sampleConv = {
    conversationId: "oc_cli_1117",
    externalConversationId: "oc_cli_1117",
    kind: "group",
    title: "CordisX CLI 验收 1117",
    bindingCount: 1,
    receivedCount: 4,
    sentCount: 2,
    lastActivityAt: "2026-12-18T08:00:00.000Z",
    lastMessagePreview: "验收通过",
  };
  const dmConv = {
    conversationId: "ou_dm_1",
    externalConversationId: "ou_dm_1",
    kind: "direct",
    title: "张三",
    bindingCount: 0,
    receivedCount: 1,
    sentCount: 1,
  };

  // Depth 1: 1 visible device & 1 visible bot -> flat conversations only (no Device or Bot folder).
  const depth1Html = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [localAccount],
      totalCount: 1,
      selectedToken: localAccount.connectionToken,
      selectedNodeId: "node-local",
      selectedConversationId: "oc_cli_1117",
      devices: [multiNodes[0]],
      allDevices: multiNodes,
      hiddenNodeIds: ["node-gear", "node-offline"],
      onHideDevice() {},
      onToggleDeviceHidden() {},
      onShowAllDevices() {},
      conversationsByBot: {
        "node-local::conn-shared-id": {
          items: [sampleConv, dmConv],
          loading: false,
          loadingMore: false,
          loaded: true,
          failed: false,
          unsupported: false,
          usingLocalFallback: false,
        },
      },
      groupedByDevice: false,
      treeDepth: 1,
      locale: "zh-CN",
      query: "",
      onQueryChange() {},
      stateFilter: "all",
      onStateFilterChange() {},
      headerHosted: true,
      canCreate: true,
      onCreate() {},
      canOpenSettings: true,
      settingsLabelKey: "settings.title",
      onSelect() {},
      onSelectConversation() {},
      onOpenBotSettings() {},
    }),
  );
  assert.match(depth1Html, /data-channel-tree-depth="1"/);
  assert.doesNotMatch(depth1Html, /data-device-group=/);
  assert.doesNotMatch(depth1Html, /data-channel-bot-group="true"/);
  assert.match(depth1Html, /data-selected="true" data-channel-conversation-leaf="oc_cli_1117"/);
  assert.match(depth1Html, /data-channel-conversation-leaf="ou_dm_1"/);
  assert.match(depth1Html, /CordisX CLI 验收 1117/);
  // Hiding 2 of 3 devices flattens to 1-level while keeping the compact restore pill!
  assert.match(depth1Html, /data-channel-hidden-devices-pill="true" data-hidden-count="2"/);
  assert.match(depth1Html, /已隐藏 2 台设备/);
  assert.match(depth1Html, /data-channel-show-all-devices="true"/);

  // Depth 2: 1 visible device & >= 2 bots -> Bot -> Conversation (no Device folder, hover ⚙️ on bots).
  const secondLocalBot = { ...remoteAccount, connectionToken: "conn-local-2", displayName: "Ops Bot" };
  const depth2Html = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [localAccount, secondLocalBot],
      totalCount: 2,
      selectedToken: localAccount.connectionToken,
      selectedNodeId: "node-local",
      selectedConversationId: "oc_cli_1117",
      devices: [{ ...multiNodes[0], accounts: [localAccount, secondLocalBot] }],
      conversationsByBot: {
        "node-local::conn-shared-id": {
          items: [sampleConv],
          loading: false,
          loadingMore: false,
          loaded: true,
          failed: false,
          unsupported: false,
          usingLocalFallback: false,
        },
      },
      groupedByDevice: false,
      treeDepth: 2,
      locale: "zh-CN",
      query: "",
      onQueryChange() {},
      stateFilter: "all",
      onStateFilterChange() {},
      headerHosted: true,
      canCreate: true,
      onCreate() {},
      canOpenSettings: true,
      settingsLabelKey: "settings.title",
      onSelect() {},
      onSelectConversation() {},
      onOpenBotSettings() {},
    }),
  );
  assert.match(depth2Html, /data-channel-tree-depth="2"/);
  assert.doesNotMatch(depth2Html, /data-device-group=/);
  assert.match(depth2Html, /data-channel-bot-group="true"[^>]*data-connection-token="conn-shared-id"/);
  assert.match(depth2Html, /data-channel-bot-settings="conn-shared-id"/);
  assert.match(depth2Html, /data-channel-conversation-leaf="oc_cli_1117"/);

  // Depth 3: >= 2 visible devices -> Device -> Bot -> Conversation with [+] [•••] on Device and [⚙️] on Bot.
  const groupedHtml = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [localAccount],
      totalCount: 2,
      selectedToken: remoteAccount.connectionToken,
      selectedNodeId: "node-gear",
      selectedConversationId: "oc_cli_1117",
      devices: multiNodes,
      allDevices: multiNodes,
      deviceGroups: multiNodes.map(node => ({ node, accounts: node.accounts })),
      conversationsByBot: {
        "node-gear::conn-shared-id": {
          items: [sampleConv],
          loading: false,
          loadingMore: false,
          loaded: true,
          failed: false,
          unsupported: false,
          usingLocalFallback: false,
        },
      },
      groupedByDevice: true,
      treeDepth: 3,
      locale: "zh-CN",
      query: "",
      onQueryChange() {},
      stateFilter: "all",
      onStateFilterChange() {},
      headerHosted: true,
      canCreate: true,
      onCreate() {},
      onHideDevice() {},
      onToggleDeviceHidden() {},
      onShowAllDevices() {},
      canCreateOnDevice: node => node.online,
      canOpenSettings: true,
      settingsLabelKey: "settings.title",
      onSelect() {},
      onSelectConversation() {},
      onOpenBotSettings() {},
    }),
  );
  assert.match(groupedHtml, /data-channel-tree-depth="3"/);
  assert.match(groupedHtml, /data-grouped-by-device="true"/);
  assert.match(groupedHtml, /data-device-group="node-local"/);
  assert.match(groupedHtml, /data-device-group="node-gear"/);
  assert.match(groupedHtml, /data-device-group="node-offline"/);
  assert.match(groupedHtml, /data-icon="host:monitor"/);
  assert.match(groupedHtml, /data-icon="host:cluster"/);
  assert.doesNotMatch(groupedHtml, /data-device-count=/);
  assert.match(groupedHtml, /本机 · MacBook/);
  assert.match(groupedHtml, /gear-dev/);
  assert.match(groupedHtml, /二介/);
  assert.match(groupedHtml, /aria-label="分组操作"/);
  assert.match(groupedHtml, /data-device-add="node-gear"/);
  assert.match(groupedHtml, /data-device-more="node-gear"/);
  assert.match(groupedHtml, /data-icon="host:more"/);
  assert.match(groupedHtml, /disabled="" data-device-add="node-offline"/);
  assert.match(groupedHtml, /data-channel-bot-settings="conn-shared-id" data-node-id="node-gear"/);
  assert.match(groupedHtml, /data-selected="true" data-connection-token="conn-shared-id" data-node-id="node-gear"/);
  assert.match(groupedHtml, /data-selected="true" data-channel-conversation-leaf="oc_cli_1117"/);

  // Hiding all devices shows dedicated recovery empty state + Show all devices button.
  const allHiddenHtml = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [],
      totalCount: 0,
      selectedToken: undefined,
      devices: [],
      allDevices: multiNodes,
      hiddenNodeIds: multiNodes.map(n => n.nodeId),
      onToggleDeviceHidden() {},
      onShowAllDevices() {},
      groupedByDevice: false,
      locale: "zh-CN",
      query: "",
      onQueryChange() {},
      stateFilter: "all",
      onStateFilterChange() {},
      headerHosted: true,
      canCreate: true,
      onCreate() {},
      canOpenSettings: true,
      settingsLabelKey: "settings.title",
      onSelect() {},
    }),
  );
  assert.match(allHiddenHtml, /data-channel-all-devices-hidden="true"/);
  assert.match(allHiddenHtml, /所有设备均已隐藏/);
  assert.match(allHiddenHtml, /显示全部设备/);

  // Visible-device auto-flattening helper: hiding 4 of 5 devices leaves 1 local device + 1 bot -> depth 1.
  const fiveNodes = [
    multiNodes[0],
    multiNodes[1],
    multiNodes[2],
    { ...multiNodes[1], nodeId: "node-3", displayName: "三介" },
    { ...multiNodes[1], nodeId: "node-4", displayName: "miniapp-gear" },
  ];
  assert.equal(treeConversations.resolveChannelTreeDepth(fiveNodes), 3);
  const afterHideFour = workspaceModel.filterVisibleDeviceNodes(fiveNodes, [
    "node-gear",
    "node-offline",
    "node-3",
    "node-4",
  ]);
  assert.equal(afterHideFour.length, 1);
  assert.equal(treeConversations.resolveChannelTreeDepth(afterHideFour), 1);
});

test("ChannelSidebar shows device filter tray row for >= 2 devices, auto-expands collapsed groups when filtering, and renders removable chips", () => {
  const prevStorage = globalThis.sessionStorage;
  globalThis.sessionStorage = {
    getItem:
      key => (key === "cordisx.channel.workspace.collapsed-devices/v1" ? JSON.stringify({ "node-gear": true }) : null),
    setItem() {},
  };
  try {
    // Unfiltered: collapsed device stays collapsed.
    const collapsedUnfiltered = renderToStaticMarkup(
      createElement(ChannelSidebar, {
        accounts: [localAccount],
        totalCount: 2,
        selectedToken: localAccount.connectionToken,
        selectedNodeId: "node-local",
        devices: multiNodes,
        allDevices: multiNodes,
        hiddenNodeIds: [],
        onToggleDeviceHidden() {},
        onShowAllDevices() {},
        deviceGroups: multiNodes.map(node => ({ node, accounts: node.accounts })),
        groupedByDevice: true,
        locale: "zh-CN",
        query: "",
        onQueryChange() {},
        stateFilter: "all",
        onStateFilterChange() {},
        deviceFilter: "all",
        onDeviceFilterChange() {},
        searchOpen: true,
        defaultFilterTrayOpen: true,
        headerHosted: true,
        canCreate: true,
        onCreate() {},
        canOpenSettings: true,
        settingsLabelKey: "settings.title",
        onSelect() {},
      }),
    );
    assert.match(collapsedUnfiltered, /data-expanded="false"[^>]*data-device-group="node-gear"/);
    assert.match(collapsedUnfiltered, /data-filter-id="state"/);
    assert.match(collapsedUnfiltered, /data-filter-id="device"/);
    assert.match(collapsedUnfiltered, /data-filter-id="visibility"/);
    assert.match(collapsedUnfiltered, /data-filter-glyph="device"/);
    assert.match(collapsedUnfiltered, /全部设备/);

    // Filtered by query / device: previously collapsed node-gear auto-expands so matching connections are visible.
    const filteredExpanded = renderToStaticMarkup(
      createElement(ChannelSidebar, {
        accounts: [localAccount],
        totalCount: 2,
        selectedToken: remoteAccount.connectionToken,
        selectedNodeId: "node-gear",
        devices: multiNodes,
        deviceGroups: [{ node: multiNodes[1], accounts: multiNodes[1].accounts }],
        groupedByDevice: true,
        locale: "zh-CN",
        query: "gear-dev",
        onQueryChange() {},
        stateFilter: "ready",
        onStateFilterChange() {},
        deviceFilter: "node-gear",
        onDeviceFilterChange() {},
        searchOpen: false,
        headerHosted: true,
        canCreate: true,
        onCreate() {},
        canOpenSettings: true,
        settingsLabelKey: "settings.title",
        onSelect() {},
      }),
    );
    assert.match(filteredExpanded, /data-expanded="true"[^>]*data-device-group="node-gear"/);
    assert.match(filteredExpanded, /Gear Feishu Bot/);
    assert.match(filteredExpanded, /data-channel-active-filter="true"/);
    assert.match(filteredExpanded, /data-channel-active-filter-chips="true"/);
    assert.match(filteredExpanded, /data-active-filter-id="state"/);
    assert.match(filteredExpanded, /data-active-filter-id="device"/);
    assert.match(filteredExpanded, /已连接/);
    assert.match(filteredExpanded, /gear-dev/);
  } finally {
    if (prevStorage === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = prevStorage;
  }
});

test("RemoteChannelDetailPane renders icon-only header indicators, top-right Undo/Save actions, no manual refresh, and offline notice when peer is offline", () => {
  const onlineHtml = renderToStaticMarkup(
    createElement(RemoteChannelDetailPane, {
      pageProps: baseProps(),
      node: multiNodes[1],
      account: remoteAccount,
      activeTab: "configuration",
      onSelectTab() {},
      narrow: false,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      onMutated() {},
    }),
  );
  assert.match(onlineHtml, /data-channel-detail-remote="true"/);
  assert.match(onlineHtml, /data-channel-detail-node="node-gear"/);
  assert.match(onlineHtml, /Gear Feishu Bot/);
  assert.match(onlineHtml, /data-channel-tab="configuration"/);
  assert.match(onlineHtml, /data-channel-tab="runtime"/);
  assert.match(onlineHtml, /data-channel-tab="logs"/);
  assert.match(onlineHtml, /data-schema-form="node-gear:conn-shared-id"/);
  assert.doesNotMatch(onlineHtml, /cxc-remote-offline-note/);

  const headerMatch = onlineHtml.match(/<header class="cxc-detail-header">[\s\S]*?<\/header>/);
  const bodyMatch = onlineHtml.match(/<div[^>]*class="cxc-detail-body"[\s\S]*$/);
  assert.ok(headerMatch && bodyMatch);
  const header = headerMatch[0];
  const body = bodyMatch[0];

  // Icon-only status + remote device indicators with accessible tooltips, zero text pills.
  assert.match(header, /data-channel-status-indicator="true"/);
  assert.match(header, /title="飞书 · 已连接"/);
  assert.match(header, /data-channel-device-indicator="true"/);
  assert.match(header, /data-device-kind="remote"/);
  assert.match(header, /data-icon="host:cluster"/);
  assert.match(header, /title="远端节点: gear-dev"/);
  assert.match(header, /aria-label="远端节点: gear-dev"/);
  assert.doesNotMatch(header, /cxc-detail-device-pill/);
  assert.doesNotMatch(header, /cxc-detail-platform/);
  assert.doesNotMatch(header, /data-badge-tone=/);

  // Top-right actions: icon-only Disable + Undo, and icon+text primary Save CTA; no bottom footer and no manual refresh.
  assert.match(header, /aria-label="停用"[^>]*data-channel-action="connection\.disable"/);
  assert.match(header, /aria-label="撤销修改"[^>]*data-channel-form-action="reset"/);
  assert.match(header, /data-channel-form-action="save"[^>]*>.*data-icon="host:save".*保存/);
  assert.doesNotMatch(onlineHtml, /data-icon="host:refresh"/);
  assert.doesNotMatch(onlineHtml, /data-icon="refresh"/);
  assert.doesNotMatch(body, /cxc-channel-actions/);

  // Remote logs tab also has zero manual refresh buttons.
  const logsHtml = renderToStaticMarkup(
    createElement(RemoteChannelDetailPane, {
      pageProps: baseProps(),
      node: multiNodes[1],
      account: remoteAccount,
      activeTab: "logs",
      onSelectTab() {},
      narrow: false,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      onMutated() {},
    }),
  );
  assert.doesNotMatch(logsHtml, /data-icon="refresh"/);
  assert.doesNotMatch(logsHtml, /data-icon="host:refresh"/);

  const offlineHtml = renderToStaticMarkup(
    createElement(RemoteChannelDetailPane, {
      pageProps: baseProps(),
      node: { ...multiNodes[1], online: false, remoteWritable: false },
      account: remoteAccount,
      activeTab: "runtime",
      onSelectTab() {},
      narrow: false,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      onMutated() {},
    }),
  );
  assert.match(offlineHtml, /cxc-remote-offline-note/);
  assert.match(offlineHtml, /title="远端节点: gear-dev · 离线"/);
  assert.doesNotMatch(offlineHtml, /data-channel-action=/);
  assert.doesNotMatch(offlineHtml, /data-channel-form-action=/);
  assert.match(offlineHtml, /data-field-list="true"/);
});

test("ChannelCreate shows target-device selector when multiple devices exist (including empty online peers) and omits it for single local device", () => {
  const singleHtml = renderToStaticMarkup(createElement(ChannelCreate, { ...baseProps(), devices: [multiNodes[0]] }));
  assert.doesNotMatch(singleHtml, /data-channel-target-device="true"/);

  const emptyOnlinePeer = { ...multiNodes[1], nodeId: "node-empty-online", displayName: "home-mac-mini", accounts: [] };
  const multiHtml = renderToStaticMarkup(createElement(ChannelCreate, {
    ...baseProps(),
    devices: [multiNodes[0], emptyOnlinePeer, multiNodes[2]],
    initialTargetNodeId: "node-empty-online",
  }));
  assert.match(multiHtml, /data-channel-target-device="true"/);
  assert.match(multiHtml, /data-target-node="node-empty-online"/);
  assert.match(multiHtml, /本机 · MacBook/);
  assert.match(multiHtml, /home-mac-mini/);
  assert.doesNotMatch(multiHtml, /offline-box/);
  assert.match(multiHtml, /data-schema-form="channel-create:node-empty-online:cred"/);
});
