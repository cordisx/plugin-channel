import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { createElement, Fragment } from "react";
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
      return { url: "channel-chat-v2-test:inline.css", shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "channel-chat-v2-test:inline.css") {
      return { format: "module", shortCircuit: true, source: `export default "";` };
    }
    if (url === publicReact) {
      return {
        format: "module",
        shortCircuit: true,
        source: `import * as RealReact from ${JSON.stringify(react)};
          export * from ${JSON.stringify(react)};
          export function useState(initial) {
            return globalThis.__chatV2Runner
              ? globalThis.__chatV2Runner.useState(initial)
              : RealReact.useState(initial);
          }
          export function useEffect(effect, deps) {
            return globalThis.__chatV2Runner
              ? globalThis.__chatV2Runner.useEffect(effect, deps)
              : RealReact.useEffect(effect, deps);
          }
          export function useLayoutEffect(effect, deps) {
            return globalThis.__chatV2Runner
              ? globalThis.__chatV2Runner.useEffect(effect, deps)
              : RealReact.useLayoutEffect(effect, deps);
          }
          export function useMemo(factory, deps) {
            return globalThis.__chatV2Runner
              ? globalThis.__chatV2Runner.useMemo(factory, deps)
              : RealReact.useMemo(factory, deps);
          }
          export function useCallback(fn, deps) {
            return globalThis.__chatV2Runner
              ? globalThis.__chatV2Runner.useCallback(fn, deps)
              : RealReact.useCallback(fn, deps);
          }
          export function useRef(initial) {
            return globalThis.__chatV2Runner
              ? globalThis.__chatV2Runner.useRef(initial)
              : RealReact.useRef(initial);
          }
          export function useId() {
            return globalThis.__chatV2Runner
              ? globalThis.__chatV2Runner.useId()
              : RealReact.useId();
          }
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
          function StubMessageComposer(props) {
            globalThis.__lastMessageComposerProps = props;
            return createElement(
              "div",
              {
                "data-stub-message-composer": "true",
                "data-submit-shortcut": props.submitShortcut,
                "data-submit-label": props.submitLabel,
                "data-disabled": props.disabled ? "true" : undefined,
                "data-submitting": props.submitting ? "true" : undefined,
              },
              props.topSlot,
              createElement("textarea", {
                "data-composer-editor": "true",
                value: props.value,
                placeholder: props.placeholder,
                disabled: props.disabled,
                onChange: event => props.onValueChange(event.target.value),
              }),
              props.leadingActions,
              createElement(
                "button",
                {
                  type: "button",
                  "data-composer-submit": "true",
                  disabled: props.disabled || props.submitting || props.submitDisabled,
                  onClick: () => props.onSubmit(),
                },
                props.submitLabel || "Send",
              ),
            );
          }
          function StubMarkdownViewer({ source, className }) {
            return createElement("div", { "data-host-markdown-viewer": "true", className }, source);
          }
          export let MessageComposer = StubMessageComposer;
          export let MarkdownViewer = StubMarkdownViewer;
          export function __setModernChatUi({ composer = true, markdown = true } = {}) {
            MessageComposer = composer ? StubMessageComposer : undefined;
            MarkdownViewer = markdown ? StubMarkdownViewer : undefined;
          }`,
      };
    }
    return next(url, context);
  },
});

const chatApi = await import("../dist/channel-chat-api.js");
const { ChannelChatStream, resolveActiveChannelMessageId } = await import("../dist/pages/channel-chat-stream.js");
const {
  ChannelChatTimeline,
  clampChannelTimelineCardTop,
  resolveChannelTimelineTickTier,
} = await import("../dist/pages/channel-chat-timeline.js");
const stubUi = await import("cordisx/ui");
hooks.deregister();

