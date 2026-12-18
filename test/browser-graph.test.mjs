import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";

function createStubUiRuntime(includeModernPrimitives) {
  const { createElement } = React;
  const ui = {
    Button: ({ children, ...rest }) => createElement("button", { type: "button", ...rest }, children),
    Card: ({ as = "div", children, ...rest }) => createElement(as, rest, children),
    Disclosure: ({ summary, children }) =>
      createElement("details", null, createElement("summary", null, summary), children),
    EmptyState: ({ title, description, action }) =>
      createElement("div", { "data-empty-state": "true" }, title, description, action),
    FieldList: () => createElement("dl", { "data-field-list": "true" }),
    FilterToolbar: ({ search, actions }) => createElement("div", null, search, actions),
    Heading: ({ level = 2, children, ...rest }) => createElement(`h${level}`, rest, children),
    Icon: ({ name, ...rest }) => createElement("span", { "data-icon": name, ...rest }),
    IdentityVisual: ({ size }) => createElement("span", { "data-identity-visual": "true", "data-size": size }),
    SchemaForm: ({ identity }) => createElement("div", { "data-schema-form": identity }),
    SearchField: ({ value, placeholder, ...rest }) =>
      createElement("input", { type: "search", value, readOnly: true, placeholder, "aria-label": rest["aria-label"] }),
    Select: ({ value, options = [], ...rest }) =>
      createElement(
        "select",
        { value, readOnly: true, "aria-label": rest["aria-label"] },
        options.map(opt => createElement("option", { key: opt.value, value: opt.value }, opt.label)),
      ),
    Stack: ({ children, ...rest }) => createElement("div", rest, children),
    StatusBadge: ({ tone, children }) => createElement("span", { "data-badge-tone": tone }, children),
    Text: ({ as = "span", children, ...rest }) => createElement(as, rest, children),
  };
  if (includeModernPrimitives) {
    ui.WorkspaceColumns = props =>
      createElement(
        "div",
        {
          "data-host-workspace-columns": "true",
          "data-middle-collapsible": String(Boolean(props.middleCollapsible)),
        },
        props.middle,
        props.main,
      );
    ui.IconButton = ({ icon, label, active, ...rest }) =>
      createElement("button", {
        type: "button",
        "data-host-icon-button": "true",
        "aria-label": label,
        "data-active": active ? "true" : undefined,
        ...rest,
      }, icon);
    ui.BrandIcon = ({ kind, id, size }) =>
      createElement("span", {
        "data-host-brand-icon": "true",
        "data-brand-kind": kind,
        "data-brand-id": id,
        "data-size": size,
      });
    ui.NavTree = ({ children, ...rest }) => createElement("div", { "data-host-nav-tree": "true", ...rest }, children);
    ui.NavTreeGroup = ({ id, label, icon, expanded, active, actions, children, ...rest }) =>
      createElement(
        "div",
        {
          "data-host-nav-tree-group": id,
          "data-expanded": String(expanded),
          "data-active": active ? "true" : undefined,
          ...rest,
        },
        icon,
        label,
        actions,
        children,
      );
    ui.NavTreeItem = ({ label, icon, active, ...rest }) =>
      createElement(
        "button",
        { type: "button", "data-host-nav-tree-item": "true", "data-active": active ? "true" : undefined, ...rest },
        icon,
        label,
      );
    ui.Popover = ({ open, trigger, content, className, role, "aria-label": ariaLabel }) =>
      createElement(
        "span",
        { "data-host-popover-anchor": "true" },
        trigger,
        open
          ? createElement(
            "div",
            { "data-host-popover-panel": "true", className, role, "aria-label": ariaLabel },
            content,
          )
          : null,
      );
    ui.MessageComposer = ({ value, placeholder, topSlot, leadingActions, submitLabel }) =>
      createElement(
        "div",
        { "data-stub-message-composer": "true", "data-placeholder": placeholder, "data-submit-label": submitLabel },
        topSlot,
        createElement("textarea", { value, readOnly: true, placeholder }),
        leadingActions,
      );
    ui.MarkdownViewer = ({ source, className }) =>
      createElement("div", { "data-stub-markdown-viewer": "true", className }, source);
  }
  return {
    React,
    jsxRuntime,
    defineReactPage: component => component,
    defineReactVisual: component => component,
    ui,
  };
}

