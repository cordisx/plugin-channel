import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { Context } from "@deepseek-ai/cordis";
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
      return { url: "channel-test:inline.css", shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "channel-test:inline.css") {
      return {
        format: "module",
        shortCircuit: true,
        source: `export default "";`,
      };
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
          const passthrough = () => null;
          export const Button = passthrough;
          export const Card = passthrough;
          export const Disclosure = passthrough;
          export const EmptyState = passthrough;
          export const FieldList = passthrough;
          export const FilterToolbar = passthrough;
          export const Heading = passthrough;
          export const IdentityVisual = passthrough;
          export const SchemaForm = passthrough;
          export const SearchField = passthrough;
          export const Select = passthrough;
          export const Stack = passthrough;
          export const Text = passthrough;
          export function Icon({ name, ...rest }) {
            return createElement("span", { "data-icon": name, ...rest });
          }
          export function StatusBadge({ tone, children, ...rest }) {
            return createElement("span", { "data-badge-tone": tone, ...rest }, children);
          }`,
      };
    }
    return next(url, context);
  },
});

const channelModule = await import("../dist/channel.js");
const {
  CHANNEL_TOOL_RENDERER_PRIORITY,
  CONVERSATIONS_TOOL_RENDERERS_CONTRACT,
  TOOL_PRESENTATION_CONTRACT,
  createChannelToolRegistrations,
  isConversationsToolRenderersService,
  registerChannelToolRenderers,
} = await import("../dist/conversations-tool-renderers.js");
const {
  extractChannelCliInvocation,
  formatReactionEmoji,
  matchChannelAsk,
  matchChannelReaction,
  matchChannelSend,
  matchChannelSendMany,
} = await import("../dist/channel-tool-matcher.js");
const {
  ChannelPromotedMessageRenderer,
  ChannelReactionStepRenderer,
} = await import("../dist/channel-tool-renderer-ui.js");

hooks.deregister();

function createMockToolRenderersService() {
  const active = new Map();
  let disposedCount = 0;
  return {
    active,
    get disposedCount() {
      return disposedCount;
    },
    service: {
      contract: CONVERSATIONS_TOOL_RENDERERS_CONTRACT,
      register(registration) {
        active.set(registration.id, registration);
        return () => {
          if (active.delete(registration.id)) disposedCount += 1;
        };
      },
      list() {
        return [...active.values()];
      },
    },
  };
}

function minimalChannelContext(ctx, adapterKinds = ["feishu"]) {
  const manager = {
    forOwnPresentationService() {
      return this;
    },
    presentationCapabilities: () => ({
      contract: "cordisx.channel-manager-presentation-capabilities/v1",
      schemaVersion: 1,
      mode: "standard",
    }),
    snapshot: () => ({
      accounts: adapterKinds.map((adapterKind, idx) => ({
        connectionToken: `conn-${idx}`,
        adapterKind,
        connectionState: "ready",
        configurationState: "ready",
        inbound: { pending: 0, retrying: 0, deadLetter: 0 },
        outbound: { pending: 0, retrying: 0, deadLetter: 0 },
        availableOperations: [],
      })),
      bindings: [],
      availableOperations: [],
    }),
    subscribe: () => ({ dispose() {} }),
  };
  ctx.reflect.provide("i18n", { define() {} });
  ctx.reflect.provide("slots", { register() {} });
  ctx.reflect.provide("pages", { register: () => () => {} });
  ctx.reflect.provide("routes", { register() {}, navigate: async () => {} });
  ctx.reflect.provide("commands", { register() {} });
  ctx.reflect.provide("managerContent", { replaceProjection: () => () => {} });
  ctx.reflect.provide("channelManager", manager);
  ctx.reflect.provide("notifications", { show() {} });
  return ctx;
}

test("keeps conversationsToolRenderers strictly optional so Channel works when Conversations is disabled", () => {
  assert.equal(channelModule.inject.includes("conversationsToolRenderers"), false);
  const root = new Context();
  const channelCtx = minimalChannelContext(root.isolate("agentLoop").extend({ id: "channel" }));
  const fiber = channelCtx.plugin(channelModule);
  assert.ok(fiber);
  return fiber.dispose();
});

test("optionally injects conversationsToolRenderers across sibling Cordis contexts in both mount orders and cleans up on unload", async () => {
  const root = new Context();
  const convCtx = root.isolate("agentLoop").extend({ id: "conversations" });
  const channelCtx = minimalChannelContext(root.isolate("agentLoop").extend({ id: "channel" }));

  // Order 1: Channel mounts first, Conversations provides later via reflect.provide + reflect.notify.
  const channelFiber = channelCtx.plugin(channelModule);
  const mock1 = createMockToolRenderersService();
  assert.equal(mock1.active.size, 0);

  const convFiber = convCtx.plugin(sub => {
    sub.reflect.provide("conversationsToolRenderers", mock1.service);
    sub.reflect.notify(["conversationsToolRenderers"]);
  });
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.deepEqual([...mock1.active.keys()].sort(), [
    "channel:ask",
    "channel:reaction",
    "channel:send",
    "channel:send-many",
  ]);
  for (const reg of mock1.active.values()) {
    assert.equal(reg.priority, CHANNEL_TOOL_RENDERER_PRIORITY);
    assert.equal(typeof reg.match, "function");
    assert.equal(typeof reg.render, "function");
  }

  // Unloading Channel disposes all 4 registrations while Conversations remains mounted.
  await channelFiber.dispose();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(mock1.active.size, 0);
  assert.equal(mock1.disposedCount, 4);

  // Order 2: Conversations is already mounted before Channel reloads; unloading Conversations cleans up Channel's registrations.
  const channelFiber2 = channelCtx.plugin(channelModule);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(mock1.active.size, 4);

  await convFiber.dispose();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(mock1.active.size, 0);
  assert.equal(mock1.disposedCount, 8);
  await channelFiber2.dispose();
});

test("fails closed when conversationsToolRenderers has an unknown contract version", async () => {
  assert.equal(isConversationsToolRenderersService(null), false);
  assert.equal(isConversationsToolRenderersService({ contract: "wrong/v1", register() {} }), false);
  assert.equal(
    isConversationsToolRenderersService({ contract: CONVERSATIONS_TOOL_RENDERERS_CONTRACT, register() {} }),
    true,
  );

  const root = new Context();
  const convCtx = root.isolate("agentLoop").extend({ id: "conversations" });
  const channelCtx = root.isolate("agentLoop").extend({ id: "channel" });
  let called = 0;
  registerChannelToolRenderers(channelCtx);
  const convFiber = convCtx.plugin(sub => {
    sub.reflect.provide("conversationsToolRenderers", {
      contract: "cordisx.conversations.tool-renderers/v99",
      register() {
        called += 1;
        return () => {};
      },
    });
    sub.reflect.notify(["conversationsToolRenderers"]);
  });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(called, 0);
  await convFiber.dispose();
});

test("extracts Channel CLI invocations cleanly while discarding sensitive flags", () => {
  const liveCmd =
    `env CORDISX_HOME=/tmp/secret-home /usr/local/bin/node /opt/cordisx/dist/src/cli.js channel send --profile dev --context super-secret-ctx-999 --input '{"text":"It'\\''s ready!","replyMode":"reply","target":{"label":"奉自利"}}'`;
  const parsed = extractChannelCliInvocation(liveCmd);
  assert.ok(parsed);
  assert.equal(parsed.kind, "send");
  assert.equal(parsed.input?.text, "It's ready!");
  assert.equal(parsed.input?.replyMode, "reply");
  assert.equal(parsed.flags.context, undefined);
  assert.equal(JSON.stringify(parsed).includes("super-secret-ctx-999"), false);
  assert.equal(JSON.stringify(parsed).includes("secret-home"), false);

  const compound =
    `cd /workspace && env FOO=1 node cli.js channel ask --context tok-hidden --input '{"prompt":"Deploy now?","options":["Yes","No"]}'`;
  const askParsed = extractChannelCliInvocation(compound);
  assert.equal(askParsed?.kind, "ask");
  assert.equal(askParsed?.input?.prompt, "Deploy now?");

  assert.equal(extractChannelCliInvocation("node cli.js channel guide --topic routing"), undefined);
  assert.equal(extractChannelCliInvocation("echo \"cli.js channel send\""), undefined);
});