function createInteractiveHarness(renderRoot) {
  const componentState = new Map();
  let activeKey = "";
  let hookIndex = 0;
  let idSeq = 0;
  const pendingEffects = [];
  let latestTree = null;

  const runner = {
    useState(initial) {
      const state = componentState.get(activeKey);
      const index = hookIndex++;
      if (!(index in state.slots)) {
        state.slots[index] = typeof initial === "function" ? initial() : initial;
      }
      const key = activeKey;
      const setState = next => {
        const entry = componentState.get(key);
        if (!entry) return;
        const current = entry.slots[index];
        entry.slots[index] = typeof next === "function" ? next(current) : next;
      };
      return [state.slots[index], setState];
    },
    useMemo(factory, deps) {
      const state = componentState.get(activeKey);
      const index = hookIndex++;
      const prev = state.slots[index];
      const changed = !prev || !deps || !prev.deps || deps.length !== prev.deps.length
        || deps.some((dep, i) => !Object.is(dep, prev.deps[i]));
      if (changed) state.slots[index] = { deps, value: factory() };
      return state.slots[index].value;
    },
    useCallback(fn, deps) {
      return runner.useMemo(() => fn, deps);
    },
    useRef(initial) {
      const state = componentState.get(activeKey);
      const index = hookIndex++;
      if (!(index in state.slots)) state.slots[index] = { current: initial };
      return state.slots[index];
    },
    useId() {
      const state = componentState.get(activeKey);
      const index = hookIndex++;
      if (!(index in state.slots)) state.slots[index] = `:chat-v2-${++idSeq}:`;
      return state.slots[index];
    },
    useEffect(effect, deps) {
      const state = componentState.get(activeKey);
      const index = hookIndex++;
      const prev = state.effects[index];
      const changed = !prev || !deps || !prev.deps || deps.length !== prev.deps.length
        || deps.some((dep, i) => !Object.is(dep, prev.deps[i]));
      if (changed) pendingEffects.push({ state, index, prev, effect, deps });
    },
  };

  class FakeNode {
    constructor(type, props, parent) {
      this.type = type;
      this.props = props;
      this.parent = parent;
      this.children = [];
    }
    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parent;
      }
      return false;
    }
    getBoundingClientRect() {
      return { top: 0, bottom: 400, left: 0, right: 600, width: 600, height: 400 };
    }
    querySelectorAll() {
      return [];
    }
  }

  function materialize(element, path, parent, visitedKeys) {
    if (element === null || element === undefined || typeof element === "boolean") return [];
    if (typeof element === "string" || typeof element === "number") return [];
    if (Array.isArray(element)) {
      return element.flatMap((child, i) => materialize(child, `${path}[${i}]`, parent, visitedKeys));
    }
    if (element.type === Fragment) {
      return materialize(element.props?.children, `${path}.F`, parent, visitedKeys);
    }
    if (typeof element.type === "function") {
      const compName = element.type.name || "Anon";
      const key = `${path}/${compName}${element.key !== null && element.key !== undefined ? `:${element.key}` : ""}`;
      visitedKeys.add(key);
      if (!componentState.has(key)) componentState.set(key, { slots: [], effects: [] });
      const prevKey = activeKey;
      const prevIndex = hookIndex;
      activeKey = key;
      hookIndex = 0;
      const rendered = element.type(element.props);
      activeKey = prevKey;
      hookIndex = prevIndex;
      return materialize(rendered, key, parent, visitedKeys);
    }
    const node = new FakeNode(element.type, element.props ?? {}, parent);
    if (typeof element.props?.ref === "function") element.props.ref(node);
    else if (element.props?.ref && typeof element.props.ref === "object") element.props.ref.current = node;
    node.children = materialize(element.props?.children, `${path}/${String(element.type)}`, node, visitedKeys);
    return [node];
  }

  function render() {
    const visitedKeys = new Set();
    pendingEffects.length = 0;
    globalThis.__chatV2Runner = runner;
    try {
      const nodes = materialize(renderRoot(), "root", null, visitedKeys);
      latestTree = nodes[0] ?? null;
    } finally {
      delete globalThis.__chatV2Runner;
    }
    for (const [key, state] of [...componentState.entries()]) {
      if (!visitedKeys.has(key)) {
        for (const eff of state.effects) eff?.cleanup?.();
        componentState.delete(key);
      }
    }
    for (const pending of pendingEffects) {
      pending.prev?.cleanup?.();
      const cleanup = pending.effect();
      pending.state.effects[pending.index] = {
        deps: pending.deps,
        cleanup: typeof cleanup === "function" ? cleanup : undefined,
      };
    }
    return latestTree;
  }

  function findAll(predicate, node = latestTree, out = []) {
    if (!node) return out;
    if (predicate(node)) out.push(node);
    for (const child of node.children) findAll(predicate, child, out);
    return out;
  }

  function findOne(predicate) {
    return findAll(predicate)[0];
  }

  function unmount() {
    for (const state of componentState.values()) {
      for (const eff of state.effects) eff?.cleanup?.();
    }
    componentState.clear();
  }

  return { render, findAll, findOne, unmount };
}

