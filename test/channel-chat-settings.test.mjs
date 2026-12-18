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
      return { url: "channel-chat-settings-test:inline.css", shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "channel-chat-settings-test:inline.css") {
      return { format: "module", shortCircuit: true, source: `export default "";` };
    }
    if (url === publicReact) {
      return {
        format: "module",
        shortCircuit: true,
        source: `import * as RealReact from ${JSON.stringify(react)};
          export * from ${JSON.stringify(react)};
          export function useState(initial) {
            return globalThis.__chatSettingsRunner
              ? globalThis.__chatSettingsRunner.useState(initial)
              : RealReact.useState(initial);
          }
          export function useEffect(effect, deps) {
            return globalThis.__chatSettingsRunner
              ? globalThis.__chatSettingsRunner.useEffect(effect, deps)
              : RealReact.useEffect(effect, deps);
          }
          export function useLayoutEffect(effect, deps) {
            return globalThis.__chatSettingsRunner
              ? globalThis.__chatSettingsRunner.useEffect(effect, deps)
              : RealReact.useLayoutEffect(effect, deps);
          }
          export function useMemo(factory, deps) {
            return globalThis.__chatSettingsRunner
              ? globalThis.__chatSettingsRunner.useMemo(factory, deps)
              : RealReact.useMemo(factory, deps);
          }
          export function useCallback(fn, deps) {
            return globalThis.__chatSettingsRunner
              ? globalThis.__chatSettingsRunner.useCallback(fn, deps)
              : RealReact.useCallback(fn, deps);
          }
          export function useRef(initial) {
            return globalThis.__chatSettingsRunner
              ? globalThis.__chatSettingsRunner.useRef(initial)
              : RealReact.useRef(initial);
          }
          export function useId() {
            return globalThis.__chatSettingsRunner
              ? globalThis.__chatSettingsRunner.useId()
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
          export function IdentityVisual({ size }) {
            return createElement("span", { "data-identity-visual": "true", "data-size": size });
          }
          export function SchemaForm(props) {
            globalThis.__lastChatSettingsSchemaFormProps = props;
            const fields = Array.isArray(props.fields) ? props.fields : [];
            const groups = new Map();
            for (const field of fields) {
              const gid = field.group?.id ?? "default";
              if (!groups.has(gid)) groups.set(gid, { title: field.group?.title, fields: [] });
              groups.get(gid).fields.push(field);
            }
            return createElement(
              "div",
              {
                "data-schema-form": props.identity,
                "data-hide-footer": props.hideFooter ? "true" : "false",
                "data-has-on-submit": props.onSubmit ? "true" : "false",
                "data-testid": "chat-settings-schema-form",
              },
              [...groups.entries()].map(([gid, group]) =>
                createElement(
                  "section",
                  { key: gid, "data-schema-form-group": gid },
                  group.title ? createElement("h3", null, group.title) : null,
                  group.fields.map(field =>
                    createElement(
                      "div",
                      {
                        key: field.key,
                        "data-schema-field": field.key,
                        "data-schema-field-type": field.type,
                      },
                      createElement("label", null, field.label),
                      createElement("input", {
                        "data-schema-input": field.key,
                        value: props.value?.[field.key] ?? "",
                        disabled: props.disabled,
                        onChange: event => {
                          const nextVal = { ...(props.value ?? {}), [field.key]: event.target.value };
                          props.onChange?.({ value: nextVal, valid: true, issues: [] });
                        },
                      }),
                    )
                  ),
                )
              ),
            );
          }
          SchemaForm.supportsDeclarativeFields = true;`,
      };
    }
    return next(url, context);
  },
});

const settingsApi = await import("../dist/channel-chat-settings-api.js");
const {
  buildChatSettingsSchemaFields,
  ChannelChatSettingsPage,
  draftToSchemaFormValue,
  schemaFormValueToDraft,
} = await import("../dist/pages/channel-chat-settings-page.js");
const { ChannelChatPane } = await import("../dist/pages/channel-chat-pane.js");
const { ChannelConversationCatalog } = await import("../dist/conversation-catalog.js");
hooks.deregister();