test("matches live channel send from --input JSON before stdout exists and never leaks secrets", () => {
  const ctx = {
    item: {},
    itemIndex: 0,
    turnState: "running",
    commandLine:
      `env CORDISX_HOME=/private/cordisx node /app/cli.js channel send --profile dev --context SECRET_TOKEN_ABC --input '{"text":"你好，正在处理中","replyMode":"thread","target":{"label":"产品研发群","kind":"group"}}'`,
    state: "running",
  };
  const match = matchChannelSend(ctx, () => "feishu");
  assert.ok(match);
  assert.equal(match.placement, "promoted-message");
  assert.equal(match.data.kind, "send");
  assert.equal(match.data.platform, "feishu");
  assert.equal(match.data.status, "sending");
  assert.equal(match.data.body, "你好，正在处理中");
  assert.equal(match.data.targetLabel, "产品研发群");
  assert.equal(match.data.replyMode, "thread");
  const serialized = JSON.stringify(match);
  assert.equal(serialized.includes("SECRET_TOKEN_ABC"), false);
  assert.equal(serialized.includes("/private/cordisx"), false);
});

test("consumes $cordisx tool-presentation/v1 envelopes for send, send-many, ask, and reaction", () => {
  const sendMatch = matchChannelSend({
    item: {},
    itemIndex: 1,
    turnState: "completed",
    state: "completed",
    presentation: {
      contract: TOOL_PRESENTATION_CONTRACT,
      placement: "promoted-message",
      type: "channel.send",
      channel: { adapterId: "feishu", platform: "feishu" },
      target: { label: "奉自利", kind: "direct", replyMode: "reply" },
      body: "已完成修复并验证通过。",
      status: "sent",
      meta: { operationId: "op_1", externalMessageId: "om_123", deliveryState: "sent" },
    },
  });
  assert.ok(sendMatch);
  assert.equal(sendMatch.placement, "promoted-message");
  assert.equal(sendMatch.data.platform, "feishu");
  assert.equal(sendMatch.data.status, "delivered");
  assert.equal(sendMatch.data.targetLabel, "奉自利");
  assert.equal(sendMatch.data.body, "已完成修复并验证通过。");
  assert.equal(sendMatch.data.externalMessageId, "om_123");

  const batchMatch = matchChannelSendMany({
    item: {},
    itemIndex: 2,
    turnState: "completed",
    state: "completed",
    parsedOutputJson: {
      ok: false,
      results: [
        { label: "Alpha", ok: true, externalMessageId: "om_a" },
        { label: "Beta", ok: false, error: "User blocked bot" },
      ],
      $cordisx: {
        contract: TOOL_PRESENTATION_CONTRACT,
        placement: "promoted-message",
        type: "channel.send-many",
        channel: { adapterId: "feishu", platform: "feishu" },
        target: {
          count: 2,
          targets: [{ label: "Alpha" }, { label: "Beta" }],
        },
        body: "发布已完成",
        status: "failed",
        meta: { code: "PARTIAL_FAILURE" },
      },
    },
  });
  assert.ok(batchMatch);
  assert.equal(batchMatch.placement, "promoted-message");
  assert.equal(batchMatch.data.status, "partial");
  assert.equal(batchMatch.data.isHomogeneous, true);
  assert.equal(batchMatch.data.totalCount, 2);
  assert.equal(batchMatch.data.sentCount, 1);
  assert.equal(batchMatch.data.failedCount, 1);
  assert.equal(batchMatch.data.items?.[0]?.status, "delivered");
  assert.equal(batchMatch.data.items?.[1]?.status, "failed");
  assert.equal(batchMatch.data.items?.[1]?.error, "User blocked bot");

  const askMatch = matchChannelAsk({
    item: {},
    itemIndex: 3,
    turnState: "completed",
    state: "completed",
    presentation: {
      contract: TOOL_PRESENTATION_CONTRACT,
      placement: "promoted-message",
      type: "channel.ask",
      channel: { adapterId: "feishu", platform: "feishu" },
      target: { label: "奉自利" },
      body: "请选择发布策略：",
      options: [
        { label: "灰度发布", value: "canary" },
        { label: "全量发布", value: "full" },
      ],
      status: "sent",
    },
  });
  assert.ok(askMatch);
  assert.equal(askMatch.placement, "promoted-message");
  assert.equal(askMatch.data.options?.length, 2);
  assert.equal(askMatch.data.options?.[0]?.label, "灰度发布");

  const reactionMatch = matchChannelReaction({
    item: {},
    itemIndex: 4,
    turnState: "completed",
    state: "completed",
    presentation: {
      contract: TOOL_PRESENTATION_CONTRACT,
      placement: "step-summary",
      type: "channel.reaction",
      channel: { adapterId: "feishu", platform: "feishu" },
      target: { label: "奉自利" },
      status: "sent",
      meta: { action: "add", emojiType: "THUMBSUP", reactionId: "rx_1" },
    },
  });
  assert.ok(reactionMatch);
  assert.equal(reactionMatch.placement, "step-summary");
  assert.equal(reactionMatch.data.reactionAction, "add");
  assert.equal(reactionMatch.data.emojiDisplay, "👍");
  assert.equal(formatReactionEmoji("DONE"), "✅");
});

