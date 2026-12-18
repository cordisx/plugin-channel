import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const publicReact = pathToFileURL(require.resolve("cordisx/react")).href;
const publicJsxRuntime = pathToFileURL(require.resolve("cordisx/react/jsx-runtime")).href;
const react = pathToFileURL(require.resolve("react")).href;
const jsxRuntime = pathToFileURL(require.resolve("react/jsx-runtime")).href;

const hooks = registerHooks({
  load(url, context, next) {
    if (url === publicReact) {
      return {
        format: "module",
        shortCircuit: true,
        source: `export * from ${JSON.stringify(react)};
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
    return next(url, context);
  },
});

const mesh = await import("../dist/mesh-channels.js");
hooks.deregister();

const selfAccount = {
  connectionToken: "chm_local_1",
  adapterKind: "feishu",
  displayName: "Local Bot",
  connectionState: "ready",
  configurationState: "ready",
  implementationStatus: "implemented",
  generation: 1,
  lastGoodRevision: 2,
  inbound: { pending: 0, retrying: 0, deadLetter: 0 },
  outbound: { pending: 0, retrying: 0, deadLetter: 0 },
  availableOperations: ["connection.disable", "connection.reconnect"],
};

const peerFastAccount = {
  ...selfAccount,
  connectionToken: "chm_peer_fast",
  displayName: "Fast Peer Bot",
};

const peerSlowAccount = {
  ...selfAccount,
  connectionToken: "chm_peer_slow",
  displayName: "Slow Peer Bot",
};

test("fetchProgressiveMeshChannelsOverview commits local selfNode + peer placeholders immediately, then merges each online peer independently as it settles", async () => {
  const requestedUrls = [];
  const snapshots = [];

  let resolveSlowPeer;
  const slowPeerGate = new Promise(resolve => {
    resolveSlowPeer = resolve;
  });

  const fakeFetch = async url => {
    const href = String(url);
    requestedUrls.push(href);
    if (href === "/api/mesh/channels/overview?nodeId=self") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          selfNodeId: "node-mac",
          partial: true,
          nodes: [{
            nodeId: "node-mac",
            displayName: "MacBook",
            isSelf: true,
            online: true,
            revision: 3,
            availableOperations: [],
            accounts: [selfAccount],
          }],
          peers: [
            { nodeId: "peer-fast", displayName: "gear-fast", online: true },
            { nodeId: "peer-slow", displayName: "gear-slow", online: true },
            { nodeId: "peer-off", displayName: "offline-box", online: false },
          ],
        }),
      };
    }
    if (href === "/api/mesh/channels/overview?nodeId=peer-fast") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          selfNodeId: "node-mac",
          partial: true,
          nodes: [{
            nodeId: "peer-fast",
            displayName: "gear-fast",
            isSelf: false,
            online: true,
            revision: 7,
            availableOperations: [],
            accounts: [peerFastAccount],
          }],
        }),
      };
    }
    if (href === "/api/mesh/channels/overview?nodeId=peer-slow") {
      await slowPeerGate;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          selfNodeId: "node-mac",
          partial: true,
          nodes: [{
            nodeId: "peer-slow",
            displayName: "gear-slow",
            isSelf: false,
            online: true,
            revision: 9,
            availableOperations: [],
            accounts: [peerSlowAccount],
          }],
        }),
      };
    }
    throw new Error(`Unexpected URL: ${href}`);
  };

  const runPromise = mesh.fetchProgressiveMeshChannelsOverview({
    fetchFn: fakeFetch,
    onUpdate: overview => {
      snapshots.push(structuredClone(overview));
    },
  });

  // Wait a tick for self + peer-fast to resolve while peer-slow is still pending.
  await new Promise(resolve => setTimeout(resolve, 25));

  // Offline peer is never queried over the network!
  assert.deepEqual(requestedUrls, [
    "/api/mesh/channels/overview?nodeId=self",
    "/api/mesh/channels/overview?nodeId=peer-fast",
    "/api/mesh/channels/overview?nodeId=peer-slow",
  ]);

  // Snapshot 0: immediate local-first commit with selfNode accounts + loading placeholders + offline peer.
  assert.ok(snapshots.length >= 2, "must commit local-first snapshot and fast-peer snapshot before slow peer finishes");
  const snap0 = snapshots[0];
  assert.equal(snap0.selfNodeId, "node-mac");
  assert.equal(snap0.nodes.find(n => n.nodeId === "node-mac")?.accounts[0]?.connectionToken, "chm_local_1");
  assert.equal(snap0.nodes.find(n => n.nodeId === "peer-fast")?.loading, true);
  assert.equal(snap0.nodes.find(n => n.nodeId === "peer-slow")?.loading, true);
  assert.equal(snap0.nodes.find(n => n.nodeId === "peer-off")?.online, false);

  // Snapshot 1: peer-fast merged while peer-slow is STILL loading!
  const snap1 = snapshots[1];
  assert.equal(snap1.nodes.find(n => n.nodeId === "peer-fast")?.accounts[0]?.connectionToken, "chm_peer_fast");
  assert.equal(snap1.nodes.find(n => n.nodeId === "peer-fast")?.loading, undefined);
  assert.equal(snap1.nodes.find(n => n.nodeId === "peer-slow")?.loading, true);

  // Now release slow peer and verify final merge.
  resolveSlowPeer();
  const finalOverview = await runPromise;
  assert.equal(snapshots.length, 3);
  assert.equal(finalOverview?.nodes.find(n => n.nodeId === "peer-slow")?.accounts[0]?.connectionToken, "chm_peer_slow");
  assert.equal(finalOverview?.nodes.find(n => n.nodeId === "peer-slow")?.loading, undefined);
});

test("fetchProgressiveMeshChannelsOverview preserves backward compatibility with older Hosts ignoring ?nodeId=self and caches safely in sessionStorage", async () => {
  const store = new Map();
  const prevStorage = globalThis.sessionStorage;
  globalThis.sessionStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => {
      store.set(key, String(value));
    },
    removeItem: key => {
      store.delete(key);
    },
  };

  try {
    mesh.clearCachedMeshChannelsOverview();
    const calls = [];
    const updates = [];

    // Legacy Host ignores ?nodeId=self and returns full overview (no partial/peers).
    const full = await mesh.fetchProgressiveMeshChannelsOverview({
      fetchFn: async url => {
        calls.push(String(url));
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            selfNodeId: "node-mac",
            nodes: [
              {
                nodeId: "node-mac",
                displayName: "MacBook",
                isSelf: true,
                online: true,
                revision: 2,
                availableOperations: [],
                accounts: [selfAccount],
              },
              {
                nodeId: "peer-fast",
                displayName: "gear-fast",
                isSelf: false,
                online: true,
                revision: 4,
                availableOperations: [],
                accounts: [peerFastAccount],
              },
            ],
          }),
        };
      },
      onUpdate: next => updates.push(next),
    });

    assert.deepEqual(calls, ["/api/mesh/channels/overview?nodeId=self"]);
    assert.equal(updates.length, 1);
    assert.equal(full?.nodes.length, 2);

    // Session cache write & cold-memory read round-trip without leaking secrets.
    mesh.writeCachedMeshChannelsOverview(full);
    const cachedRaw = store.get("cordisx.channel.meshOverview.v1");
    assert.ok(cachedRaw);
    assert.doesNotMatch(cachedRaw, /appSecret/i);
    const restored = mesh.readCachedMeshChannelsOverview();
    assert.equal(restored?.selfNodeId, "node-mac");
    assert.equal(restored?.nodes.length, 2);

    // Warm SWR refresh preserves cached peer accounts while peer-fast refreshes.
    const warmSnapshots = [];
    await mesh.fetchProgressiveMeshChannelsOverview({
      initialOverview: restored,
      fetchFn: async url => {
        if (String(url).includes("nodeId=self")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              selfNodeId: "node-mac",
              partial: true,
              nodes: [full.nodes[0]],
              peers: [{ nodeId: "peer-fast", displayName: "gear-fast", online: true }],
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            selfNodeId: "node-mac",
            partial: true,
            nodes: [full.nodes[1]],
          }),
        };
      },
      onUpdate: next => warmSnapshots.push(structuredClone(next)),
    });
    assert.equal(warmSnapshots[0].nodes.find(n => n.nodeId === "peer-fast")?.accounts.length, 1);
    assert.equal(warmSnapshots[0].nodes.find(n => n.nodeId === "peer-fast")?.loading, undefined);
  } finally {
    mesh.clearCachedMeshChannelsOverview();
    globalThis.sessionStorage = prevStorage;
  }
});
