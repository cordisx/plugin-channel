import { type FormEvent, useEffect, useMemo, useRef, useState } from "cordisx/react";
import { Button, EmptyState, SchemaForm, Select, Text } from "cordisx/ui";
import { type ChannelPlatform, createSchema, remoteCreateSchema } from "../forms.js";
import { copy } from "../locales.js";
import {
  buildDeviceNodes,
  createRemoteChannelConnection,
  formatDeviceGroupLabel,
  type MeshChannelNode,
  useMeshChannelOverview,
} from "../mesh-channels.js";
import {
  availablePlatforms,
  canCreateConnection,
  createChannelConnection,
  receiveSelectors,
  useChannelModel,
} from "../model.js";
import { notifyResult } from "../notifications.js";
import type { ChannelPageProps } from "../page-types.js";
import { ChannelShell } from "../shell.js";
import type { ChannelConnectionSelection } from "../workspace-model.js";

export interface ChannelCreateActions {
  readonly canSubmit: boolean;
  readonly busy: boolean;
  readonly onSubmit: () => void;
  readonly onCancel?: (() => void) | undefined;
}

export interface ChannelCreateProps extends ChannelPageProps {
  readonly devices?: readonly MeshChannelNode[] | undefined;
  readonly initialTargetNodeId?: string | undefined;
  readonly onCreated?: ((selection?: ChannelConnectionSelection) => void) | undefined;
  readonly onCancel?: (() => void) | undefined;
  readonly onCreateActionsChange?: ((actions: ChannelCreateActions | undefined) => void) | undefined;
}

const REMOTE_PLATFORMS: readonly ChannelPlatform[] = ["feishu", "lark", "simulator"];

function platformsForNode(
  node: MeshChannelNode | undefined,
  localPlatforms: readonly ChannelPlatform[],
  configurationOnly: boolean,
): readonly ChannelPlatform[] {
  if (!node || node.isSelf) return localPlatforms;
  if (!node.online || node.remoteWritable === false) return [];
  if (node.availableOperations.length > 0) {
    const derived = availablePlatforms({
      availableOperations: node.availableOperations as Parameters<typeof availablePlatforms>[0]["availableOperations"],
    }).filter(platform => !configurationOnly || platform !== "simulator");
    if (derived.length > 0) return derived;
  }
  return configurationOnly ? ["feishu", "lark"] : REMOTE_PLATFORMS;
}

