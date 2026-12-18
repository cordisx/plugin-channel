import { useCallback, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Button, EmptyState, Icon } from "cordisx/ui";
import { buildConversationDeepLink, formatCopy, type MeshChannelConversationItem } from "../channel-chat-api.js";
import {
  buildConversationSettingsPatch,
  type ChannelConversationSettings,
  type ConversationSettingsDraft,
  fetchChannelConversationSettings,
  patchChannelConversationSettings,
  settingsToDraft,
  type TriStateBool,
  validateConversationSettingsDraft,
} from "../channel-chat-settings-api.js";
import {
  type HostDeclarativeSchemaFormSnapshot,
  type HostSchemaFormField,
  type HostSchemaFormFieldOption,
  resolveDeclarativeSchemaForm,
} from "../host-workspace.js";
import { copy } from "../locales.js";
import type { MeshChannelNode } from "../mesh-channels.js";
import { DetailHeaderIconAction, DetailLeadingNavButton } from "./detail-header.js";

export interface ChannelChatSettingsPageProps {
  readonly locale: string;
  readonly node: Pick<MeshChannelNode, "nodeId" | "isSelf" | "displayName" | "online">;
  readonly selfNodeId?: string | undefined;
  readonly connectionToken: string;
  readonly conversation: MeshChannelConversationItem;
  readonly canQueryHttp: boolean;
  readonly narrow?: boolean;
  readonly listCollapsed?: boolean;
  readonly onReturnToList?: (() => void) | undefined;
  readonly onExpandList?: (() => void) | undefined;
  readonly onBack: () => void;
  readonly onOpenBotSettings: () => void;
  readonly onOpenSession: (deepLinkUrl: string | undefined, bindingToken: string | undefined) => void;
  readonly onSaved?: ((settings: ChannelConversationSettings) => void) | undefined;
  readonly onNotify?: ((type: "success" | "error", message: string) => void) | undefined;
  /** Optional pre-populated settings for deterministic SSR / unit tests. */
  readonly initialSettings?: ChannelConversationSettings | undefined;
  readonly initialUnsupported?: boolean | undefined;
}

function asTriState(value: unknown, fallback: TriStateBool): TriStateBool {
  return value === "inherit" || value === "true" || value === "false" ? value : fallback;
}

function asNumericDraftString(value: unknown): string {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  return typeof value === "string" ? value : String(value);
}

export function draftToSchemaFormValue(draft: ConversationSettingsDraft): Record<string, unknown> {
  const thresholdTrimmed = draft.thresholdPercent.trim();
  const thresholdNum = thresholdTrimmed === "" ? undefined : Number(thresholdTrimmed);
  const reserveTrimmed = draft.reserveTokens.trim();
  const reserveNum = reserveTrimmed === "" ? undefined : Number(reserveTrimmed);
  return {
    runtime: draft.runtime,
    providerId: draft.providerId,
    model: draft.model,
    effort: draft.effort,
    fast: draft.fast,
    continuationEnabled: draft.continuationEnabled,
    thresholdPercent: thresholdTrimmed === ""
      ? undefined
      : (Number.isFinite(thresholdNum) ? thresholdNum : draft.thresholdPercent),
    reserveTokens: reserveTrimmed === ""
      ? undefined
      : (Number.isFinite(reserveNum) ? reserveNum : draft.reserveTokens),
    autoReply: draft.autoReply,
    replyMode: draft.replyMode,
    dispatchMode: draft.dispatchMode,
    wakePrefixes: draft.wakePrefixesText,
  };
}

export function schemaFormValueToDraft(
  value: Readonly<Record<string, unknown>>,
  previous: ConversationSettingsDraft,
): ConversationSettingsDraft {
  return {
    runtime: typeof value.runtime === "string" ? value.runtime : previous.runtime,
    providerId: typeof value.providerId === "string" ? value.providerId : previous.providerId,
    model: typeof value.model === "string" ? value.model : previous.model,
    effort: typeof value.effort === "string" ? value.effort : previous.effort,
    fast: asTriState(value.fast, previous.fast),
    continuationEnabled: asTriState(value.continuationEnabled, previous.continuationEnabled),
    thresholdPercent: "thresholdPercent" in value
      ? asNumericDraftString(value.thresholdPercent)
      : previous.thresholdPercent,
    reserveTokens: "reserveTokens" in value
      ? asNumericDraftString(value.reserveTokens)
      : previous.reserveTokens,
    autoReply: asTriState(value.autoReply, previous.autoReply),
    replyMode: typeof value.replyMode === "string" ? value.replyMode : previous.replyMode,
    dispatchMode: typeof value.dispatchMode === "string" ? value.dispatchMode : previous.dispatchMode,
    wakePrefixesText: typeof value.wakePrefixes === "string" ? value.wakePrefixes : previous.wakePrefixesText,
  };
}

