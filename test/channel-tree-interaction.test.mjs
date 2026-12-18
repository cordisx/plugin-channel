import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire, registerHooks } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { createElement, Fragment } from "react";

const require = createRequire(import.meta.url);
const publicReact = pathToFileURL(require.resolve("cordisx/react")).href;
const publicJsxRuntime = pathToFileURL(require.resolve("cordisx/react/jsx-runtime")).href;
const publicUi = pathToFileURL(require.resolve("cordisx/ui")).href;
const react = pathToFileURL(require.resolve("react")).href;
const jsxRuntime = pathToFileURL(require.resolve("react/jsx-runtime")).href;

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith(".css?inline")) {
      return { url: "channel-tree-interaction-test:inline.css", shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "channel-tree-interaction-test:inline.css") {
      return { format: "module", shortCircuit: true, source: `export default "";` };
    }
    if (url === publicReact) {
      return {
        format: "module",
        shortCircuit: true,
        source: `import * as RealReact from ${JSON.stringify(react)};
          export * from ${JSON.stringify(react)};
          export function useState(initial) {
            return globalThis.__treeInteractionRunner
              ? globalThis.__treeInteractionRunner.useState(initial)
              : RealReact.useState(initial);
          }
          export function useEffect(effect, deps) {
            return globalThis.__treeInteractionRunner
              ? globalThis.__treeInteractionRunner.useEffect(effect, deps)
              : RealReact.useEffect(effect, deps);
          }
          export function useMemo(factory, deps) {
            return globalThis.__treeInteractionRunner
              ? globalThis.__treeInteractionRunner.useMemo(factory, deps)
              : RealReact.useMemo(factory, deps);
          }
          export function useRef(initial) {
            return globalThis.__treeInteractionRunner
              ? globalThis.__treeInteractionRunner.useRef(initial)
              : RealReact.useRef(initial);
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
          export function Icon({ name, ...rest }) {
            return createElement("span", { "data-icon": name, ...rest });
          }
          export function SearchField({ value, placeholder, ...rest }) {
            return createElement("input", { type: "search", value, readOnly: true, placeholder, ...rest });
          }
          function HostNavTree({ children, ...rest }) {
            return createElement("div", { className: "cxh-nav-tree", ...rest }, children);
          }
          function HostNavTreeGroup({ id, label, icon, expanded, onExpandedChange, active, actions, children, ...rest }) {
            return createElement(
              "div",
              {
                className: "cxh-nav-tree-group",
                "data-nav-tree-group": id,
                "data-expanded": expanded ? "true" : "false",
                "data-has-active": active ? "true" : undefined,
                ...rest,
              },
              createElement(
                "div",
                { className: "cxh-nav-tree-group-header", "data-has-actions": actions ? "true" : undefined },
                createElement(
                  "button",
                  {
                    type: "button",
                    className: "cxh-nav-tree-group-toggle",
                    "aria-expanded": expanded,
                    "data-nav-tree-toggle": id,
                    onClick: () => onExpandedChange(!expanded),
                  },
                  icon,
                  label,
                ),
                actions ? createElement("div", { className: "cxh-nav-tree-group-actions" }, actions) : null,
              ),
              expanded ? createElement("div", { className: "cxh-nav-tree-children" }, children) : null,
            );
          }
          function HostNavTreeItem({ label, icon, active, trailing, onSelect, onClick, ...rest }) {
            return createElement(
              "button",
              {
                type: "button",
                className: "cxh-nav-tree-item",
                "data-active": active ? "true" : undefined,
                ...rest,
                onClick: event => {
                  onClick?.(event);
                  if (!event.defaultPrevented) onSelect?.();
                },
              },
              icon,
              label,
              trailing,
            );
          }
          function HostPopover(props) {
            return globalThis.__treeInteractionHostPopover(props);
          }
          export let NavTree = HostNavTree;
          export let NavTreeGroup = HostNavTreeGroup;
          export let NavTreeItem = HostNavTreeItem;
          export let Popover = HostPopover;
          export function __setHostUi(enabled) {
            NavTree = enabled ? HostNavTree : undefined;
            NavTreeGroup = enabled ? HostNavTreeGroup : undefined;
            NavTreeItem = enabled ? HostNavTreeItem : undefined;
            Popover = enabled ? HostPopover : undefined;
          }`,
      };
    }
    return next(url, context);
  },
});