function renderBuiltSettingsPage(apply, extraAccounts = []) {
  const pages = new Map();
  const effects = [];
  const snapshot = {
    contract: "cordisx.channel-runtime-snapshot/v3",
    schemaVersion: 3,
    profileId: "profile-1",
    hostGeneration: "gen-1",
    revision: 1,
    observedAt: "2026-01-01T00:00:00.000Z",
    accounts: [{
      connectionToken: "conn-feishu-1",
      adapterKind: "feishu",
      displayName: "Feishu Bot",
      connectionState: "ready",
      configurationState: "ready",
      implementationStatus: "implemented",
      generation: 1,
      lastGoodRevision: 1,
      inbound: { pending: 0, retrying: 0, deadLetter: 0 },
      outbound: { pending: 0, retrying: 0, deadLetter: 0 },
      availableOperations: ["connection.disable", "connection.reconnect"],
    }, ...extraAccounts],
    bindings: [],
    pendingAuthorizations: [],
    availableOperations: ["target.credential.capture.create"],
  };
  const manager = {
    snapshot: () => snapshot,
    subscribe: () => ({ dispose() {} }),
    issue: async () => ({ status: "unavailable" }),
    execute: async () => ({ status: "applied", revision: 2 }),
    queryLogs: async () => ({ entries: [] }),
    exportLogs: async () => ({ status: "created" }),
  };
  const ctx = {
    i18n: { define() {} },
    notifications: { show() {} },
    channelManager: { forOwnService: () => manager },
    pages: {
      register(metadata, component) {
        pages.set(metadata.id, { metadata, component });
        return () => pages.delete(metadata.id);
      },
    },
    routes: { register() {} },
    commands: { register() {} },
    managerContent: { replaceProjection: () => () => {} },
    effect: setup => effects.push(setup()),
    slots: { register() {} },
  };
  try {
    apply(ctx);
    const settingsPage = pages.get("settings");
    assert.ok(settingsPage, "settings page should be registered");
    return renderToStaticMarkup(React.createElement(settingsPage.component, {
      routeId: "channel:settings",
      params: {},
      signal: new AbortController().signal,
      navigation: { navigate: async () => {}, back: async () => {} },
      localization: { getSnapshot: () => ({ locale: "zh-CN" }) },
      controls: { setHeaderActionLabel() {} },
    }));
  } finally {
    for (const dispose of effects.reverse()) dispose();
  }
}

