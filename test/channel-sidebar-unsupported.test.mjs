import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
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
      return { url: "channel-sidebar-unsupported-test:inline.css", shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "channel-sidebar-unsupported-test:inline.css") {
      return { format: "module", shortCircuit: true, source: `export default "";` };
    }
    if (url === publicReact) {
      return {
        format: "module",
        shortCircuit: true,
        source: `export * from ${JSON.stringify(react)};`,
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
          export function Button({ children, ...rest }) { return createElement("button", { type: "button", ...rest }, children); }
          export function EmptyState({ title, description, action }) { return createElement("div", null, title, description, action); }
          export function Icon({ name, ...rest }) { return createElement("span", { "data-icon": name, ...rest }); }
          export function IdentityVisual() { return createElement("span"); }
          export function SearchField({ value, ...rest }) { return createElement("input", { type: "search", value, readOnly: true, ...rest }); }
          export function Select({ value, options = [] }) { return createElement("select", { value, readOnly: true }, options.map(opt => createElement("option", { key: opt.value, value: opt.value }, opt.label))); }
          export function Text({ as = "span", children, ...rest }) { return createElement(as, rest, children); }`,
      };
    }
    return next(url, context);
  },
});

const { ChannelSidebar } = await import("../dist/pages/channel-sidebar.js");
hooks.deregister();

const localAccount = {
  connectionToken: "conn-local-1",
  adapterKind: "feishu",
  displayName: "Local Bot",
  connectionState: "ready",
  configurationState: "ready",
  implementationStatus: "implemented",
  generation: 1,
  lastGoodRevision: 1,
  inbound: { pending: 0, retrying: 0, deadLetter: 0 },
  outbound: { pending: 0, retrying: 0, deadLetter: 0 },
  availableOperations: [],
};

const selfNode = {
  nodeId: "node-local",
  displayName: "MacBook",
  isSelf: true,
  online: true,
  revision: 1,
  availableOperations: [],
  accounts: [localAccount],
};

function renderSidebar(locale, remoteNode) {
  return renderToStaticMarkup(
    createElement(ChannelSidebar, {
      accounts: [localAccount],
      totalCount: 1,
      selectedToken: localAccount.connectionToken,
      selectedNodeId: selfNode.nodeId,
      devices: [selfNode, remoteNode],
      allDevices: [selfNode, remoteNode],
      deviceGroups: [
        { node: selfNode, accounts: [localAccount] },
        { node: remoteNode, accounts: [] },
      ],
      groupedByDevice: true,
      treeDepth: 3,
      locale,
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
}

test("ChannelSidebar renders device.unsupported when node.error is unsupported and falls back to device.unreachable", () => {
  const unsupportedNode = {
    nodeId: "node-no-plugin",
    displayName: "relay-no-channel",
    isSelf: false,
    online: true,
    revision: 0,
    availableOperations: [],
    accounts: [],
    error: "unsupported",
  };
  const unreachableNode = {
    nodeId: "node-err",
    displayName: "relay-err",
    isSelf: false,
    online: true,
    revision: 0,
    availableOperations: [],
    accounts: [],
    error: "timeout",
  };

  const zhUnsupported = renderSidebar("zh-CN", unsupportedNode);
  assert.match(zhUnsupported, /未启用渠道插件。/);
  assert.doesNotMatch(zhUnsupported, /暂时无法连接该设备。/);

  const enUnsupported = renderSidebar("en", unsupportedNode);
  assert.match(enUnsupported, /Channel plugin not enabled\./);
  assert.doesNotMatch(enUnsupported, /Unable to reach this device\./);

  const zhUnreachable = renderSidebar("zh-CN", unreachableNode);
  assert.match(zhUnreachable, /暂时无法连接该设备。/);
  assert.doesNotMatch(zhUnreachable, /未启用渠道插件。/);
});