const sampleRawSettings = {
  ok: true,
  nodeId: "node-gear",
  connectionToken: "chm_feishu_1",
  conversationId: "oc_group_1",
  binding: {
    bound: true,
    bindingId: "bind-1",
    sessionId: "sess-group-42",
    mode: "deliver",
    autoReply: true,
    replyMode: "reply",
    role: "direct",
  },
  task: {
    effective: { runtime: "codex", providerId: "openai", model: "gpt-5.4", effort: "high", fast: true },
    override: { runtime: "codex", model: "gpt-5.4", fast: true },
    defaults: { runtime: "codex", providerId: "openai", model: "gpt-5.3", effort: "medium", fast: false },
  },
  continuation: {
    effective: { enabled: true, thresholdRatio: 0.85, reserveTokens: 4096 },
    override: { enabled: true, thresholdRatio: 0.85, reserveTokens: 4096 },
    defaults: { enabled: true, thresholdRatio: 0.9 },
  },
  policy: {
    effective: { autoReply: true, replyMode: "reply", dispatchMode: "direct", wakePrefixes: ["/ask", "!ai"] },
    override: { autoReply: true, replyMode: "reply", wakePrefixes: ["/ask", "!ai"] },
  },
  catalog: {
    runtimes: [
      { id: "codex", label: "Codex", available: true },
      { id: "claude-code", label: "Claude Code", available: true },
    ],
    providers: [
      { providerId: "openai", displayName: "OpenAI", runtimeId: "codex" },
      { providerId: "anthropic", displayName: "Anthropic", runtimeId: "claude-code" },
    ],
    models: [
      {
        id: "gpt-5.4",
        providerId: "openai",
        displayName: "GPT-5.4",
        runtimeId: "codex",
        effortLevels: ["low", "medium", "high"],
        supportsFast: true,
      },
      {
        id: "claude-sonnet-4",
        providerId: "anthropic",
        displayName: "Claude Sonnet 4",
        runtimeId: "claude-code",
        effortLevels: ["medium", "high"],
      },
    ],
  },
};

const conversation = {
  conversationId: "oc_group_1",
  externalConversationId: "oc_group_1",
  kind: "group",
  title: "架构讨论群",
  bindingCount: 1,
  receivedCount: 4,
  sentCount: 2,
};

const node = {
  nodeId: "node-gear",
  displayName: "gear-dev",
  isSelf: false,
  online: true,
  revision: 5,
  availableOperations: [],
  accounts: [],
};