test("the indexed browser graph keeps Channel styles in verified initial resources", async () => {
  const root = new URL("../dist/browser/", import.meta.url);
  const artifact = JSON.parse(await readFile(new URL("artifact.json", root), "utf8"));
  const descriptor = JSON.parse(await readFile(new URL("../cordisx-package.json", import.meta.url), "utf8"));
  assert.equal(artifact.contract, "cordisx.plugin-generation-artifact/v1");
  assert.equal(artifact.entry, "./module.js");
  assert.equal(descriptor.entry, "./dist/browser/module.js");
  assert.equal(artifact.initialStyles.length, 1);
  const sheet = artifact.files.find(file => file.path === artifact.initialStyles[0]);
  assert.equal(sheet?.kind, "stylesheet");
  const css = await readFile(new URL(sheet.path, root));
  assert.equal(`sha256:${createHash("sha256").update(css).digest("hex")}`, sheet.digest);
  assert.match(css.toString("utf8"), /\.cxc-channel-react\s*\{/);
  assert.match(css.toString("utf8"), /\.cxc-workspace-root\s*\{/);
  assert.match(css.toString("utf8"), /\.cxc-tree-fallback\s*\{/);
  assert.match(css.toString("utf8"), /\.cxc-chat-workspace\s*\{/);
  assert.match(css.toString("utf8"), /\.cxc-chat-context-menu\s*\{/);
  assert.match(css.toString("utf8"), /\.cxc-list-search-panel\s*\{/);
  assert.match(css.toString("utf8"), /\.cxc-sft-select-trigger\s*\{/);
  assert.match(css.toString("utf8"), /--cx-surface-raised/);
  assert.match(css.toString("utf8"), /display\s*:\s*flex/);
  const graphModule = await readFile(new URL(artifact.entry, root), "utf8");
  // The same entry retains a fallback for older Hosts that bundle it as an IIFE.
  assert.ok(/\.cxc-channel-react\s*\{/.test(graphModule), "graph retains the embedded Host CSS fallback");
  assert.ok(graphModule.includes("import.meta.url"), "graph can distinguish native module loading");
  for (
    const symbol of ["WorkspaceColumns", "IconButton", "BrandIcon", "NavTree", "NavTreeGroup", "NavTreeItem", "Popover"]
  ) {
    assert.match(
      graphModule,
      new RegExp(`\\.ui\\.${symbol}\\b`),
      `browser graph must expose Host ${symbol} from shared cordisx/ui runtime`,
    );
  }
  const legacyModule = await readFile(new URL("../dist/channel.js", import.meta.url), "utf8");
  assert.match(legacyModule, /\.cxc-channel-react\s*\{/);
  assert.match(legacyModule, /jsx\d*\("style"/);
});

test("the built browser graph uses Host WorkspaceColumns and NavTree without duplicate header or embedded search bar", async () => {
  const previousRuntime = globalThis.__cordisxSharedReactRuntime;
  const moduleUrl = new URL("../dist/browser/module.js", import.meta.url);
  try {
    const secondBot = {
      connectionToken: "conn-lark-2",
      adapterKind: "lark",
      displayName: "Lark Bot",
      connectionState: "ready",
      configurationState: "ready",
      implementationStatus: "implemented",
      generation: 1,
      lastGoodRevision: 1,
      inbound: { pending: 0, retrying: 0, deadLetter: 0 },
      outbound: { pending: 0, retrying: 0, deadLetter: 0 },
      availableOperations: ["connection.disable"],
    };
    globalThis.__cordisxSharedReactRuntime = createStubUiRuntime(true);
    const hostedMod = await import(`${moduleUrl.href}?with-workspace-columns`);
    // Single-device, single-bot auto-flattens to 1-level sidebar tree inside Host NavTree.
    const singleBotHtml = renderBuiltSettingsPage(hostedMod.apply);
    assert.match(singleBotHtml, /data-host-workspace-columns="true"/);
    assert.match(singleBotHtml, /data-middle-collapsible="true"/);
    assert.match(singleBotHtml, /data-host-nav-tree="true"/);
    assert.match(singleBotHtml, /data-channel-tree-depth="1"/);
    assert.doesNotMatch(singleBotHtml, /data-channel-bot-group="true"/);
    assert.doesNotMatch(singleBotHtml, /class="cxc-sidebar-header"/);
    assert.doesNotMatch(singleBotHtml, /data-channel-sidebar-search="true"/);
    assert.doesNotMatch(singleBotHtml, /class="cxc-workspace"/);

    // Single-device, multi-bot renders 2-level NavTreeGroup with BrandIcon and hover settings action.
    const multiBotHtml = renderBuiltSettingsPage(hostedMod.apply, [secondBot]);
    assert.match(multiBotHtml, /data-channel-tree-depth="2"/);
    assert.match(multiBotHtml, /data-host-nav-tree="true"/);
    assert.match(multiBotHtml, /data-host-nav-tree-group="conn-feishu-1"/);
    assert.match(multiBotHtml, /data-host-brand-icon="true"/);
    assert.match(multiBotHtml, /data-channel-bot-settings="conn-feishu-1"/);
    assert.match(multiBotHtml, /data-host-popover-anchor="true"[^>]*><button[^>]*data-bot-more="conn-feishu-1"/);

    globalThis.__cordisxSharedReactRuntime = createStubUiRuntime(false);
    const fallbackMod = await import(`${moduleUrl.href}?without-workspace-columns`);
    const fallbackHtml = renderBuiltSettingsPage(fallbackMod.apply);
    assert.doesNotMatch(fallbackHtml, /data-host-workspace-columns="true"/);
    assert.doesNotMatch(fallbackHtml, /data-host-nav-tree="true"/);
    assert.match(fallbackHtml, /class="cxc-workspace"/);
    assert.match(fallbackHtml, /class="cxc-sidebar-header"/);
    assert.match(fallbackHtml, /class="cxc-tree-fallback"/);
    assert.match(fallbackHtml, /data-icon="search"/);
    assert.match(fallbackHtml, /data-icon="host:sidebar-collapse"/);
  } finally {
    if (previousRuntime === undefined) delete globalThis.__cordisxSharedReactRuntime;
    else globalThis.__cordisxSharedReactRuntime = previousRuntime;
  }
});