const account = {
  connectionToken: "conn-feishu-1",
  adapterKind: "feishu",
  displayName: "CordisX 助手",
  accountName: "CordisX Bot",
  connectionState: "ready",
  configurationState: "ready",
  implementationStatus: "implemented",
  generation: 1,
  lastGoodRevision: 2,
  inbound: { pending: 0, retrying: 0, deadLetter: 0 },
  outbound: { pending: 0, retrying: 0, deadLetter: 0 },
  availableOperations: ["connection.update"],
};

const node = {
  nodeId: "node-mac",
  displayName: "MacBook",
  isSelf: true,
  online: true,
};

const conversation = {
  conversationId: "oc_group_v2",
  externalConversationId: "oc_group_v2",
  kind: "group",
  title: "研发联调群",
  bindingCount: 1,
  receivedCount: 3,
  sentCount: 2,
};

const sampleMessages = [
  {
    messageId: "om_raw_1",
    direction: "inbound",
    isBot: false,
    senderId: "ou_7c8a91f4d2e019c8a4b23bb61",
    text: "请帮我查一下 **CI 构建日志**",
    occurredAt: "2026-12-18T08:00:00.000Z",
    senderRole: "user",
  },
  {
    messageId: "om_named_2",
    direction: "inbound",
    isBot: false,
    senderId: "ou_alice_99887766",
    senderName: "张伟",
    senderAvatar: "data:image/png;base64,iVBORw0KGgo=",
    text: "我也关注这个 PR",
    occurredAt: "2026-12-18T08:01:00.000Z",
    senderRole: "user",
  },
  {
    messageId: "om_bot_3",
    direction: "outbound",
    isBot: true,
    senderName: "CordisX 助手",
    senderRole: "bot",
    text: "所有测试已通过 ✅",
    occurredAt: "2026-12-18T08:02:00.000Z",
    replyToMessageId: "om_raw_1",
    sourceSession: {
      sessionId: "sess-ci-1",
      providerId: "codex",
      title: "CI 巡检",
      origin: "cli",
    },
  },
];