function triStateOptions(locale: string, defaultBool?: boolean): readonly HostSchemaFormFieldOption[] {
  const inheritLabel = defaultBool === undefined
    ? copy(locale, "chat.settings.inherit")
    : formatCopy(locale, "chat.settings.inherit-with-value", {
      value: copy(locale, defaultBool ? "chat.settings.on" : "chat.settings.off"),
    });
  return [
    { value: "inherit", label: inheritLabel },
    { value: "true", label: copy(locale, "chat.settings.on") },
    { value: "false", label: copy(locale, "chat.settings.off") },
  ];
}

/** Build declarative `SchemaForm` fields with grouped cards for per-conversation settings. */
export function buildChatSettingsSchemaFields(
  settings: ChannelConversationSettings,
  draft: ConversationSettingsDraft,
  locale: string,
): readonly HostSchemaFormField[] {
  const effectiveRuntime = draft.runtime || settings.task.defaults.runtime || "";

  const filteredProviders = (() => {
    const all = settings.catalog.providers;
    if (!effectiveRuntime) return all;
    const matched = all.filter(provider => !provider.runtimeId || provider.runtimeId === effectiveRuntime);
    return matched.length > 0 ? matched : all;
  })();

  const filteredModels = (() => {
    const all = settings.catalog.models;
    const byRuntime = effectiveRuntime
      ? all.filter(model => !model.runtimeId || model.runtimeId === effectiveRuntime)
      : all;
    const targetProvider = draft.providerId || settings.task.defaults.providerId || "";
    const byProvider = targetProvider
      ? byRuntime.filter(model => model.providerId === targetProvider)
      : byRuntime;
    return byProvider.length > 0 ? byProvider : byRuntime;
  })();

  const selectedModelMeta = (() => {
    const targetModel = draft.model || settings.task.defaults.model;
    if (!targetModel) return undefined;
    return filteredModels.find(model => model.id === targetModel)
      ?? settings.catalog.models.find(model => model.id === targetModel);
  })();

  const effortLevels = selectedModelMeta?.effortLevels && selectedModelMeta.effortLevels.length > 0
    ? selectedModelMeta.effortLevels
    : (["low", "medium", "high"] as const);

  const effortLabel = (level: string): string => {
    if (level === "low") return copy(locale, "chat.settings.effort.low");
    if (level === "medium") return copy(locale, "chat.settings.effort.medium");
    if (level === "high") return copy(locale, "chat.settings.effort.high");
    return level;
  };

  const runtimeOptions: HostSchemaFormFieldOption[] = [
    {
      value: "",
      label: settings.task.defaults.runtime
        ? formatCopy(locale, "chat.settings.inherit-with-value", { value: settings.task.defaults.runtime })
        : copy(locale, "chat.settings.inherit"),
    },
    ...settings.catalog.runtimes.map(item => ({ value: item.id, label: item.label })),
  ];
  if (draft.runtime && !runtimeOptions.some(opt => opt.value === draft.runtime)) {
    runtimeOptions.push({ value: draft.runtime, label: draft.runtime });
  }

  const providerOptions: HostSchemaFormFieldOption[] = [
    {
      value: "",
      label: settings.task.defaults.providerId
        ? formatCopy(locale, "chat.settings.inherit-with-value", { value: settings.task.defaults.providerId })
        : copy(locale, "chat.settings.inherit"),
    },
    ...filteredProviders.map(item => ({
      value: item.providerId,
      label: item.serviceLabel ? `${item.displayName} (${item.serviceLabel})` : item.displayName,
    })),
  ];
  if (draft.providerId && !providerOptions.some(opt => opt.value === draft.providerId)) {
    providerOptions.push({ value: draft.providerId, label: draft.providerId });
  }

  const modelOptions: HostSchemaFormFieldOption[] = [
    {
      value: "",
      label: settings.task.defaults.model
        ? formatCopy(locale, "chat.settings.inherit-with-value", { value: settings.task.defaults.model })
        : copy(locale, "chat.settings.inherit"),
    },
    ...filteredModels.map(item => ({
      value: item.id,
      label: item.displayName ? `${item.displayName} (${item.id})` : item.id,
    })),
  ];
  if (draft.model && !modelOptions.some(opt => opt.value === draft.model)) {
    modelOptions.push({ value: draft.model, label: draft.model });
  }

  const effortOptions: HostSchemaFormFieldOption[] = [
    {
      value: "",
      label: settings.task.defaults.effort
        ? formatCopy(locale, "chat.settings.inherit-with-value", {
          value: effortLabel(settings.task.defaults.effort),
        })
        : copy(locale, "chat.settings.inherit"),
    },
    ...effortLevels.map(level => ({ value: level, label: effortLabel(level) })),
  ];
  if (draft.effort && !effortOptions.some(opt => opt.value === draft.effort)) {
    effortOptions.push({ value: draft.effort, label: effortLabel(draft.effort) });
  }

  const replyModeOptions: HostSchemaFormFieldOption[] = [
    { value: "", label: copy(locale, "chat.settings.inherit") },
    { value: "agent", label: copy(locale, "chat.settings.reply-mode.agent") },
    { value: "conversation", label: copy(locale, "chat.settings.reply-mode.conversation") },
    { value: "reply", label: copy(locale, "chat.settings.reply-mode.reply") },
    { value: "thread", label: copy(locale, "chat.settings.reply-mode.thread") },
    { value: "none", label: copy(locale, "chat.settings.reply-mode.none") },
  ];

  const dispatchModeOptions: HostSchemaFormFieldOption[] = [
    { value: "", label: copy(locale, "chat.settings.inherit") },
    { value: "direct", label: copy(locale, "chat.settings.dispatch-mode.direct") },
    { value: "coordinator", label: copy(locale, "chat.settings.dispatch-mode.coordinator") },
  ];

  const defaultThresholdPercent = Math.round((settings.continuation.defaults.thresholdRatio ?? 0.9) * 100);
  const runtimeGroup = { id: "runtime", title: copy(locale, "chat.settings.section.runtime") };
  const continuationGroup = { id: "continuation", title: copy(locale, "chat.settings.section.continuation") };
  const policyGroup = { id: "policy", title: copy(locale, "chat.settings.section.policy") };

  return [
    {
      key: "runtime",
      type: "select",
      label: copy(locale, "chat.settings.field.runtime"),
      options: runtimeOptions,
      group: runtimeGroup,
    },
    filteredProviders.length > 0
      ? {
        key: "providerId",
        type: "select",
        label: copy(locale, "chat.settings.field.provider"),
        options: providerOptions,
        group: runtimeGroup,
      }
      : {
        key: "providerId",
        type: "string",
        label: copy(locale, "chat.settings.field.provider"),
        placeholder: settings.task.defaults.providerId
          ? formatCopy(locale, "chat.settings.inherit-with-value", { value: settings.task.defaults.providerId })
          : copy(locale, "chat.settings.inherit"),
        group: runtimeGroup,
      },
    filteredModels.length > 0
      ? {
        key: "model",
        type: "select",
        label: copy(locale, "chat.settings.field.model"),
        options: modelOptions,
        group: runtimeGroup,
      }
      : {
        key: "model",
        type: "string",
        label: copy(locale, "chat.settings.field.model"),
        placeholder: settings.task.defaults.model
          ? formatCopy(locale, "chat.settings.inherit-with-value", { value: settings.task.defaults.model })
          : copy(locale, "chat.settings.inherit"),
        group: runtimeGroup,
      },
    {
      key: "effort",
      type: "select",
      label: copy(locale, "chat.settings.field.effort"),
      options: effortOptions,
      group: runtimeGroup,
    },
    {
      key: "fast",
      type: "radio",
      label: copy(locale, "chat.settings.field.fast"),
      options: triStateOptions(locale, settings.task.defaults.fast),
      group: runtimeGroup,
    },
    {
      key: "continuationEnabled",
      type: "radio",
      label: copy(locale, "chat.settings.field.continuation-enabled"),
      options: triStateOptions(locale, settings.continuation.defaults.enabled),
      group: continuationGroup,
    },
    {
      key: "thresholdPercent",
      type: "integer",
      label: copy(locale, "chat.settings.field.threshold"),
      description: formatCopy(locale, "chat.settings.field.threshold-hint", {
        defaultPercent: defaultThresholdPercent,
      }),
      placeholder: String(defaultThresholdPercent),
      min: 10,
      max: 95,
      step: 1,
      group: continuationGroup,
    },
    {
      key: "reserveTokens",
      type: "integer",
      label: copy(locale, "chat.settings.field.reserve-tokens"),
      placeholder: copy(locale, "chat.settings.field.reserve-tokens-placeholder"),
      min: 0,
      step: 1,
      group: continuationGroup,
    },
    {
      key: "autoReply",
      type: "radio",
      label: copy(locale, "chat.settings.field.auto-reply"),
      options: triStateOptions(locale, settings.policy.effective.autoReply),
      group: policyGroup,
    },
    {
      key: "replyMode",
      type: "select",
      label: copy(locale, "chat.settings.field.reply-mode"),
      options: replyModeOptions,
      group: policyGroup,
    },
    {
      key: "dispatchMode",
      type: "select",
      label: copy(locale, "chat.settings.field.dispatch-mode"),
      options: dispatchModeOptions,
      group: policyGroup,
    },
    {
      key: "wakePrefixes",
      type: "string",
      label: copy(locale, "chat.settings.field.wake-prefixes"),
      placeholder: copy(locale, "chat.settings.field.wake-prefixes-placeholder"),
      group: policyGroup,
    },
  ];
}

