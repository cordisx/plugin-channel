import type { ChannelChatConversationKind } from "./channel-chat-api.js";

export type ChannelTaskRuntimeId = "codex" | "claude-code" | "agy" | "dsh";
export type ChannelReplyMode = "agent" | "conversation" | "reply" | "thread" | "none";
export type ChannelDispatchMode = "direct" | "coordinator";

export interface ChannelConversationTaskSettings {
  readonly runtime?: string;
  readonly providerId?: string;
  readonly model?: string;
  readonly effort?: string;
  readonly fast?: boolean;
  readonly projectId?: string;
}

export interface ChannelConversationContinuationEffective {
  readonly enabled: boolean;
  readonly thresholdRatio: number;
  readonly reserveTokens?: number;
}

export interface ChannelConversationContinuationOverride {
  readonly enabled?: boolean;
  readonly thresholdRatio?: number;
  readonly reserveTokens?: number;
}

export interface ChannelConversationPolicySettings {
  readonly autoReply?: boolean;
  readonly replyMode?: string;
  readonly dispatchMode?: ChannelDispatchMode;
  readonly wakePrefixes?: readonly string[];
  readonly groupReception?: "all" | "mentions";
}

export interface ChannelSettingsCatalogRuntime {
  readonly id: string;
  readonly label: string;
  readonly available: boolean;
}

export interface ChannelSettingsCatalogProvider {
  readonly providerId: string;
  readonly displayName: string;
  readonly runtimeId?: string;
  readonly serviceId?: string;
  readonly serviceLabel?: string;
}

export interface ChannelSettingsCatalogModel {
  readonly id: string;
  readonly providerId: string;
  readonly displayName?: string;
  readonly runtimeId?: string;
  readonly effortLevels?: readonly string[];
  readonly supportsFast?: boolean;
}

export interface ChannelConversationSettingsCatalog {
  readonly runtimes: readonly ChannelSettingsCatalogRuntime[];
  readonly providers: readonly ChannelSettingsCatalogProvider[];
  readonly models: readonly ChannelSettingsCatalogModel[];
}

export interface ChannelConversationBindingSummary {
  readonly bound: boolean;
  readonly bindingId?: string;
  readonly sessionId?: string;
  readonly mode?: "listen" | "deliver";
  readonly autoReply?: boolean;
  readonly replyMode?: string;
  readonly replyFallbackMode?: string;
  readonly role?: ChannelDispatchMode;
}

export interface ChannelConversationSettings {
  readonly nodeId: string;
  readonly connectionToken: string;
  readonly conversationId: string;
  readonly binding: ChannelConversationBindingSummary;
  readonly task: {
    readonly effective: ChannelConversationTaskSettings;
    readonly override: ChannelConversationTaskSettings;
    readonly defaults: ChannelConversationTaskSettings;
  };
  readonly continuation: {
    readonly effective: ChannelConversationContinuationEffective;
    readonly override: ChannelConversationContinuationOverride;
    readonly defaults: { readonly enabled: boolean; readonly thresholdRatio: number };
  };
  readonly policy: {
    readonly effective: ChannelConversationPolicySettings;
    readonly override: Omit<ChannelConversationPolicySettings, "groupReception">;
  };
  readonly catalog: ChannelConversationSettingsCatalog;
}

export interface ChannelConversationSettingsPatch {
  readonly kind?: ChannelChatConversationKind;
  readonly task?: {
    readonly runtime?: string | null;
    readonly providerId?: string | null;
    readonly model?: string | null;
    readonly effort?: string | null;
    readonly fast?: boolean | null;
    readonly projectId?: string | null;
  };
  readonly continuation?: {
    readonly enabled?: boolean | null;
    readonly thresholdRatio?: number | null;
    readonly reserveTokens?: number | null;
  };
  readonly policy?: {
    readonly autoReply?: boolean | null;
    readonly replyMode?: ChannelReplyMode | null;
    readonly dispatchMode?: ChannelDispatchMode | null;
    readonly wakePrefixes?: readonly string[] | null;
  };
}

export interface ChannelConversationSettingsResult {
  readonly ok: boolean;
  readonly settings?: ChannelConversationSettings;
  readonly unsupported?: boolean;
  readonly status?: number;
  readonly code?: string;
  readonly error?: string;
}

export type TriStateBool = "inherit" | "true" | "false";