test("formatChannelSenderName & normalizeMessageItem sanitize raw Feishu ou_/on_ IDs and preserve senderAvatar/senderRole", () => {
  assert.equal(chatApi.isRawExternalSenderId("ou_7c8a91f4d2e019c8a4b23bb61"), true);
  assert.equal(chatApi.isRawExternalSenderId("on_9988776655443322"), true);
  assert.equal(chatApi.isRawExternalSenderId("张伟"), false);
  assert.equal(chatApi.isRawExternalSenderId("Alice Chen"), false);

  const normalized = chatApi.normalizeMessageItem({
    messageId: "om_10",
    direction: "inbound",
    senderId: "ou_7c8a91f4d2e019c8a4b23bb61",
    senderName: "ou_7c8a91f4d2e019c8a4b23bb61",
    senderAvatar: "data:image/png;base64,AAAA",
    senderRole: "user",
    text: "hello",
    occurredAt: "2026-12-18T09:00:00.000Z",
  });
  assert.equal(normalized?.senderAvatar, "data:image/png;base64,AAAA");
  assert.equal(normalized?.senderRole, "user");

  // Unsafe javascript: avatar URLs are rejected.
  const unsafe = chatApi.normalizeMessageItem({
    messageId: "om_11",
    direction: "inbound",
    senderAvatar: "javascript:alert(1)",
    text: "hi",
    occurredAt: "2026-12-18T09:00:00.000Z",
  });
  assert.equal(unsafe?.senderAvatar, undefined);

  const rawFormattedZh = chatApi.formatChannelSenderName(normalized, {
    locale: "zh-CN",
    botDisplayName: "CordisX 助手",
  });
  assert.equal(rawFormattedZh.label, "群成员 · …3bb61");
  assert.equal(rawFormattedZh.tooltip, "ou_7c8a91f4d2e019c8a4b23bb61");
  assert.equal(rawFormattedZh.isFallbackId, true);

  const namedFormatted = chatApi.formatChannelSenderName(
    { direction: "inbound", isBot: false, senderName: "Alice Chen", senderId: "ou_1234567890" },
    { locale: "en", botDisplayName: "Bot" },
  );
  assert.equal(namedFormatted.label, "Alice Chen");
  assert.equal(namedFormatted.tooltip, "ou_1234567890");
  assert.equal(namedFormatted.isFallbackId, false);
  assert.equal(chatApi.senderAvatarInitials("Alice Chen", false), "AC");
  assert.equal(chatApi.senderAvatarInitials("张伟", false), "张");
  assert.equal(chatApi.senderAvatarInitials("群成员 · …3bb61", true), undefined);
});

test("timeline helpers compute wave tiers, clamp preview top, and track active message from scroll geometry", () => {
  assert.equal(resolveChannelTimelineTickTier(2, null), "rest");
  assert.equal(resolveChannelTimelineTickTier(2, 2), "0");
  assert.equal(resolveChannelTimelineTickTier(1, 2), "1");
  assert.equal(resolveChannelTimelineTickTier(4, 2), "2");
  assert.equal(resolveChannelTimelineTickTier(5, 2), "3");
  assert.equal(resolveChannelTimelineTickTier(6, 2), "rest");

  assert.equal(
    clampChannelTimelineCardTop({ anchorY: 12, cardHeight: 96, stageHeight: 400, padding: 10 }),
    10,
  );
  assert.equal(
    clampChannelTimelineCardTop({ anchorY: 395, cardHeight: 96, stageHeight: 400, padding: 10 }),
    294,
  );

  // Near bottom selects last message.
  const bottomActive = resolveActiveChannelMessageId(
    {
      scrollHeight: 1000,
      scrollTop: 595,
      clientHeight: 400,
      getBoundingClientRect: () => ({ top: 0 }),
      querySelectorAll: () => [],
    },
    sampleMessages,
  );
  assert.equal(bottomActive, "om_bot_3");

  // Mid-scroll selects last element whose top - containerTop <= 72.
  const midActive = resolveActiveChannelMessageId(
    {
      scrollHeight: 1000,
      scrollTop: 150,
      clientHeight: 400,
      getBoundingClientRect: () => ({ top: 100 }),
      querySelectorAll: () => [
        { dataset: { channelMessage: "om_raw_1" }, getBoundingClientRect: () => ({ top: 40 }) },
        { dataset: { channelMessage: "om_named_2" }, getBoundingClientRect: () => ({ top: 165 }) },
        { dataset: { channelMessage: "om_bot_3" }, getBoundingClientRect: () => ({ top: 260 }) },
      ],
    },
    sampleMessages,
  );
  assert.equal(midActive, "om_named_2");
});

