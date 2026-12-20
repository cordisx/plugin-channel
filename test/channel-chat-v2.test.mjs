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
        source: `import { createElement, Fragment } from ${JSON.stringify(react)};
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
          function StubPopover({ open, trigger, content, role, className }) {
            return createElement(
              Fragment,
              null,
              trigger,
              open ? createElement("div", { "data-stub-popover": "true", role, className }, content) : null,
            );
          }
          function StubMessageComposer(props) {
            globalThis.__lastMessageComposerProps = props;
            return createElement(
              "div",
              {
                "data-stub-message-composer": "true",
                "data-layout": props.layout,
                "data-submit-shortcut": props.submitShortcut,
                "data-submit-label": props.submitLabel,
                "data-disabled": props.disabled ? "true" : undefined,
                "data-submitting": props.submitting ? "true" : undefined,
                "data-drag-active": props.dragActive ? "true" : undefined,
                onPaste: props.onPaste,
                onDragEnter: props.onDragEnter,
                onDragOver: props.onDragOver,
                onDragLeave: props.onDragLeave,
                onDrop: props.onDrop,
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
          export function SchemaForm({ identity }) {
            return createElement("div", { "data-schema-form": identity });
          }
          export let Popover = StubPopover;
          export let MessageComposer = StubMessageComposer;
          export let MarkdownViewer = StubMarkdownViewer;
          export function __setModernChatUi({ composer = true, markdown = true, popover = true } = {}) {
            MessageComposer = composer ? StubMessageComposer : undefined;
            MarkdownViewer = markdown ? StubMarkdownViewer : undefined;
            Popover = popover ? StubPopover : undefined;
          }`,
      };
    }
    return next(url, context);
  },
});

const chatApi = await import("../dist/channel-chat-api.js");
const chatFeatures = await import("../dist/channel-chat-features.js");
const { ChannelChatStream } = await import("../dist/pages/channel-chat-stream.js");
const { ChannelChatPane } = await import("../dist/pages/channel-chat-pane.js");
const { ChannelConversationCatalog } = await import("../dist/conversation-catalog.js");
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
      if (!(index in state.slots)) state.slots[index] = `:chat-v3-${++idSeq}:`;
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
    const nodeObj = new FakeNode(element.type, element.props ?? {}, parent);
    if (typeof element.props?.ref === "function") element.props.ref(nodeObj);
    else if (element.props?.ref && typeof element.props.ref === "object") element.props.ref.current = nodeObj;
    nodeObj.children = materialize(element.props?.children, `${path}/${String(element.type)}`, nodeObj, visitedKeys);
    return [nodeObj];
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

  function findAll(predicate, nodeObj = latestTree, out = []) {
    if (!nodeObj) return out;
    if (predicate(nodeObj)) out.push(nodeObj);
    for (const child of nodeObj.children) findAll(predicate, child, out);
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
  connectionToken: "chm_feishu_1",
  meshConnectionToken: "chm_feishu_1",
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
  revision: 1,
  availableOperations: [],
  accounts: [account],
};

const conversation = {
  conversationId: "oc_group_v3",
  externalConversationId: "oc_group_v3",
  kind: "group",
  title: "研发联调群",
  bindingCount: 1,
  receivedCount: 4,
  sentCount: 2,
};

const groupedSampleMessages = [
  {
    messageId: "om_alice_1",
    direction: "inbound",
    isBot: false,
    senderId: "ou_alice_99887766",
    senderName: "张伟",
    senderAvatar: "data:image/png;base64,iVBORw0KGgo=",
    text: "第一条消息",
    occurredAt: "2026-12-18T08:00:00.000Z",
    senderRole: "user",
    reactions: [{ emojiType: "THUMBSUP", count: 2, reactionId: "rx-1", bySelf: true }],
  },
  {
    messageId: "om_alice_2",
    direction: "inbound",
    isBot: false,
    senderId: "ou_alice_99887766",
    senderName: "张伟",
    senderAvatar: "data:image/png;base64,iVBORw0KGgo=",
    text: "紧接着第二条",
    occurredAt: "2026-12-18T08:01:00.000Z",
    senderRole: "user",
  },
  {
    messageId: "om_alice_3",
    direction: "inbound",
    isBot: false,
    senderId: "ou_alice_99887766",
    senderName: "张伟",
    senderAvatar: "data:image/png;base64,iVBORw0KGgo=",
    text: "最后一条汇总",
    occurredAt: "2026-12-18T08:02:00.000Z",
    senderRole: "user",
  },
  {
    messageId: "om_raw_4",
    direction: "inbound",
    isBot: false,
    senderId: "ou_7c8a91f4d2e019c8a4b23bb61",
    text: "请帮我查一下 **CI 构建日志**",
    occurredAt: "2026-12-18T08:03:00.000Z",
    senderRole: "user",
  },
  {
    messageId: "om_bot_5",
    direction: "outbound",
    isBot: true,
    senderName: "CordisX 助手",
    senderRole: "bot",
    text: "所有测试已通过 ✅",
    occurredAt: "2026-12-18T08:04:00.000Z",
    replyToMessageId: "om_raw_4",
    sourceSession: {
      sessionId: "sess-ci-1",
      providerId: "codex",
      title: "CI 巡检",
      origin: "cli",
    },
  },
];

