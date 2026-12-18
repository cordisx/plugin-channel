import type { ChannelManagerFormMountResultV1 } from "@cordisx/protocol/channel-manager/v7";
import type { ChannelManagerV8 } from "@cordisx/protocol/channel-manager/v8";
import { useEffect, useRef, useState } from "cordisx/react";
import { Button, EmptyState } from "cordisx/ui";
import { inspectHostedConnectionFormFooter } from "../connection-form-actions.js";
import { mountConnectionFormWithRetry } from "../connection-form-mount.js";
import { copy } from "../locales.js";
import { notifyResult } from "../notifications.js";
import type { ChannelPageProps } from "../page-types.js";

/** Empty body seat. Host owns all five fields, one draft and one transaction. */
export function ChannelConnectionConfigurationForm(props: ChannelPageProps & { readonly connectionToken: string }) {
  const target = useRef<HTMLDivElement>(null);
  const [unavailable, setUnavailable] = useState<string>();
  const [headerBound, setHeaderBound] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const onFormActionsChangeRef = useRef(props.onFormActionsChange);
  onFormActionsChangeRef.current = props.onFormActionsChange;

  useEffect(() => {
    const manager = props.manager as ChannelManagerV8;
    const seat = target.current;
    if (!seat) return;
    const lifetime = new AbortController();
    let handle: ChannelManagerFormMountResultV1 | undefined;
    let observer: MutationObserver | undefined;

    const syncHeaderActions = () => {
      if (lifetime.signal.aborted) return;
      const report = onFormActionsChangeRef.current;
      if (!report) {
        setHeaderBound(false);
        return;
      }
      const binding = inspectHostedConnectionFormFooter(seat);
      setHeaderBound(binding.bound);
      if (binding.bound) report(binding.actions);
    };

    if (onFormActionsChangeRef.current && typeof MutationObserver === "function") {
      observer = new MutationObserver(() => syncHeaderActions());
      observer.observe(seat, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["disabled", "aria-disabled", "aria-busy", "class", "hidden"],
      });
    }

    void mountConnectionFormWithRetry(
      options => manager.mountConnectionConfigurationForm(props.connectionToken, seat, options),
      {
        signal: lifetime.signal,
        onResult: outcome => {
          // The Host shows this validation beside the tenant field; a second
          // floating error would obscure the form's retry controls.
          if (!lifetime.signal.aborted && !(outcome.status === "rejected" && outcome.code === "TENANT_MISMATCH")) {
            notifyResult(props, "connection.update", outcome.status === "applied", outcome.code);
          }
        },
      },
    ).then(result => {
      handle = result;
      if (lifetime.signal.aborted) {
        if (result?.status === "mounted") result.dispose();
        return;
      }
      const errorCode = result?.status === "unavailable"
        ? (/^[A-Z0-9_]{1,80}$/u.test(result.code) ? result.code : "FORM_UNAVAILABLE")
        : undefined;
      setUnavailable(errorCode);
      if (errorCode !== undefined) {
        setHeaderBound(false);
        onFormActionsChangeRef.current?.(undefined);
      } else {
        syncHeaderActions();
      }
    });
    return () => {
      lifetime.abort();
      observer?.disconnect();
      setHeaderBound(false);
      onFormActionsChangeRef.current?.(undefined);
      if (handle?.status === "mounted") handle.dispose();
    };
  }, [props.manager, props.connectionToken, attempt]);

  return (
    <>
      {unavailable
        ? (
          <EmptyState
            title={copy(props.locale, "configuration.form-unavailable")}
            action={
              <Button
                onClick={() => {
                  setUnavailable(undefined);
                  setAttempt(value => value + 1);
                }}
              >
                {copy(props.locale, "configuration.retry")}
              </Button>
            }
          />
        )
        : null}
      <div
        ref={target}
        data-channel-connection-form-seat="true"
        data-header-actions-bound={headerBound ? "true" : undefined}
        data-channel-form-error={unavailable}
      />
    </>
  );
}
