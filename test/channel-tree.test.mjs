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
const chatApi = await import("../dist/channel-chat-api.js");
const treeConversations = await import("../dist/channel-tree-conversations.js");
const { ChannelSidebar } = await import("../dist/pages/channel-sidebar.js");
const { ChannelTreeGroupRow, ConversationTreeVisual } = await import("../dist/pages/channel-sidebar-tree.js");
const { ChannelTreeContextMenu, DeviceFolderContextMenu } = await import("../dist/pages/channel-device-visibility.js");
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

test("persistent 3-level pinning toggles, deduplicates, persists across remount, and respects meshConnectionToken stability", () => {
  const store = new Map();
  const mockLocalStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  };

  let pinned = workspaceModel.readPinnedItems(mockLocalStorage);
  assert.deepEqual(pinned, workspaceModel.EMPTY_PINNED_ITEMS);

  // Pin devices in specific order: gear-dev first, then erjie.
  pinned = workspaceModel.togglePinnedDevice(pinned, "node-gear");
  pinned = workspaceModel.togglePinnedDevice(pinned, "node-erjie");
  assert.deepEqual(pinned.devices, ["node-gear", "node-erjie"]);

  // Pin a local bot that has deterministic meshConnectionToken (chm_...).
  const selfBotWithMesh = { ...botA, connectionToken: "chm1_ephemeral_1", meshConnectionToken: "chm_stable_1" };
  pinned = workspaceModel.togglePinnedBot(pinned, "node-local", selfBotWithMesh);
  assert.deepEqual(pinned.bots, ["node-local:chm_stable_1"]);
  assert.equal(workspaceModel.findBotPinIndex(pinned, "node-local", selfBotWithMesh), 0);

  // Pin two conversations in specific order.
  pinned = workspaceModel.togglePinnedConversation(pinned, "node-local", selfBotWithMesh, "oc_second");
  pinned = workspaceModel.togglePinnedConversation(pinned, "node-local", selfBotWithMesh, "oc_first");
  assert.deepEqual(pinned.conversations, [
    "node-local:chm_stable_1:oc_second",
    "node-local:chm_stable_1:oc_first",
  ]);

  // Persist and verify remount readback.
  workspaceModel.writePinnedItems(pinned, mockLocalStorage);
  const restored = workspaceModel.readPinnedItems(mockLocalStorage);
  assert.deepEqual(restored, pinned);

  // Unpinning removes entries cleanly.
  const unpinned = workspaceModel.togglePinnedConversation(
    workspaceModel.togglePinnedBot(
      workspaceModel.togglePinnedDevice(restored, "node-gear"),
      "node-local",
      selfBotWithMesh,
    ),
    "node-local",
    selfBotWithMesh,
    "oc_second",
  );
  assert.deepEqual(unpinned.devices, ["node-erjie"]);
  assert.deepEqual(unpinned.bots, []);
  assert.deepEqual(unpinned.conversations, ["node-local:chm_stable_1:oc_first"]);

  // Malformed storage payload degrades safely.
  store.set(workspaceModel.PINNED_ITEMS_STORAGE_KEY, "{bad json");
  assert.deepEqual(workspaceModel.readPinnedItems(mockLocalStorage), workspaceModel.EMPTY_PINNED_ITEMS);
});