test("formatChannelSenderName & normalizeMessageItem sanitize raw Feishu IDs and preserve reactions + capabilities", async () => {
  assert.equal(chatApi.isRawExternalSenderId("ou_7c8a91f4d2e019c8a4b23bb61"), true);
  assert.equal(chatApi.isRawExternalSenderId("张伟"), false);

  const normalized = chatApi.normalizeMessageItem({
    messageId: "om_10",
    direction: "inbound",
    senderId: "ou_7c8a91f4d2e019c8a4b23bb61",
    senderName: "ou_7c8a91f4d2e019c8a4b23bb61",
    senderAvatar: "data:image/png;base64,AAAA",
    senderRole: "user",
    text: "hello",
    occurredAt: "2026-12-18T09:00:00.000Z",
    reactions: [{ emojiType: "THUMBSUP", count: 3, reactionId: "rx-9", bySelf: true }],
  });
  assert.equal(normalized?.senderAvatar, "data:image/png;base64,AAAA");
  assert.deepEqual(normalized?.reactions, [{ emojiType: "THUMBSUP", count: 3, reactionId: "rx-9", bySelf: true }]);

  const page = await chatApi.fetchChannelMessages(
    "node-mac",
    "chm_feishu_1",
    "oc_group_v3",
    { kind: "group" },
    async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        items: [],
        capabilities: { reactions: true, mediaUpload: true, reply: true },
      }),
    }),
  );
  assert.deepEqual(page.capabilities, { reactions: true, mediaUpload: true, reply: true });
});

test("groupConsecutiveMessages clusters same-sender runs within 30m and assigns first/middle/last/single positions", () => {
  const groups = chatFeatures.groupConsecutiveMessages(groupedSampleMessages);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].entries.length, 3);
  assert.deepEqual(
    groups[0].entries.map(e => e.position),
    ["first", "middle", "last"],
  );
  assert.equal(groups[1].entries.length, 1);
  assert.equal(groups[1].entries[0].position, "single");
  assert.equal(groups[2].entries.length, 1);
  assert.equal(groups[2].entries[0].position, "single");

  // Same sender separated by >30 minutes splits into a new group.
  const splitGroups = chatFeatures.groupConsecutiveMessages([
    groupedSampleMessages[0],
    { ...groupedSampleMessages[1], messageId: "om_late", occurredAt: "2026-12-18T09:00:00.000Z" },
  ]);
  assert.equal(splitGroups.length, 2);
});

