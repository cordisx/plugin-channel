import assert from "node:assert/strict";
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
      return { url: "channel-tree-order-test:inline.css", shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "channel-tree-order-test:inline.css") {
      return { format: "module", shortCircuit: true, source: `export default "";` };
    }
    if (url === publicReact) {
      return {
        format: "module",
        shortCircuit: true,
        source: `import * as RealReact from ${JSON.stringify(react)};
          export * from ${JSON.stringify(react)};
          export function useState(initial) {
            return globalThis.__treeOrderRunner
              ? globalThis.__treeOrderRunner.useState(initial)
              : RealReact.useState(initial);
          }
          export function useEffect(effect, deps) {
            return globalThis.__treeOrderRunner
              ? globalThis.__treeOrderRunner.useEffect(effect, deps)
              : RealReact.useEffect(effect, deps);
          }
          export function useMemo(factory, deps) {
            return globalThis.__treeOrderRunner
              ? globalThis.__treeOrderRunner.useMemo(factory, deps)
              : RealReact.useMemo(factory, deps);
          }
          export function useRef(initial) {
            return globalThis.__treeOrderRunner
              ? globalThis.__treeOrderRunner.useRef(initial)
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
          export function NavTree({ children, ...rest }) {
            return createElement("div", { className: "cxh-nav-tree", ...rest }, children);
          }
          export function NavTreeGroup({ id, label, icon, expanded, onExpandedChange, active, actions, children, ...rest }) {
            return createElement(
              "div",
              { className: "cxh-nav-tree-group", "data-nav-tree-group": id, ...rest },
              createElement(
                "button",
                { type: "button", onClick: () => onExpandedChange(!expanded) },
                icon,
                label,
              ),
              actions,
              expanded ? createElement("div", { className: "cxh-nav-tree-children" }, children) : null,
            );
          }
          export function NavTreeItem({ label, icon, onSelect, ...rest }) {
            return createElement("button", { type: "button", onClick: onSelect, ...rest }, icon, label);
          }`,
      };
    }
    return next(url, context);
  },
});

const treeOrder = await import("../dist/channel-tree-order.js");
const { ChannelSidebar } = await import("../dist/pages/channel-sidebar.js");
hooks.deregister();

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      map.set(key, String(value));
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

function createInteractiveHarness(renderRoot) {
  const componentState = new Map();
  let activeKey = "";
  let hookIndex = 0;
  let latestTree = null;

  const runner = {
    useState(initial) {
      const state = componentState.get(activeKey);
      const index = hookIndex++;
      if (!(index in state.slots)) {
        state.slots[index] = typeof initial === "function" ? initial() : initial;
      }
      const key = activeKey;
      return [
        state.slots[index],
        next => {
          const entry = componentState.get(key);
          if (!entry) return;
          entry.slots[index] = typeof next === "function" ? next(entry.slots[index]) : next;
        },
      ];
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
    useRef(initial) {
      const state = componentState.get(activeKey);
      const index = hookIndex++;
      if (!(index in state.slots)) state.slots[index] = { current: initial };
      return state.slots[index];
    },
    useEffect() {},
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
      return { top: 100, bottom: 132, left: 0, right: 260, width: 260, height: 32 };
    }
  }

  function materialize(element, path, parent) {
    if (element === null || element === undefined || typeof element === "boolean") return [];
    if (typeof element === "string" || typeof element === "number") return [];
    if (Array.isArray(element)) return element.flatMap((child, i) => materialize(child, `${path}[${i}]`, parent));
    if (element.type === Fragment) return materialize(element.props?.children, `${path}.F`, parent);
    if (typeof element.type === "function") {
      const compName = element.type.name || "Anon";
      const key = `${path}/${compName}${element.key !== null && element.key !== undefined ? `:${element.key}` : ""}`;
      if (!componentState.has(key)) componentState.set(key, { slots: [] });
      const prevKey = activeKey;
      const prevIndex = hookIndex;
      activeKey = key;
      hookIndex = 0;
      const rendered = element.type(element.props);
      activeKey = prevKey;
      hookIndex = prevIndex;
      return materialize(rendered, key, parent);
    }
    const node = new FakeNode(element.type, element.props ?? {}, parent);
    node.children = materialize(element.props?.children, `${path}/${String(element.type)}`, node);
    return [node];
  }

  function render() {
    globalThis.__treeOrderRunner = runner;
    try {
      latestTree = materialize(renderRoot(), "root", null)[0] ?? null;
    } finally {
      delete globalThis.__treeOrderRunner;
    }
    return latestTree;
  }

  function findAll(predicate, node = latestTree, out = []) {
    if (!node) return out;
    if (predicate(node)) out.push(node);
    for (const child of node.children) findAll(predicate, child, out);
    return out;
  }

  return { render, findAll };
}