const account = {
  connectionToken: "chm_feishu_1",
  meshConnectionToken: "chm_feishu_1",
  adapterKind: "feishu",
  displayName: "研发助手",
  connectionState: "ready",
  configurationState: "ready",
  implementationStatus: "implemented",
  generation: 1,
  lastGoodRevision: 1,
  inbound: { pending: 0, retrying: 0, deadLetter: 0 },
  outbound: { pending: 0, retrying: 0, deadLetter: 0 },
  availableOperations: [],
};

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
      if (!(index in state.slots)) state.slots[index] = `:cs-${++idSeq}:`;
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
  }

  function materialize(element, path, parent) {
    if (element === null || element === undefined || typeof element === "boolean") return [];
    if (typeof element === "string" || typeof element === "number") return [];
    if (Array.isArray(element)) return element.flatMap((child, i) => materialize(child, `${path}[${i}]`, parent));
    if (element.type === Fragment) return materialize(element.props?.children, `${path}.F`, parent);
    if (typeof element.type === "function") {
      const compName = element.type.name || "Anon";
      const key = `${path}/${compName}${element.key !== null && element.key !== undefined ? `:${element.key}` : ""}`;
      if (!componentState.has(key)) componentState.set(key, { slots: [], effects: [] });
      const prevKey = activeKey;
      const prevIndex = hookIndex;
      activeKey = key;
      hookIndex = 0;
      const rendered = element.type(element.props);
      activeKey = prevKey;
      hookIndex = prevIndex;
      return materialize(rendered, key, parent);
    }
    const nodeObj = new FakeNode(element.type, element.props ?? {}, parent);
    nodeObj.children = materialize(element.props?.children, `${path}/${String(element.type)}`, nodeObj);
    return [nodeObj];
  }

  function render() {
    pendingEffects.length = 0;
    globalThis.__chatSettingsRunner = runner;
    try {
      latestTree = materialize(renderRoot(), "root", null)[0] ?? null;
    } finally {
      delete globalThis.__chatSettingsRunner;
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

test("settings PATCH builder emits minimal diffs and explicit null clears, and validates threshold (10-95) & reserveTokens (>= 0)", () => {
  const settings = settingsApi.normalizeConversationSettings(sampleRawSettings);
  assert.ok(settings);
  const initialDraft = settingsApi.settingsToDraft(settings);
  assert.equal(settingsApi.buildConversationSettingsPatch(settings, initialDraft, "group"), undefined);

  const clearedPatch = settingsApi.buildConversationSettingsPatch(
    settings,
    {
      ...initialDraft,
      model: "",
      fast: "inherit",
      thresholdPercent: "",
      reserveTokens: "",
      replyMode: "",
      wakePrefixesText: "",
      dispatchMode: "coordinator",
    },
    "group",
  );
  assert.deepEqual(clearedPatch, {
    kind: "group",
    task: { model: null, fast: null },
    continuation: { thresholdRatio: null, reserveTokens: null },
    policy: { replyMode: null, dispatchMode: "coordinator", wakePrefixes: null },
  });

  assert.equal(settingsApi.validateConversationSettingsDraft(initialDraft).valid, true);
  assert.equal(
    settingsApi.validateConversationSettingsDraft({ ...initialDraft, thresholdPercent: "5" }).thresholdError,
    true,
  );
  assert.equal(
    settingsApi.validateConversationSettingsDraft({ ...initialDraft, thresholdPercent: "98" }).thresholdError,
    true,
  );
  assert.equal(
    settingsApi.validateConversationSettingsDraft({ ...initialDraft, reserveTokens: "-1" }).reserveTokensError,
    true,
  );
  assert.equal(
    settingsApi.validateConversationSettingsDraft({ ...initialDraft, reserveTokens: "12.5" }).reserveTokensError,
    true,
  );
});

test("buildChatSettingsSchemaFields builds 3 declarative SchemaForm groups with catalog-aware model field & round-trip draft conversion", () => {
  const settings = settingsApi.normalizeConversationSettings(sampleRawSettings);
  assert.ok(settings);
  const draft = settingsApi.settingsToDraft(settings);
  const fields = buildChatSettingsSchemaFields(settings, draft, "zh-CN");
  assert.equal(fields.length, 12);
  assert.deepEqual(
    fields.map(f => [f.key, f.type, f.group?.id]),
    [
      ["runtime", "select", "runtime"],
      ["providerId", "select", "runtime"],
      ["model", "select", "runtime"],
      ["effort", "select", "runtime"],
      ["fast", "radio", "runtime"],
      ["continuationEnabled", "radio", "continuation"],
      ["thresholdPercent", "integer", "continuation"],
      ["reserveTokens", "integer", "continuation"],
      ["autoReply", "radio", "policy"],
      ["replyMode", "select", "policy"],
      ["dispatchMode", "select", "policy"],
      ["wakePrefixes", "string", "policy"],
    ],
  );
  const thresholdField = fields.find(f => f.key === "thresholdPercent");
  assert.equal(thresholdField?.min, 10);
  assert.equal(thresholdField?.max, 95);
  assert.match(thresholdField?.description ?? "", /90%/);

  // Round-trip conversion between draft and SchemaForm value preserves numbers & clears.
  const formValue = draftToSchemaFormValue(draft);
  assert.equal(formValue.thresholdPercent, 85);
  assert.equal(formValue.reserveTokens, 4096);
  const back = schemaFormValueToDraft({ ...formValue, thresholdPercent: 75, wakePrefixes: "" }, draft);
  assert.equal(back.thresholdPercent, "75");
  assert.equal(back.wakePrefixesText, "");

  // When catalog has no models, model field degrades cleanly to type: "string".
  const noCatalog = { ...settings, catalog: { runtimes: [], providers: [], models: [] } };
  const fallbackFields = buildChatSettingsSchemaFields(noCatalog, draft, "zh-CN");
  assert.equal(fallbackFields.find(f => f.key === "model")?.type, "string");
  assert.equal(fallbackFields.find(f => f.key === "providerId")?.type, "string");
});

test("fetchChannelConversationSettings and patchChannelConversationSettings call exact Mesh endpoints and handle 404 unsupported", async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({
      url: String(url),
      method: init?.method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return { ok: true, status: 200, json: async () => sampleRawSettings };
  };

  const getRes = await settingsApi.fetchChannelConversationSettings(
    "node-gear",
    "chm_feishu_1",
    "oc_group_1",
    { kind: "group" },
    fakeFetch,
  );
  assert.equal(getRes.ok, true);
  assert.equal(getRes.settings?.binding.sessionId, "sess-group-42");

  const patchRes = await settingsApi.patchChannelConversationSettings(
    "node-gear",
    "chm_feishu_1",
    "oc_group_1",
    { kind: "group", task: { model: null }, continuation: { thresholdRatio: 0.75 } },
    undefined,
    fakeFetch,
  );
  assert.equal(patchRes.ok, true);
  assert.deepEqual(calls, [
    {
      url: "/api/mesh/nodes/node-gear/channels/connections/chm_feishu_1/conversations/oc_group_1/settings?kind=group",
      method: "GET",
      body: undefined,
    },
    {
      url: "/api/mesh/nodes/node-gear/channels/connections/chm_feishu_1/conversations/oc_group_1/settings",
      method: "PATCH",
      body: { kind: "group", task: { model: null }, continuation: { thresholdRatio: 0.75 } },
    },
  ]);

  const unsupportedRes = await settingsApi.fetchChannelConversationSettings(
    "node-old",
    "chm_1",
    "oc_1",
    { kind: "group" },
    async () => ({ ok: false, status: 404, json: async () => ({ ok: false, code: "NOT_FOUND" }) }),
  );
  assert.equal(unsupportedRes.ok, false);
  assert.equal(unsupportedRes.unsupported, true);
});

test("ChannelChatSettingsPage renders full-width Level-2 secondary page with breadcrumb header, SchemaForm (hideFooter), and binding status card", () => {
  const settings = settingsApi.normalizeConversationSettings(sampleRawSettings);
  const html = renderToStaticMarkup(
    createElement(ChannelChatSettingsPage, {
      locale: "zh-CN",
      node,
      selfNodeId: "node-mac",
      connectionToken: "chm_feishu_1",
      conversation,
      canQueryHttp: true,
      onBack() {},
      onOpenBotSettings() {},
      onOpenSession() {},
      initialSettings: settings,
    }),
  );

  assert.match(html, /data-channel-chat-settings-page="true"/);
  assert.match(html, /data-chat-settings-action="back"/);
  assert.match(html, /data-channel-chat-settings-breadcrumb="true"/);
  assert.match(html, /架构讨论群/);
  assert.match(html, /群聊设置/);
  assert.match(html, /data-chat-settings-action="reset"/);
  assert.match(html, /data-chat-settings-action="save"/);

  // Genuinely rendered via SchemaForm with hideFooter=true and zero duplicate bottom submit.
  assert.match(html, /data-testid="chat-settings-schema-form"/);
  assert.match(html, /data-hide-footer="true"/);
  assert.match(html, /data-has-on-submit="false"/);
  assert.match(html, /data-schema-form-group="runtime"/);
  assert.match(html, /data-schema-form-group="continuation"/);
  assert.match(html, /data-schema-form-group="policy"/);
  assert.match(html, /Runtime 与模型/);
  assert.match(html, /上下文压缩与自动重开/);
  assert.match(html, /回复与调度策略/);
  assert.match(html, /绑定状态/);
  assert.match(html, /sess-group-42/);
  assert.match(html, /编辑机器人连接配置/);

  const unsupportedHtml = renderToStaticMarkup(
    createElement(ChannelChatSettingsPage, {
      locale: "zh-CN",
      node,
      selfNodeId: "node-mac",
      connectionToken: "chm_feishu_1",
      conversation,
      canQueryHttp: true,
      onBack() {},
      onOpenBotSettings() {},
      onOpenSession() {},
      initialUnsupported: true,
    }),
  );
  assert.match(unsupportedHtml, /data-chat-settings-unsupported="true"/);
  assert.match(unsupportedHtml, /该远端节点版本暂不支持群聊级设置/);
});

test("clicking Chat Header [⚙️] opens full-width Level-2 SchemaForm settings page, [↩] resets, [💾 保存] patches, and [←] returns to chat", async () => {
  const patchPayloads = [];
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const method = init?.method ?? "GET";
    if (String(url).includes("/settings")) {
      if (method === "PATCH") {
        patchPayloads.push(JSON.parse(String(init.body)));
      }
      return { ok: true, status: 200, json: async () => sampleRawSettings };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, items: [] }) };
  };

  let botDetailOpened = 0;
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
      onOpenSettings: () => {
        botDetailOpened += 1;
      },
      initialMessages: [],
      initialBindings: [],
    })
  );

  try {
    harness.render();
    assert.equal(harness.findOne(n => n.props["data-channel-chat-settings-page"] === "true"), undefined);
    assert.ok(harness.findOne(n => n.props["data-channel-chat-stage"] === "true"));

    // 1. Click Chat Header [⚙️] -> replaces chat stage with full-width Level-2 settings page.
    const gearBtn = harness.findOne(n => n.props["data-channel-open-chat-settings"] === "true");
    assert.ok(gearBtn);
    gearBtn.props.onClick();
    harness.render();
    await new Promise(resolve => setImmediate(resolve));
    harness.render();

    assert.equal(botDetailOpened, 0);
    assert.ok(harness.findOne(n => n.props["data-channel-chat-settings-page"] === "true"));
    assert.equal(harness.findOne(n => n.props["data-channel-chat-stage"] === "true"), undefined);
    assert.ok(harness.findOne(n => n.props["data-testid"] === "chat-settings-schema-form"));

    // 2. Edit via SchemaForm, then click [↩] Reset -> disables Save again.
    const thresholdInput = harness.findOne(n => n.props["data-schema-input"] === "thresholdPercent");
    assert.ok(thresholdInput);
    thresholdInput.props.onChange({ target: { value: 78 } });
    harness.render();
    assert.equal(harness.findOne(n => n.props["data-chat-settings-action"] === "save")?.props.disabled, false);

    const resetBtn = harness.findOne(n => n.props["data-chat-settings-action"] === "reset");
    assert.ok(resetBtn);
    assert.equal(resetBtn.props.disabled, false);
    resetBtn.props.onClick();
    harness.render();
    assert.equal(harness.findOne(n => n.props["data-chat-settings-action"] === "save")?.props.disabled, true);

    // 3. Edit thresholdPercent=80 and clear wakePrefixes via SchemaForm, then click [💾 保存].
    harness.findOne(n => n.props["data-schema-input"] === "thresholdPercent").props.onChange({ target: { value: 80 } });
    harness.render();
    harness.findOne(n => n.props["data-schema-input"] === "wakePrefixes").props.onChange({ target: { value: "" } });
    harness.render();

    const saveBtn = harness.findOne(n => n.props["data-chat-settings-action"] === "save");
    assert.equal(saveBtn.props.disabled, false);
    await saveBtn.props.onClick();
    harness.render();

    assert.deepEqual(patchPayloads, [{
      kind: "group",
      continuation: { thresholdRatio: 0.8 },
      policy: { wakePrefixes: null },
    }]);

    // 4. Click [←] Back -> returns cleanly to the chat stage!
    const backBtn = harness.findOne(n => n.props["data-chat-settings-action"] === "back");
    assert.ok(backBtn);
    backBtn.props.onClick();
    harness.render();
    assert.equal(harness.findOne(n => n.props["data-channel-chat-settings-page"] === "true"), undefined);
    assert.ok(harness.findOne(n => n.props["data-channel-chat-stage"] === "true"));

    // 5. Re-open and click "编辑机器人连接配置" -> delegates to Bot Connection Detail.
    harness.findOne(n => n.props["data-channel-open-chat-settings"] === "true").props.onClick();
    harness.render();
    await new Promise(resolve => setImmediate(resolve));
    harness.render();
    const botDetailLink = harness.findOne(n => n.props["data-chat-settings-open-bot"] === "true");
    assert.ok(botDetailLink);
    botDetailLink.props.onClick();
    harness.render();
    assert.equal(botDetailOpened, 1);
    assert.equal(harness.findOne(n => n.props["data-channel-chat-settings-page"] === "true"), undefined);
  } finally {
    harness.unmount();
    globalThis.fetch = prevFetch;
  }
});