test("ChannelChatStream removes timeline rail, groups same-sender messages with 1 sticky avatar & 1 sender name, places side actions + timestamp outside bubbles, and renders layout=auto composer without redundant identity pill", () => {
  stubUi.__setModernChatUi({ composer: true, markdown: true, popover: true });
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
      messages: groupedSampleMessages,
      capabilities: { reactions: true, mediaUpload: true, reply: true },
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
      onToggleReaction() {},
      onRetrySend() {},
      onDismissFailed() {},
      onOpenSession() {},
      onOpenNewTab() {},
      onCopyLink() {},
    }),
  );

  // 1. Left timeline rail is completely removed.
  assert.doesNotMatch(html, /data-channel-chat-timeline/);

  // 2. Consecutive same-sender grouping: 3 groups for 5 messages -> 3 sticky avatars and 3 sender labels (NOT 5!).
  assert.equal((html.match(/data-channel-message-group=/g) ?? []).length, 3);
  assert.equal((html.match(/data-channel-sticky-avatar="true"/g) ?? []).length, 3);
  assert.equal((html.match(/data-sender-avatar="true"/g) ?? []).length, 3);
  assert.equal((html.match(/data-channel-sender-name="true"/g) ?? []).length, 3);
  assert.match(html, /data-channel-message="om_alice_1"[^>]*data-group-pos="first"/);
  assert.match(html, /data-channel-message="om_alice_2"[^>]*data-group-pos="middle"/);
  assert.match(html, /data-channel-message="om_alice_3"[^>]*data-group-pos="last"/);
  assert.match(html, /data-channel-message="om_bot_5"[^>]*data-group-pos="single"/);

  // 3. Outer-side action bar + timestamp placement (right for inbound, left for outbound).
  assert.match(html, /data-channel-msg-side="right"/);
  assert.match(html, /data-channel-msg-side="left"/);
  assert.match(html, /data-channel-reaction-btn="om_alice_1"/);
  assert.match(html, /data-channel-msg-more-btn="om_alice_1"/);
  assert.match(html, /data-channel-reaction-pill="THUMBSUP"[^>]*data-by-self="true"/);

  // 6 & 7. Composer uses layout="auto", has NO redundant identity pill, and renders [📎] attach button.
  assert.equal(globalThis.__lastMessageComposerProps?.layout, "auto");
  assert.equal(globalThis.__lastMessageComposerProps?.placeholder, "以「CordisX 助手」身份发送消息…");
  assert.doesNotMatch(html, /data-channel-bot-identity/);
  assert.doesNotMatch(html, /以「CordisX 助手」身份发送(?!消息)/);
  assert.match(html, /data-channel-attach-btn="true"[^>]*data-upload-supported="true"/);
});

test("right-click context menu preserves native menu when text is selected, and opens custom menu when selection is empty", () => {
  stubUi.__setModernChatUi({ composer: true, markdown: true, popover: true });
  const prevWindow = globalThis.window;
  let selectionText = "选中了一段文字";
  globalThis.window = {
    innerWidth: 1280,
    innerHeight: 800,
    getSelection: () => ({ toString: () => selectionText }),
    addEventListener() {},
    removeEventListener() {},
  };

  const harness = createInteractiveHarness(() =>
    createElement(ChannelChatStream, {
      locale: "zh-CN",
      node,
      groupedByDevice: false,
      account,
      botDisplayName: "CordisX 助手",
      selfNodeId: "node-mac",
      conversation,
      messages: groupedSampleMessages,
      capabilities: { reactions: true, mediaUpload: true, reply: true },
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
      onToggleReaction() {},
      onRetrySend() {},
      onDismissFailed() {},
      onOpenSession() {},
      onOpenNewTab() {},
      onCopyLink() {},
    })
  );

  try {
    harness.render();
    const row = harness.findOne(n => n.props["data-channel-message"] === "om_alice_1");
    assert.ok(row);

    // Active text selection -> do NOT call preventDefault, do NOT open custom context menu.
    let prevented = false;
    row.props.onContextMenu({
      clientX: 120,
      clientY: 160,
      target: {},
      preventDefault() {
        prevented = true;
      },
    });
    harness.render();
    assert.equal(prevented, false, "must NOT preventDefault when user has active text selection");
    assert.equal(harness.findOne(n => n.props["data-channel-chat-context-menu"] === "true"), undefined);

    // Empty selection -> preventDefault and open custom context menu!
    selectionText = "   ";
    row.props.onContextMenu({
      clientX: 120,
      clientY: 160,
      target: {},
      preventDefault() {
        prevented = true;
      },
    });
    harness.render();
    assert.equal(prevented, true);
    assert.ok(harness.findOne(n => n.props["data-channel-chat-context-menu"] === "true"));
  } finally {
    harness.unmount();
    globalThis.window = prevWindow;
  }
});

