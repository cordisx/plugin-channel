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
      return { url: "channel-chat-test:inline.css", shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "channel-chat-test:inline.css") {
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

const chatApi = await import("../dist/channel-chat-api.js");
const { ChannelChatPane } = await import("../dist/pages/channel-chat-pane.js");
const { ChannelChatContextMenu } = await import("../dist/pages/channel-chat-context-menu.js");
const { ChannelConversationCatalog } = await import("../dist/conversation-catalog.js");
hooks.deregister();

const readyAccount = {
  connectionToken: "conn-feishu-1",
  adapterKind: "feishu",
  displayName: "CordisX Channel 联调",
  accountName: "CordisX Bot",
  connectionState: "ready",
  configurationState: "ready",
  implementationStatus: "implemented",
  generation: 2,
  lastGoodRevision: 5,
  inbound: { pending: 0, retrying: 0, deadLetter: 0 },
  outbound: { pending: 0, retrying: 0, deadLetter: 0 },
  availableOperations: ["connection.update", "connection.disable"],
};

const localNode = {
  nodeId: "node-mac",
  displayName: "MacBook",
  isSelf: true,
  online: true,
  revision: 10,
  availableOperations: [],
  accounts: [readyAccount],
  remoteWritable: true,
};

const remoteNode = {
  nodeId: "node-gear",
  displayName: "gear-dev",
  isSelf: false,
  online: true,
  revision: 4,
  availableOperations: [],
  accounts: [readyAccount],
  remoteWritable: true,
};

function createPageProps(overrides = {}) {
  return {
    routeId: "channel:settings",
    params: {},
    signal: new AbortController().signal,
    navigation: { navigate: async () => {}, back: async () => {} },
    localization: { getSnapshot: () => ({ locale: "zh-CN" }) },
    controls: { setHeaderActionLabel() {} },
    manager: {
      snapshot: () => ({
        contract: "cordisx.channel-runtime-snapshot/v3",
        schemaVersion: 3,
        profileId: "profile-1",
        hostGeneration: "gen-1",
        revision: 10,
        observedAt: "2026-01-01T00:00:00.000Z",
        accounts: [readyAccount],
        bindings: [],
        pendingAuthorizations: [],
        availableOperations: [],
      }),
      subscribe: () => ({ dispose() {} }),
      issue: async () => ({ status: "unavailable" }),
      execute: async () => ({ status: "applied", revision: 11 }),
      queryLogs: async () => ({ entries: [] }),
      exportLogs: async () => ({ status: "created" }),
    },
    notifications: { show() {} },
    conversations: new ChannelConversationCatalog(),
    locale: "zh-CN",
    summaryAvailable: false,
    snapshotOnly: false,
    configurationOnly: false,
    ...overrides,
  };
}

test("shouldDefaultToSettingsMode opens chat for configured bots (including standalone configurationOnly/snapshotOnly) and settings only for missing, incomplete, or tenant-pending accounts", () => {
  assert.equal(chatApi.shouldDefaultToSettingsMode(readyAccount), false);
  assert.equal(chatApi.shouldDefaultToSettingsMode({ ...readyAccount, connectionState: "disabled" }), false);
  assert.equal(chatApi.shouldDefaultToSettingsMode(readyAccount, { configurationOnly: true }), false);
  assert.equal(chatApi.shouldDefaultToSettingsMode(readyAccount, { snapshotOnly: true }), false);
  assert.equal(chatApi.shouldDefaultToSettingsMode({ ...readyAccount, configurationState: "incomplete" }), true);
  assert.equal(
    chatApi.shouldDefaultToSettingsMode(
      { ...readyAccount, configurationState: "incomplete" },
      { configurationOnly: true },
    ),
    true,
  );
  assert.equal(
    chatApi.shouldDefaultToSettingsMode({ ...readyAccount, lastErrorCode: "TENANT_IDENTIFICATION_PENDING" }),
    true,
  );
  assert.equal(
    chatApi.shouldDefaultToSettingsMode(
      { ...readyAccount, lastErrorCode: "TENANT_IDENTIFICATION_PENDING" },
      { configurationOnly: true },
    ),
    true,
  );
  assert.equal(chatApi.shouldDefaultToSettingsMode(undefined), true);
});

test("buildConversationDeepLink constructs canonical Web Manager URLs for local and remote Mesh sessions", () => {
  const localUrl = chatApi.buildConversationDeepLink({
    sessionId: "sess-123",
    providerId: "codex",
    nodeId: "node-mac",
    selfNodeId: "node-mac",
    messageId: "msg-42",
  });
  assert.equal(
    localUrl,
    "/manager/app/conversations%3Aopen-web/web-chat-session?p.providerId=%22codex%22&p.sessionId=%22sess-123%22#message-msg-42",
  );

  const remoteUrl = chatApi.buildConversationDeepLink({
    sessionId: "sess-remote-1",
    providerId: "codex",
    nodeId: "node-gear",
    selfNodeId: "node-mac",
    turnId: "turn-7",
  });
  assert.equal(
    remoteUrl,
    "/manager/app/conversations%3Aopen-web/web-chat-session?p.providerId=%22mesh%3Anode-gear%3Acodex%22&p.sessionId=%22sess-remote-1%22#turn-turn-7",
  );

  // Already-prefixed mesh providerId is not double-prefixed.
  const alreadyPrefixed = chatApi.buildConversationDeepLink({
    sessionId: "sess-remote-2",
    providerId: "mesh:node-gear:codex",
    nodeId: "node-gear",
    isRemoteNode: true,
  });
  assert.equal(
    alreadyPrefixed,
    "/manager/app/conversations%3Aopen-web/web-chat-session?p.providerId=%22mesh%3Anode-gear%3Acodex%22&p.sessionId=%22sess-remote-2%22",
  );

  assert.equal(chatApi.buildConversationDeepLink({ providerId: "codex" }), undefined);
  assert.equal(
    chatApi.buildAbsoluteDeepLink(localUrl, "https://cordisx.local"),
    `https://cordisx.local${localUrl}`,
  );
});

test("filterChatConversations and mergeChatMessages filter, dedupe, sort chronologically, and keep failed optimistic messages", () => {
  const conversations = [
    {
      conversationId: "oc_group_1",
      externalConversationId: "oc_group_1",
      kind: "group",
      title: "联调测试群",
      bindingCount: 2,
      receivedCount: 10,
      sentCount: 8,
      lastMessagePreview: "PR #27 已合入",
    },
    {
      conversationId: "ou_dm_2",
      externalConversationId: "ou_dm_2",
      kind: "direct",
      title: "张三",
      bindingCount: 1,
      receivedCount: 3,
      sentCount: 2,
      lastMessagePreview: "帮忙看下部署",
    },
  ];
  assert.deepEqual(
    chatApi.filterChatConversations(conversations, "联调", "zh-CN").map(c => c.conversationId),
    ["oc_group_1"],
  );
  assert.deepEqual(
    chatApi.filterChatConversations(conversations, "私聊", "zh-CN").map(c => c.conversationId),
    ["ou_dm_2"],
  );
  assert.deepEqual(
    chatApi.filterChatConversations(conversations, "部署", "zh-CN").map(c => c.conversationId),
    ["ou_dm_2"],
  );

  const failedOptimistic = {
    messageId: "optimistic-1",
    direction: "outbound",
    isBot: true,
    text: "发送重试",
    occurredAt: "2026-12-18T08:05:00.000Z",
    state: "failed",
    optimistic: true,
    localError: "网络异常",
  };
  const merged = chatApi.mergeChatMessages(
    [failedOptimistic],
    [
      {
        messageId: "m-2",
        direction: "outbound",
        isBot: true,
        text: "第二条",
        occurredAt: "2026-12-18T08:02:00.000Z",
      },
      {
        messageId: "m-1",
        direction: "inbound",
        isBot: false,
        text: "第一条",
        occurredAt: "2026-12-18T08:01:00.000Z",
      },
    ],
    "replace",
  );
  assert.deepEqual(merged.map(m => m.messageId), ["m-1", "m-2", "optimistic-1"]);
});

test("unified chat API client calls exact Mesh/local endpoints, normalizes sourceSession, handles send and 501 fallback", async () => {
  const requests = [];
  const mockFetch = async (url, init) => {
    requests.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined });
    if (url.includes("/conversations?")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          items: [{
            conversationId: "oc_1",
            externalConversationId: "oc_1",
            kind: "group",
            title: "核心研发群",
            bindingCount: 2,
            receivedCount: 4,
            sentCount: 3,
            lastActivityAt: "2026-12-18T08:00:00.000Z",
          }],
          nextCursor: "cur-2",
        }),
      };
    }
    if (url.includes("/messages?") && init.method === "GET") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          source: "merged",
          items: [
            {
              messageId: "om_2",
              direction: "outbound",
              isBot: true,
              senderName: "Gear Bot",
              text: "已发布 v1.3.3",
              occurredAt: "2026-12-18T08:02:00.000Z",
              state: "sent",
              replyToMessageId: "om_1",
              sourceSession: {
                sessionId: "sess-cli-99",
                providerId: "codex",
                nodeId: "node-gear",
                title: "发布脚本任务",
                turnId: "turn-5",
                messageId: "item-9",
                origin: "cli",
              },
            },
            {
              messageId: "om_1",
              direction: "inbound",
              isBot: false,
              senderName: "Alice",
              text: "请发版",
              occurredAt: "2026-12-18T08:01:00.000Z",
            },
          ],
          nextCursor: "older-1",
        }),
      };
    }
    if (url.includes("/bindings?")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          items: [{
            bindingToken: "bind-1",
            sessionId: "sess-cli-99",
            providerId: "codex",
            nodeId: "node-gear",
            title: "研发群主会话",
            state: "active",
          }],
        }),
      };
    }
    if (url.includes("/messages") && init.method === "POST") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          messageId: "om_3",
          state: "sent",
          occurredAt: "2026-12-18T08:03:00.000Z",
          text: "收到，马上处理",
          replyToMessageId: "om_1",
        }),
      };
    }
    return { ok: false, status: 501, json: async () => ({ ok: false, code: "UNSUPPORTED" }) };
  };

  const convs = await chatApi.fetchChannelConversations("node-gear", "conn-1", { limit: 30 }, mockFetch);
  assert.equal(convs.items.length, 1);
  assert.equal(convs.nextCursor, "cur-2");
  assert.equal(requests[0].url, "/api/mesh/nodes/node-gear/channels/connections/conn-1/conversations?limit=30");

  const msgs = await chatApi.fetchChannelMessages(
    "node-gear",
    "conn-1",
    "oc_1",
    { kind: "group", limit: 40 },
    mockFetch,
  );
  // Sorted chronologically oldest -> newest.
  assert.deepEqual(msgs.items.map(m => m.messageId), ["om_1", "om_2"]);
  assert.equal(msgs.items[1].sourceSession?.origin, "cli");
  assert.equal(msgs.items[1].sourceSession?.sessionId, "sess-cli-99");
  assert.equal(msgs.nextCursor, "older-1");

  const bindings = await chatApi.fetchChannelBindings("node-gear", "conn-1", "oc_1", { kind: "group" }, mockFetch);
  assert.equal(bindings.items.length, 1);
  assert.equal(bindings.items[0].title, "研发群主会话");

  const sent = await chatApi.sendChannelMessage(
    "node-gear",
    "conn-1",
    "oc_1",
    { kind: "group", text: "收到，马上处理", replyToMessageId: "om_1" },
    undefined,
    mockFetch,
  );
  assert.equal(sent.ok, true);
  assert.equal(sent.messageId, "om_3");
  assert.deepEqual(requests[3].body, { kind: "group", text: "收到，马上处理", replyToMessageId: "om_1" });

  // Older peer 501 returns graceful unsupported marker.
  const unsupportedFetch = async () => ({
    ok: false,
    status: 501,
    json: async () => ({ ok: false, code: "PEER_UNSUPPORTED" }),
  });
  const olderConvs = await chatApi.fetchChannelConversations("node-old", "conn-1", {}, unsupportedFetch);
  assert.equal(olderConvs.unsupported, true);
  const olderSend = await chatApi.sendChannelMessage(
    "node-old",
    "conn-1",
    "oc_1",
    { kind: "group", text: "hi" },
    undefined,
    unsupportedFetch,
  );
  assert.equal(olderSend.ok, false);
  assert.equal(olderSend.unsupported, true);
});