export function ChannelChatSettingsPage({
  locale,
  node,
  selfNodeId,
  connectionToken,
  conversation,
  canQueryHttp,
  narrow = false,
  listCollapsed = false,
  onReturnToList,
  onExpandList,
  onBack,
  onOpenBotSettings,
  onOpenSession,
  onSaved,
  onNotify,
  initialSettings,
  initialUnsupported = false,
}: ChannelChatSettingsPageProps) {
  const DeclarativeSchemaForm = useMemo(() => resolveDeclarativeSchemaForm(), []);
  const [settings, setSettings] = useState<ChannelConversationSettings | undefined>(initialSettings);
  const [draft, setDraft] = useState<ConversationSettingsDraft | undefined>(() =>
    initialSettings ? settingsToDraft(initialSettings) : undefined
  );
  const [formValid, setFormValid] = useState(true);
  const [resetVersion, setResetVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [unsupported, setUnsupported] = useState(initialUnsupported);
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | undefined>(undefined);

  const reqRef = useRef<AbortController | undefined>(undefined);
  const initialConversationRef = useRef(conversation.conversationId);

  const loadSettings = useCallback(async () => {
    if (!canQueryHttp) {
      setUnsupported(true);
      setLoading(false);
      return;
    }
    reqRef.current?.abort();
    const controller = new AbortController();
    reqRef.current = controller;
    setLoading(true);
    setLoadError(undefined);
    setSaveError(undefined);
    setUnsupported(false);

    const result = await fetchChannelConversationSettings(
      node.nodeId,
      connectionToken,
      conversation.conversationId,
      { kind: conversation.kind, signal: controller.signal },
    );
    if (controller.signal.aborted) return;
    setLoading(false);
    if (result.ok && result.settings) {
      setSettings(result.settings);
      setDraft(settingsToDraft(result.settings));
      setFormValid(true);
      return;
    }
    if (result.unsupported) {
      setUnsupported(true);
      return;
    }
    setLoadError(result.error || copy(locale, "chat.settings.load-failed"));
  }, [canQueryHttp, node.nodeId, connectionToken, conversation.conversationId, conversation.kind, locale]);

  useEffect(() => {
    if (
      (initialSettings !== undefined || initialUnsupported)
      && conversation.conversationId === initialConversationRef.current
    ) {
      return;
    }
    void loadSettings();
    return () => {
      reqRef.current?.abort();
    };
  }, [
    conversation.conversationId,
    connectionToken,
    node.nodeId,
    loadSettings,
    initialSettings,
    initialUnsupported,
  ]);

  const fields = useMemo(
    () => (settings && draft ? buildChatSettingsSchemaFields(settings, draft, locale) : []),
    [settings, draft, locale],
  );

  const formValue = useMemo(
    () => (draft ? draftToSchemaFormValue(draft) : {}),
    [draft],
  );

  const draftValidation = useMemo(
    () => (draft ? validateConversationSettingsDraft(draft) : { valid: true }),
    [draft],
  );

  const pendingPatch = useMemo(
    () => (settings && draft ? buildConversationSettingsPatch(settings, draft, conversation.kind) : undefined),
    [settings, draft, conversation.kind],
  );

  const dirty = pendingPatch !== undefined;
  const isValid = formValid && draftValidation.valid;
  const canSave = Boolean(settings && draft && dirty && isValid && !saving && !loading);

  const handleFormChange = (snapshot: HostDeclarativeSchemaFormSnapshot) => {
    setSaveError(undefined);
    setFormValid(snapshot.valid);
    setDraft(current => (current ? schemaFormValueToDraft(snapshot.value, current) : current));
  };

  const handleReset = () => {
    if (!settings) return;
    setSaveError(undefined);
    setDraft(settingsToDraft(settings));
    setFormValid(true);
    setResetVersion(version => version + 1);
  };

  const handleSave = async () => {
    if (!settings || !draft || !pendingPatch || !isValid || saving) return;
    setSaving(true);
    setSaveError(undefined);
    const result = await patchChannelConversationSettings(
      node.nodeId,
      connectionToken,
      conversation.conversationId,
      pendingPatch,
    );
    setSaving(false);
    if (result.ok && result.settings) {
      setSettings(result.settings);
      setDraft(settingsToDraft(result.settings));
      setFormValid(true);
      setResetVersion(version => version + 1);
      onSaved?.(result.settings);
      onNotify?.("success", copy(locale, "chat.settings.saved"));
      return;
    }
    if (result.unsupported) {
      setUnsupported(true);
      return;
    }
    const message = result.error || copy(locale, "chat.settings.failed");
    setSaveError(message);
    onNotify?.("error", message);
  };

  const boundDeepLink = settings?.binding.bound && settings.binding.sessionId
    ? buildConversationDeepLink({
      sessionId: settings.binding.sessionId,
      providerId: settings.task.effective.providerId ?? settings.task.effective.runtime,
      nodeId: node.nodeId,
      selfNodeId,
      isRemoteNode: !node.isSelf,
    })
    : undefined;

  const leadingNav = !narrow && listCollapsed && onReturnToList && onExpandList
    ? (
      <DetailLeadingNavButton
        locale={locale}
        narrow={false}
        listCollapsed
        onReturnToList={onReturnToList}
        onExpandList={onExpandList}
      />
    )
    : null;

  const formIdentity = `chat-settings:${node.nodeId}:${connectionToken}:${conversation.conversationId}:${resetVersion}`;
  const RenderedSchemaForm = DeclarativeSchemaForm;

  return (
    <section
      className="cxc-chat-settings-page"
      aria-label={`${conversation.title} / ${copy(locale, "chat.settings.title")}`}
      data-channel-chat-settings-page="true"
      data-conversation-id={conversation.conversationId}
    >
      <header className="cxc-detail-header cxc-chat-settings-header" data-channel-chat-settings-header="true">
        <div className="cxc-detail-header-leading cxc-chat-settings-header-leading">
          {leadingNav}
          <DetailHeaderIconAction
            icon={<Icon name="host:back" className="cxc-toolbar-icon" />}
            label={copy(locale, "chat.settings.back")}
            dataAttributes={{ "data-chat-settings-action": "back" }}
            onClick={onBack}
          />
          <nav
            className="cxc-chat-settings-breadcrumb"
            aria-label={copy(locale, "chat.settings.title")}
            data-channel-chat-settings-breadcrumb="true"
          >
            <button
              type="button"
              className="cxc-chat-settings-crumb-parent"
              onClick={onBack}
            >
              {conversation.title}
            </button>
            <span className="cxc-chat-settings-crumb-sep" aria-hidden="true">/</span>
            <h2 className="cxc-detail-title cxc-chat-settings-crumb-current">
              {copy(locale, "chat.settings.title")}
            </h2>
          </nav>
        </div>

        <div className="cxc-detail-header-actions cxc-chat-settings-header-actions">
          <DetailHeaderIconAction
            icon={<Icon name="reset" className="cxc-toolbar-icon" />}
            label={copy(locale, "chat.settings.reset")}
            disabled={!dirty || saving}
            dataAttributes={{ "data-chat-settings-action": "reset" }}
            onClick={handleReset}
          />
          <Button
            variant="primary"
            className="cxc-detail-header-btn"
            disabled={!canSave}
            data-chat-settings-action="save"
            onClick={() => void handleSave()}
          >
            <Icon name="host:save" className="cxc-detail-header-btn-icon" />
            <span>{copy(locale, saving ? "chat.settings.saving" : "chat.settings.save")}</span>
          </Button>
        </div>
      </header>

      <div className="cxc-detail-body cxc-chat-settings-body">
        <div className="cxc-detail-body-inner cxc-chat-settings-body-inner">
          {loading
            ? (
              <div className="cxc-chat-settings-state" aria-busy="true">
                <EmptyState title={copy(locale, "conversation.loading")} />
              </div>
            )
            : unsupported
            ? (
              <div className="cxc-chat-settings-state" data-chat-settings-unsupported="true">
                <EmptyState
                  title={copy(locale, "chat.settings.unsupported")}
                  action={
                    <Button variant="secondary" onClick={onOpenBotSettings}>
                      {copy(locale, "chat.settings.binding.open-bot-detail")}
                    </Button>
                  }
                />
              </div>
            )
            : loadError
            ? (
              <div className="cxc-chat-settings-state" data-chat-settings-error="true">
                <EmptyState
                  title={loadError}
                  action={
                    <Button variant="secondary" onClick={() => void loadSettings()}>
                      {copy(locale, "configuration.retry")}
                    </Button>
                  }
                />
              </div>
            )
            : settings && draft
            ? (
              <div className="cxc-chat-settings-sections">
                {saveError
                  ? (
                    <p className="cxc-chat-settings-inline-error" role="alert">
                      {saveError}
                    </p>
                  )
                  : null}

                <div className="cxc-chat-settings-form-host" data-chat-settings-schema-form="true">
                  {RenderedSchemaForm
                    ? (
                      <RenderedSchemaForm
                        identity={formIdentity}
                        fields={fields}
                        value={formValue}
                        locale={locale}
                        disabled={saving}
                        hideFooter
                        onChange={handleFormChange}
                        onValidationChange={snapshot => setFormValid(snapshot.valid)}
                      />
                    )
                    : <EmptyState title={copy(locale, "chat.settings.unsupported")} />}
                </div>

                <section className="cxc-chat-settings-card cxc-chat-settings-binding" data-settings-section="binding">
                  <h4 className="cxc-chat-settings-section-title">
                    {copy(locale, "chat.settings.section.binding")}
                  </h4>
                  <div className="cxc-chat-settings-binding-row" data-bound={settings.binding.bound ? "true" : "false"}>
                    {settings.binding.bound && settings.binding.sessionId
                      ? (
                        <>
                          <span className="cxc-chat-settings-binding-label">
                            {copy(locale, "chat.settings.binding.bound")}
                          </span>
                          {boundDeepLink
                            ? (
                              <a
                                href={boundDeepLink}
                                className="cxc-chat-settings-binding-link"
                                data-chat-settings-session-link="true"
                                onClick={event => {
                                  event.preventDefault();
                                  onOpenSession(boundDeepLink, settings.binding.bindingId);
                                }}
                              >
                                <code>{settings.binding.sessionId}</code>
                                <Icon name="host:open" className="cxc-msg-action-icon" />
                              </a>
                            )
                            : <code className="cxc-chat-settings-binding-id">{settings.binding.sessionId}</code>}
                        </>
                      )
                      : (
                        <span className="cxc-chat-settings-binding-empty">
                          {copy(locale, "chat.settings.binding.unbound")}
                        </span>
                      )}
                  </div>
                  <button
                    type="button"
                    className="cxc-chat-settings-bot-link"
                    data-chat-settings-open-bot="true"
                    onClick={onOpenBotSettings}
                  >
                    <Icon name="host:settings" className="cxc-msg-action-icon" />
                    <span>{copy(locale, "chat.settings.binding.open-bot-detail")}</span>
                  </button>
                </section>
              </div>
            )
            : null}
        </div>
      </div>
    </section>
  );
}