function makeAccount(token, name, meshToken) {
  return {
    connectionToken: token,
    ...(meshToken ? { meshConnectionToken: meshToken } : {}),
    adapterKind: "feishu",
    displayName: name,
    connectionState: "ready",
    configurationState: "ready",
    implementationStatus: "implemented",
    generation: 1,
    lastGoodRevision: 1,
    inbound: { pending: 0, retrying: 0, deadLetter: 0 },
    outbound: { pending: 0, retrying: 0, deadLetter: 0 },
    availableOperations: [],
  };
}

test("tree order storage round-trips, merges newly discovered items, preserves hidden IDs, and isolates pinned vs unpinned buckets", () => {
  const storage = createMemoryStorage();
  const initial = {
    devices: ["node-b", "node-a"],
    botsByDevice: { "node-a": ["bot-2", "bot-1"] },
  };
  treeOrder.writeTreeOrder(initial, storage);
  assert.deepEqual(treeOrder.readTreeOrder(storage), initial);
  assert.ok(storage.dump()[treeOrder.TREE_ORDER_STORAGE_KEY]);

  // Sort applies custom order within buckets while keeping pinned above unpinned and merging new items.
  const devices = ["node-a", "node-b", "node-c", "node-pinned"];
  const sorted = treeOrder.sortWithPinAndTreeOrder(devices, {
    getId: id => id,
    getPinIndex: id => (id === "node-pinned" ? 0 : -1),
    savedOrder: ["node-b", "node-a"],
  });
  assert.deepEqual(sorted, ["node-pinned", "node-b", "node-a", "node-c"]);

  // Cross-bucket drag (pinned onto unpinned) is rejected.
  const rejected = treeOrder.reorderBucketIds({
    visibleOrderedIds: sorted,
    existingSavedIds: ["node-b", "node-a"],
    draggedId: "node-pinned",
    targetId: "node-a",
    position: "after",
    isPinned: id => id === "node-pinned",
  });
  assert.equal(rejected, undefined);

  // Valid drag within unpinned bucket preserves previously saved hidden device ID.
  const reordered = treeOrder.reorderBucketIds({
    visibleOrderedIds: ["node-b", "node-a", "node-c"],
    existingSavedIds: ["node-b", "node-hidden", "node-a"],
    draggedId: "node-c",
    targetId: "node-b",
    position: "before",
    isPinned: () => false,
  });
  assert.deepEqual(reordered, ["node-c", "node-b", "node-a", "node-hidden"]);
});