test("ChannelChatPane renders split group/DM list, inbound/outbound bubbles, CLI source deep-link, bound AI chips, bot-identity composer, and settings gear", () => {
  const html = renderToStaticMarkup(
    createElement(ChannelChatPane, {
      pageProps: createPageProps(),
      node: remoteNode,
      selfNodeId: "node-mac",
      account: readyAccount,
      groupedByDevice: true,
      narrow: false,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      onOpenSettings() {},
      initialConversations: [
        {
          conversationId: "oc_group_1",
          externalConversationId: "oc_group_1",
          kind: "group",
          title: "联调测试群",
          bindingCount: 2,
          receivedCount: 12,
          sentCount: 9,
          lastActivityAt: "2026-12-18T08:02:00.000Z",
          lastMessagePreview: "已发布完成",
        },
        {
          conversationId: "ou_dm_2",
          externalConversationId: "ou_dm_2",
          kind: "direct",
          title: "张三",
          bindingCount: 0,
          receivedCount: 1,
          sentCount: 1,
        },
      ],
      initialSelectedConversationId: "oc_group_1",
      initialBindings: [
        {
          bindingToken: "bind-1",
          sessionId: "sess-bound-1",
          providerId: "codex",
          nodeId: "node-gear",
          title: "联调主任务",
          state: "active",
        },
      ],
      initialMessages: [
        {
          messageId: "om_1",
          direction: "inbound",
          isBot: false,
          senderName: "张三",
          text: "帮我看下构建状态",
          occurredAt: "2026-12-18T08:01:00.000Z",
        },
        {
          messageId: "om_2",
          direction: "outbound",
          isBot: true,
          senderName: "CordisX Channel 联调",
          text: "构建已全部通过",
          occurredAt: "2026-12-18T08:02:00.000Z",
          state: "sent",
          replyToMessageId: "om_1",
          sourceSession: {
            sessionId: "sess-cli-7",
            providerId: "codex",
            nodeId: "node-gear",
            title: "CI 巡检任务",
            messageId: "msg-9",
            origin: "cli",
          },
        },
        {
          messageId: "opt-failed-1",
          direction: "outbound",
          isBot: true,
          senderName: "CordisX Channel 联调",
          text: "重试这条消息",
          occurredAt: "2026-12-18T08:03:00.000Z",
          state: "failed",
          optimistic: true,
          localError: "消息发送失败。",
        },
      ],
    }),
  );

  // Split IM structure, group/DM rows, bound AI count badge, and zero manual refresh buttons.
  assert.match(html, /data-channel-pane-mode="chat"/);
  assert.match(html, /data-channel-chat-conversations="true"/);
  assert.match(html, /data-channel-conversation-row="oc_group_1"/);
  assert.match(html, /data-channel-conversation-row="ou_dm_2"/);
  assert.match(html, /联调测试群/);
  assert.match(html, /群聊/);
  assert.match(html, /私聊/);
  assert.match(html, /2 个会话/);
  assert.doesNotMatch(html, /data-icon="host:refresh"/);
  assert.doesNotMatch(html, /data-icon="refresh"/);

  // Header shows bound AI session chip with remote mesh deep-link + top-right settings gear.
  assert.match(html, /data-channel-binding-chip="true"/);
  assert.match(
    html,
    /href="\/manager\/app\/conversations%3Aopen-web\/web-chat-session\?p\.providerId=%22mesh%3Anode-gear%3Acodex%22&amp;p\.sessionId=%22sess-bound-1%22"/,
  );
  assert.match(html, /data-channel-open-settings="true"/);
  assert.match(html, /aria-label="渠道设置"/);

  // Message stream renders inbound left, outbound right, reply quote, hover reply button, and CLI deep-link chip.
  assert.match(html, /data-channel-message="om_1" data-direction="inbound"/);
  assert.match(html, /data-channel-message="om_2" data-direction="outbound"/);
  assert.match(html, /data-reply-to="om_1"/);
  assert.match(html, /data-channel-reply-btn="om_1"/);
  assert.match(html, /data-channel-source-link="true" data-source-origin="cli"/);
  assert.match(html, /CI 巡检任务/);
  assert.match(
    html,
    /href="\/manager\/app\/conversations%3Aopen-web\/web-chat-session\?p\.providerId=%22mesh%3Anode-gear%3Acodex%22&amp;p\.sessionId=%22sess-cli-7%22#message-msg-9"/,
  );

  // Failed optimistic send renders inline inside the stream with Retry / Dismiss (not a chrome banner).
  assert.match(html, /data-channel-msg-error="true"/);
  assert.match(html, /重试/);
  assert.match(html, /移除/);

  // Bot-identity composer shows exact placeholder and identity indicator.
  assert.match(html, /placeholder="以「CordisX Channel 联调」身份发送消息…"/);
  assert.match(html, /以「CordisX Channel 联调」身份发送/);
  assert.match(html, /data-channel-chat-send="true"/);
});