test("falls back cleanly to stdout JSON receipts for older Host CLIs without $cordisx", () => {
  const delivered = matchChannelSend({
    item: {},
    itemIndex: 0,
    turnState: "completed",
    state: "completed",
    commandLine: `cordisx channel send --input '{"text":"Hello"}'`,
    outputText: JSON.stringify({
      ok: true,
      adapterId: "feishu",
      deliveryState: "sent",
      externalMessageId: "om_777",
    }),
  });
  assert.ok(delivered);
  assert.equal(delivered.data.status, "delivered");
  assert.equal(delivered.data.platform, "feishu");
  assert.equal(delivered.data.externalMessageId, "om_777");

  const failed = matchChannelSend({
    item: {},
    itemIndex: 1,
    turnState: "completed",
    state: "failed",
    exitCode: 1,
    commandLine: `cordisx channel send --input '{"text":"Hello"}'`,
    outputText: JSON.stringify({
      ok: false,
      code: "CHANNEL_UNAVAILABLE",
      error: "Connection offline",
    }),
  });
  assert.ok(failed);
  assert.equal(failed.data.status, "failed");
  assert.equal(failed.data.errorCode, "CHANNEL_UNAVAILABLE");
  assert.equal(failed.data.errorMessage, "Connection offline");
});

test("renders official Feishu brand icon and localized delivery status badges for promoted messages and reaction steps", () => {
  const registrations = createChannelToolRegistrations(() => "feishu");
  assert.equal(registrations.length, 4);

  const sendingMatch = matchChannelSend({
    item: {},
    itemIndex: 0,
    turnState: "running",
    state: "running",
    commandLine: `node cli.js channel send --input '{"text":"正在同步状态","target":{"label":"奉自利"}}'`,
  }, () => "feishu");
  assert.ok(sendingMatch);
  const sendingHtml = renderToStaticMarkup(createElement(ChannelPromotedMessageRenderer, {
    match: sendingMatch,
    data: sendingMatch.data,
    context: { item: {}, itemIndex: 0, turnState: "running", state: "running" },
    placement: "promoted-message",
    locale: "zh-CN",
    theme: "dark",
    renderRawToolCall: () => createElement("pre", null, "raw"),
  }));
  assert.match(sendingHtml, /#00D6B9/);
  assert.match(sendingHtml, /#3370FF/);
  assert.match(sendingHtml, /#133C9A/);
  assert.match(sendingHtml, /飞书/);
  assert.match(sendingHtml, /奉自利/);
  assert.match(sendingHtml, /正在同步状态/);
  assert.match(sendingHtml, /发送中/);
  assert.match(sendingHtml, /cxc-channel-tool-pulse/);
  assert.match(sendingHtml, /aria-label="查看原始工具调用"/);

  const deliveredMatch = matchChannelAsk({
    item: {},
    itemIndex: 1,
    turnState: "completed",
    state: "completed",
    presentation: {
      contract: TOOL_PRESENTATION_CONTRACT,
      placement: "promoted-message",
      type: "channel.ask",
      channel: { adapterId: "feishu", platform: "feishu" },
      target: { label: "奉自利" },
      body: "确认继续吗？",
      options: [{ label: "继续" }, { label: "取消" }],
      status: "sent",
    },
  });
  assert.ok(deliveredMatch);
  const askHtml = renderToStaticMarkup(createElement(ChannelPromotedMessageRenderer, {
    match: deliveredMatch,
    data: deliveredMatch.data,
    context: { item: {}, itemIndex: 1, turnState: "completed", state: "completed" },
    placement: "promoted-message",
    locale: "zh-CN",
    theme: "light",
    renderRawToolCall: () => createElement("pre", null, "raw"),
  }));
  assert.match(askHtml, /已送达/);
  assert.match(askHtml, /提问/);
  assert.match(askHtml, /确认继续吗？/);
  assert.match(askHtml, /继续/);
  assert.match(askHtml, /取消/);

  const failedReaction = matchChannelReaction({
    item: {},
    itemIndex: 2,
    turnState: "completed",
    state: "failed",
    exitCode: 1,
    presentation: {
      contract: TOOL_PRESENTATION_CONTRACT,
      placement: "step-summary",
      type: "channel.reaction",
      channel: { adapterId: "feishu", platform: "feishu" },
      status: "failed",
      meta: { action: "add", emojiType: "THUMBSUP", code: "PERMISSION_DENIED" },
    },
  });
  assert.ok(failedReaction);
  const reactionHtml = renderToStaticMarkup(createElement(ChannelReactionStepRenderer, {
    match: failedReaction,
    data: failedReaction.data,
    context: { item: {}, itemIndex: 2, turnState: "completed", state: "failed", exitCode: 1 },
    placement: "step-summary",
    locale: "zh-CN",
    theme: "dark",
    renderRawToolCall: () => createElement("pre", null, "raw"),
  }));
  assert.match(reactionHtml, /#00D6B9/);
  assert.match(reactionHtml, /#3370FF/);
  assert.match(reactionHtml, /#133C9A/);
  assert.match(reactionHtml, /添加表情 👍/);
  assert.match(reactionHtml, /失败/);
  assert.match(reactionHtml, /PERMISSION_DENIED/);

  // English locale rendering check
  const enHtml = renderToStaticMarkup(createElement(ChannelPromotedMessageRenderer, {
    match: deliveredMatch,
    data: deliveredMatch.data,
    context: { item: {}, itemIndex: 1, turnState: "completed", state: "completed" },
    placement: "promoted-message",
    locale: "en",
    theme: "light",
    renderRawToolCall: () => createElement("pre", null, "raw"),
  }));
  assert.match(enHtml, /Feishu/);
  assert.match(enHtml, /Delivered/);
  assert.match(enHtml, /View raw tool call/);
});

test("parses real chained input-ack + channel send richtext payload, heredocs, timestamps, and session fallback", () => {
  const chainedCmd =
    `env CORDISX_HOME='/tmp/home' '/usr/bin/node' '/opt/cordisx/dist/src/cli.js' channel input-ack --profile default --context SECRET_CTX --input '{}'; env CORDISX_HOME='/tmp/home' '/usr/bin/node' '/opt/cordisx/dist/src/cli.js' channel send --profile default --context SECRET_CTX --input '{"account":{"adapterId":"feishu","accountId":"cli_a9517e477a78dcca","tenantId":"736588c9260f175d"},"target":{"id":"oc_3114b7068a4452d8eda1b91f391a840f","kind":"direct","replyMode":"conversation"},"content":{"type":"richtext","blocks":[{"text":"你好！我是 miniapp gear[dev]，有什么需要我帮忙的？","style":"plain"}]},"operationId":"greeting-428b8ed0-final"}'`;
  const mergedOutput = [
    "(node:1892197) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental",
    "{\"status\":\"ok\",\"acknowledgment\":\"agent-acknowledged\",\"consumption\":\"acknowledged-by-caller\"}",
    "Process exited with code 0",
    "{\"status\":\"ok\",\"operationId\":\"greeting-428b8ed0-final\",\"deliveryState\":\"sent\",\"receipt\":{\"state\":\"sent\",\"updatedAt\":\"2026-12-12T02:47:03.181Z\",\"target\":{\"adapterId\":\"feishu\",\"accountId\":\"cli_a9517e477a78dcca\",\"conversationId\":\"oc_3114b7068a4452d8eda1b91f391a840f\",\"kind\":\"direct\",\"semantics\":\"conversation\"},\"effectiveType\":\"richtext\",\"externalMessageId\":\"om_x100b7eff176028a8c486577218c7454\"}}",
  ].join("\n");

  const sessionHint = {
    adapterId: "feishu",
    platform: "飞书",
    accountId: "cli_a9517e477a78dcca",
    accountLabel: "miniapp gear[dev]",
    conversationId: "oc_3114b7068a4452d8eda1b91f391a840f",
    conversationKind: "direct",
    senderName: "奉自利",
  };
  const match = matchChannelSend({
    item: {},
    itemIndex: 0,
    turnState: "completed",
    state: "completed",
    commandLine: chainedCmd,
    outputText: mergedOutput,
    sessionChannel: {
      byConversationId: new Map([[sessionHint.conversationId, sessionHint]]),
      byAccountId: new Map([[sessionHint.accountId, sessionHint]]),
      defaultChannel: sessionHint,
    },
  });
  assert.ok(match);
  assert.equal(match.data.platform, "feishu");
  assert.equal(match.data.accountLabel, "miniapp gear[dev]");
  assert.equal(match.data.targetLabel, "奉自利");
  assert.equal(match.data.body, "你好！我是 miniapp gear[dev]，有什么需要我帮忙的？");
  assert.equal(match.data.sentAt, "2026-12-12T02:47:03.181Z");
  assert.equal(match.data.externalMessageId, "om_x100b7eff176028a8c486577218c7454");
  assert.equal(JSON.stringify(match).includes("SECRET_CTX"), false);

  // Heredoc piped into --input -
  const heredocCmd = `cat <<'EOF' | node /opt/cli.js channel send --profile default --input -
{"account":{"adapterId":"feishu"},"target":{"id":"oc_grp_9","label":"发布群","kind":"group"},"content":{"type":"card","title":"构建完成","body":"全部检查通过"}}
EOF`;
  const heredocParsed = extractChannelCliInvocation(heredocCmd);
  assert.equal(heredocParsed?.kind, "send");
  const heredocMatch = matchChannelSend({
    item: { timestamp: "2026-12-12T03:15:00.000Z" },
    itemIndex: 1,
    turnState: "completed",
    state: "completed",
    commandLine: heredocCmd,
    outputText: "{\"status\":\"ok\",\"deliveryState\":\"sent\"}",
  });
  assert.ok(heredocMatch);
  assert.equal(heredocMatch.data.targetLabel, "发布群");
  assert.equal(heredocMatch.data.body, "构建完成\n全部检查通过");
  assert.equal(heredocMatch.data.sentAt, "2026-12-12T03:15:00.000Z");
});

test("renders homogeneous (partial + >4 collapse) and heterogeneous send-many cards with timestamps and account labels", () => {
  const homoMatch = matchChannelSendMany({
    item: {},
    itemIndex: 0,
    turnState: "completed",
    state: "completed",
    presentation: {
      contract: TOOL_PRESENTATION_CONTRACT,
      placement: "promoted-message",
      type: "channel.send-many",
      channel: { adapterId: "feishu", platform: "feishu", accountLabel: "miniapp gear[dev]" },
      sentAt: "2026-12-12T02:47:03.181Z",
      body: "发布窗口将于 15 分钟后开始，请留意通知。",
      status: "partial",
      batch: { totalCount: 5, sentCount: 4, queuedCount: 0, pendingCount: 0, failedCount: 1 },
      items: [
        { target: { id: "oc_1", label: "奉自利", kind: "direct" }, status: "delivered" },
        { target: { id: "oc_2", label: "核心研发群", kind: "group" }, status: "delivered" },
        { target: { id: "oc_3", label: "运维值班群", kind: "group" }, status: "failed", code: "BOT_NOT_IN_CHAT" },
        { target: { id: "oc_4", label: "产品群", kind: "group" }, status: "delivered" },
        { target: { id: "oc_5", label: "测试群", kind: "group" }, status: "delivered" },
      ],
    },
  });
  assert.ok(homoMatch);
  assert.equal(homoMatch.data.status, "partial");
  assert.equal(homoMatch.data.isHomogeneous, true);
  assert.equal(homoMatch.data.accountLabel, "miniapp gear[dev]");
  assert.equal(homoMatch.data.sentAt, "2026-12-12T02:47:03.181Z");

  const homoHtml = renderToStaticMarkup(createElement(ChannelPromotedMessageRenderer, {
    match: homoMatch,
    data: homoMatch.data,
    context: { item: {}, itemIndex: 0, turnState: "completed", state: "completed" },
    placement: "promoted-message",
    locale: "zh-CN",
    theme: "dark",
    renderRawToolCall: () => createElement("pre", null, "raw"),
  }));
  assert.match(homoHtml, /data-batch-layout="homogeneous"/);
  assert.match(homoHtml, /miniapp gear\[dev\]/);
  assert.match(homoHtml, /批量发送/);
  assert.match(homoHtml, /5 个目标/);
  assert.match(homoHtml, /4\/5 部分送达/);
  assert.match(homoHtml, /\+1 更多/);
  assert.match(homoHtml, /data-channel-timestamp="2026-12-12T02:47:03.181Z"/);

  const heteroMatch = matchChannelSendMany({
    item: {},
    itemIndex: 1,
    turnState: "completed",
    state: "completed",
    presentation: {
      contract: TOOL_PRESENTATION_CONTRACT,
      placement: "promoted-message",
      type: "channel.send-many",
      channel: { adapterId: "feishu", platform: "feishu", accountLabel: "miniapp gear[dev]" },
      sentAt: "2026-12-12T02:50:00.000Z",
      status: "delivered",
      batch: { totalCount: 2, sentCount: 2, queuedCount: 0, pendingCount: 0, failedCount: 0 },
      items: [
        { target: { id: "oc_a", label: "奉自利" }, body: "你的 PR #809 已通过 CI。", status: "delivered" },
        { target: { id: "oc_b", label: "发布群" }, body: "灰度版本 1.1.3 已准备就绪。", status: "delivered" },
      ],
    },
  });
  assert.ok(heteroMatch);
  assert.equal(heteroMatch.data.isHomogeneous, false);
  const heteroHtml = renderToStaticMarkup(createElement(ChannelPromotedMessageRenderer, {
    match: heteroMatch,
    data: heteroMatch.data,
    context: { item: {}, itemIndex: 1, turnState: "completed", state: "completed" },
    placement: "promoted-message",
    locale: "zh-CN",
    theme: "light",
    renderRawToolCall: () => createElement("pre", null, "raw"),
  }));
  assert.match(heteroHtml, /data-batch-layout="heterogeneous"/);
  assert.match(heteroHtml, /2\/2 已送达/);
  assert.match(heteroHtml, /你的 PR #809 已通过 CI/);
  assert.match(heteroHtml, /灰度版本 1\.1\.3 已准备就绪/);
});