test("ChannelSidebar sorts pinned devices, bots, and conversations first across 3-level, 2-level, and 1-level trees and renders pin badges + context menus", () => {
  const conv1 = {
    conversationId: "oc_1",
    externalConversationId: "oc_1",
    kind: "group",
    title: "普通群聊",
    bindingCount: 0,
    receivedCount: 1,
    sentCount: 1,
  };
  const conv2 = {
    conversationId: "oc_2",
    externalConversationId: "oc_2",
    kind: "group",
    title: "置顶核心群",
    bindingCount: 1,
    receivedCount: 5,
    sentCount: 4,
  };
  const convState = {
    items: [conv1, conv2],
    loading: false,
    loadingMore: false,
    loaded: true,
    failed: false,
    unsupported: false,
    usingLocalFallback: false,
  };
  const pinnedItems = {
    devices: ["node-gear"],
    bots: ["node-local:conn-gear-1"],
    conversations: ["node-local:conn-feishu-1:oc_2", "node-gear:conn-gear-1:oc_2"],
  };

  // Depth 3: pinned remote device (node-gear) sorts before local device (node-local), with pin badge + [•••].
  const depth3Html = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [botA],
      totalCount: 2,
      selectedToken: botB.connectionToken,
      selectedNodeId: "node-gear",
      selectedConversationId: "oc_2",
      devices: [localNode, remoteNodes[2]],
      deviceGroups: [
        { node: localNode, accounts: [botA] },
        { node: remoteNodes[2], accounts: [botB] },
      ],
      conversationsByBot: {
        "node-gear::conn-gear-1": convState,
      },
      pinnedItems,
      onTogglePinDevice() {},
      onTogglePinBot() {},
      onTogglePinConversation() {},
      onOpenBotSettings() {},
      groupedByDevice: true,
      treeDepth: 3,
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
      onSelectConversation() {},
    }),
  );
  assert.ok(
    depth3Html.indexOf("data-device-group=\"node-gear\"") < depth3Html.indexOf("data-device-group=\"node-local\""),
    "pinned device must render before unpinned device",
  );
  assert.ok(
    depth3Html.indexOf("data-channel-conversation-leaf=\"oc_2\"")
      < depth3Html.indexOf("data-channel-conversation-leaf=\"oc_1\""),
    "pinned conversation must render before unpinned conversation",
  );
  assert.match(depth3Html, /data-pinned="true"[^>]*data-device-group="node-gear"/);
  assert.match(depth3Html, /data-channel-pinned-icon="true"/);
  assert.match(depth3Html, /data-pin-glyph="true"/);
  assert.match(depth3Html, /data-bot-more="conn-gear-1"/);
  assert.match(depth3Html, /data-conversation-more="oc_2"/);

  // Depth 2: pinned bot (botB) sorts before unpinned bot (botA).
  const depth2Html = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [botA, botB],
      totalCount: 2,
      selectedToken: botB.connectionToken,
      selectedNodeId: "node-local",
      devices: [{ ...localNode, accounts: [botA, botB] }],
      pinnedItems,
      onTogglePinBot() {},
      onTogglePinConversation() {},
      onOpenBotSettings() {},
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
    }),
  );
  assert.ok(
    depth2Html.indexOf("data-connection-token=\"conn-gear-1\"")
      < depth2Html.indexOf("data-connection-token=\"conn-feishu-1\""),
    "pinned bot must render before unpinned bot in 2-level tree",
  );
  assert.match(depth2Html, /data-pinned="true"[^>]*data-channel-bot-group="true"/);
  assert.match(depth2Html, /class="cxc-tree-corner-pin"[^>]*data-channel-pinned-icon="true"/);
  assert.doesNotMatch(depth2Html, /cxc-tree-pin-indicator|cxc-tree-label-with-pin/);

  // Depth 1 (flattened): pinned conversation sorts first with pin icon and hover [•••].
  const depth1Html = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [botA],
      totalCount: 1,
      selectedToken: botA.connectionToken,
      selectedNodeId: "node-local",
      selectedConversationId: "oc_2",
      devices: [localNode],
      conversationsByBot: { "node-local::conn-feishu-1": convState },
      pinnedItems,
      onTogglePinConversation() {},
      groupedByDevice: false,
      treeDepth: 1,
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
      onSelectConversation() {},
    }),
  );
  assert.ok(
    depth1Html.indexOf("data-channel-conversation-leaf=\"oc_2\"")
      < depth1Html.indexOf("data-channel-conversation-leaf=\"oc_1\""),
    "pinned conversation must render before unpinned conversation in 1-level flattened tree",
  );
  assert.match(depth1Html, /data-pinned="true"[^>]*data-channel-conversation-leaf="oc_2"/);
  assert.match(depth1Html, /class="cxc-tree-corner-pin"[^>]*data-channel-pinned-icon="true"/);
  assert.doesNotMatch(depth1Html, /cxc-tree-pin-indicator/);
  assert.match(depth1Html, /data-conversation-more="oc_2"/);

  // Unified context menu renders Pin / Unpin for Device, Bot, and Conversation.
  const deviceMenuHtml = renderToStaticMarkup(
    createElement(ChannelTreeContextMenu, {
      menu: { kind: "device", x: 10, y: 10, nodeId: "node-gear", canAdd: false, pinned: false },
      locale: "zh-CN",
      onClose() {},
      onTogglePinDevice() {},
      onHideDevice() {},
    }),
  );
  assert.match(deviceMenuHtml, /data-pin-action="device" data-pinned="false"/);
  assert.match(deviceMenuHtml, /置顶该设备/);

  const botMenuHtml = renderToStaticMarkup(
    createElement(ChannelTreeContextMenu, {
      menu: {
        kind: "bot",
        x: 10,
        y: 10,
        nodeId: "node-local",
        connectionToken: "conn-gear-1",
        pinned: true,
        canReconnect: true,
        toggleOperation: "connection.disable",
      },
      locale: "zh-CN",
      onClose() {},
      onTogglePinBot() {},
      onReconnectBot() {},
      onToggleBotConnection() {},
    }),
  );
  assert.match(botMenuHtml, /data-pin-action="bot" data-pinned="true"/);
  assert.match(botMenuHtml, /取消置顶/);
  assert.doesNotMatch(botMenuHtml, /data-bot-context-action="settings"/);
  assert.match(botMenuHtml, /data-bot-context-action="reconnect"/);
  assert.match(botMenuHtml, /重新连接/);
  assert.match(botMenuHtml, /data-bot-context-action="toggle" data-bot-operation="connection\.disable"/);
  assert.match(botMenuHtml, /停用连接/);

  const convMenuHtml = renderToStaticMarkup(
    createElement(ChannelTreeContextMenu, {
      menu: {
        kind: "conversation",
        x: 10,
        y: 10,
        nodeId: "node-local",
        connectionToken: "conn-feishu-1",
        conversationId: "oc_1",
        pinned: false,
      },
      locale: "zh-CN",
      onClose() {},
      onTogglePinConversation() {},
      onOpenConversationSettings() {},
    }),
  );
  assert.match(convMenuHtml, /data-pin-action="conversation" data-pinned="false"/);
  assert.match(convMenuHtml, /置顶该聊天/);
  assert.match(convMenuHtml, /data-conv-context-action="settings"/);
  assert.match(convMenuHtml, /群聊设置/);
});