export function ChannelCreate(props: ChannelCreateProps) {
  const { manager, snapshot } = useChannelModel(props.manager);
  const configurationOnly = props.configurationOnly ?? false;
  const { overview } = useMeshChannelOverview(props.devices === undefined && !(props.snapshotOnly ?? false));
  const devices = useMemo(
    () => props.devices ?? buildDeviceNodes(snapshot.accounts, snapshot, overview, props.locale),
    [props.devices, snapshot, overview, props.locale],
  );
  const selectableDevices = useMemo(
    () => devices.filter(device => device.isSelf || (device.online && device.remoteWritable !== false)),
    [devices],
  );
  const defaultNode = useMemo(() => {
    if (props.initialTargetNodeId) {
      const explicit = selectableDevices.find(device => device.nodeId === props.initialTargetNodeId);
      if (explicit) return explicit;
    }
    return selectableDevices.find(device => device.isSelf) ?? selectableDevices[0];
  }, [props.initialTargetNodeId, selectableDevices]);

  const [targetNodeId, setTargetNodeId] = useState<string>(() => defaultNode?.nodeId ?? "local");

  useEffect(() => {
    if (props.initialTargetNodeId && selectableDevices.some(device => device.nodeId === props.initialTargetNodeId)) {
      setTargetNodeId(props.initialTargetNodeId);
    } else if (!selectableDevices.some(device => device.nodeId === targetNodeId) && defaultNode) {
      setTargetNodeId(defaultNode.nodeId);
    }
  }, [props.initialTargetNodeId, selectableDevices, targetNodeId, defaultNode]);

  const targetNode = selectableDevices.find(device => device.nodeId === targetNodeId) ?? defaultNode;
  const isRemoteTarget = targetNode !== undefined && !targetNode.isSelf;
  const localPlatforms = availablePlatforms(snapshot).filter(platform =>
    !configurationOnly || platform !== "simulator"
  );
  const platforms = platformsForNode(targetNode, localPlatforms, configurationOnly);
  const simulator = platforms.includes("simulator");
  const credentialedPlatforms = platforms.includes("feishu") || platforms.includes("lark");

  const [draft, setDraft] = useState<Record<string, unknown>>({
    platform: platforms[0] ?? "simulator",
    displayName: "",
    groupMode: "mentions",
    appId: "",
    appSecret: "",
    tenantId: "",
  });
  const [valid, setValid] = useState(false);
  const [busy, setBusy] = useState(false);

  const selectedPlatform = (
    platforms.includes(draft.platform as ChannelPlatform) ? draft.platform : platforms[0] ?? "simulator"
  ) as ChannelPlatform;
  const needsRemoteCredentials = isRemoteTarget && selectedPlatform !== "simulator";

  const schema = useMemo(
    () =>
      isRemoteTarget
        ? remoteCreateSchema(props.locale, platforms, needsRemoteCredentials)
        : createSchema(props.locale, platforms),
    [props.locale, isRemoteTarget, simulator, credentialedPlatforms, needsRemoteCredentials],
  );

  const name = typeof draft.displayName === "string" ? draft.displayName.trim() : "";
  const appId = typeof draft.appId === "string" ? draft.appId.trim() : "";
  const appSecret = typeof draft.appSecret === "string" ? draft.appSecret.trim() : "";
  const tenantId = typeof draft.tenantId === "string" ? draft.tenantId.trim() : "";
  const available = isRemoteTarget
    ? platforms.includes(selectedPlatform)
    : platforms.includes(selectedPlatform) && canCreateConnection(snapshot, selectedPlatform);
  const remoteFieldsReady = !needsRemoteCredentials || (appId !== "" && appSecret !== "");
  const canSubmit = !busy && valid && available && name !== "" && remoteFieldsReady;

  const performSubmit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    try {
      if (isRemoteTarget && targetNode) {
        const result = await createRemoteChannelConnection(targetNode.nodeId, {
          platform: selectedPlatform,
          displayName: name,
          selectors: receiveSelectors(draft.groupMode),
          ...(needsRemoteCredentials
            ? {
              appId,
              appSecret,
              ...(tenantId === "" ? {} : { tenantId }),
            }
            : {}),
        });
        if (result.ok) {
          notifyResult(props, "connection.create", true);
          if (props.onCreated) {
            props.onCreated(
              result.connectionToken
                ? { nodeId: targetNode.nodeId, connectionToken: result.connectionToken }
                : undefined,
            );
          } else {
            await props.navigation.navigate({ id: "settings" });
          }
        } else {
          notifyResult(props, "connection.create", false, result.code);
        }
        return;
      }

      const result = await createChannelConnection(manager, snapshot, {
        platform: selectedPlatform,
        displayName: name,
        selectors: receiveSelectors(draft.groupMode),
      });
      if (result === "applied") {
        if (props.onCreated) {
          props.onCreated(undefined);
        } else {
          await props.navigation.navigate({ id: "settings" });
        }
      } else if (result !== "cancelled") notifyResult(props, "connection.create", false);
    } catch {
      notifyResult(props, "connection.create", false);
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void performSubmit();
  };

  const submitRef = useRef(() => void performSubmit());
  submitRef.current = () => void performSubmit();
  const cancelRef = useRef(props.onCancel);
  cancelRef.current = props.onCancel;
  const reportActionsRef = useRef(props.onCreateActionsChange);
  reportActionsRef.current = props.onCreateActionsChange;

  useEffect(() => {
    const report = reportActionsRef.current;
    if (!report) return;
    if (platforms.length === 0) {
      report(undefined);
      return;
    }
    report({
      canSubmit,
      busy,
      onSubmit: () => submitRef.current(),
      ...(cancelRef.current === undefined ? {} : { onCancel: () => cancelRef.current?.() }),
    });
  }, [platforms.length, canSubmit, busy]);

  useEffect(() => () => {
    reportActionsRef.current?.(undefined);
  }, []);

  const headerOwnedActions = props.onCreateActionsChange !== undefined;

  const deviceOptions = selectableDevices.map(device => ({
    value: device.nodeId,
    label: formatDeviceGroupLabel(device, props.locale),
  }));

  return (
    <ChannelShell status={available ? "implemented" : "unavailable"} embedded={props.embedded}>
      {platforms.length === 0
        ? <EmptyState title={copy(props.locale, "create.unavailable")} />
        : (
          <form
            className="cxc-channel-form"
            data-channel-page="create"
            data-target-node={targetNode?.nodeId}
            onSubmit={event => void submit(event)}
          >
            {selectableDevices.length >= 2 && targetNode
              ? (
                <div className="cxc-target-device-field" data-channel-target-device="true">
                  <label className="cxc-target-device-label" htmlFor="cxc-create-target-device">
                    {copy(props.locale, "device.target")}
                  </label>
                  <Select
                    aria-label={copy(props.locale, "device.target")}
                    value={targetNode.nodeId}
                    options={deviceOptions}
                    disabled={busy}
                    onChange={next => setTargetNodeId(next)}
                  />
                </div>
              )
              : null}
            <SchemaForm
              identity={`channel-create:${targetNode?.nodeId ?? "local"}:${needsRemoteCredentials ? "cred" : "plain"}`}
              schema={schema}
              value={{ ...draft, platform: selectedPlatform }}
              locale={props.locale}
              disabled={busy}
              onChange={next => {
                setDraft({ ...next.value });
                setValid(next.valid);
              }}
              onValidationChange={next => setValid(next.valid)}
            />
            {!isRemoteTarget && selectedPlatform !== "simulator"
              ? <Text tone="muted">{copy(props.locale, "credential.create.help")}</Text>
              : null}
            {headerOwnedActions
              ? null
              : (
                <div className="cxc-channel-actions">
                  {props.onCancel
                    ? (
                      <Button variant="secondary" type="button" disabled={busy} onClick={props.onCancel}>
                        {copy(props.locale, "cancel")}
                      </Button>
                    )
                    : null}
                  <Button variant="primary" type="submit" disabled={!canSubmit}>
                    {copy(props.locale, "create.save")}
                  </Button>
                </div>
              )}
          </form>
        )}
    </ChannelShell>
  );
}