test("interactive reactions picker & pills call POST .../reactions add/remove, and clipboard image onPaste submits attachment POST .../messages", async () => {
  stubUi.__setModernChatUi({ composer: true, markdown: true, popover: true });
  const fetchCalls = [];
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    fetchCalls.push({ url: String(url), method: init?.method ?? "GET", body });
    if (String(url).includes("/reactions")) {
      if (body?.action === "remove") {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, action: "remove", reactionId: body.reactionId }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, action: "add", emojiType: body?.emojiType, reactionId: "rx-new-99" }),
      };
    }
    if (String(url).endsWith("/messages") && init?.method === "POST") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          messageId: "om_sent_att_1",
          state: "sent",
          occurredAt: "2026-12-18T08:10:00.000Z",
          sentAttachments: [{ name: "paste.png", kind: "image", messageId: "om_sent_att_1" }],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        items: groupedSampleMessages,
        capabilities: { reactions: true, mediaUpload: true, reply: true },
      }),
    };
  };

  const pageProps = {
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
        profileId: "p1",
        hostGeneration: "g1",
        revision: 1,
        observedAt: "2026-12-18T00:00:00.000Z",
        accounts: [account],
        bindings: [],
        pendingAuthorizations: [],
        availableOperations: [],
      }),
      subscribe: () => ({ dispose() {} }),
      issue: async () => ({ status: "unavailable" }),
      execute: async () => ({ status: "applied", revision: 2 }),
      queryLogs: async () => ({ entries: [] }),
      exportLogs: async () => ({ status: "created" }),
    },
    notifications: { show() {} },
    conversations: new ChannelConversationCatalog(),
    locale: "zh-CN",
  };

  const harness = createInteractiveHarness(() =>
    createElement(ChannelChatPane, {
      pageProps,
      node,
      selfNodeId: "node-mac",
      account,
      conversation,
      groupedByDevice: false,
      narrow: false,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      onOpenSettings() {},
      initialMessages: groupedSampleMessages,
      initialCapabilities: { reactions: true, mediaUpload: true, reply: true },
      initialBindings: [],
    })
  );

  try {
    harness.render();

    // 1. Open reaction picker on om_alice_2 and pick HEART -> POST .../reactions { action: "add", emojiType: "HEART" }.
    const reactBtn = harness.findOne(n => n.props["data-channel-reaction-btn"] === "om_alice_2");
    assert.ok(reactBtn);
    reactBtn.props.onClick({ stopPropagation() {} });
    harness.render();

    const picker = harness.findOne(n => n.props["data-channel-reaction-picker"] === "om_alice_2");
    assert.ok(picker);
    const heartBtn = harness.findOne(n => n.props["data-reaction-pick"] === "HEART");
    assert.ok(heartBtn);
    heartBtn.props.onClick({ stopPropagation() {} });
    harness.render();
    await new Promise(resolve => setImmediate(resolve));
    harness.render();

    // Optimistic + reconciled pill appears on om_alice_2.
    assert.ok(harness.findOne(n => n.props["data-channel-reaction-pill"] === "HEART"));

    // 2. Click existing self THUMBSUP pill on om_alice_1 -> POST .../reactions { action: "remove", reactionId: "rx-1" }.
    const selfThumbPill = harness.findOne(
      n => n.props["data-channel-reaction-pill"] === "THUMBSUP" && n.props["data-by-self"] === "true",
    );
    assert.ok(selfThumbPill);
    selfThumbPill.props.onClick({ stopPropagation() {} });
    harness.render();
    await new Promise(resolve => setImmediate(resolve));
    harness.render();

    // 3. Clipboard paste image into MessageComposer -> attaches pending chip & submits base64 attachment!
    const composer = harness.findOne(n => n.props["data-stub-message-composer"] === "true");
    assert.ok(composer);

    // Plain-text paste must NOT call preventDefault.
    let textPastePrevented = false;
    composer.props.onPaste({
      clipboardData: { items: [{ kind: "string", type: "text/plain" }], files: [] },
      preventDefault() {
        textPastePrevented = true;
      },
    });
    assert.equal(textPastePrevented, false);

    // Image paste calls preventDefault and adds image chip to topSlot.
    const pngBytes = new Uint8Array([137, 80, 78, 71]);
    const fakeImageFile = {
      name: "paste.png",
      type: "image/png",
      size: pngBytes.byteLength,
      arrayBuffer: async () => pngBytes.buffer,
    };
    let imagePastePrevented = false;
    composer.props.onPaste({
      clipboardData: {
        items: [{ kind: "file", type: "image/png", getAsFile: () => fakeImageFile }],
        files: [fakeImageFile],
      },
      preventDefault() {
        imagePastePrevented = true;
      },
    });
    harness.render();
    assert.equal(imagePastePrevented, true);
    assert.ok(harness.findOne(n => n.props["data-channel-attachments"] === "true"));

    // Submit with empty text + 1 image attachment -> POST .../messages with base64 attachment!
    const submitBtn = harness.findOne(n => n.props["data-composer-submit"] === "true");
    assert.equal(submitBtn.props.disabled, false);
    await submitBtn.props.onClick();
    await new Promise(resolve => setImmediate(resolve));
    harness.render();

    const reactionCalls = fetchCalls.filter(c => c.url.includes("/reactions"));
    assert.equal(reactionCalls.length, 2);
    assert.deepEqual(reactionCalls[0].body, { action: "add", emojiType: "HEART", kind: "group" });
    assert.deepEqual(reactionCalls[1].body, { action: "remove", reactionId: "rx-1", kind: "group" });

    const sendCall = fetchCalls.find(c => c.url.endsWith("/messages") && c.method === "POST");
    assert.ok(sendCall);
    assert.deepEqual(sendCall.body, {
      kind: "group",
      attachments: [{
        name: "paste.png",
        mimeType: "image/png",
        dataBase64: Buffer.from(pngBytes).toString("base64"),
        kind: "image",
      }],
    });
  } finally {
    harness.unmount();
    globalThis.fetch = prevFetch;
  }
});

