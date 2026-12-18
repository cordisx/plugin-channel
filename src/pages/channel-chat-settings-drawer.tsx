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
import { resolveSelect } from "../host-workspace.js";
import { copy } from "../locales.js";
import type { MeshChannelNode } from "../mesh-channels.js";
import { DetailHeaderIconAction } from "./detail-header.js";

export interface ChannelChatSettingsDrawerProps {
  readonly open: boolean;
  readonly locale: string;
  readonly node: Pick<MeshChannelNode, "nodeId" | "isSelf" | "displayName" | "online">;
  readonly selfNodeId?: string | undefined;
  readonly connectionToken: string;
  readonly conversation: MeshChannelConversationItem;
  readonly canQueryHttp: boolean;
  readonly onClose: () => void;
  readonly onOpenBotSettings: () => void;
  readonly onOpenSession: (deepLinkUrl: string | undefined, bindingToken: string | undefined) => void;
  readonly onSaved?: ((settings: ChannelConversationSettings) => void) | undefined;
  readonly onNotify?: ((type: "success" | "error", message: string) => void) | undefined;
  /** Optional pre-populated settings for deterministic SSR / unit tests. */
  readonly initialSettings?: ChannelConversationSettings | undefined;
  readonly initialUnsupported?: boolean | undefined;
}

interface SelectOptionItem {
  readonly value: string;
  readonly label: string;
}

