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

export interface MeshChannelPeerSummary {
  readonly nodeId: string;
  readonly displayName: string;
  readonly online: boolean;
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
  readonly loading?: boolean;
}

export interface MeshChannelsOverview {
  readonly selfNodeId: string;
  readonly nodes: readonly MeshChannelNode[];
  readonly supportsRemoteApi: boolean;
  readonly partial?: boolean;
  readonly peers?: readonly MeshChannelPeerSummary[];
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

function normalizePeerSummary(raw: unknown): MeshChannelPeerSummary | undefined {
  const record = asRecord(raw);
  const nodeId = asString(record?.nodeId);
  if (!nodeId) return undefined;
  const displayName = asString(record?.displayName) ?? asString(record?.hostname) ?? nodeId;
  const online = record?.online === true || record?.status === "online";
  return { nodeId, displayName, online };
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
  const peers = Array.isArray(record.peers)
    ? record.peers.map(normalizePeerSummary).filter((item): item is MeshChannelPeerSummary => item !== undefined)
    : undefined;
  if (nodes.length === 0 && (!peers || peers.length === 0)) return undefined;
  const selfNode = nodes.find(node => node.isSelf);
  const selfNodeId = asString(record.selfNodeId) ?? selfNode?.nodeId ?? nodes[0]?.nodeId ?? "local";
  const partial = record.partial === true;
  return {
    selfNodeId,
    nodes,
    supportsRemoteApi,
    ...(partial ? { partial: true } : {}),
    ...(peers === undefined ? {} : { peers }),
  };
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

const MESH_OVERVIEW_CACHE_KEY = "cordisx.channel.meshOverview.v1";
let memoryMeshOverviewCache: MeshChannelsOverview | undefined;

function stripForCache(overview: MeshChannelsOverview): MeshChannelsOverview {
  return {
    selfNodeId: overview.selfNodeId,
    supportsRemoteApi: overview.supportsRemoteApi,
    nodes: overview.nodes.map(node => ({
      nodeId: node.nodeId,
      displayName: node.displayName,
      isSelf: node.isSelf,
      online: node.online,
      revision: node.revision,
      availableOperations: [...node.availableOperations],
      accounts: node.accounts.map(account => ({
        connectionToken: account.connectionToken,
        adapterKind: account.adapterKind,
        connectionState: account.connectionState,
        configurationState: account.configurationState,
        implementationStatus: account.implementationStatus,
        generation: account.generation,
        lastGoodRevision: account.lastGoodRevision,
        inbound: { ...account.inbound },
        outbound: { ...account.outbound },
        availableOperations: [...account.availableOperations],
        ...(account.displayName === undefined ? {} : { displayName: account.displayName }),
        ...(account.accountName === undefined ? {} : { accountName: account.accountName }),
        ...(account.accountAvatar === undefined ? {} : { accountAvatar: account.accountAvatar }),
        ...(account.cursorUpdatedAt === undefined ? {} : { cursorUpdatedAt: account.cursorUpdatedAt }),
        ...(account.lastErrorCode === undefined ? {} : { lastErrorCode: account.lastErrorCode }),
        ...(account.selectors === undefined ? {} : { selectors: [...account.selectors] }),
        ...(account.appId === undefined ? {} : { appId: account.appId }),
        ...(account.tenantId === undefined ? {} : { tenantId: account.tenantId }),
      })),
      ...(node.error === undefined ? {} : { error: node.error }),
      ...(node.remoteWritable === undefined ? {} : { remoteWritable: node.remoteWritable }),
    })),
  };
}

/** Read cached Mesh overview from memory or sessionStorage (zero secrets persisted). */
export function readCachedMeshChannelsOverview(): MeshChannelsOverview | undefined {
  if (memoryMeshOverviewCache !== undefined) return memoryMeshOverviewCache;
  if (typeof sessionStorage === "undefined") return undefined;
  try {
    const raw = sessionStorage.getItem(MESH_OVERVIEW_CACHE_KEY);
    if (!raw) return undefined;
    const parsed = parseMeshChannelsOverview(JSON.parse(raw), true);
    if (!parsed) return undefined;
    memoryMeshOverviewCache = parsed;
    return parsed;
  } catch {
    return undefined;
  }
}

export function writeCachedMeshChannelsOverview(overview: MeshChannelsOverview): void {
  const safe = stripForCache(overview);
  memoryMeshOverviewCache = safe;
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(MESH_OVERVIEW_CACHE_KEY, JSON.stringify({ ok: true, ...safe }));
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
}

export function clearCachedMeshChannelsOverview(): void {
  memoryMeshOverviewCache = undefined;
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(MESH_OVERVIEW_CACHE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export interface ProgressiveMeshOverviewOptions {
  readonly initialOverview?: MeshChannelsOverview | undefined;
  readonly onUpdate?: ((overview: MeshChannelsOverview) => void) | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly fetchFn?: typeof fetch | undefined;
}

function mergeNodeIntoOverview(
  current: MeshChannelsOverview,
  nextNode: MeshChannelNode,
): MeshChannelsOverview {
  const idx = current.nodes.findIndex(node => node.nodeId === nextNode.nodeId);
  const nextNodes = idx >= 0
    ? current.nodes.map((node, index) => (index === idx ? nextNode : node))
    : [...current.nodes, nextNode];
  return { ...current, nodes: nextNodes };
}

/**
 * Progressive local-first Mesh overview loader:
 * 1. Requests `?nodeId=self` first (~5ms) and immediately commits `selfNode` + peer placeholders
 *    (preserving cached peer accounts when warm) so local chat & sidebar render instantly.
 * 2. Fans out `?nodeId=<peerId>` in parallel for each online peer, merging each peer the moment it settles.
 * 3. Falls back seamlessly when an older Host ignores `?nodeId=self` (returns `partial !== true`) or lacks `/overview`.
 */
export async function fetchProgressiveMeshChannelsOverview(
  options: ProgressiveMeshOverviewOptions = {},
): Promise<MeshChannelsOverview | undefined> {
  const fetchFn = options.fetchFn
    ?? (typeof globalThis.fetch === "function" ? globalThis.fetch : undefined);
  if (!fetchFn) return undefined;
  const { signal, onUpdate, initialOverview } = options;

  try {
    const selfRes = await fetchFn("/api/mesh/channels/overview?nodeId=self", {
      method: "GET",
      credentials: "same-origin",
      ...(signal === undefined ? {} : { signal }),
    });
    if (signal?.aborted) return undefined;

    if (selfRes.status === 404 || selfRes.status === 405 || selfRes.status === 501) {
      const nodesRes = await fetchFn("/api/mesh/nodes", {
        method: "GET",
        credentials: "same-origin",
        ...(signal === undefined ? {} : { signal }),
      });
      if (signal?.aborted || !nodesRes.ok) return undefined;
      const legacy = parseMeshChannelsOverview(await nodesRes.json(), false);
      if (legacy) onUpdate?.(legacy);
      return legacy;
    }

    if (!selfRes.ok) return undefined;
    const parsedSelf = parseMeshChannelsOverview(await selfRes.json(), true);
    if (!parsedSelf) return undefined;

    // Older Host that ignored `?nodeId=self` and returned the full overview directly.
    if (!parsedSelf.partial || parsedSelf.peers === undefined) {
      const full: MeshChannelsOverview = {
        selfNodeId: parsedSelf.selfNodeId,
        nodes: parsedSelf.nodes,
        supportsRemoteApi: parsedSelf.supportsRemoteApi,
      };
      onUpdate?.(full);
      return full;
    }

    const cachedById = new Map((initialOverview?.nodes ?? []).map(node => [node.nodeId, node]));
    const peerList = parsedSelf.peers.filter(peer => peer.nodeId !== parsedSelf.selfNodeId);
    const initialNodes: MeshChannelNode[] = [...parsedSelf.nodes];
    for (const peer of peerList) {
      if (initialNodes.some(node => node.nodeId === peer.nodeId)) continue;
      if (!peer.online) {
        initialNodes.push({
          nodeId: peer.nodeId,
          displayName: peer.displayName,
          isSelf: false,
          online: false,
          revision: 0,
          availableOperations: [],
          accounts: [],
          remoteWritable: false,
          error: "NODE_OFFLINE",
        });
        continue;
      }
      const cached = cachedById.get(peer.nodeId);
      if (cached && !cached.isSelf && cached.accounts.length > 0) {
        initialNodes.push({
          ...cached,
          displayName: peer.displayName,
          online: true,
          remoteWritable: true,
        });
      } else {
        initialNodes.push({
          nodeId: peer.nodeId,
          displayName: peer.displayName,
          isSelf: false,
          online: true,
          revision: 0,
          availableOperations: [],
          accounts: [],
          remoteWritable: true,
          loading: true,
        });
      }
    }

    let current: MeshChannelsOverview = {
      selfNodeId: parsedSelf.selfNodeId,
      nodes: initialNodes,
      supportsRemoteApi: true,
    };
    onUpdate?.(current);

    const onlinePeers = peerList.filter(peer => peer.online);
    if (onlinePeers.length === 0) return current;

    await Promise.all(onlinePeers.map(async peer => {
      try {
        const peerRes = await fetchFn(
          `/api/mesh/channels/overview?nodeId=${encodeURIComponent(peer.nodeId)}`,
          {
            method: "GET",
            credentials: "same-origin",
            ...(signal === undefined ? {} : { signal }),
          },
        );
        if (signal?.aborted) return;
        if (!peerRes.ok) {
          const cached = cachedById.get(peer.nodeId);
          current = mergeNodeIntoOverview(current, {
            nodeId: peer.nodeId,
            displayName: peer.displayName,
            isSelf: false,
            online: true,
            revision: cached?.revision ?? 0,
            availableOperations: cached?.availableOperations ?? [],
            accounts: cached?.accounts ?? [],
            remoteWritable: true,
            ...(cached && cached.accounts.length > 0 ? {} : { error: "PEER_UNREACHABLE" }),
          });
          onUpdate?.(current);
          return;
        }
        const parsedPeer = parseMeshChannelsOverview(await peerRes.json(), true);
        if (signal?.aborted) return;
        const resolved = parsedPeer?.nodes.find(node => node.nodeId === peer.nodeId) ?? parsedPeer?.nodes[0];
        if (resolved) {
          current = mergeNodeIntoOverview(current, resolved);
          onUpdate?.(current);
        }
      } catch {
        if (signal?.aborted) return;
        const cached = cachedById.get(peer.nodeId);
        current = mergeNodeIntoOverview(current, {
          nodeId: peer.nodeId,
          displayName: peer.displayName,
          isSelf: false,
          online: true,
          revision: cached?.revision ?? 0,
          availableOperations: cached?.availableOperations ?? [],
          accounts: cached?.accounts ?? [],
          remoteWritable: true,
          ...(cached && cached.accounts.length > 0 ? {} : { error: "PEER_UNREACHABLE" }),
        });
        onUpdate?.(current);
      }
    }));

    return current;
  } catch {
    return undefined;
  }
}

/**
 * SWR-style progressive Mesh device overview hook:
 * - Restores cached overview at 0ms when revisiting Channels.
 * - Loads local node first (~5ms) then merges each online remote peer in parallel as it responds.
 * - Revalidates automatically on focus, visibility change, post-mutation, and background interval.
 */
export function useMeshChannelOverview(
  enabled: boolean,
  intervalMs: number = DEFAULT_AUTO_REVALIDATE_INTERVAL_MS,
): {
  readonly overview: MeshChannelsOverview | undefined;
  readonly loading: boolean;
  readonly refresh: () => void;
} {
  const initialCached = enabled ? readCachedMeshChannelsOverview() : undefined;
  const [overview, setOverview] = useState<MeshChannelsOverview | undefined>(() => initialCached);
  const [loaded, setLoaded] = useState<boolean>(() => !enabled || initialCached !== undefined);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const requestRef = useRef<AbortController | undefined>(undefined);
  const overviewRef = useRef<MeshChannelsOverview | undefined>(overview);
  overviewRef.current = overview;

  const fetchOverview = useCallback((markRefreshing: boolean) => {
    if (!enabled) return;
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    if (markRefreshing) setRefreshing(true);
    void fetchProgressiveMeshChannelsOverview({
      initialOverview: overviewRef.current,
      signal: controller.signal,
      onUpdate: next => {
        if (controller.signal.aborted) return;
        overviewRef.current = next;
        setOverview(next);
        setLoaded(true);
        setRefreshing(false);
        writeCachedMeshChannelsOverview(next);
      },
    }).then(() => {
      if (controller.signal.aborted) return;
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