export interface ConversationSettingsDraft {
  readonly runtime: string;
  readonly providerId: string;
  readonly model: string;
  readonly effort: string;
  readonly fast: TriStateBool;
  readonly continuationEnabled: TriStateBool;
  /** Percentage string `10`..`95`, or empty string when inheriting default. */
  readonly thresholdPercent: string;
  /** Integer string >= 0, or empty string when inheriting default. */
  readonly reserveTokens: string;
  readonly autoReply: TriStateBool;
  readonly replyMode: string;
  readonly dispatchMode: string;
  /** Comma-separated prefixes, or empty string when inheriting default. */
  readonly wakePrefixesText: string;
}

export interface ConversationSettingsValidation {
  readonly valid: boolean;
  readonly thresholdError?: boolean;
  readonly reserveTokensError?: boolean;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function asStringArray(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value
    .filter((item): item is string => typeof item === "string")
    .map(item => item.trim())
    .filter(item => item !== "");
  return items;
}

function normalizeTaskSettings(raw: unknown): ChannelConversationTaskSettings {
  const rec = asRecord(raw);
  const runtime = asString(rec?.runtime);
  const providerId = asString(rec?.providerId);
  const model = asString(rec?.model);
  const effort = asString(rec?.effort);
  const fast = asBoolean(rec?.fast);
  const projectId = asString(rec?.projectId);
  return {
    ...(runtime === undefined ? {} : { runtime }),
    ...(providerId === undefined ? {} : { providerId }),
    ...(model === undefined ? {} : { model }),
    ...(effort === undefined ? {} : { effort }),
    ...(fast === undefined ? {} : { fast }),
    ...(projectId === undefined ? {} : { projectId }),
  };
}

function normalizeContinuationOverride(raw: unknown): ChannelConversationContinuationOverride {
  const rec = asRecord(raw);
  const enabled = asBoolean(rec?.enabled);
  const thresholdRatio = asNumber(rec?.thresholdRatio);
  const reserveTokens = asNumber(rec?.reserveTokens);
  return {
    ...(enabled === undefined ? {} : { enabled }),
    ...(thresholdRatio === undefined ? {} : { thresholdRatio }),
    ...(reserveTokens === undefined ? {} : { reserveTokens }),
  };
}

function normalizePolicySettings(raw: unknown): ChannelConversationPolicySettings {
  const rec = asRecord(raw);
  const autoReply = asBoolean(rec?.autoReply);
  const replyMode = asString(rec?.replyMode);
  const dispatchMode = rec?.dispatchMode === "direct" || rec?.dispatchMode === "coordinator"
    ? rec.dispatchMode
    : undefined;
  const wakePrefixes = asStringArray(rec?.wakePrefixes);
  const groupReception = rec?.groupReception === "all" || rec?.groupReception === "mentions"
    ? rec.groupReception
    : undefined;
  return {
    ...(autoReply === undefined ? {} : { autoReply }),
    ...(replyMode === undefined ? {} : { replyMode }),
    ...(dispatchMode === undefined ? {} : { dispatchMode }),
    ...(wakePrefixes === undefined ? {} : { wakePrefixes }),
    ...(groupReception === undefined ? {} : { groupReception }),
  };
}

export function normalizeConversationSettings(raw: unknown): ChannelConversationSettings | undefined {
  const rec = asRecord(raw);
  const nodeId = asString(rec?.nodeId);
  const connectionToken = asString(rec?.connectionToken);
  const conversationId = asString(rec?.conversationId);
  if (!nodeId || !connectionToken || !conversationId) return undefined;

  const bindingRec = asRecord(rec?.binding);
  const bindingId = asString(bindingRec?.bindingId);
  const sessionId = asString(bindingRec?.sessionId);
  const bindingMode = bindingRec?.mode === "listen" || bindingRec?.mode === "deliver" ? bindingRec.mode : undefined;
  const bindingAutoReply = asBoolean(bindingRec?.autoReply);
  const bindingReplyMode = asString(bindingRec?.replyMode);
  const bindingReplyFallbackMode = asString(bindingRec?.replyFallbackMode);
  const bindingRole = bindingRec?.role === "direct" || bindingRec?.role === "coordinator" ? bindingRec.role : undefined;

  const taskRec = asRecord(rec?.task);
  const contRec = asRecord(rec?.continuation);
  const contEffRec = asRecord(contRec?.effective);
  const contDefRec = asRecord(contRec?.defaults);
  const effReserve = asNumber(contEffRec?.reserveTokens);
  const policyRec = asRecord(rec?.policy);
  const catalogRec = asRecord(rec?.catalog);

  const runtimes: ChannelSettingsCatalogRuntime[] = Array.isArray(catalogRec?.runtimes)
    ? catalogRec.runtimes.flatMap(entry => {
      const item = asRecord(entry);
      const id = asString(item?.id);
      if (!id) return [];
      return [{ id, label: asString(item?.label) ?? id, available: item?.available !== false }];
    })
    : [];

  const providers: ChannelSettingsCatalogProvider[] = Array.isArray(catalogRec?.providers)
    ? catalogRec.providers.flatMap(entry => {
      const item = asRecord(entry);
      const providerId = asString(item?.providerId);
      if (!providerId) return [];
      const runtimeId = asString(item?.runtimeId);
      const serviceId = asString(item?.serviceId);
      const serviceLabel = asString(item?.serviceLabel);
      return [{
        providerId,
        displayName: asString(item?.displayName) ?? providerId,
        ...(runtimeId === undefined ? {} : { runtimeId }),
        ...(serviceId === undefined ? {} : { serviceId }),
        ...(serviceLabel === undefined ? {} : { serviceLabel }),
      }];
    })
    : [];

  const models: ChannelSettingsCatalogModel[] = Array.isArray(catalogRec?.models)
    ? catalogRec.models.flatMap(entry => {
      const item = asRecord(entry);
      const id = asString(item?.id);
      const providerId = asString(item?.providerId);
      if (!id || !providerId) return [];
      const displayName = asString(item?.displayName);
      const runtimeId = asString(item?.runtimeId);
      const effortLevels = asStringArray(item?.effortLevels);
      const supportsFast = asBoolean(item?.supportsFast);
      return [{
        id,
        providerId,
        ...(displayName === undefined ? {} : { displayName }),
        ...(runtimeId === undefined ? {} : { runtimeId }),
        ...(effortLevels === undefined ? {} : { effortLevels }),
        ...(supportsFast === undefined ? {} : { supportsFast }),
      }];
    })
    : [];

  return {
    nodeId,
    connectionToken,
    conversationId,
    binding: {
      bound: bindingRec?.bound === true,
      ...(bindingId === undefined ? {} : { bindingId }),
      ...(sessionId === undefined ? {} : { sessionId }),
      ...(bindingMode === undefined ? {} : { mode: bindingMode }),
      ...(bindingAutoReply === undefined ? {} : { autoReply: bindingAutoReply }),
      ...(bindingReplyMode === undefined ? {} : { replyMode: bindingReplyMode }),
      ...(bindingReplyFallbackMode === undefined ? {} : { replyFallbackMode: bindingReplyFallbackMode }),
      ...(bindingRole === undefined ? {} : { role: bindingRole }),
    },
    task: {
      effective: normalizeTaskSettings(taskRec?.effective),
      override: normalizeTaskSettings(taskRec?.override),
      defaults: normalizeTaskSettings(taskRec?.defaults),
    },
    continuation: {
      effective: {
        enabled: contEffRec?.enabled === true,
        thresholdRatio: asNumber(contEffRec?.thresholdRatio) ?? 0.9,
        ...(effReserve === undefined ? {} : { reserveTokens: effReserve }),
      },
      override: normalizeContinuationOverride(contRec?.override),
      defaults: {
        enabled: contDefRec?.enabled === true,
        thresholdRatio: asNumber(contDefRec?.thresholdRatio) ?? 0.9,
      },
    },
    policy: {
      effective: normalizePolicySettings(policyRec?.effective),
      override: normalizePolicySettings(policyRec?.override),
    },
    catalog: { runtimes, providers, models },
  };
}

function boolToTriState(value: boolean | undefined): TriStateBool {
  if (value === true) return "true";
  if (value === false) return "false";
  return "inherit";
}

function triStateToNullableBool(value: TriStateBool): boolean | null {
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

export function ratioToPercentString(ratio: number | undefined): string {
  if (ratio === undefined || !Number.isFinite(ratio)) return "";
  return String(Math.round(ratio * 100));
}

export function settingsToDraft(settings: ChannelConversationSettings): ConversationSettingsDraft {
  return {
    runtime: settings.task.override.runtime ?? "",
    providerId: settings.task.override.providerId ?? "",
    model: settings.task.override.model ?? "",
    effort: settings.task.override.effort ?? "",
    fast: boolToTriState(settings.task.override.fast),
    continuationEnabled: boolToTriState(settings.continuation.override.enabled),
    thresholdPercent: ratioToPercentString(settings.continuation.override.thresholdRatio),
    reserveTokens: settings.continuation.override.reserveTokens !== undefined
      ? String(settings.continuation.override.reserveTokens)
      : "",
    autoReply: boolToTriState(settings.policy.override.autoReply),
    replyMode: settings.policy.override.replyMode ?? "",
    dispatchMode: settings.policy.override.dispatchMode ?? "",
    wakePrefixesText: settings.policy.override.wakePrefixes?.join(", ") ?? "",
  };
}

export function parseWakePrefixesText(text: string): readonly string[] | null {
  const parts = text
    .split(/[,，\n]+/u)
    .map(part => part.trim())
    .filter(part => part !== "");
  return parts.length > 0 ? parts : null;
}

export function validateConversationSettingsDraft(draft: ConversationSettingsDraft): ConversationSettingsValidation {
  let thresholdError = false;
  const trimmedThreshold = draft.thresholdPercent.trim();
  if (trimmedThreshold !== "") {
    const num = Number(trimmedThreshold);
    if (!Number.isFinite(num) || num < 10 || num > 95) thresholdError = true;
  }

  let reserveTokensError = false;
  const trimmedReserve = draft.reserveTokens.trim();
  if (trimmedReserve !== "") {
    const num = Number(trimmedReserve);
    if (!Number.isInteger(num) || num < 0) reserveTokensError = true;
  }

  return {
    valid: !thresholdError && !reserveTokensError,
    ...(thresholdError ? { thresholdError: true } : {}),
    ...(reserveTokensError ? { reserveTokensError: true } : {}),
  };
}

function sameStringList(left: readonly string[] | undefined, right: readonly string[] | null): boolean {
  if (!left && right === null) return true;
  if (!left || right === null) return false;
  return left.length === right.length && left.every((item, idx) => item === right[idx]);
}

/** Build a minimal PATCH payload comparing current overrides against edited draft, emitting explicit `null` when clearing an override back to inherit. */
export function buildConversationSettingsPatch(
  initial: ChannelConversationSettings,
  draft: ConversationSettingsDraft,
  kind?: ChannelChatConversationKind,
): ChannelConversationSettingsPatch | undefined {
  const task: Record<string, string | boolean | null> = {};
  const nextRuntime = draft.runtime.trim() || null;
  if ((initial.task.override.runtime ?? null) !== nextRuntime) task.runtime = nextRuntime;

  const nextProviderId = draft.providerId.trim() || null;
  if ((initial.task.override.providerId ?? null) !== nextProviderId) task.providerId = nextProviderId;

  const nextModel = draft.model.trim() || null;
  if ((initial.task.override.model ?? null) !== nextModel) task.model = nextModel;

  const nextEffort = draft.effort.trim() || null;
  if ((initial.task.override.effort ?? null) !== nextEffort) task.effort = nextEffort;

  const nextFast = triStateToNullableBool(draft.fast);
  if ((initial.task.override.fast ?? null) !== nextFast) task.fast = nextFast;

  const continuation: Record<string, number | boolean | null> = {};
  const nextContEnabled = triStateToNullableBool(draft.continuationEnabled);
  if ((initial.continuation.override.enabled ?? null) !== nextContEnabled) {
    continuation.enabled = nextContEnabled;
  }

  const trimmedThreshold = draft.thresholdPercent.trim();
  const nextThresholdRatio = trimmedThreshold === ""
    ? null
    : Math.round(Number(trimmedThreshold)) / 100;
  const prevThresholdRatio = initial.continuation.override.thresholdRatio === undefined
    ? null
    : Math.round(initial.continuation.override.thresholdRatio * 100) / 100;
  if (prevThresholdRatio !== nextThresholdRatio) {
    continuation.thresholdRatio = nextThresholdRatio;
  }

  const trimmedReserve = draft.reserveTokens.trim();
  const nextReserve = trimmedReserve === "" ? null : Math.trunc(Number(trimmedReserve));
  if ((initial.continuation.override.reserveTokens ?? null) !== nextReserve) {
    continuation.reserveTokens = nextReserve;
  }

  const policy: Record<string, string | boolean | readonly string[] | null> = {};
  const nextAutoReply = triStateToNullableBool(draft.autoReply);
  if ((initial.policy.override.autoReply ?? null) !== nextAutoReply) {
    policy.autoReply = nextAutoReply;
  }

  const nextReplyMode = (draft.replyMode.trim() || null) as ChannelReplyMode | null;
  if ((initial.policy.override.replyMode ?? null) !== nextReplyMode) {
    policy.replyMode = nextReplyMode;
  }

  const nextDispatchMode = (draft.dispatchMode.trim() || null) as ChannelDispatchMode | null;
  if ((initial.policy.override.dispatchMode ?? null) !== nextDispatchMode) {
    policy.dispatchMode = nextDispatchMode;
  }

  const nextWakePrefixes = parseWakePrefixesText(draft.wakePrefixesText);
  if (!sameStringList(initial.policy.override.wakePrefixes, nextWakePrefixes)) {
    policy.wakePrefixes = nextWakePrefixes;
  }

  const hasTask = Object.keys(task).length > 0;
  const hasContinuation = Object.keys(continuation).length > 0;
  const hasPolicy = Object.keys(policy).length > 0;
  if (!hasTask && !hasContinuation && !hasPolicy) return undefined;

  return {
    ...(kind === undefined ? {} : { kind }),
    ...(hasTask ? { task } : {}),
    ...(hasContinuation ? { continuation } : {}),
    ...(hasPolicy ? { policy } : {}),
  };
}

function isUnsupportedStatus(status: number): boolean {
  return status === 404 || status === 405 || status === 501;
}

export async function fetchChannelConversationSettings(
  nodeId: string,
  connectionToken: string,
  conversationId: string,
  options: { readonly kind?: ChannelChatConversationKind; readonly signal?: AbortSignal } = {},
  fetchFn: typeof fetch | undefined = typeof globalThis.fetch === "function" ? globalThis.fetch : undefined,
): Promise<ChannelConversationSettingsResult> {
  if (!fetchFn) return { ok: false, unsupported: true, code: "UNAVAILABLE" };
  try {
    const params = new URLSearchParams();
    if (options.kind) params.set("kind", options.kind);
    const query = params.toString();
    const response = await fetchFn(
      `/api/mesh/nodes/${encodeURIComponent(nodeId)}/channels/connections/${
        encodeURIComponent(connectionToken)
      }/conversations/${encodeURIComponent(conversationId)}/settings${query ? `?${query}` : ""}`,
      {
        method: "GET",
        credentials: "same-origin",
        ...(options.signal === undefined ? {} : { signal: options.signal }),
      },
    );
    const data = asRecord(await response.json().catch(() => undefined));
    const code = asString(data?.code);
    const error = asString(data?.error);
    if (isUnsupportedStatus(response.status) && code !== "CONNECTION_NOT_FOUND") {
      return {
        ok: false,
        unsupported: true,
        status: response.status,
        ...(code === undefined ? {} : { code }),
        ...(error === undefined ? {} : { error }),
      };
    }
    if (!response.ok || data?.ok === false) {
      return {
        ok: false,
        status: response.status,
        ...(code === undefined ? {} : { code }),
        ...(error === undefined ? {} : { error }),
      };
    }
    const settings = normalizeConversationSettings(data);
    if (!settings) {
      return { ok: false, status: response.status, code: "INVALID_SETTINGS_RESPONSE" };
    }
    return { ok: true, status: response.status, settings };
  } catch {
    return { ok: false, code: "NETWORK_ERROR" };
  }
}

export async function patchChannelConversationSettings(
  nodeId: string,
  connectionToken: string,
  conversationId: string,
  patch: ChannelConversationSettingsPatch,
  signal?: AbortSignal,
  fetchFn: typeof fetch | undefined = typeof globalThis.fetch === "function" ? globalThis.fetch : undefined,
): Promise<ChannelConversationSettingsResult> {
  if (!fetchFn) return { ok: false, unsupported: true, code: "UNAVAILABLE" };
  try {
    const response = await fetchFn(
      `/api/mesh/nodes/${encodeURIComponent(nodeId)}/channels/connections/${
        encodeURIComponent(connectionToken)
      }/conversations/${encodeURIComponent(conversationId)}/settings`,
      {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
        ...(signal === undefined ? {} : { signal }),
      },
    );
    const data = asRecord(await response.json().catch(() => undefined));
    const code = asString(data?.code);
    const error = asString(data?.error);
    if (isUnsupportedStatus(response.status) && code !== "CONNECTION_NOT_FOUND") {
      return {
        ok: false,
        unsupported: true,
        status: response.status,
        ...(code === undefined ? {} : { code }),
        ...(error === undefined ? {} : { error }),
      };
    }
    if (!response.ok || data?.ok === false) {
      return {
        ok: false,
        status: response.status,
        ...(code === undefined ? {} : { code }),
        ...(error === undefined ? {} : { error }),
      };
    }
    const settings = normalizeConversationSettings(data);
    if (!settings) {
      return { ok: false, status: response.status, code: "INVALID_SETTINGS_RESPONSE" };
    }
    return { ok: true, status: response.status, settings };
  } catch {
    return { ok: false, code: "NETWORK_ERROR" };
  }
}