test("ConversationTreeVisual renders colored initial monogram for DM without avatar and keeps host:chat for groups", () => {
  const dmTone = chatApi.senderAvatarToneIndex("oc_dm_feng");
  const dmHtml = renderToStaticMarkup(
    createElement(ConversationTreeVisual, {
      conversation: {
        conversationId: "oc_dm_feng",
        kind: "direct",
        title: "奉天",
      },
      locale: "zh-CN",
    }),
  );
  assert.match(dmHtml, /data-avatar-monogram="true"/);
  assert.match(dmHtml, new RegExp(`data-avatar-tone="${dmTone}"`));
  assert.match(dmHtml, /<span class="cxc-tree-conv-monogram">奉<\/span>/);
  assert.doesNotMatch(dmHtml, /data-icon="account"/);

  const latinDmHtml = renderToStaticMarkup(
    createElement(ConversationTreeVisual, {
      conversation: {
        conversationId: "oc_dm_alice",
        kind: "direct",
        title: "Alice Smith",
      },
      locale: "en",
    }),
  );
  assert.match(latinDmHtml, /<span class="cxc-tree-conv-monogram">A<\/span>/);

  const dmWithAvatarHtml = renderToStaticMarkup(
    createElement(ConversationTreeVisual, {
      conversation: {
        conversationId: "oc_dm_img",
        kind: "direct",
        title: "奉天",
        avatarUrl: "https://example.com/feng.png",
      },
      locale: "zh-CN",
    }),
  );
  assert.match(dmWithAvatarHtml, /src="https:\/\/example\.com\/feng\.png"/);
  assert.doesNotMatch(dmWithAvatarHtml, /data-avatar-monogram="true"/);

  const groupHtml = renderToStaticMarkup(
    createElement(ConversationTreeVisual, {
      conversation: {
        conversationId: "oc_group_1",
        kind: "group",
        title: "联调测试群",
      },
      locale: "zh-CN",
    }),
  );
  assert.doesNotMatch(groupHtml, /data-avatar-monogram="true"/);
  assert.match(groupHtml, /data-icon="host:chat"/);
});