test("ChannelChatPane binding chips preserve non-codex providerId and render trailing host:open icon affordance on link and fallback button without nesting", () => {
  const html = renderToStaticMarkup(
    createElement(ChannelChatPane, {
      pageProps: {
        locale: "zh-CN",
        manager: {
          snapshot() {
            return Promise.resolve({ accounts: [], routes: [], sessions: [], logs: [] });
          },
          subscribe() {
            return () => {};
          },
        },
      },
      node: {
        nodeId: "node-mac",
        isSelf: true,
        displayName: "本机",
        online: true,
      },
      selfNodeId: "node-mac",
      account: {
        connectionToken: "chm_aiden",
        adapterKind: "feishu",
        connectionState: "ready",
        configurationState: "configured",
        displayName: "飞书助手",
      },
      groupedByDevice: false,
      narrow: false,
      listCollapsed: false,
      onReturnToList() {},
      onExpandList() {},
      onOpenSettings() {},
      conversation: {
        conversationId: "oc_group_aiden",
        externalConversationId: "oc_group_aiden",
        kind: "group",
        title: "需求对齐群",
        bindingCount: 2,
        receivedCount: 1,
        sentCount: 1,
      },
      initialBindings: [
        {
          bindingToken: "bind-aiden",
          sessionId: "sess-aiden-1",
          providerId: "fm-aiden",
          nodeId: "node-mac",
          title: "飞书 · 需求工作流对齐",
          state: "active",
        },
        {
          bindingToken: "bind-fallback",
          title: "本地回退绑定",
          state: "active",
        },
      ],
      initialMessages: [],
    }),
  );

  // Real providerId passes through into the deep-link URL instead of defaulting to codex.
  assert.match(html, /aria-label="打开绑定对话：飞书 · 需求工作流对齐"/);
  assert.match(
    html,
    /href="\/manager\/app\/conversations%3Aopen-web\/web-chat-session\?p\.providerId=%22fm-aiden%22&amp;p\.sessionId=%22sess-aiden-1%22"/,
  );
  // Both <a> and fallback <button> render the trailing host:open action span with zero nested <button>.
  const actionMatches = html.match(/class="cxc-chat-binding-chip-action" aria-hidden="true"/g) ?? [];
  assert.equal(actionMatches.length, 2);
  const iconMatches = html.match(/data-icon="host:open"[^>]*cxc-chat-binding-chip-action-icon/g) ?? [];
  assert.equal(iconMatches.length, 2);
  const anchorChip = html.match(/<a\b[^>]*data-channel-binding-chip="true"[^>]*>[\s\S]*?<\/a>/)?.[0];
  assert.ok(anchorChip);
  assert.doesNotMatch(anchorChip, /<button\b/);
  const buttonChip = html.match(/<button\b[^>]*data-channel-binding-chip="true"[^>]*>[\s\S]*?<\/button>/)?.[0];
  assert.ok(buttonChip);
  assert.doesNotMatch(buttonChip.slice(1), /<button\b/);
});