const { ChannelSidebar } = await import("../dist/pages/channel-sidebar.js");
const hostWorkspace = await import("../dist/host-workspace.js");
const stubUi = await import("cordisx/ui");
hooks.deregister();

function createInteractiveTreeHarness(renderRoot) {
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
      if (changed) {
        state.slots[index] = { deps, value: factory() };
      }
      return state.slots[index].value;
    },
    useRef(initial) {
      const state = componentState.get(activeKey);
      const index = hookIndex++;
      if (!(index in state.slots)) {
        state.slots[index] = { current: initial };
      }
      return state.slots[index];
    },
    useEffect(effect, deps) {
      const state = componentState.get(activeKey);
      const index = hookIndex++;
      const prev = state.effects[index];
      const changed = !prev || !deps || !prev.deps || deps.length !== prev.deps.length
        || deps.some((dep, i) => !Object.is(dep, prev.deps[i]));
      if (changed) {
        pendingEffects.push({ state, index, prev, effect, deps });
      }
    },
  };

  class FakeNode {
    constructor(type, props, parent) {
      this.type = type;
      this.props = props;
      this.parent = parent;
      this.children = [];
      this.focused = false;
    }

    contains(other) {
      let current = other;
      while (current) {
        if (current === this) return true;
        current = current.parent;
      }
      return false;
    }

    focus() {
      this.focused = true;
    }

    getBoundingClientRect() {
      return { left: 468, right: 492, top: 140, bottom: 164, width: 24, height: 24 };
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
      if (!componentState.has(key)) {
        componentState.set(key, { slots: [], effects: [] });
      }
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
    if (typeof element.props?.ref === "function") {
      element.props.ref(node);
    } else if (element.props?.ref && typeof element.props.ref === "object") {
      element.props.ref.current = node;
    }
    node.children = materialize(element.props?.children, `${path}/${element.type}`, node, visitedKeys);
    return [node];
  }

  const documentListeners = {
    pointerdown: new Set(),
    keydown: new Set(),
  };

  function createFakeDocument() {
    return {
      addEventListener(type, fn) {
        documentListeners[type]?.add(fn);
      },
      removeEventListener(type, fn) {
        documentListeners[type]?.delete(fn);
      },
    };
  }

  function render() {
    const prevRunner = globalThis.__treeInteractionRunner;
    globalThis.__treeInteractionRunner = runner;
    const visitedKeys = new Set();
    try {
      const rootNode = new FakeNode("root", {}, null);
      rootNode.children = materialize(renderRoot(), "root", rootNode, visitedKeys);
      for (const [key, state] of componentState.entries()) {
        if (!visitedKeys.has(key)) {
          for (const entry of state.effects) entry?.cleanup?.();
          componentState.delete(key);
        }
      }
      while (pendingEffects.length > 0) {
        const next = pendingEffects.shift();
        next.prev?.cleanup?.();
        const cleanup = next.effect();
        next.state.effects[next.index] = {
          deps: next.deps,
          cleanup: typeof cleanup === "function" ? cleanup : undefined,
        };
      }
      latestTree = rootNode;
      return rootNode;
    } finally {
      globalThis.__treeInteractionRunner = prevRunner;
    }
  }

  function findAll(predicate, node = latestTree, out = []) {
    if (!node) return out;
    if (predicate(node)) out.push(node);
    for (const child of node.children) findAll(predicate, child, out);
    return out;
  }

  function findOne(predicate) {
    const matches = findAll(predicate);
    assert.equal(matches.length, 1, `expected exactly 1 matching node, found ${matches.length}`);
    return matches[0];
  }

  function dispatchClick(node) {
    // 1. Capture-phase document pointerdown (mirrors real browser event order before click).
    const pdEvent = {
      target: node,
      currentTarget: node,
      stopped: false,
      stopPropagation() {
        this.stopped = true;
      },
    };
    for (const listener of [...documentListeners.pointerdown]) {
      listener(pdEvent);
    }
    // 2. Bubble-phase React onPointerDown from target to root.
    let current = node;
    while (current && !pdEvent.stopped) {
      pdEvent.currentTarget = current;
      current.props.onPointerDown?.(pdEvent);
      current = current.parent;
    }
    // Flush any state update caused by pointerdown before click fires (exact browser race reproduction!).
    render();
    // Re-locate node if still mounted by matching aria-label / role / data attributes.
    const liveNode = findAll(candidate =>
      candidate.type === node.type
      && candidate.props["aria-label"] === node.props["aria-label"]
      && candidate.props["data-bot-more"] === node.props["data-bot-more"]
      && candidate.props["data-device-more"] === node.props["data-device-more"]
      && candidate.props["data-conversation-more"] === node.props["data-conversation-more"]
      && candidate.props["data-pin-action"] === node.props["data-pin-action"]
      && candidate.props["data-device-context-action"] === node.props["data-device-context-action"]
      && candidate.props["data-bot-context-action"] === node.props["data-bot-context-action"]
    )[0];
    if (!liveNode) return;

    // 3. Bubble-phase React onClick from target to root.
    const clickEvent = {
      target: liveNode,
      currentTarget: liveNode,
      defaultPrevented: false,
      stopped: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.stopped = true;
      },
    };
    let cursor = liveNode;
    while (cursor && !clickEvent.stopped) {
      clickEvent.currentTarget = cursor;
      cursor.props.onClick?.(clickEvent);
      cursor = cursor.parent;
    }
    render();
  }

  function dispatchOutsidePointerDown() {
    const outsideTarget = new FakeNode("div", { className: "cxc-chat-stage" }, null);
    for (const listener of [...documentListeners.pointerdown]) {
      listener({ target: outsideTarget });
    }
    render();
  }

  function dispatchEscape() {
    for (const listener of [...documentListeners.keydown]) {
      listener({
        key: "Escape",
        preventDefault() {},
        stopPropagation() {},
      });
    }
    render();
  }

  function dispatchContextMenu(node, clientX, clientY) {
    const event = {
      target: node,
      currentTarget: node,
      clientX,
      clientY,
      defaultPrevented: false,
      stopped: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.stopped = true;
      },
    };
    let cursor = node;
    while (cursor && !event.stopped) {
      event.currentTarget = cursor;
      cursor.props.onContextMenu?.(event);
      cursor = cursor.parent;
    }
    render();
    return event;
  }

  function unmount() {
    for (const state of componentState.values()) {
      for (const entry of state.effects) entry?.cleanup?.();
    }
    componentState.clear();
  }

  return {
    FakeNode,
    createFakeDocument,
    render,
    findAll,
    findOne,
    dispatchClick,
    dispatchOutsidePointerDown,
    dispatchEscape,
    dispatchContextMenu,
    unmount,
  };
}