test("collapsed device and bot tree rows display inline selected paths with active-ancestor highlight", () => {
  // Pure helper behavior.
  assert.deepEqual(
    treeConversations.buildCollapsedSelectedPath(["二介", "二介", "奉自利"]),
    { segments: ["二介", "二介", "奉自利"], fullTitle: "二介 / 二介 / 奉自利" },
  );
  assert.deepEqual(
    treeConversations.buildCollapsedSelectedPath(["二介", "奉自利"], ["二介", "二介", "奉自利"]),
    { segments: ["二介", "奉自利"], fullTitle: "二介 / 二介 / 奉自利" },
  );
  assert.deepEqual(
    treeConversations.buildCollapsedSelectedPath(["二介", "二介", ""]),
    { segments: ["二介", "二介"], fullTitle: "二介 / 二介" },
  );
  assert.equal(treeConversations.buildCollapsedSelectedPath(["二介"]), undefined);

  const erjieBot = {
    ...botA,
    connectionToken: "conn-erjie-path",
    displayName: "二介",
    appId: "cli_erjie_path",
  };
  const erjieNode = {
    ...localNode,
    nodeId: "node-erjie-path",
    displayName: "二介",
    isSelf: false,
    online: true,
    accounts: [erjieBot],
  };
  const fengConv = {
    conversationId: "oc_feng_zili",
    externalConversationId: "oc_feng_zili",
    kind: "direct",
    title: "奉自利",
    bindingCount: 0,
    receivedCount: 2,
    sentCount: 1,
  };
  const conversationsByBot = {
    "node-erjie-path::conn-erjie-path": {
      items: [fengConv],
      loading: false,
      loadingMore: false,
      loaded: true,
      failed: false,
      unsupported: false,
      usingLocalFallback: false,
    },
  };

  const baseProps = {
    accounts: [botA, erjieBot],
    totalCount: 2,
    selectedToken: erjieBot.connectionToken,
    selectedNodeId: erjieNode.nodeId,
    selectedConversationId: fengConv.conversationId,
    devices: [localNode, erjieNode],
    deviceGroups: [
      { node: localNode, accounts: [botA] },
      { node: erjieNode, accounts: [erjieBot] },
    ],
    conversationsByBot,
    groupedByDevice: true,
    treeDepth: 3,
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
    onSelectConversation() {},
    onOpenBotSettings() {},
  };

  const origSessionStorageDesc = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const mockStore = new Map();
  const mockSessionStorage = {
    getItem: key => mockStore.get(key) ?? null,
    setItem: (key, value) => mockStore.set(key, value),
    removeItem: key => mockStore.delete(key),
    clear: () => mockStore.clear(),
  };
  Object.defineProperty(globalThis, "sessionStorage", {
    value: mockSessionStorage,
    configurable: true,
    writable: true,
  });

  try {
    // 1. Device node collapsed with active conversation -> x / y / z (二介 / 二介 / 奉自利)
    workspaceModel.writeCollapsedDevices({ [erjieNode.nodeId]: true }, mockSessionStorage);
    const collapsedDeviceHtml = renderToStaticMarkup(
      createElement(ChannelSidebar, {
        ...baseProps,
        expandedBots: { "node-erjie-path::conn-erjie-path": true },
      }),
    );
    assert.match(
      collapsedDeviceHtml,
      /data-expanded="false"[^>]*data-contains-selected="true"[^>]*data-device-group="node-erjie-path"/,
    );
    assert.match(collapsedDeviceHtml, /aria-label="二介 \/ 二介 \/ 奉自利"/);
    assert.match(collapsedDeviceHtml, /class="cxc-tree-collapsed-path" title="二介 \/ 二介 \/ 奉自利"/);
    const collapsedDeviceText = collapsedDeviceHtml
      .match(/<span class="cxc-tree-collapsed-path"[^>]*>([\s\S]*?)<\/span>(?=<\/span><span class="cxc-tree-chevron")/)
      ?.[1]
      ?.replace(/<[^>]+>/g, "");
    assert.equal(collapsedDeviceText, "二介 / 二介 / 奉自利");
    assert.match(collapsedDeviceHtml, /class="cxc-tree-collapsed-path-sep" aria-hidden="true"> \/ <\/span>/);
    assert.match(
      collapsedDeviceHtml,
      /class="cxc-tree-collapsed-path-segment cxc-tree-collapsed-path-leaf" data-path-segment="leaf">奉自利<\/span>/,
    );
    // Unselected device stays clean without data-contains-selected.
    assert.doesNotMatch(collapsedDeviceHtml, /data-contains-selected="true"[^>]*data-device-group="node-local"/);

    // 1b. Device node collapsed with bot selected and no conversation -> x / y (二介 / 二介)
    const collapsedDeviceNoConvHtml = renderToStaticMarkup(
      createElement(ChannelSidebar, {
        ...baseProps,
        selectedConversationId: undefined,
      }),
    );
    assert.match(collapsedDeviceNoConvHtml, /data-contains-selected="true"[^>]*data-device-group="node-erjie-path"/);
    assert.match(collapsedDeviceNoConvHtml, /class="cxc-tree-collapsed-path" title="二介 \/ 二介"/);
    const noConvText = collapsedDeviceNoConvHtml
      .match(/<span class="cxc-tree-collapsed-path"[^>]*>([\s\S]*?)<\/span>(?=<\/span><span class="cxc-tree-chevron")/)
      ?.[1]
      ?.replace(/<[^>]+>/g, "");
    assert.equal(noConvText, "二介 / 二介");

    // 2. Device node expanded, bot node collapsed -> y / z (二介 / 奉自利) on bot row with full x / y / z title
    workspaceModel.writeCollapsedDevices({ [erjieNode.nodeId]: false }, mockSessionStorage);
    const collapsedBotHtml = renderToStaticMarkup(
      createElement(ChannelSidebar, {
        ...baseProps,
        expandedBots: { "node-erjie-path::conn-erjie-path": false },
      }),
    );
    assert.doesNotMatch(collapsedBotHtml, /data-contains-selected="true"[^>]*data-device-group="node-erjie-path"/);
    assert.match(
      collapsedBotHtml,
      /data-expanded="false"[^>]*data-contains-selected="true"[^>]*data-channel-bot-group="true"/,
    );
    assert.match(collapsedBotHtml, /class="cxc-tree-collapsed-path" title="二介 \/ 二介 \/ 奉自利"/);
    const collapsedBotText = collapsedBotHtml
      .match(/<span class="cxc-tree-collapsed-path"[^>]*>([\s\S]*?)<\/span>(?=<\/span><span class="cxc-tree-chevron")/)
      ?.[1]
      ?.replace(/<[^>]+>/g, "");
    assert.equal(collapsedBotText, "二介 / 奉自利");
    assert.match(
      collapsedBotHtml,
      /class="cxc-tree-collapsed-path-segment cxc-tree-collapsed-path-leaf" data-path-segment="leaf">奉自利<\/span>/,
    );

    // 3. Both device and bot expanded -> no collapsed inline path, conversation leaf highlighted normally
    const bothExpandedHtml = renderToStaticMarkup(
      createElement(ChannelSidebar, {
        ...baseProps,
        expandedBots: { "node-erjie-path::conn-erjie-path": true },
      }),
    );
    assert.doesNotMatch(bothExpandedHtml, /data-contains-selected="true"/);
    assert.doesNotMatch(bothExpandedHtml, /cxc-tree-collapsed-path/);
    assert.match(bothExpandedHtml, /data-selected="true"[^>]*data-channel-conversation-leaf="oc_feng_zili"/);

    // 4. Host NavTreeGroup integration receives data-contains-selected, toggleLabel, title, and collapsed path label
    const hostGroupHtml = renderToStaticMarkup(
      createElement(ChannelTreeGroupRow, {
        HostNavTree: {
          NavTree: ({ children }) => createElement("div", { className: "cxh-nav-tree" }, children),
          NavTreeGroup: ({ label, toggleLabel, children, ...rest }) =>
            createElement(
              "div",
              { className: "cxh-nav-tree-group", "aria-label": toggleLabel, ...rest },
              createElement("span", { className: "cxh-nav-tree-group-label" }, label),
              children,
            ),
          NavTreeItem: ({ label }) => createElement("button", { type: "button" }, label),
        },
        id: "node-erjie-path",
        label: "二介",
        expanded: false,
        active: true,
        collapsedPath: { segments: ["二介", "二介", "奉自利"], fullTitle: "二介 / 二介 / 奉自利" },
        icon: createElement("span", null, "icon"),
        actionCount: 2,
        className: "cxc-channel-device-group",
        dataAttributes: { "data-device-group": "node-erjie-path" },
        onExpandedChange() {},
        children: null,
      }),
    );
    assert.match(hostGroupHtml, /data-contains-selected="true"/);
    assert.match(hostGroupHtml, /data-action-count="2"/);
    assert.match(hostGroupHtml, /aria-label="二介 \/ 二介 \/ 奉自利"/);
    assert.match(hostGroupHtml, /title="二介 \/ 二介 \/ 奉自利"/);
    assert.match(hostGroupHtml, /class="cxc-tree-collapsed-path"/);
  } finally {
    if (origSessionStorageDesc) {
      Object.defineProperty(globalThis, "sessionStorage", origSessionStorageDesc);
    } else {
      delete globalThis.sessionStorage;
    }
  }
});