test("ChannelSidebar supports drag-and-drop reordering for Level-1 Device groups and Level-2 Bot groups with localStorage persistence", () => {
  const storage = createMemoryStorage();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = storage;

  try {
    const botA1 = makeAccount("tok-a1", "Bot Alpha", "chm_a1");
    const botA2 = makeAccount("tok-a2", "Bot Beta", "chm_a2");
    const botB1 = makeAccount("tok-b1", "Bot Gamma", "chm_b1");

    const nodeA = { nodeId: "node-a", displayName: "MacBook", isSelf: true, online: true, accounts: [botA1, botA2] };
    const nodeB = { nodeId: "node-b", displayName: "Gear Dev", isSelf: false, online: true, accounts: [botB1] };
    const nodeC = { nodeId: "node-c", displayName: "Linux Box", isSelf: false, online: true, accounts: [] };

    const treeGroups = [
      {
        node: nodeA,
        bots: [{ account: botA1, matchedByConversation: false }, { account: botA2, matchedByConversation: false }],
      },
      { node: nodeB, bots: [{ account: botB1, matchedByConversation: false }] },
      { node: nodeC, bots: [] },
    ];

    const harness = createInteractiveHarness(() =>
      createElement(ChannelSidebar, {
        accounts: [botA1, botA2],
        totalCount: 3,
        selectedToken: "tok-a1",
        selectedNodeId: "node-a",
        devices: [nodeA, nodeB, nodeC],
        treeGroups,
        groupedByDevice: true,
        treeDepth: 3,
        locale: "zh-CN",
        query: "",
        onQueryChange() {},
        stateFilter: "all",
        onStateFilterChange() {},
        headerHosted: false,
        canCreate: true,
        canOpenSettings: false,
        settingsLabelKey: "settings.title",
        onSelect() {},
      })
    );

    harness.render();
    const deviceIds = () =>
      harness.findAll(n => n.props["data-device-group"] !== undefined).map(n => n.props["data-device-group"]);
    const botTokens = nodeId =>
      harness.findAll(n => n.props["data-channel-bot-group"] === "true" && n.props["data-node-id"] === nodeId)
        .map(n => n.props["data-connection-token"]);

    assert.deepEqual(deviceIds(), ["node-a", "node-b", "node-c"]);
    assert.deepEqual(botTokens("node-a"), ["tok-a1", "tok-a2"]);

    // Drag Level-1 device node-c before node-a.
    const nodeCEl = harness.findAll(n => n.props["data-device-group"] === "node-c")[0];
    const nodeAEl = harness.findAll(n => n.props["data-device-group"] === "node-a")[0];
    assert.equal(nodeCEl.props.draggable, true);

    // Drag starting on an action button must be prevented and ignored.
    let prevented = false;
    nodeCEl.props.onDragStart({
      target: { closest: () => ({}) },
      preventDefault: () => {
        prevented = true;
      },
      stopPropagation() {},
    });
    assert.equal(prevented, true);

    // Real drag of node-c over top half of node-a -> shows "before" drop indicator and reorders on drop.
    nodeCEl.props.onDragStart({
      target: { closest: () => null },
      preventDefault() {},
      stopPropagation() {},
      dataTransfer: { effectAllowed: "", setData() {} },
    });
    harness.render();

    const refreshedNodeA = harness.findAll(n => n.props["data-device-group"] === "node-a")[0];
    refreshedNodeA.props.onDragOver({
      currentTarget: refreshedNodeA,
      clientY: 105, // top half of [100..132] => "before"
      preventDefault() {},
      stopPropagation() {},
      dataTransfer: { dropEffect: "" },
    });
    harness.render();
    assert.equal(
      harness.findAll(n => n.props["data-device-group"] === "node-a")[0].props["data-drop-position"],
      "before",
    );

    harness.findAll(n => n.props["data-device-group"] === "node-a")[0].props.onDrop({
      currentTarget: refreshedNodeA,
      clientY: 105,
      preventDefault() {},
      stopPropagation() {},
    });
    harness.render();
    assert.deepEqual(deviceIds(), ["node-c", "node-a", "node-b"]);
    assert.deepEqual(treeOrder.readTreeOrder(storage).devices, ["node-c", "node-a", "node-b"]);

    // Drag Level-2 bot tok-a2 before tok-a1 inside node-a.
    const botA2El = harness.findAll(n => n.props["data-connection-token"] === "tok-a2")[0];
    const botA1El = harness.findAll(n => n.props["data-connection-token"] === "tok-a1")[0];
    botA2El.props.onDragStart({
      target: { closest: () => null },
      preventDefault() {},
      stopPropagation() {},
      dataTransfer: { effectAllowed: "", setData() {} },
    });
    harness.render();
    botA1El.props.onDrop({
      currentTarget: botA1El,
      clientY: 104,
      preventDefault() {},
      stopPropagation() {},
    });
    harness.render();
    assert.deepEqual(botTokens("node-a"), ["tok-a2", "tok-a1"]);
    assert.deepEqual(treeOrder.readTreeOrder(storage).botsByDevice["node-a"], ["chm_a2", "chm_a1"]);
  } finally {
    globalThis.localStorage = prevStorage;
  }
});
