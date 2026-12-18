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
      return { url: "channel-tree-test:inline.css", shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "channel-tree-test:inline.css") {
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
          export function Button({ children, variant, ...rest }) {
            return createElement("button", { type: "button", "data-variant": variant, ...rest }, children);
          }
          export function EmptyState({ title, description, action }) {
            return createElement("div", { "data-empty-state": "true" }, title, description, action);
          }
          export function Icon({ name, ...rest }) {
            return createElement("span", { "data-icon": name, ...rest });
          }
          export function IdentityVisual({ size, avatar }) {
            return createElement("span", { "data-identity-visual": "true", "data-size": size, "data-has-avatar": avatar ? "true" : "false" });
          }
          export function SearchField({ value, placeholder, ...rest }) {
            return createElement("input", { type: "search", value, readOnly: true, placeholder, "aria-label": rest["aria-label"] });
          }`,
      };
    }
    return next(url, context);
  },
});

const workspaceModel = await import("../dist/workspace-model.js");
const treeConversations = await import("../dist/channel-tree-conversations.js");
const { ChannelSidebar } = await import("../dist/pages/channel-sidebar.js");
const { DeviceFolderContextMenu } = await import("../dist/pages/channel-device-visibility.js");
hooks.deregister();

const botA = {
  connectionToken: "conn-feishu-1",
  adapterKind: "feishu",
  displayName: "CordisX Channel 联调",
  connectionState: "ready",
  configurationState: "ready",
  implementationStatus: "implemented",
  generation: 1,
  lastGoodRevision: 1,
  inbound: { pending: 0, retrying: 0, deadLetter: 0 },
  outbound: { pending: 0, retrying: 0, deadLetter: 0 },
  availableOperations: ["connection.disable"],
};

const botB = {
  ...botA,
  connectionToken: "conn-gear-1",
  displayName: "Gear Feishu Bot",
  appId: "cli_gear_99",
};

const localNode = {
  nodeId: "node-local",
  displayName: "C0M3WPP2CG",
  isSelf: true,
  online: true,
  revision: 5,
  availableOperations: [],
  accounts: [botA],
  remoteWritable: true,
};

const remoteNodes = [
  {
    ...localNode,
    nodeId: "node-erjie",
    displayName: "二介",
    isSelf: false,
    accounts: [{ ...botA, connectionToken: "conn-erjie-1", displayName: "Erjie Bot", appId: "cli_erjie_1" }],
  },
  { ...localNode, nodeId: "node-sanjie", displayName: "三介", isSelf: false, accounts: [] },
  { ...localNode, nodeId: "node-gear", displayName: "gear-dev", isSelf: false, accounts: [botB] },
  { ...localNode, nodeId: "node-miniapp", displayName: "miniapp-gear", isSelf: false, accounts: [] },
];

const fiveDevices = [localNode, ...remoteNodes];

test("resolveChannelTreeDepth and filterVisibleDeviceNodes auto-flatten across all 3 depths and persist hidden devices across remount", () => {
  const store = new Map();
  const mockLocalStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  };

  // 5 visible devices -> 3-level tree (Device -> Bot -> Conversation).
  assert.equal(treeConversations.resolveChannelTreeDepth(fiveDevices), 3);

  // Hide 4 remote devices and persist to localStorage.
  const hiddenIds = remoteNodes.map(n => n.nodeId);
  workspaceModel.writeHiddenNodeIds(hiddenIds, mockLocalStorage);
  // Simulate remount reading back persisted hiddenNodeIds.
  const restoredHidden = workspaceModel.readHiddenNodeIds(mockLocalStorage);
  assert.deepEqual(restoredHidden, hiddenIds);

  const visibleAfterHide = workspaceModel.filterVisibleDeviceNodes(fiveDevices, restoredHidden);
  assert.deepEqual(visibleAfterHide.map(n => n.nodeId), ["node-local"]);
  // 1 visible device + 1 visible bot -> auto-flattens to 1-level tree!
  assert.equal(treeConversations.resolveChannelTreeDepth(visibleAfterHide), 1);

  // 1 visible device + 2 visible bots -> auto-flattens to 2-level tree!
  const twoBotLocal = [{ ...localNode, accounts: [botA, botB] }];
  assert.equal(treeConversations.resolveChannelTreeDepth(twoBotLocal), 2);

  // Unhiding all devices restores 3-level tree.
  workspaceModel.writeHiddenNodeIds([], mockLocalStorage);
  assert.deepEqual(workspaceModel.readHiddenNodeIds(mockLocalStorage), []);
  const restoredVisible = workspaceModel.filterVisibleDeviceNodes(
    fiveDevices,
    workspaceModel.readHiddenNodeIds(mockLocalStorage),
  );
  assert.equal(restoredVisible.length, 5);
  assert.equal(treeConversations.resolveChannelTreeDepth(restoredVisible), 3);
});

test("filterChannelTree searches across device name, bot name, appId, and loaded Level-3 conversation titles and auto-expands matching branches", () => {
  const conversationsByBot = {
    "node-local::conn-feishu-1": {
      items: [
        {
          conversationId: "oc_cli_1117",
          externalConversationId: "oc_cli_1117",
          kind: "group",
          title: "CordisX CLI 验收 1117",
          bindingCount: 1,
          receivedCount: 4,
          sentCount: 2,
        },
        {
          conversationId: "ou_other",
          externalConversationId: "ou_other",
          kind: "direct",
          title: "王五",
          bindingCount: 0,
          receivedCount: 1,
          sentCount: 1,
        },
      ],
    },
    "node-gear::conn-gear-1": {
      items: [{
        conversationId: "oc_gear_ops",
        externalConversationId: "oc_gear_ops",
        kind: "group",
        title: "Gear 运维通知群",
        bindingCount: 0,
        receivedCount: 2,
        sentCount: 1,
      }],
    },
  };

  // Match by Level-3 conversation title -> keeps only parent device & bot, filters to matching conversation, flags auto-expand.
  const convMatch = treeConversations.filterChannelTree(
    fiveDevices,
    conversationsByBot,
    "zh-CN",
    "验收 1117",
    "all",
  );
  assert.equal(convMatch.length, 1);
  assert.equal(convMatch[0].node.nodeId, "node-local");
  assert.equal(convMatch[0].bots.length, 1);
  assert.equal(convMatch[0].bots[0].matchedByConversation, true);
  assert.deepEqual(convMatch[0].bots[0].visibleConversations?.map(c => c.conversationId), ["oc_cli_1117"]);

  // Match by Level-2 App ID -> keeps parent device & bot.
  const appIdMatch = treeConversations.filterChannelTree(
    fiveDevices,
    conversationsByBot,
    "zh-CN",
    "cli_gear_99",
    "all",
  );
  assert.deepEqual(appIdMatch.map(g => g.node.nodeId), ["node-gear"]);

  // Match by Level-1 device name -> keeps device.
  const deviceMatch = treeConversations.filterChannelTree(fiveDevices, conversationsByBot, "zh-CN", "三介", "all");
  assert.deepEqual(deviceMatch.map(g => g.node.nodeId), ["node-sanjie"]);
});

test("ChannelSidebar renders loading, empty, failed, and 501 upgrade status leaves under expanded bots and renders DeviceFolderContextMenu", () => {
  const mkState = overrides => ({
    items: [],
    loading: false,
    loadingMore: false,
    loaded: true,
    failed: false,
    unsupported: false,
    usingLocalFallback: false,
    ...overrides,
  });

  const loadingHtml = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [botA, botB],
      totalCount: 2,
      selectedToken: botA.connectionToken,
      selectedNodeId: "node-local",
      devices: [{ ...localNode, accounts: [botA, botB] }],
      conversationsByBot: {
        "node-local::conn-feishu-1": mkState({ loading: true, loaded: false }),
        "node-local::conn-gear-1": mkState({ unsupported: true }),
      },
      expandedBots: {
        "node-local::conn-feishu-1": true,
        "node-local::conn-gear-1": true,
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
      canOpenSettings: false,
      settingsLabelKey: "settings.title",
      onSelect() {},
      onOpenBotSettings() {},
    }),
  );
  assert.match(loadingHtml, /data-channel-bot-status-leaf="loading"/);
  assert.match(loadingHtml, /加载会话中…/);
  assert.match(loadingHtml, /data-channel-bot-status-leaf="unsupported"/);
  assert.match(loadingHtml, /需升级节点以查看聊天/);

  const emptyAndFailedHtml = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [botA, botB],
      totalCount: 2,
      selectedToken: botA.connectionToken,
      selectedNodeId: "node-local",
      devices: [{ ...localNode, accounts: [botA, botB] }],
      conversationsByBot: {
        "node-local::conn-feishu-1": mkState({ items: [] }),
        "node-local::conn-gear-1": mkState({ failed: true }),
      },
      expandedBots: {
        "node-local::conn-feishu-1": true,
        "node-local::conn-gear-1": true,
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
      canOpenSettings: false,
      settingsLabelKey: "settings.title",
      onSelect() {},
      onOpenBotSettings() {},
      onRetryBotConversations() {},
    }),
  );
  assert.match(emptyAndFailedHtml, /data-channel-bot-status-leaf="empty"/);
  assert.match(emptyAndFailedHtml, /暂无群聊\/私聊/);
  assert.match(emptyAndFailedHtml, /data-channel-bot-status-leaf="failed"/);
  assert.match(emptyAndFailedHtml, /加载会话失败/);
  assert.match(emptyAndFailedHtml, /重试/);

  const ctxMenuHtml = renderToStaticMarkup(
    createElement(DeviceFolderContextMenu, {
      menu: { x: 100, y: 120, nodeId: "node-gear", canAdd: true },
      locale: "zh-CN",
      onClose() {},
      onHideDevice() {},
      onCreateOnDevice() {},
    }),
  );
  assert.match(ctxMenuHtml, /data-channel-device-context-menu="node-gear"/);
  assert.match(ctxMenuHtml, /data-device-context-action="hide"/);
  assert.match(ctxMenuHtml, /隐藏该设备/);
  assert.match(ctxMenuHtml, /data-device-context-action="add"/);
  assert.match(ctxMenuHtml, /在此设备上新建连接/);
});