const botLocal = {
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
  availableOperations: ["connection.disable", "connection.reconnect"],
};

const botGear = {
  ...botLocal,
  connectionToken: "conn-gear-1",
  displayName: "Gear Feishu Bot",
};

const localDevice = {
  nodeId: "node-local",
  displayName: "C0M3WPP2CG",
  isSelf: true,
  online: true,
  revision: 5,
  availableOperations: [],
  accounts: [botLocal],
  remoteWritable: true,
};

const gearDevice = {
  nodeId: "node-gear",
  displayName: "gear-dev",
  isSelf: false,
  online: true,
  revision: 4,
  availableOperations: [],
  accounts: [botGear],
  remoteWritable: true,
};

const convItem = {
  conversationId: "oc_cli_1117",
  externalConversationId: "oc_cli_1117",
  kind: "group",
  title: "CordisX CLI 验收 1117",
  bindingCount: 1,
  receivedCount: 4,
  sentCount: 2,
};

test("clicking [•••] on Level-1 Device, Level-2 Bot, and Level-3 Conversation opens a portaled Host Popover menu without collapsing the tree and executes all actions", () => {
  const prevDoc = globalThis.document;
  const prevNode = globalThis.Node;
  const prevWin = globalThis.window;
  const prevHostMode = globalThis.__treeInteractionHostMode;
  const prevHostPopover = globalThis.__treeInteractionHostPopover;

  const events = {
    botExpandCalls: [],
    selectConvCalls: [],
    pinDeviceCalls: [],
    pinBotCalls: [],
    pinConvCalls: [],
    hideDeviceCalls: [],
    createCalls: [],
    openSettingsCalls: [],
    reconnectBotCalls: [],
    toggleBotCalls: [],
    openConvSettingsCalls: [],
    portalOpens: [],
  };

  let harness;
  // Simulate CordisX Host Popover (portal to .cxr-root outside .cxr-ui-workspace-columns__middle,
  // capture pointerdown excluding trigger & panel, Escape dismissal, and panel click stopPropagation).
  stubUi.__setHostUi(true);
  globalThis.__treeInteractionHostPopover = function HostPopoverStub({
    open,
    onOpenChange,
    trigger,
    content,
    placement,
    align,
    role,
    className,
    "aria-label": ariaLabel,
  }) {
    const triggerRef = globalThis.__treeInteractionRunner.useRef(null);
    const panelRef = globalThis.__treeInteractionRunner.useRef(null);
    globalThis.__treeInteractionRunner.useEffect(() => {
      if (!open) return;
      events.portalOpens.push({ ariaLabel, placement, align, role, className });
      const onPointerDown = event => {
        if (triggerRef.current?.contains(event.target) || panelRef.current?.contains(event.target)) return;
        onOpenChange(false);
      };
      const onKeyDown = event => {
        if (event.key === "Escape") onOpenChange(false);
      };
      globalThis.document.addEventListener("pointerdown", onPointerDown, true);
      globalThis.document.addEventListener("keydown", onKeyDown, true);
      return () => {
        globalThis.document.removeEventListener("pointerdown", onPointerDown, true);
        globalThis.document.removeEventListener("keydown", onKeyDown, true);
      };
    }, [open, onOpenChange, ariaLabel, placement, align, role, className]);

    return createElement(
      Fragment,
      null,
      createElement("span", { ref: triggerRef, className: "cxr-ui-popover__anchor" }, trigger),
      open
        ? createElement(
          "div",
          {
            ref: panelRef,
            className: `cxr-ui-popover__content ${className ?? ""}`.trim(),
            role,
            "aria-label": ariaLabel,
            "data-portaled-to": ".cxr-root",
            onPointerDown: event => event.stopPropagation(),
            onClick: event => event.stopPropagation(),
          },
          content,
        )
        : null,
    );
  };

  harness = createInteractiveTreeHarness(() =>
    createElement(ChannelSidebar, {
      accounts: [botLocal],
      totalCount: 2,
      selectedToken: botLocal.connectionToken,
      selectedNodeId: "node-local",
      selectedConversationId: convItem.conversationId,
      devices: [localDevice, gearDevice],
      allDevices: [localDevice, gearDevice],
      deviceGroups: [
        { node: localDevice, accounts: [botLocal] },
        { node: gearDevice, accounts: [botGear] },
      ],
      conversationsByBot: {
        "node-local::conn-feishu-1": {
          items: [convItem],
          loading: false,
          loadingMore: false,
          loaded: true,
          failed: false,
          unsupported: false,
          usingLocalFallback: false,
        },
      },
      expandedBots: { "node-local::conn-feishu-1": true },
      groupedByDevice: true,
      treeDepth: 3,
      locale: "zh-CN",
      query: "",
      onQueryChange() {},
      stateFilter: "all",
      onStateFilterChange() {},
      headerHosted: true,
      canCreate: true,
      onCreate: nodeId => events.createCalls.push(nodeId),
      canOpenSettings: false,
      settingsLabelKey: "settings.title",
      onSelect() {},
      onBotExpandedChange: (token, expanded, nodeId) => events.botExpandCalls.push({ token, expanded, nodeId }),
      onSelectConversation: (token, convId, nodeId) => events.selectConvCalls.push({ token, convId, nodeId }),
      onTogglePinDevice: nodeId => events.pinDeviceCalls.push(nodeId),
      onTogglePinBot: (token, nodeId) => events.pinBotCalls.push({ token, nodeId }),
      onTogglePinConversation: (token, convId, nodeId) => events.pinConvCalls.push({ token, convId, nodeId }),
      onHideDevice: nodeId => events.hideDeviceCalls.push(nodeId),
      onOpenBotSettings: (token, nodeId) => events.openSettingsCalls.push({ token, nodeId }),
      onReconnectBot: (token, nodeId) => events.reconnectBotCalls.push({ token, nodeId }),
      onToggleBotConnection: (token, op, nodeId) => events.toggleBotCalls.push({ token, op, nodeId }),
      onOpenConversationSettings: (token, convId, nodeId) =>
        events.openConvSettingsCalls.push({ token, convId, nodeId }),
    })
  );

  globalThis.Node = harness.FakeNode;
  globalThis.document = harness.createFakeDocument();
  globalThis.window = { innerWidth: 1280, innerHeight: 800 };

  try {
    assert.ok(hostWorkspace.resolvePopover() !== undefined, "Host Popover must be resolved in Host mode");
    assert.ok(hostWorkspace.resolveNavTree() !== undefined, "Host NavTree must be resolved in Host mode");
    harness.render();

    // --- 1. Level-2 Bot [•••] ("分组操作: CordisX Channel 联调") ---
    const botMoreBtn = harness.findOne(node =>
      node.type === "button" && node.props["aria-label"] === "分组操作: CordisX Channel 联调"
    );
    assert.equal(botMoreBtn.props["aria-expanded"], false);

    // Click opens portaled menu without toggling bot expand/collapse.
    harness.dispatchClick(botMoreBtn);
    assert.equal(events.botExpandCalls.length, 0, "clicking bot [•••] must never toggle tree collapse");
    const botMenu = harness.findOne(node => node.props["data-channel-bot-context-menu"] === "conn-feishu-1");
    assert.equal(botMenu.parent.props["data-portaled-to"], ".cxr-root");
    assert.equal(botMenu.parent.props.role, "menu");

    // Re-clicking [•••] cleanly toggles the menu closed (zero capture-phase reopen race).
    const openBotMoreBtn = harness.findOne(node =>
      node.type === "button" && node.props["aria-label"] === "分组操作: CordisX Channel 联调"
    );
    assert.equal(openBotMoreBtn.props["aria-expanded"], true);
    harness.dispatchClick(openBotMoreBtn);
    assert.equal(
      harness.findAll(node => node.props["data-channel-bot-context-menu"] === "conn-feishu-1").length,
      0,
      "re-clicking [•••] must close the open menu",
    );

    // Re-open and click "置顶该机器人".
    harness.dispatchClick(
      harness.findOne(node => node.type === "button" && node.props["aria-label"] === "分组操作: CordisX Channel 联调"),
    );
    const pinBotItem = harness.findOne(node => node.props["data-pin-action"] === "bot");
    harness.dispatchClick(pinBotItem);
    assert.deepEqual(events.pinBotCalls, [{ token: "conn-feishu-1", nodeId: "node-local" }]);
    assert.equal(events.botExpandCalls.length, 0);
    assert.equal(harness.findAll(node => node.props["data-channel-bot-context-menu"]).length, 0);

    // Re-open Bot [•••]: NO duplicate "渠道设置", DOES offer "重新连接" and "停用连接".
    harness.dispatchClick(
      harness.findOne(node => node.type === "button" && node.props["aria-label"] === "分组操作: CordisX Channel 联调"),
    );
    assert.equal(
      harness.findAll(node => node.props["data-bot-context-action"] === "settings").length,
      0,
      "Level-2 Bot [•••] menu must not duplicate 渠道设置",
    );
    const reconnectItem = harness.findOne(node => node.props["data-bot-context-action"] === "reconnect");
    harness.dispatchClick(reconnectItem);
    assert.deepEqual(events.reconnectBotCalls, [{ token: "conn-feishu-1", nodeId: "node-local" }]);
    assert.equal(events.botExpandCalls.length, 0);

    // Re-open Bot [•••] and click "停用连接".
    harness.dispatchClick(
      harness.findOne(node => node.type === "button" && node.props["aria-label"] === "分组操作: CordisX Channel 联调"),
    );
    const toggleItem = harness.findOne(node => node.props["data-bot-context-action"] === "toggle");
    assert.equal(toggleItem.props["data-bot-operation"], "connection.disable");
    harness.dispatchClick(toggleItem);
    assert.deepEqual(events.toggleBotCalls, [
      { token: "conn-feishu-1", op: "connection.disable", nodeId: "node-local" },
    ]);
    assert.equal(events.botExpandCalls.length, 0);

    // --- 2. Level-1 Device [•••] ("分组操作: gear-dev") ---
    const gearDeviceGroupBefore = harness.findOne(node => node.props["data-device-group"] === "node-gear");
    assert.equal(gearDeviceGroupBefore.props["data-expanded"], "true");

    const deviceMoreBtn = harness.findOne(node =>
      node.type === "button" && node.props["data-device-more"] === "node-gear"
    );
    harness.dispatchClick(deviceMoreBtn);
    assert.equal(
      harness.findOne(node => node.props["data-device-group"] === "node-gear").props["data-expanded"],
      "true",
      "clicking device [•••] must not collapse the device group",
    );
    const deviceMenu = harness.findOne(node => node.props["data-channel-device-context-menu"] === "node-gear");
    assert.equal(deviceMenu.parent.props["data-portaled-to"], ".cxr-root");

    // Click "置顶该设备".
    harness.dispatchClick(harness.findOne(node => node.props["data-pin-action"] === "device"));
    assert.deepEqual(events.pinDeviceCalls, ["node-gear"]);

    // Re-open Device menu and click "隐藏该设备".
    harness.dispatchClick(
      harness.findOne(node => node.type === "button" && node.props["data-device-more"] === "node-gear"),
    );
    harness.dispatchClick(harness.findOne(node => node.props["data-device-context-action"] === "hide"));
    assert.deepEqual(events.hideDeviceCalls, ["node-gear"]);

    // Re-open Device menu and click "在此设备上新建连接".
    harness.dispatchClick(
      harness.findOne(node => node.type === "button" && node.props["data-device-more"] === "node-gear"),
    );
    harness.dispatchClick(harness.findOne(node => node.props["data-device-context-action"] === "add"));
    assert.deepEqual(events.createCalls, ["node-gear"]);

    // --- 3. Level-3 Conversation [•••] ("分组操作: CordisX CLI 验收 1117") ---
    const convMoreBtn = harness.findOne(node =>
      node.type === "button" && node.props["data-conversation-more"] === "oc_cli_1117"
    );
    harness.dispatchClick(convMoreBtn);
    assert.equal(events.selectConvCalls.length, 0, "clicking conversation [•••] must not trigger leaf selection");
    const convMenu = harness.findOne(node => node.props["data-channel-conv-context-menu"] === "oc_cli_1117");
    assert.equal(convMenu.parent.props["data-portaled-to"], ".cxr-root");
    harness.dispatchClick(harness.findOne(node => node.props["data-pin-action"] === "conversation"));
    assert.deepEqual(events.pinConvCalls, [{
      token: "conn-feishu-1",
      convId: "oc_cli_1117",
      nodeId: "node-local",
    }]);
    assert.equal(events.selectConvCalls.length, 0);

    // --- 4. Switching directly between two [•••] menus, outside click, and Escape ---
    harness.dispatchClick(
      harness.findOne(node => node.type === "button" && node.props["aria-label"] === "分组操作: CordisX Channel 联调"),
    );
    assert.equal(harness.findAll(node => node.props["data-channel-bot-context-menu"] === "conn-feishu-1").length, 1);

    // Click Device [•••] while Bot menu is open -> Bot closes, Device opens cleanly.
    harness.dispatchClick(
      harness.findOne(node => node.type === "button" && node.props["data-device-more"] === "node-gear"),
    );
    assert.equal(harness.findAll(node => node.props["data-channel-bot-context-menu"]).length, 0);
    assert.equal(harness.findAll(node => node.props["data-channel-device-context-menu"] === "node-gear").length, 1);

    // Outside click closes menu cleanly.
    harness.dispatchOutsidePointerDown();
    assert.equal(harness.findAll(node => node.props["data-channel-tree-context-menu"]).length, 0);

    // Escape closes menu cleanly.
    harness.dispatchClick(
      harness.findOne(node => node.type === "button" && node.props["data-conversation-more"] === "oc_cli_1117"),
    );
    assert.equal(harness.findAll(node => node.props["data-channel-conv-context-menu"] === "oc_cli_1117").length, 1);
    harness.dispatchEscape();
    assert.equal(harness.findAll(node => node.props["data-channel-tree-context-menu"]).length, 0);

    // --- 5. Right-click on nested Level-3 Conversation stops propagation (does NOT open parent Bot/Device menu) ---
    const convRow = harness.findOne(node => node.props.className === "cxc-tree-conv-row");
    const ctxEvent = harness.dispatchContextMenu(convRow, 320, 240);
    assert.equal(ctxEvent.defaultPrevented, true);
    assert.equal(ctxEvent.stopped, true);
    assert.equal(harness.findAll(node => node.props["data-channel-conv-context-menu"] === "oc_cli_1117").length, 1);
    assert.equal(harness.findAll(node => node.props["data-channel-device-context-menu"]).length, 0);
    harness.dispatchEscape();
  } finally {
    harness.unmount();
    stubUi.__setHostUi(true);
    globalThis.document = prevDoc;
    globalThis.Node = prevNode;
    globalThis.window = prevWin;
    globalThis.__treeInteractionHostMode = prevHostMode;
    globalThis.__treeInteractionHostPopover = prevHostPopover;
  }
});