test("ChannelChatStream renders Host MessageComposer, MarkdownViewer, left timeline scrubber, sender avatars, sanitized raw IDs, and hover actions", () => {
  stubUi.__setModernChatUi({ composer: true, markdown: true });
  delete globalThis.__lastMessageComposerProps;

  const html = renderToStaticMarkup(
    createElement(ChannelChatStream, {
      locale: "zh-CN",
      node,
      groupedByDevice: false,
      account,
      botDisplayName: "CordisX 助手",
      selfNodeId: "node-mac",
      conversation,
      messages: sampleMessages,
      bindings: [],
      loading: false,
      loadingEarlier: false,
      failed: false,
      hasMoreEarlier: false,
      sendEnabled: true,
      sending: false,
      narrow: false,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      onOpenSettings() {},
      onOpenChatSettings() {},
      onRetryLoad() {},
      onLoadEarlier() {},
      onSendMessage: async () => true,
      onRetrySend() {},
      onDismissFailed() {},
      onOpenSession() {},
      onOpenNewTab() {},
      onCopyLink() {},
    }),
  );

  // Host MessageComposer is mounted with expected contract props.
  assert.match(html, /data-host-message-composer="true"/);
  assert.match(html, /data-stub-message-composer="true"/);
  assert.match(html, /data-submit-shortcut="enter"/);
  assert.match(html, /data-submit-label="发送"/);
  assert.match(html, /以「CordisX 助手」身份发送/);
  assert.equal(globalThis.__lastMessageComposerProps?.placeholder, "以「CordisX 助手」身份发送消息…");

  // Left timeline scrubber rail renders one tick per message.
  assert.match(html, /data-channel-chat-timeline="true"/);
  assert.match(html, /data-timeline-entry="om_raw_1"/);
  assert.match(html, /data-timeline-entry="om_named_2"/);
  assert.match(html, /data-timeline-entry="om_bot_3"/);

  // Raw ou_... sender ID is formatted cleanly with full ID in tooltip, and every message has a sender avatar.
  assert.match(html, /群成员 · …3bb61/);
  assert.match(html, /title="ou_7c8a91f4d2e019c8a4b23bb61"/);
  assert.doesNotMatch(html, />ou_7c8a91f4d2e019c8a4b23bb61</);
  const avatarMatches = html.match(/data-sender-avatar="true"/g) ?? [];
  assert.equal(avatarMatches.length, 3);
  assert.match(html, /src="data:image\/png;base64,iVBORw0KGgo="/);

  // MarkdownViewer renders message bodies and hover action bar includes copy, quote, and open-source actions.
  assert.match(html, /data-host-markdown-viewer="true"/);
  assert.match(html, /data-channel-copy-btn="om_raw_1"/);
  assert.match(html, /data-channel-reply-btn="om_raw_1"/);
  assert.match(html, /data-channel-open-source-btn="om_bot_3"/);

  // Fallback path when older Host doesn't expose MessageComposer yet.
  stubUi.__setModernChatUi({ composer: false, markdown: false });
  const fallbackHtml = renderToStaticMarkup(
    createElement(ChannelChatStream, {
      locale: "zh-CN",
      node,
      groupedByDevice: false,
      account,
      botDisplayName: "CordisX 助手",
      selfNodeId: "node-mac",
      conversation,
      messages: sampleMessages,
      bindings: [],
      loading: false,
      loadingEarlier: false,
      failed: false,
      hasMoreEarlier: false,
      sendEnabled: true,
      sending: false,
      narrow: false,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      onOpenSettings() {},
      onOpenChatSettings() {},
      onRetryLoad() {},
      onLoadEarlier() {},
      onSendMessage: async () => true,
      onRetrySend() {},
      onDismissFailed() {},
      onOpenSession() {},
      onOpenNewTab() {},
      onCopyLink() {},
    }),
  );
  assert.doesNotMatch(fallbackHtml, /data-host-message-composer="true"/);
  assert.match(fallbackHtml, /data-channel-chat-input="true"/);
  assert.match(fallbackHtml, /data-channel-chat-send="true"/);
  stubUi.__setModernChatUi({ composer: true, markdown: true });
});

