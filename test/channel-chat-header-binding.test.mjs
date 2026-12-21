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
      return { url: "channel-chat-header-binding-test:inline.css", shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "channel-chat-header-binding-test:inline.css") {
      return { format: "module", shortCircuit: true, source: `export default "";` };
    }
    if (url === publicReact) {
      return {
        format: "module",
        shortCircuit: true,
        source: `import * as RealReact from ${JSON.stringify(react)};
          export * from ${JSON.stringify(react)};
          export function useState(initial) {
            return globalThis.__headerBindingRunner
              ? globalThis.__headerBindingRunner.useState(initial)
              : RealReact.useState(initial);
          }
          export function useEffect(effect, deps) {
            return globalThis.__headerBindingRunner
              ? globalThis.__headerBindingRunner.useEffect(effect, deps)
              : RealReact.useEffect(effect, deps);
          }
          export function useMemo(factory, deps) {
            return globalThis.__headerBindingRunner
              ? globalThis.__headerBindingRunner.useMemo(factory, deps)
              : RealReact.useMemo(factory, deps);
          }
          export function useCallback(fn, deps) {
            return globalThis.__headerBindingRunner
              ? globalThis.__headerBindingRunner.useCallback(fn, deps)
              : RealReact.useCallback(fn, deps);
          }
          export function useRef(initial) {
            return globalThis.__headerBindingRunner
              ? globalThis.__headerBindingRunner.useRef(initial)
              : RealReact.useRef(initial);
          }`,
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
          function StubIconButton({ icon, label, active, ...rest }) {
            return createElement(
              "button",
              {
                type: "button",
                "data-host-icon-btn": "true",
                "data-active": active ? "true" : undefined,
                "aria-label": label,
                title: label,
                ...rest,
              },
              icon,
            );
          }
          function StubPopover({ open, trigger, content, role, className }) {
            return createElement(
              Fragment,
              null,
              trigger,
              open ? createElement("div", { "data-stub-popover": "true", role, className }, content) : null,
            );
          }
          export let IconButton = StubIconButton;
          export let Popover = StubPopover;
          export function __setHeaderBindingUi({ iconButton = true, popover = true } = {}) {
            IconButton = iconButton ? StubIconButton : undefined;
            Popover = popover ? StubPopover : undefined;
          }`,
      };
    }
    return next(url, context);
  },
});

const chatApi = await import("../dist/channel-chat-api.js");
const { ChannelChatStream } = await import("../dist/pages/channel-chat-stream.js");
const stubUi = await import("cordisx/ui");
hooks.deregister();

function createInteractiveHarness(renderRoot) {
  const componentState = new Map();
  let activeKey = "";
  let hookIndex = 0;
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
      const output = element.type(element.props);
      activeKey = prevKey;
      hookIndex = prevIndex;
      return materialize(output, key, parent, visitedKeys);
    }
    const node = new FakeNode(element.type, element.props ?? {}, parent);
    node.children = materialize(element.props?.children, `${path}/${String(element.type)}`, node, visitedKeys);
    return [node];
  }

  function findAll(predicate, nodes = latestTree ?? []) {
    const out = [];
    for (const node of nodes) {
      if (predicate(node)) out.push(node);
      out.push(...findAll(predicate, node.children));
    }
    return out;
  }

  function flushEffects() {
    while (pendingEffects.length > 0) {
      const entry = pendingEffects.shift();
      entry.prev?.cleanup?.();
      const cleanup = entry.effect();
      entry.state.effects[entry.index] = {
        deps: entry.deps,
        cleanup: typeof cleanup === "function" ? cleanup : undefined,
      };
    }
  }

  return {
    render() {
      const visitedKeys = new Set();
      globalThis.__headerBindingRunner = runner;
      try {
        latestTree = materialize(renderRoot(), "root", null, visitedKeys);
      } finally {
        globalThis.__headerBindingRunner = undefined;
      }
      for (const [key, state] of [...componentState.entries()]) {
        if (!visitedKeys.has(key)) {
          for (const eff of state.effects) eff?.cleanup?.();
          componentState.delete(key);
        }
      }
      flushEffects();
      return latestTree;
    },
    findOne(predicate) {
      return findAll(predicate)[0] ?? null;
    },
    unmount() {
      for (const state of componentState.values()) {
        for (const eff of state.effects) eff?.cleanup?.();
      }
      componentState.clear();
    },
  };
}

function makeStreamProps({ conversationId, bindings, onOpenSession }) {
  return {
    locale: "zh-CN",
    node: { nodeId: "node-mac", isSelf: true, displayName: "本机", online: true },
    groupedByDevice: false,
    selfNodeId: "node-mac",
    account: {
      connectionToken: "chm_aiden",
      adapterKind: "feishu",
      connectionState: "ready",
      configurationState: "configured",
      displayName: "飞书助手",
    },
    botDisplayName: "飞书助手",
    conversation: {
      conversationId,
      externalConversationId: conversationId,
      kind: "group",
      title: "需求对齐群",
      bindingCount: bindings.length,
      receivedCount: 1,
      sentCount: 1,
    },
    messages: [],
    bindings,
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
    onRetryLoad() {},
    onLoadEarlier() {},
    onSendMessage: async () => true,
    onRetrySend() {},
    onDismissFailed() {},
    onOpenSession,
    onOpenNewTab() {},
    onCopyLink() {},
  };
}

test("ChannelChatStream single binding renders HostIconButton before settings, opens on click, and opens context menu on right-click", () => {
  const opened = [];
  const binding = {
    bindingToken: "bind-aiden",
    sessionId: "sess-aiden-1",
    providerId: "fm-aiden",
    nodeId: "node-mac",
    title: "飞书 · 需求工作流对齐",
    state: "active",
  };
  const expectedDeepLink = chatApi.buildConversationDeepLink({
    sessionId: binding.sessionId,
    providerId: binding.providerId,
    nodeId: binding.nodeId,
    selfNodeId: "node-mac",
    isRemoteNode: false,
  });
  const props = makeStreamProps({
    conversationId: "oc_group_aiden",
    bindings: [binding],
    onOpenSession(deepLink, token) {
      opened.push({ deepLink, token });
    },
  });

  const html = renderToStaticMarkup(createElement(ChannelChatStream, props));
  const leadingHeader = html.match(
    /<div class="cxc-detail-header-leading cxc-chat-header-leading">([\s\S]*?)<\/div><div class="cxc-detail-header-actions">/,
  )?.[1];
  assert.ok(leadingHeader);
  assert.doesNotMatch(leadingHeader, /cxc-chat-binding-chip/);
  const actionsHtml = html.match(/<div class="cxc-detail-header-actions">([\s\S]*?)<\/div><\/header>/)?.[1];
  assert.ok(actionsHtml);
  const bindingIdx = actionsHtml.indexOf("data-channel-binding-action=\"true\"");
  const settingsIdx = actionsHtml.indexOf("data-channel-open-settings=\"true\"");
  assert.ok(bindingIdx >= 0 && settingsIdx > bindingIdx);
  assert.match(actionsHtml, /data-host-icon-btn="true"/);
  assert.match(actionsHtml, /aria-label="打开绑定对话：飞书 · 需求工作流对齐"/);
  assert.match(actionsHtml, /data-icon="host:chat"/);

  const harness = createInteractiveHarness(() => createElement(ChannelChatStream, props));
  try {
    harness.render();
    const actionBtn = harness.findOne(n => n.props["data-channel-binding-action"] === "true");
    assert.ok(actionBtn);
    actionBtn.props.onClick({
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      button: 0,
    });
    assert.deepEqual(opened, [{ deepLink: expectedDeepLink, token: "bind-aiden" }]);

    const wrap = harness.findOne(n => n.props.className === "cxc-chat-binding-action-wrap");
    assert.ok(wrap);
    let prevented = false;
    let stopped = false;
    wrap.props.onContextMenu({
      clientX: 120,
      clientY: 48,
      preventDefault() {
        prevented = true;
      },
      stopPropagation() {
        stopped = true;
      },
    });
    harness.render();
    assert.equal(prevented, true);
    assert.equal(stopped, true);
    assert.ok(harness.findOne(n => n.props["data-channel-chat-context-menu"] === "true"));
  } finally {
    harness.unmount();
  }
});

test("ChannelChatStream multiple bindings toggle popover menu, open chosen binding with preserved providerId, and close on switch or Escape", () => {
  const opened = [];
  let conversationId = "oc_group_multi";
  const bindings = [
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
  ];
  const expectedAidenLink = chatApi.buildConversationDeepLink({
    sessionId: "sess-aiden-1",
    providerId: "fm-aiden",
    nodeId: "node-mac",
    selfNodeId: "node-mac",
    isRemoteNode: false,
  });
  const makeProps = () =>
    makeStreamProps({
      conversationId,
      bindings,
      onOpenSession(deepLink, token) {
        opened.push({ deepLink, token });
      },
    });

  const harness = createInteractiveHarness(() => createElement(ChannelChatStream, makeProps()));
  try {
    harness.render();
    let trigger = harness.findOne(n => n.props["data-channel-binding-action"] === "true");
    assert.ok(trigger);
    assert.equal(trigger.props["aria-haspopup"], "menu");
    assert.equal(trigger.props["aria-expanded"], false);
    assert.equal(harness.findOne(n => n.props["data-channel-binding-menu"] === "true"), null);

    // Open menu.
    trigger.props.onClick({ stopPropagation() {} });
    harness.render();
    trigger = harness.findOne(n => n.props["data-channel-binding-action"] === "true");
    assert.equal(trigger.props["aria-expanded"], true);
    assert.equal(trigger.props["data-active"], "true");
    assert.ok(harness.findOne(n => n.props["data-channel-binding-menu"] === "true"));

    // Click first binding -> preserves fm-aiden providerId and closes menu.
    const aidenItem = harness.findOne(n => n.props["data-channel-binding-menu-item"] === "bind-aiden");
    assert.ok(aidenItem);
    assert.equal(aidenItem.props["aria-label"], "打开绑定对话：飞书 · 需求工作流对齐");
    aidenItem.props.onClick({
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      button: 0,
    });
    harness.render();
    assert.deepEqual(opened, [{ deepLink: expectedAidenLink, token: "bind-aiden" }]);
    assert.equal(harness.findOne(n => n.props["data-channel-binding-menu"] === "true"), null);

    // Re-open and click fallback binding (no deepLink).
    trigger = harness.findOne(n => n.props["data-channel-binding-action"] === "true");
    trigger.props.onClick({ stopPropagation() {} });
    harness.render();
    const fallbackItem = harness.findOne(n => n.props["data-channel-binding-menu-item"] === "bind-fallback");
    assert.ok(fallbackItem);
    fallbackItem.props.onClick({
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      button: 0,
    });
    harness.render();
    assert.deepEqual(opened[1], { deepLink: undefined, token: "bind-fallback" });

    // Re-open and switch conversation -> menu closes automatically.
    trigger = harness.findOne(n => n.props["data-channel-binding-action"] === "true");
    trigger.props.onClick({ stopPropagation() {} });
    harness.render();
    assert.ok(harness.findOne(n => n.props["data-channel-binding-menu"] === "true"));
    conversationId = "oc_group_other";
    harness.render();
    harness.render();
    assert.equal(harness.findOne(n => n.props["data-channel-binding-menu"] === "true"), null);
  } finally {
    harness.unmount();
  }

  // Fallback mode (without Host IconButton / Popover) closes on Escape key.
  stubUi.__setHeaderBindingUi({ iconButton: false, popover: false });
  const prevDocument = globalThis.document;
  const listeners = new Map();
  globalThis.document = {
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener(type, fn) {
      if (listeners.get(type) === fn) listeners.delete(type);
    },
  };
  const fallbackHarness = createInteractiveHarness(() => createElement(ChannelChatStream, makeProps()));
  try {
    fallbackHarness.render();
    const trigger = fallbackHarness.findOne(n => n.props["data-channel-binding-action"] === "true");
    assert.ok(trigger);
    assert.equal(trigger.props.className, "cxc-detail-icon-btn");
    trigger.props.onClick({ stopPropagation() {} });
    fallbackHarness.render();
    assert.ok(fallbackHarness.findOne(n => n.props["data-channel-binding-menu"] === "true"));
    const onKeyDown = listeners.get("keydown");
    assert.equal(typeof onKeyDown, "function");
    onKeyDown({
      key: "Escape",
      preventDefault() {},
      stopPropagation() {},
    });
    fallbackHarness.render();
    assert.equal(fallbackHarness.findOne(n => n.props["data-channel-binding-menu"] === "true"), null);
  } finally {
    fallbackHarness.unmount();
    globalThis.document = prevDocument;
    stubUi.__setHeaderBindingUi({ iconButton: true, popover: true });
  }
});
