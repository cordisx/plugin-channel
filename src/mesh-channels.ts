import { cloneBrandIconV1 } from "@cordisx/protocol/brand-icon/v1";
import type {
  ChannelManagerAccountV3,
  ChannelManagerLogEntryV2,
  ChannelManagerSelectorV2,
  ChannelManagerSnapshotV3,
} from "@cordisx/protocol/channel-manager/v2";
import type { ChannelManagerAccountV4, ChannelManagerSnapshotV4 } from "@cordisx/protocol/channel-manager/v3";
import type { RasterImageSnapshotV1 } from "@cordisx/protocol/raster-image/v1";
import { useCallback, useEffect, useRef, useState } from "cordisx/react";
import { DEFAULT_AUTO_REVALIDATE_INTERVAL_MS, useAutoRevalidate } from "./auto-revalidate.js";
import { copy } from "./locales.js";
import type { ChannelPlatform } from "./forms.js";

export interface MeshChannelAccount extends ChannelManagerAccountV4 {
  readonly meshConnectionToken?: string;
  readonly selectors?: readonly ChannelManagerSelectorV2[];
  readonly appId?: string;
  readonly tenantId?: string;
}

export interface MeshChannelNode {
  readonly nodeId: string;
  readonly displayName: string;
  readonly isSelf: boolean;
  readonly online: boolean;
  readonly revision: number;
  readonly availableOperations: readonly string[];
  readonly accounts: readonly MeshChannelAccount[];
  readonly error?: string;
  readonly remoteWritable?: boolean;
}

export interface MeshChannelsOverview {
  readonly selfNodeId: string;
  readonly nodes: readonly MeshChannelNode[];
  readonly supportsRemoteApi: boolean;
}

export interface MeshRemoteActionResult {
  readonly ok: boolean;
  readonly status: "applied" | "rejected" | "conflict" | "unavailable";
  readonly connectionToken?: string;
  readonly revision?: number;
  readonly code?: string;
  readonly error?: string;
}

export interface MeshRemoteLogsPage {
  readonly entries: readonly ChannelManagerLogEntryV2[];
  readonly nextCursor?: string;
}

export interface RemoteConnectionCreateInput {
  readonly platform: ChannelPlatform;
  readonly displayName: string;
  readonly selectors: readonly ChannelManagerSelectorV2[];
  readonly appId?: string;
  readonly appSecret?: string;
  readonly tenantId?: string;
}