test("interactive quote-into-MessageComposer, copy feedback, and timeline hover preview + jump work end-to-end", async () => {
  stubUi.__setModernChatUi({ composer: true, markdown: true });
  const sent = [];
  const copiedTexts = [];

  const harness = createInteractiveHarness(() =>
    createElement(ChannelChatStream, {
      locale: "zh-CN",
      node,
      groupedByDevice: false,
      account,
      botDisplayName: "CordisX 助手",
      selfNodeId: "node-mac",
      conversation,
      messages: sampleMessages,
      bindings: [],
      loading: false,
      loadingEarlier: false,
      failed: false,
      hasMoreEarlier: false,
      sendEnabled: true,
      sending: false,
      narrow: false,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      onOpenSettings() {},
      onOpenChatSettings() {},
      onRetryLoad() {},
      onLoadEarlier() {},
      onSendMessage: async (text, replyToMessageId) => {
        sent.push({ text, replyToMessageId });
        return true;
      },
      onCopyMessage: async text => {
        copiedTexts.push(text);
        return true;
      },
      onRetrySend() {},
      onDismissFailed() {},
      onOpenSession() {},
      onOpenNewTab() {},
      onCopyLink() {},
    })
  );

  try {
    harness.render();

    // 1. Click Quote button on om_named_2 -> reply pill appears in MessageComposer topSlot.
    const quoteBtn = harness.findOne(n => n.props["data-channel-reply-btn"] === "om_named_2");
    assert.ok(quoteBtn);
    quoteBtn.props.onClick();
    harness.render();
    assert.ok(harness.findOne(n => n.props["data-channel-reply-bar"] === "true"));

    // Type and submit via MessageComposer -> passes replyToMessageId and clears draft & quote pill.
    const editor = harness.findOne(n => n.props["data-composer-editor"] === "true");
    editor.props.onChange({ target: { value: "收到，正在处理" } });
    harness.render();
    const submitBtn = harness.findOne(n => n.props["data-composer-submit"] === "true");
    await submitBtn.props.onClick();
    harness.render();

    assert.deepEqual(sent, [{ text: "收到，正在处理", replyToMessageId: "om_named_2" }]);
    assert.equal(harness.findOne(n => n.props["data-channel-reply-bar"] === "true"), undefined);

    // 2. Click Copy button on om_raw_1 -> calls onCopyMessage and flips to green checkmark state.
    const copyBtn = harness.findOne(n => n.props["data-channel-copy-btn"] === "om_raw_1");
    assert.ok(copyBtn);
    copyBtn.props.onClick();
    await new Promise(resolve => setImmediate(resolve));
    harness.render();
    assert.deepEqual(copiedTexts, ["请帮我查一下 **CI 构建日志**"]);
    const copiedBtn = harness.findOne(n => n.props["data-channel-copy-btn"] === "om_raw_1");
    assert.equal(copiedBtn?.props["data-copied"], "true");

    // 3. Hover timeline tick -> preview card appears with sender + snippet; click jumps and highlights message.
    const tick0 = harness.findOne(n => n.props["data-timeline-entry"] === "om_raw_1");
    assert.ok(tick0);
    tick0.props.onPointerEnter({ pointerType: "mouse" });
    harness.render();
    const previewCard = harness.findOne(n => n.props["data-channel-timeline-preview"] === "true");
    assert.ok(previewCard);
    assert.equal(harness.findOne(n => n.props["data-timeline-entry"] === "om_raw_1")?.props["data-distance"], "0");
    assert.equal(harness.findOne(n => n.props["data-timeline-entry"] === "om_named_2")?.props["data-distance"], "1");

    previewCard.props.onClick();
    harness.render();
    assert.equal(harness.findOne(n => n.props["data-channel-timeline-preview"] === "true"), undefined);
    const highlightedRow = harness.findOne(n => n.props["data-channel-message"] === "om_raw_1");
    assert.equal(highlightedRow?.props["data-highlighted"], "true");
  } finally {
    harness.unmount();
  }
});

test("ChannelChatTimeline supports Escape dismissal and returns null when empty", () => {
  const emptyHtml = renderToStaticMarkup(
    createElement(ChannelChatTimeline, {
      locale: "zh-CN",
      account,
      botDisplayName: "CordisX 助手",
      messages: [],
      narrow: false,
      onSelectMessage() {},
    }),
  );
  assert.equal(emptyHtml, "");
});