function DrawerSelect({
  ariaLabel,
  value,
  options,
  disabled,
  dataField,
  onChange,
}: {
  readonly ariaLabel: string;
  readonly value: string;
  readonly options: readonly SelectOptionItem[];
  readonly disabled?: boolean;
  readonly dataField: string;
  readonly onChange: (next: string) => void;
}) {
  const HostSelect = useMemo(() => resolveSelect(), []);
  if (HostSelect) {
    return (
      <div className="cxc-chat-settings-select-wrap" data-settings-field={dataField}>
        <HostSelect
          aria-label={ariaLabel}
          value={value}
          options={options}
          density="compact"
          {...(disabled === undefined ? {} : { disabled })}
          onChange={onChange}
        />
      </div>
    );
  }
  return (
    <select
      className="cxc-chat-settings-native-select"
      aria-label={ariaLabel}
      value={value}
      disabled={disabled}
      data-settings-field={dataField}
      onChange={event => onChange(event.target.value)}
    >
      {options.map(option => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

function TriStateSegmented({
  ariaLabel,
  value,
  defaultBool,
  locale,
  disabled,
  dataField,
  onChange,
}: {
  readonly ariaLabel: string;
  readonly value: TriStateBool;
  readonly defaultBool?: boolean | undefined;
  readonly locale: string;
  readonly disabled?: boolean;
  readonly dataField: string;
  readonly onChange: (next: TriStateBool) => void;
}) {
  const inheritLabel = defaultBool === undefined
    ? copy(locale, "chat.settings.inherit")
    : formatCopy(locale, "chat.settings.inherit-with-value", {
      value: copy(locale, defaultBool ? "chat.settings.on" : "chat.settings.off"),
    });
  const choices: readonly { readonly value: TriStateBool; readonly label: string }[] = [
    { value: "inherit", label: inheritLabel },
    { value: "true", label: copy(locale, "chat.settings.on") },
    { value: "false", label: copy(locale, "chat.settings.off") },
  ];
  return (
    <div
      className="cxc-chat-settings-segmented"
      role="radiogroup"
      aria-label={ariaLabel}
      data-settings-field={dataField}
    >
      {choices.map(choice => {
        const active = value === choice.value;
        return (
          <button
            key={choice.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            className="cxc-chat-settings-seg-btn"
            data-active={active ? "true" : undefined}
            data-choice={choice.value}
            onClick={() => onChange(choice.value)}
          >
            {choice.label}
          </button>
        );
      })}
    </div>
  );
}

export function ChannelChatSettingsDrawer({
  open,
  locale,
  node,
  selfNodeId,
  connectionToken,
  conversation,
  canQueryHttp,
  onClose,
  onOpenBotSettings,
  onOpenSession,
  onSaved,
  onNotify,
  initialSettings,
  initialUnsupported = false,
}: ChannelChatSettingsDrawerProps) {
  const [settings, setSettings] = useState<ChannelConversationSettings | undefined>(initialSettings);
  const [draft, setDraft] = useState<ConversationSettingsDraft | undefined>(() =>
    initialSettings ? settingsToDraft(initialSettings) : undefined
  );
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
      return;
    }
    if (result.unsupported) {
      setUnsupported(true);
      return;
    }
    setLoadError(result.error || copy(locale, "chat.settings.load-failed"));
  }, [canQueryHttp, node.nodeId, connectionToken, conversation.conversationId, conversation.kind, locale]);

  useEffect(() => {
    if (!open) return;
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
    open,
    conversation.conversationId,
    connectionToken,
    node.nodeId,
    loadSettings,
    initialSettings,
    initialUnsupported,
  ]);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const effectiveRuntime = draft?.runtime || settings?.task.defaults.runtime || "";

  const filteredProviders = useMemo(() => {
    const all = settings?.catalog.providers ?? [];
    if (!effectiveRuntime) return all;
    const matched = all.filter(provider => !provider.runtimeId || provider.runtimeId === effectiveRuntime);
    return matched.length > 0 ? matched : all;
  }, [settings?.catalog.providers, effectiveRuntime]);

  const filteredModels = useMemo(() => {
    const all = settings?.catalog.models ?? [];
    const byRuntime = effectiveRuntime
      ? all.filter(model => !model.runtimeId || model.runtimeId === effectiveRuntime)
      : all;
    const targetProvider = draft?.providerId || settings?.task.defaults.providerId || "";
    const byProvider = targetProvider
      ? byRuntime.filter(model => model.providerId === targetProvider)
      : byRuntime;
    return byProvider.length > 0 ? byProvider : byRuntime;
  }, [settings?.catalog.models, effectiveRuntime, draft?.providerId, settings?.task.defaults.providerId]);

  const selectedModelMeta = useMemo(() => {
    const targetModel = draft?.model || settings?.task.defaults.model;
    if (!targetModel) return undefined;
    return filteredModels.find(model => model.id === targetModel)
      ?? settings?.catalog.models.find(model => model.id === targetModel);
  }, [draft?.model, settings?.task.defaults.model, filteredModels, settings?.catalog.models]);

  const effortLevels = selectedModelMeta?.effortLevels && selectedModelMeta.effortLevels.length > 0
    ? selectedModelMeta.effortLevels
    : (["low", "medium", "high"] as const);

  const validation = useMemo(
    () => (draft ? validateConversationSettingsDraft(draft) : { valid: true }),
    [draft],
  );

  const pendingPatch = useMemo(
    () => (settings && draft ? buildConversationSettingsPatch(settings, draft, conversation.kind) : undefined),
    [settings, draft, conversation.kind],
  );

  const dirty = pendingPatch !== undefined;
  const canSave = Boolean(settings && draft && dirty && validation.valid && !saving && !loading);

  if (!open) return null;

  const updateDraft = (patch: Partial<ConversationSettingsDraft>) => {
    setSaveError(undefined);
    setDraft(current => (current ? { ...current, ...patch } : current));
  };

  const handleReset = () => {
    if (!settings) return;
    setSaveError(undefined);
    setDraft(settingsToDraft(settings));
  };

  const handleSave = async () => {
    if (!settings || !draft || !pendingPatch || !validation.valid || saving) return;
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

  const defaultThresholdPercent = Math.round((settings?.continuation.defaults.thresholdRatio ?? 0.9) * 100);
  const sliderValue = draft?.thresholdPercent.trim()
    ? Math.min(95, Math.max(10, Number(draft.thresholdPercent) || defaultThresholdPercent))
    : defaultThresholdPercent;

  const runtimeOptions: SelectOptionItem[] = [
    {
      value: "",
      label: settings?.task.defaults.runtime
        ? formatCopy(locale, "chat.settings.inherit-with-value", { value: settings.task.defaults.runtime })
        : copy(locale, "chat.settings.inherit"),
    },
    ...(settings?.catalog.runtimes ?? []).map(item => ({
      value: item.id,
      label: item.label,
    })),
  ];
  if (draft?.runtime && !runtimeOptions.some(opt => opt.value === draft.runtime)) {
    runtimeOptions.push({ value: draft.runtime, label: draft.runtime });
  }

  const providerOptions: SelectOptionItem[] = [
    {
      value: "",
      label: settings?.task.defaults.providerId
        ? formatCopy(locale, "chat.settings.inherit-with-value", { value: settings.task.defaults.providerId })
        : copy(locale, "chat.settings.inherit"),
    },
    ...filteredProviders.map(item => ({
      value: item.providerId,
      label: item.serviceLabel ? `${item.displayName} (${item.serviceLabel})` : item.displayName,
    })),
  ];
  if (draft?.providerId && !providerOptions.some(opt => opt.value === draft.providerId)) {
    providerOptions.push({ value: draft.providerId, label: draft.providerId });
  }

  const modelOptions: SelectOptionItem[] = [
    {
      value: "",
      label: settings?.task.defaults.model
        ? formatCopy(locale, "chat.settings.inherit-with-value", { value: settings.task.defaults.model })
        : copy(locale, "chat.settings.inherit"),
    },
    ...filteredModels.map(item => ({
      value: item.id,
      label: item.displayName ? `${item.displayName} (${item.id})` : item.id,
    })),
  ];
  if (draft?.model && !modelOptions.some(opt => opt.value === draft.model)) {
    modelOptions.push({ value: draft.model, label: draft.model });
  }

  const effortLabel = (level: string): string => {
    if (level === "low") return copy(locale, "chat.settings.effort.low");
    if (level === "medium") return copy(locale, "chat.settings.effort.medium");
    if (level === "high") return copy(locale, "chat.settings.effort.high");
    return level;
  };

  const effortOptions: SelectOptionItem[] = [
    {
      value: "",
      label: settings?.task.defaults.effort
        ? formatCopy(locale, "chat.settings.inherit-with-value", {
          value: effortLabel(settings.task.defaults.effort),
        })
        : copy(locale, "chat.settings.inherit"),
    },
    ...effortLevels.map(level => ({ value: level, label: effortLabel(level) })),
  ];
  if (draft?.effort && !effortOptions.some(opt => opt.value === draft.effort)) {
    effortOptions.push({ value: draft.effort, label: effortLabel(draft.effort) });
  }

  const replyModeOptions: SelectOptionItem[] = [
    { value: "", label: copy(locale, "chat.settings.inherit") },
    { value: "agent", label: copy(locale, "chat.settings.reply-mode.agent") },
    { value: "conversation", label: copy(locale, "chat.settings.reply-mode.conversation") },
    { value: "reply", label: copy(locale, "chat.settings.reply-mode.reply") },
    { value: "thread", label: copy(locale, "chat.settings.reply-mode.thread") },
    { value: "none", label: copy(locale, "chat.settings.reply-mode.none") },
  ];

  const dispatchModeOptions: SelectOptionItem[] = [
    { value: "", label: copy(locale, "chat.settings.inherit") },
    { value: "direct", label: copy(locale, "chat.settings.dispatch-mode.direct") },
    { value: "coordinator", label: copy(locale, "chat.settings.dispatch-mode.coordinator") },
  ];

  const boundDeepLink = settings?.binding.bound && settings.binding.sessionId
    ? buildConversationDeepLink({
      sessionId: settings.binding.sessionId,
      providerId: settings.task.effective.providerId ?? settings.task.effective.runtime,
      nodeId: node.nodeId,
      selfNodeId,
      isRemoteNode: !node.isSelf,
    })
    : undefined;

  return (
    <aside
      className="cxc-chat-settings-drawer"
      role="dialog"
      aria-label={`${copy(locale, "chat.settings.title")} · ${conversation.title}`}
      data-channel-chat-settings-drawer="true"
      data-conversation-id={conversation.conversationId}
    >
      <header className="cxc-chat-settings-header">
        <div className="cxc-chat-settings-header-leading">
          <Icon name="host:settings" className="cxc-toolbar-icon cxc-chat-settings-header-icon" />
          <h3 className="cxc-chat-settings-title">
            {copy(locale, "chat.settings.title")}
            {" · "}
            {conversation.title}
          </h3>
        </div>
        <div className="cxc-chat-settings-header-actions">
          <DetailHeaderIconAction
            icon={<Icon name="reset" className="cxc-toolbar-icon" />}
            label={copy(locale, "chat.settings.reset")}
            disabled={!dirty || saving}
            dataAttributes={{ "data-chat-settings-action": "reset" }}
            onClick={handleReset}
          />
          <DetailHeaderIconAction
            icon={<Icon name="host:close" className="cxc-toolbar-icon" />}
            label={copy(locale, "chat.settings.close")}
            dataAttributes={{ "data-chat-settings-action": "close" }}
            onClick={onClose}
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

      <div className="cxc-chat-settings-body">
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

              <section className="cxc-chat-settings-card" data-settings-section="runtime">
                <h4 className="cxc-chat-settings-section-title">
                  {copy(locale, "chat.settings.section.runtime")}
                </h4>

                <div className="cxc-chat-settings-field">
                  <label className="cxc-chat-settings-label">{copy(locale, "chat.settings.field.runtime")}</label>
                  <DrawerSelect
                    ariaLabel={copy(locale, "chat.settings.field.runtime")}
                    value={draft.runtime}
                    options={runtimeOptions}
                    disabled={saving}
                    dataField="runtime"
                    onChange={value => updateDraft({ runtime: value })}
                  />
                </div>

                <div className="cxc-chat-settings-field">
                  <label className="cxc-chat-settings-label">{copy(locale, "chat.settings.field.provider")}</label>
                  {filteredProviders.length > 0
                    ? (
                      <DrawerSelect
                        ariaLabel={copy(locale, "chat.settings.field.provider")}
                        value={draft.providerId}
                        options={providerOptions}
                        disabled={saving}
                        dataField="providerId"
                        onChange={value => updateDraft({ providerId: value })}
                      />
                    )
                    : (
                      <input
                        type="text"
                        className="cxc-chat-settings-input"
                        aria-label={copy(locale, "chat.settings.field.provider")}
                        data-settings-field="providerId"
                        value={draft.providerId}
                        disabled={saving}
                        placeholder={settings.task.defaults.providerId
                          ? formatCopy(locale, "chat.settings.inherit-with-value", {
                            value: settings.task.defaults.providerId,
                          })
                          : copy(locale, "chat.settings.inherit")}
                        onChange={event => updateDraft({ providerId: event.target.value })}
                      />
                    )}
                </div>

                <div className="cxc-chat-settings-field">
                  <label className="cxc-chat-settings-label">{copy(locale, "chat.settings.field.model")}</label>
                  {filteredModels.length > 0
                    ? (
                      <DrawerSelect
                        ariaLabel={copy(locale, "chat.settings.field.model")}
                        value={draft.model}
                        options={modelOptions}
                        disabled={saving}
                        dataField="model"
                        onChange={value => updateDraft({ model: value })}
                      />
                    )
                    : (
                      <input
                        type="text"
                        className="cxc-chat-settings-input"
                        aria-label={copy(locale, "chat.settings.field.model")}
                        data-settings-field="model"
                        value={draft.model}
                        disabled={saving}
                        placeholder={settings.task.defaults.model
                          ? formatCopy(locale, "chat.settings.inherit-with-value", {
                            value: settings.task.defaults.model,
                          })
                          : copy(locale, "chat.settings.inherit")}
                        onChange={event => updateDraft({ model: event.target.value })}
                      />
                    )}
                </div>

                <div className="cxc-chat-settings-field">
                  <label className="cxc-chat-settings-label">{copy(locale, "chat.settings.field.effort")}</label>
                  <DrawerSelect
                    ariaLabel={copy(locale, "chat.settings.field.effort")}
                    value={draft.effort}
                    options={effortOptions}
                    disabled={saving}
                    dataField="effort"
                    onChange={value => updateDraft({ effort: value })}
                  />
                </div>

                <div className="cxc-chat-settings-field">
                  <span className="cxc-chat-settings-label">{copy(locale, "chat.settings.field.fast")}</span>
                  <TriStateSegmented
                    ariaLabel={copy(locale, "chat.settings.field.fast")}
                    value={draft.fast}
                    defaultBool={settings.task.defaults.fast}
                    locale={locale}
                    disabled={saving}
                    dataField="fast"
                    onChange={value => updateDraft({ fast: value })}
                  />
                </div>
              </section>

              <section className="cxc-chat-settings-card" data-settings-section="continuation">
                <h4 className="cxc-chat-settings-section-title">
                  {copy(locale, "chat.settings.section.continuation")}
                </h4>

                <div className="cxc-chat-settings-field">
                  <span className="cxc-chat-settings-label">
                    {copy(locale, "chat.settings.field.continuation-enabled")}
                  </span>
                  <TriStateSegmented
                    ariaLabel={copy(locale, "chat.settings.field.continuation-enabled")}
                    value={draft.continuationEnabled}
                    defaultBool={settings.continuation.defaults.enabled}
                    locale={locale}
                    disabled={saving}
                    dataField="continuation.enabled"
                    onChange={value => updateDraft({ continuationEnabled: value })}
                  />
                </div>

                <div className="cxc-chat-settings-field">
                  <label className="cxc-chat-settings-label">{copy(locale, "chat.settings.field.threshold")}</label>
                  <div className="cxc-chat-settings-threshold-row">
                    <input
                      type="range"
                      min={10}
                      max={95}
                      step={1}
                      className="cxc-chat-settings-range"
                      aria-label={copy(locale, "chat.settings.field.threshold")}
                      disabled={saving}
                      value={sliderValue}
                      onChange={event => updateDraft({ thresholdPercent: event.target.value })}
                    />
                    <div className="cxc-chat-settings-percent-wrap">
                      <input
                        type="number"
                        min={10}
                        max={95}
                        className="cxc-chat-settings-input cxc-chat-settings-percent-input"
                        aria-label={copy(locale, "chat.settings.field.threshold")}
                        data-settings-field="continuation.thresholdRatio"
                        data-invalid={validation.thresholdError ? "true" : undefined}
                        disabled={saving}
                        placeholder={String(defaultThresholdPercent)}
                        value={draft.thresholdPercent}
                        onChange={event => updateDraft({ thresholdPercent: event.target.value })}
                      />
                      <span className="cxc-chat-settings-unit">%</span>
                    </div>
                  </div>
                  <span className="cxc-chat-settings-hint">
                    {validation.thresholdError
                      ? copy(locale, "chat.settings.field.threshold-error")
                      : formatCopy(locale, "chat.settings.field.threshold-hint", {
                        defaultPercent: defaultThresholdPercent,
                      })}
                  </span>
                </div>

                <div className="cxc-chat-settings-field">
                  <label className="cxc-chat-settings-label">
                    {copy(locale, "chat.settings.field.reserve-tokens")}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    className="cxc-chat-settings-input"
                    aria-label={copy(locale, "chat.settings.field.reserve-tokens")}
                    data-settings-field="continuation.reserveTokens"
                    data-invalid={validation.reserveTokensError ? "true" : undefined}
                    disabled={saving}
                    placeholder={copy(locale, "chat.settings.field.reserve-tokens-placeholder")}
                    value={draft.reserveTokens}
                    onChange={event => updateDraft({ reserveTokens: event.target.value })}
                  />
                  {validation.reserveTokensError
                    ? (
                      <span className="cxc-chat-settings-hint" data-error="true">
                        {copy(locale, "chat.settings.field.reserve-tokens-error")}
                      </span>
                    )
                    : null}
                </div>
              </section>

              <section className="cxc-chat-settings-card" data-settings-section="policy">
                <h4 className="cxc-chat-settings-section-title">
                  {copy(locale, "chat.settings.section.policy")}
                </h4>

                <div className="cxc-chat-settings-field">
                  <span className="cxc-chat-settings-label">{copy(locale, "chat.settings.field.auto-reply")}</span>
                  <TriStateSegmented
                    ariaLabel={copy(locale, "chat.settings.field.auto-reply")}
                    value={draft.autoReply}
                    defaultBool={settings.policy.effective.autoReply}
                    locale={locale}
                    disabled={saving}
                    dataField="policy.autoReply"
                    onChange={value => updateDraft({ autoReply: value })}
                  />
                </div>

                <div className="cxc-chat-settings-field">
                  <label className="cxc-chat-settings-label">{copy(locale, "chat.settings.field.reply-mode")}</label>
                  <DrawerSelect
                    ariaLabel={copy(locale, "chat.settings.field.reply-mode")}
                    value={draft.replyMode}
                    options={replyModeOptions}
                    disabled={saving}
                    dataField="policy.replyMode"
                    onChange={value => updateDraft({ replyMode: value })}
                  />
                </div>

                <div className="cxc-chat-settings-field">
                  <label className="cxc-chat-settings-label">
                    {copy(locale, "chat.settings.field.dispatch-mode")}
                  </label>
                  <DrawerSelect
                    ariaLabel={copy(locale, "chat.settings.field.dispatch-mode")}
                    value={draft.dispatchMode}
                    options={dispatchModeOptions}
                    disabled={saving}
                    dataField="policy.dispatchMode"
                    onChange={value => updateDraft({ dispatchMode: value })}
                  />
                </div>

                <div className="cxc-chat-settings-field">
                  <label className="cxc-chat-settings-label">
                    {copy(locale, "chat.settings.field.wake-prefixes")}
                  </label>
                  <input
                    type="text"
                    className="cxc-chat-settings-input"
                    aria-label={copy(locale, "chat.settings.field.wake-prefixes")}
                    data-settings-field="policy.wakePrefixes"
                    disabled={saving}
                    placeholder={copy(locale, "chat.settings.field.wake-prefixes-placeholder")}
                    value={draft.wakePrefixesText}
                    onChange={event => updateDraft({ wakePrefixesText: event.target.value })}
                  />
                </div>
              </section>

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
                  data-chat-settings-bot-detail="true"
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
    </aside>
  );
}