test("legacy fallback mode (without Host Popover) also opens, toggles, and dismisses [•••] menu cleanly and keeps CSS portal/stacking guarantees", async () => {
  const prevDoc = globalThis.document;
  const prevNode = globalThis.Node;
  const prevWin = globalThis.window;
  const prevHostMode = globalThis.__treeInteractionHostMode;
  const prevHostPopover = globalThis.__treeInteractionHostPopover;

  // Verify CSS stacking & containing-block invariants that previously clipped the menu invisible.
  const [chatCss, workspaceCss, meshCss] = await Promise.all([
    readFile(new URL("../src/channel-chat.css", import.meta.url), "utf8"),
    readFile(new URL("../src/channel-workspace.css", import.meta.url), "utf8"),
    readFile(new URL("../src/channel-mesh.css", import.meta.url), "utf8"),
  ]);
  assert.match(chatCss, /\.cxc-chat-context-menu\s*\{[^}]*z-index:\s*2147483600;/s);
  assert.doesNotMatch(
    workspaceCss,
    /\.cxc-workspace-sidebar-inner\s*\{[^}]*transform:\s*translateX\(0\)/s,
    "open fallback sidebar inner must not create a transform containing block that traps fixed menus",
  );
  assert.match(workspaceCss, /\.cxc-sidebar\s*\{[^}]*position:\s*relative;/s);
  assert.match(meshCss, /\.cxc-tree-menu-popover\s*\{/);

  stubUi.__setHostUi(false);
  globalThis.__treeInteractionHostPopover = undefined;
  assert.equal(hostWorkspace.resolvePopover(), undefined);
  assert.equal(hostWorkspace.resolveNavTree(), undefined);

  const pinBotCalls = [];
  const harness = createInteractiveTreeHarness(() =>
    createElement(ChannelSidebar, {
      accounts: [botLocal, botGear],
      totalCount: 2,
      selectedToken: botLocal.connectionToken,
      selectedNodeId: "node-local",
      devices: [{ ...localDevice, accounts: [botLocal, botGear] }],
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
      onTogglePinBot: (token, nodeId) => pinBotCalls.push({ token, nodeId }),
      onOpenBotSettings() {},
    })
  );

  globalThis.Node = harness.FakeNode;
  globalThis.document = harness.createFakeDocument();
  globalThis.window = { innerWidth: 1280, innerHeight: 800 };

  try {
    harness.render();
    const botMoreBtn = harness.findOne(node =>
      node.type === "button" && node.props["aria-label"] === "分组操作: CordisX Channel 联调"
    );
    harness.dispatchClick(botMoreBtn);
    const fallbackMenu = harness.findOne(node => node.props["data-channel-bot-context-menu"] === "conn-feishu-1");
    assert.ok(fallbackMenu);
    // Re-clicking [•••] toggles closed without capture-phase reopen race.
    harness.dispatchClick(
      harness.findOne(node => node.type === "button" && node.props["aria-label"] === "分组操作: CordisX Channel 联调"),
    );
    assert.equal(harness.findAll(node => node.props["data-channel-bot-context-menu"]).length, 0);

    // Re-open and trigger pin action.
    harness.dispatchClick(
      harness.findOne(node => node.type === "button" && node.props["aria-label"] === "分组操作: CordisX Channel 联调"),
    );
    harness.dispatchClick(harness.findOne(node => node.props["data-pin-action"] === "bot"));
    assert.deepEqual(pinBotCalls, [{ token: "conn-feishu-1", nodeId: undefined }]);
  } finally {
    harness.unmount();
    stubUi.__setHostUi(true);
    globalThis.document = prevDoc;
    globalThis.Node = prevNode;
    globalThis.window = prevWin;
    globalThis.__treeInteractionHostMode = prevHostMode;
    globalThis.__treeInteractionHostPopover = prevHostPopover;
  }
});