export interface RemoteConnectionUpdateInput {
  readonly displayName?: string;
  readonly selectors?: readonly ChannelManagerSelectorV2[];
  readonly appId?: string;
  readonly appSecret?: string;
  readonly tenantId?: string;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

/** Validate and detach a bounded RasterImageSnapshotV1 payload; returns undefined on invalid input. */
export function normalizeRasterImageSnapshot(raw: unknown): RasterImageSnapshotV1 | undefined {
  if (raw === undefined || raw === null || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  try {
    const validated = cloneBrandIconV1({ kind: "raster-image", image: raw });
    if (typeof validated === "string") return undefined;
    return validated.image;
  } catch {
    return undefined;
  }
}

function normalizeQueue(
  raw: unknown,
): { readonly pending: number; readonly retrying: number; readonly deadLetter: number } {
  const record = asRecord(raw);
  return {
    pending: typeof record?.pending === "number" ? record.pending : 0,
    retrying: typeof record?.retrying === "number" ? record.retrying : 0,
    deadLetter: typeof record?.deadLetter === "number" ? record.deadLetter : 0,
  };
}

function normalizeAccount(raw: unknown): MeshChannelAccount | undefined {
  const record = asRecord(raw);
  const connectionToken = asString(record?.connectionToken);
  const adapterKind = asString(record?.adapterKind);
  if (!connectionToken || !adapterKind) return undefined;
  const connectionState =
    (asString(record?.connectionState) ?? "unavailable") as ChannelManagerAccountV3["connectionState"];
  const configurationState =
    (asString(record?.configurationState) ?? "unavailable") as ChannelManagerAccountV3["configurationState"];
  const implementationStatus =
    (asString(record?.implementationStatus) ?? "implemented") as ChannelManagerAccountV3["implementationStatus"];
  const availableOperations = Array.isArray(record?.availableOperations)
    ? record.availableOperations.filter((item): item is string => typeof item === "string")
    : [];
  const selectors = Array.isArray(record?.selectors)
    ? record.selectors.filter(
      (item): item is ChannelManagerSelectorV2 => item === "direct" || item === "mentions" || item === "group",
    )
    : undefined;
  const displayName = asString(record?.displayName);
  const accountName = asString(record?.accountName);
  const accountAvatar = normalizeRasterImageSnapshot(record?.accountAvatar);
  const cursorUpdatedAt = asString(record?.cursorUpdatedAt);
  const lastErrorCode = asString(record?.lastErrorCode);
  const appId = asString(record?.appId);
  const tenantId = typeof record?.tenantId === "string" ? record.tenantId : undefined;
  return {
    connectionToken,
    adapterKind: adapterKind as ChannelManagerAccountV3["adapterKind"],
    connectionState,
    configurationState,
    implementationStatus,
    generation: typeof record?.generation === "number" ? record.generation : 0,
    lastGoodRevision: typeof record?.lastGoodRevision === "number" ? record.lastGoodRevision : 0,
    inbound: normalizeQueue(record?.inbound),
    outbound: normalizeQueue(record?.outbound),
    availableOperations: availableOperations as ChannelManagerAccountV3["availableOperations"],
    ...(displayName === undefined ? {} : { displayName }),
    ...(accountName === undefined ? {} : { accountName }),
    ...(accountAvatar === undefined ? {} : { accountAvatar }),
    ...(cursorUpdatedAt === undefined ? {} : { cursorUpdatedAt }),
    ...(lastErrorCode === undefined ? {} : { lastErrorCode }),
    ...(selectors === undefined ? {} : { selectors }),
    ...(appId === undefined ? {} : { appId }),
    ...(tenantId === undefined ? {} : { tenantId }),
  };
}

function normalizeNode(raw: unknown, supportsRemoteApi: boolean): MeshChannelNode | undefined {
  const record = asRecord(raw);
  const nodeId = asString(record?.nodeId);
  if (!nodeId) return undefined;
  const isSelf = record?.isSelf === true;
  const displayName = asString(record?.displayName) ?? asString(record?.hostname) ?? nodeId;
  const online = isSelf ? true : record?.online === true || record?.status === "online";
  const accounts = Array.isArray(record?.accounts)
    ? record.accounts.map(normalizeAccount).filter((item): item is MeshChannelAccount => item !== undefined)
    : [];
  const availableOperations = Array.isArray(record?.availableOperations)
    ? record.availableOperations.filter((item): item is string => typeof item === "string")
    : [];
  const error = asString(record?.error);
  return {
    nodeId,
    displayName,
    isSelf,
    online,
    revision: typeof record?.revision === "number" ? record.revision : 0,
    availableOperations,
    accounts,
    remoteWritable: supportsRemoteApi && online,
    ...(error === undefined ? {} : { error }),
  };
}

export function parseMeshChannelsOverview(
  payload: unknown,
  supportsRemoteApi = true,
): MeshChannelsOverview | undefined {
  const record = asRecord(payload);
  if (!record || record.ok === false) return undefined;
  const rawNodes = Array.isArray(record.nodes) ? record.nodes : undefined;
  if (!rawNodes) return undefined;
  const nodes = rawNodes
    .map(item => normalizeNode(item, supportsRemoteApi))
    .filter((item): item is MeshChannelNode => item !== undefined);
  if (nodes.length === 0) return undefined;
  const selfNode = nodes.find(node => node.isSelf);
  const selfNodeId = asString(record.selfNodeId) ?? selfNode?.nodeId ?? nodes[0]!.nodeId;
  return { selfNodeId, nodes, supportsRemoteApi };
}

export function formatDeviceGroupLabel(node: Pick<MeshChannelNode, "isSelf" | "displayName">, locale: string): string {
  const localPrefix = copy(locale, "device.local");
  if (!node.isSelf) return node.displayName;
  if (!node.displayName || node.displayName === "local" || node.displayName === localPrefix) {
    return localPrefix;
  }
  return `${localPrefix} · ${node.displayName}`;
}

function normalizedMatchName(value: string | undefined): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

/**
 * Attach deterministic server `meshConnectionToken` (`chm_...`) from `/api/mesh/channels/overview`
 * onto authoritative local `channelManager` accounts while preserving their local `connectionToken`
 * (`chm1_...`) for Host Settings forms and local `channelManager` methods.
 */
function mergeSelfAccounts(
  localAccounts: readonly ChannelManagerAccountV4[],
  overviewAccounts: readonly MeshChannelAccount[],
): readonly MeshChannelAccount[] {
  if (localAccounts.length === 0 || overviewAccounts.length === 0) return localAccounts;

  const matchedOverviewByLocal = new Map<number, MeshChannelAccount>();
  const usedOverview = new Set<number>();

  const runPass = (predicate: (local: ChannelManagerAccountV4, candidate: MeshChannelAccount) => boolean) => {
    for (let localIndex = 0; localIndex < localAccounts.length; localIndex += 1) {
      if (matchedOverviewByLocal.has(localIndex)) continue;
      const local = localAccounts[localIndex]!;
      for (let overviewIndex = 0; overviewIndex < overviewAccounts.length; overviewIndex += 1) {
        if (usedOverview.has(overviewIndex)) continue;
        const candidate = overviewAccounts[overviewIndex]!;
        if (predicate(local, candidate)) {
          matchedOverviewByLocal.set(localIndex, candidate);
          usedOverview.add(overviewIndex);
          break;
        }
      }
    }
  };

  // Pass 0: identical token match (non-ephemeral or already aligned tokens).
  runPass((local, candidate) => local.connectionToken === candidate.connectionToken);

  // Pass 1: exact adapterKind + displayName match.
  runPass((local, candidate) => {
    const localName = normalizedMatchName(local.displayName);
    const candidateName = normalizedMatchName(candidate.displayName);
    return local.adapterKind === candidate.adapterKind
      && localName !== undefined
      && candidateName !== undefined
      && localName === candidateName;
  });

  // Pass 2: exact adapterKind + accountName match.
  runPass((local, candidate) => {
    const localName = normalizedMatchName(local.accountName);
    const candidateName = normalizedMatchName(candidate.accountName);
    return local.adapterKind === candidate.adapterKind
      && localName !== undefined
      && candidateName !== undefined
      && localName === candidateName;
  });

  // Pass 3: remaining unmatched single/order fallback per adapterKind.
  runPass((local, candidate) => local.adapterKind === candidate.adapterKind);

  return localAccounts.map((local, index) => {
    const matched = matchedOverviewByLocal.get(index);
    if (!matched) return local;
    return {
      ...local,
      meshConnectionToken: matched.connectionToken,
    };
  });
}

/** Merge authoritative local channelManager snapshot with optional Mesh peers overview. */
export function buildDeviceNodes(
  localAccounts: readonly ChannelManagerAccountV4[],
  localSnapshot: Pick<ChannelManagerSnapshotV3 | ChannelManagerSnapshotV4, "revision" | "availableOperations">,
  overview: MeshChannelsOverview | undefined,
  locale: string,
): readonly MeshChannelNode[] {
  if (!overview || overview.nodes.length === 0) {
    return [{
      nodeId: "local",
      displayName: copy(locale, "device.local"),
      isSelf: true,
      online: true,
      revision: localSnapshot.revision,
      availableOperations: localSnapshot.availableOperations,
      accounts: localAccounts,
      remoteWritable: true,
    }];
  }
  const hasSelf = overview.nodes.some(node => node.isSelf);
  const mapped = overview.nodes.map(node =>
    node.isSelf
      ? {
        ...node,
        online: true,
        revision: localSnapshot.revision,
        availableOperations: localSnapshot.availableOperations,
        accounts: mergeSelfAccounts(localAccounts, node.accounts),
        remoteWritable: true,
      }
      : node
  );
  if (!hasSelf) {
    mapped.unshift({
      nodeId: overview.selfNodeId || "local",
      displayName: copy(locale, "device.local"),
      isSelf: true,
      online: true,
      revision: localSnapshot.revision,
      availableOperations: localSnapshot.availableOperations,
      accounts: localAccounts,
      remoteWritable: true,
    });
  }
  // Always place local node first, then online peers, then offline peers (preserving name order within tier).
  return [...mapped].sort((left, right) => {
    if (left.isSelf !== right.isSelf) return left.isSelf ? -1 : 1;
    if (left.online !== right.online) return left.online ? -1 : 1;
    return left.displayName.localeCompare(right.displayName, locale);
  });
}

export async function fetchMeshChannelsOverview(
  signal?: AbortSignal,
  fetchFn: typeof fetch | undefined = typeof globalThis.fetch === "function" ? globalThis.fetch : undefined,
): Promise<MeshChannelsOverview | undefined> {
  if (!fetchFn) return undefined;
  try {
    const response = await fetchFn("/api/mesh/channels/overview", {
      method: "GET",
      credentials: "same-origin",
      ...(signal === undefined ? {} : { signal }),
    });
    if (response.ok) {
      const data: unknown = await response.json();
      const parsed = parseMeshChannelsOverview(data, true);
      if (parsed) return parsed;
    }
    // Older Host fallback: still discover Mesh peers via /api/mesh/nodes for device awareness.
    if (response.status === 404 || response.status === 405 || response.status === 501) {
      const nodesRes = await fetchFn("/api/mesh/nodes", {
        method: "GET",
        credentials: "same-origin",
        ...(signal === undefined ? {} : { signal }),
      });
      if (!nodesRes.ok) return undefined;
      const data: unknown = await nodesRes.json();
      return parseMeshChannelsOverview(data, false);
    }
    return undefined;
  } catch {
    return undefined;
  }
}

async function postMeshJson(
  url: string,
  method: "POST" | "PATCH",
  body: Record<string, unknown>,
  signal?: AbortSignal,
  fetchFn: typeof fetch | undefined = typeof globalThis.fetch === "function" ? globalThis.fetch : undefined,
): Promise<MeshRemoteActionResult> {
  if (!fetchFn) return { ok: false, status: "unavailable" };
  try {
    const response = await fetchFn(url, {
      method,
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      ...(signal === undefined ? {} : { signal }),
    });
    const data = asRecord(await response.json().catch(() => undefined));
    const ok = response.ok && data?.ok !== false && data?.status !== "rejected" && data?.status !== "unavailable";
    const status = (asString(data?.status)
      ?? (ok ? "applied" : response.status === 409 ? "conflict" : "rejected")) as MeshRemoteActionResult["status"];
    const connectionToken = asString(data?.connectionToken);
    const revision = typeof data?.revision === "number" ? data.revision : undefined;
    const code = asString(data?.code);
    const error = asString(data?.error);
    return {
      ok,
      status,
      ...(connectionToken === undefined ? {} : { connectionToken }),
      ...(revision === undefined ? {} : { revision }),
      ...(code === undefined ? {} : { code }),
      ...(error === undefined ? {} : { error }),
    };
  } catch {
    return { ok: false, status: "unavailable" };
  }
}

export function createRemoteChannelConnection(
  nodeId: string,
  input: RemoteConnectionCreateInput,
  signal?: AbortSignal,
  fetchFn?: typeof fetch,
): Promise<MeshRemoteActionResult> {
  return postMeshJson(
    `/api/mesh/nodes/${encodeURIComponent(nodeId)}/channels/connections`,
    "POST",
    {
      platform: input.platform,
      displayName: input.displayName,
      selectors: input.selectors,
      ...(input.appId === undefined ? {} : { appId: input.appId }),
      ...(input.appSecret === undefined ? {} : { appSecret: input.appSecret }),
      ...(input.tenantId === undefined ? {} : { tenantId: input.tenantId }),
    },
    signal,
    fetchFn,
  );
}

export function updateRemoteChannelConnection(
  nodeId: string,
  connectionToken: string,
  input: RemoteConnectionUpdateInput,
  signal?: AbortSignal,
  fetchFn?: typeof fetch,
): Promise<MeshRemoteActionResult> {
  return postMeshJson(
    `/api/mesh/nodes/${encodeURIComponent(nodeId)}/channels/connections/${encodeURIComponent(connectionToken)}`,
    "PATCH",
    {
      ...(input.displayName === undefined ? {} : { displayName: input.displayName }),
      ...(input.selectors === undefined ? {} : { selectors: input.selectors }),
      ...(input.appId === undefined ? {} : { appId: input.appId }),
      ...(input.appSecret === undefined ? {} : { appSecret: input.appSecret }),
      ...(input.tenantId === undefined ? {} : { tenantId: input.tenantId }),
    },
    signal,
    fetchFn,
  );
}

export function runRemoteChannelAction(
  nodeId: string,
  connectionToken: string,
  operation: "connection.enable" | "connection.disable" | "connection.reconnect",
  signal?: AbortSignal,
  fetchFn?: typeof fetch,
): Promise<MeshRemoteActionResult> {
  return postMeshJson(
    `/api/mesh/nodes/${encodeURIComponent(nodeId)}/channels/connections/${encodeURIComponent(connectionToken)}/action`,
    "POST",
    { operation },
    signal,
    fetchFn,
  );
}

export async function queryRemoteChannelLogs(
  nodeId: string,
  connectionToken: string,
  options: { readonly limit?: number; readonly cursor?: string; readonly signal?: AbortSignal } = {},
  fetchFn: typeof fetch | undefined = typeof globalThis.fetch === "function" ? globalThis.fetch : undefined,
): Promise<MeshRemoteLogsPage> {
  if (!fetchFn) throw new Error("REMOTE_LOGS_UNAVAILABLE");
  const params = new URLSearchParams({ limit: String(options.limit ?? 25) });
  if (options.cursor) params.set("cursor", options.cursor);
  const response = await fetchFn(
    `/api/mesh/nodes/${encodeURIComponent(nodeId)}/channels/connections/${
      encodeURIComponent(connectionToken)
    }/logs?${params}`,
    {
      method: "GET",
      credentials: "same-origin",
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    },
  );
  if (!response.ok) throw new Error(`REMOTE_LOGS_${response.status}`);
  const data = asRecord(await response.json());
  const entries = Array.isArray(data?.entries) ? (data.entries as readonly ChannelManagerLogEntryV2[]) : [];
  const nextCursor = asString(data?.nextCursor);
  return {
    entries,
    ...(nextCursor === undefined ? {} : { nextCursor }),
  };
}

/**
 * SWR-style Mesh device overview hook: revalidates on mount, window focus,
 * visibility change, post-mutation, and a gentle background interval while visible.
 */
export function useMeshChannelOverview(
  enabled: boolean,
  intervalMs: number = DEFAULT_AUTO_REVALIDATE_INTERVAL_MS,
): {
  readonly overview: MeshChannelsOverview | undefined;
  readonly loading: boolean;
  readonly refresh: () => void;
} {
  const [overview, setOverview] = useState<MeshChannelsOverview | undefined>(undefined);
  const [loaded, setLoaded] = useState<boolean>(!enabled);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const requestRef = useRef<AbortController | undefined>(undefined);

  const fetchOverview = useCallback((markRefreshing: boolean) => {
    if (!enabled) return;
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    if (markRefreshing) setRefreshing(true);
    void fetchMeshChannelsOverview(controller.signal).then(next => {
      if (controller.signal.aborted) return;
      if (next !== undefined) setOverview(next);
      setLoaded(true);
      setRefreshing(false);
    });
  }, [enabled]);

  const revalidate = useCallback(() => fetchOverview(false), [fetchOverview]);
  const refresh = useCallback(() => fetchOverview(true), [fetchOverview]);

  useAutoRevalidate(enabled, revalidate, { intervalMs, revalidateOnMount: true });

  useEffect(() => () => requestRef.current?.abort(), []);

  return { overview, loading: enabled && (!loaded || refreshing), refresh };
}