test("filterConfiguredDeviceNodes hides empty/unsupported/loading/offline devices and flattens tree depth", () => {
  const unconfiguredDevices = [
    { ...localNode, nodeId: "node-empty-online", displayName: "home-mac-mini", accounts: [] },
    {
      ...localNode,
      nodeId: "node-loading",
      displayName: "gcp-personal-relay",
      isSelf: false,
      loading: true,
      accounts: [],
    },
    {
      ...localNode,
      nodeId: "node-unsupported",
      displayName: "mbp14",
      isSelf: false,
      error: "unsupported",
      accounts: [],
    },
    { ...localNode, nodeId: "node-offline", displayName: "yijie-win", isSelf: false, online: false, accounts: [] },
  ];
  const mixed = [localNode, ...unconfiguredDevices];

  const configured = workspaceModel.filterConfiguredDeviceNodes(mixed);
  assert.deepEqual(configured.map(node => node.nodeId), ["node-local"]);
  assert.equal(workspaceModel.shouldGroupByDevice(configured), false);
  assert.equal(treeConversations.resolveChannelTreeDepth(configured), 1);

  const noneConfigured = workspaceModel.filterConfiguredDeviceNodes(unconfiguredDevices);
  assert.deepEqual(noneConfigured, []);

  // With 0 configured devices (allDevices=[]), sidebar renders accounts.empty + create CTA rather than all-devices-hidden.
  const emptySidebarHtml = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [],
      totalCount: 0,
      selectedToken: undefined,
      devices: noneConfigured,
      allDevices: noneConfigured,
      hiddenNodeIds: [],
      groupedByDevice: false,
      locale: "zh-CN",
      query: "",
      onQueryChange() {},
      stateFilter: "all",
      onStateFilterChange() {},
      headerHosted: true,
      canCreate: true,
      onCreate() {},
      canOpenSettings: false,
      settingsLabelKey: "settings.title",
      onSelect() {},
    }),
  );
  assert.doesNotMatch(emptySidebarHtml, /data-channel-all-devices-hidden="true"/);
  assert.doesNotMatch(emptySidebarHtml, /所有设备均已隐藏/);
  assert.match(emptySidebarHtml, /新建渠道/);

  // Standalone defensive rendering: error === "unsupported" renders device.unsupported rather than device.unreachable.
  const unsupportedHtml = renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [botA],
      totalCount: 1,
      selectedToken: botA.connectionToken,
      selectedNodeId: "node-local",
      devices: [localNode, unconfiguredDevices[2]],
      treeGroups: [
        { node: localNode, bots: [{ account: botA, matchedByConversation: false, visibleConversations: undefined }] },
        { node: unconfiguredDevices[2], bots: [] },
      ],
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
      canOpenSettings: false,
      settingsLabelKey: "settings.title",
      onSelect() {},
    }),
  );
  assert.match(unsupportedHtml, /未启用渠道插件。/);
  assert.doesNotMatch(unsupportedHtml, /暂时无法连接该设备。/);
});