test("ChannelChatPane shows friendly upgrade notice for older peer and disables composer when connection is disabled", () => {
  const upgradeHtml = renderToStaticMarkup(
    createElement(ChannelChatPane, {
      pageProps: createPageProps(),
      node: remoteNode,
      selfNodeId: "node-mac",
      account: readyAccount,
      groupedByDevice: true,
      narrow: false,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      onOpenSettings() {},
      initialConversations: [],
      initialUnsupported: true,
    }),
  );
  assert.match(upgradeHtml, /data-channel-chat-upgrade="true"/);
  assert.match(upgradeHtml, /升级当前 Host 或远端节点/);

  const disabledHtml = renderToStaticMarkup(
    createElement(ChannelChatPane, {
      pageProps: createPageProps(),
      node: localNode,
      selfNodeId: "node-mac",
      account: { ...readyAccount, connectionState: "disabled" },
      groupedByDevice: false,
      narrow: false,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      onOpenSettings() {},
      initialConversations: [{
        conversationId: "oc_1",
        externalConversationId: "oc_1",
        kind: "group",
        title: "测试群",
        bindingCount: 0,
        receivedCount: 0,
        sentCount: 0,
      }],
      initialSelectedConversationId: "oc_1",
      initialMessages: [],
    }),
  );
  assert.match(disabledHtml, /data-channel-chat-composer="true" data-disabled="true"/);
  assert.match(disabledHtml, /连接已停用/);
});

test("ChannelChatContextMenu renders open-source, open-new-tab, copy-link, and reply actions", () => {
  const html = renderToStaticMarkup(
    createElement(ChannelChatContextMenu, {
      menu: {
        x: 120,
        y: 200,
        messageId: "om_2",
        deepLinkUrl:
          "/manager/app/conversations%3Aopen-web/web-chat-session?p.providerId=%22codex%22&p.sessionId=%22s1%22",
        bindingToken: "bind-1",
        canReply: true,
      },
      locale: "zh-CN",
      onClose() {},
      onOpenSource() {},
      onOpenNewTab() {},
      onCopyLink() {},
      onReply() {},
    }),
  );
  assert.match(html, /data-channel-chat-context-menu="true"/);
  assert.match(html, /data-context-action="open-source"/);
  assert.match(html, /打开来源对话/);
  assert.match(html, /data-context-action="open-new-tab"/);
  assert.match(html, /在新标签页打开/);
  assert.match(html, /data-context-action="copy-link"/);
  assert.match(html, /复制链接/);
  assert.match(html, /data-context-action="reply"/);
  assert.match(html, /回复此消息/);
});
