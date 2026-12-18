export interface DetailFormActions {
  readonly canReset: boolean;
  readonly canSave: boolean;
  readonly busy: boolean;
  readonly onReset: () => void;
  readonly onSave: () => void;
}

export interface HostedConnectionFormFooterBinding {
  readonly bound: boolean;
  readonly actions: DetailFormActions | undefined;
}

interface ButtonLike {
  readonly disabled?: boolean;
  readonly form?: { readonly requestSubmit?: () => void } | null;
  readonly classList?: { readonly contains: (token: string) => boolean };
  hasAttribute?(name: string): boolean;
  getAttribute(name: string): string | null;
  click(): void;
}

interface ElementLike {
  hasAttribute?(name: string): boolean;
  querySelector(selector: string): unknown;
}

function isButtonDisabled(button: ButtonLike): boolean {
  return button.disabled === true
    || button.hasAttribute?.("disabled") === true
    || button.getAttribute("disabled") !== null
    || button.getAttribute("aria-disabled") === "true"
    || button.classList?.contains("t-is-disabled") === true;
}

function isButtonBusy(button: ButtonLike): boolean {
  return button.classList?.contains("t-is-loading") === true
    || button.getAttribute("aria-busy") === "true";
}

function queryFooterActionControl(footer: ElementLike, type: "button" | "submit"): ButtonLike | null {
  // TDesign renders disabled <Button> controls as <div type="..." class="t-button t-is-disabled">
  // when no explicit tag is set, so match by [type="..."] instead of requiring a <button> tag.
  return (
    footer.querySelector(`.cxf-form-action-buttons [type="${type}"]`)
      ?? footer.querySelector(`[type="${type}"]`)
  ) as ButtonLike | null;
}

/**
 * Inspects a Host-mounted ChannelConnectionForm root footer so the detail pane
 * header can mirror its Undo/Save buttons without mutating Host-owned DOM nodes.
 */
export function inspectHostedConnectionFormFooter(seat: ElementLike | null): HostedConnectionFormFooterBinding {
  if (!seat) return { bound: false, actions: undefined };
  const rootPage = (seat.querySelector(".cxf-form-page-root") as ElementLike | null) ?? seat;
  // When a nested Host subpage is open, keep root actions inactive until returning to the root form.
  if (rootPage !== seat && rootPage.hasAttribute?.("hidden") === true) {
    return { bound: true, actions: undefined };
  }
  const footer = (rootPage.querySelector(":scope > .cxf-form-page > .cxf-form-page-footer")
    ?? rootPage.querySelector(".cxf-form-page-footer")) as ElementLike | null;
  if (!footer) return { bound: false, actions: undefined };

  const resetButton = queryFooterActionControl(footer, "button");
  const submitButton = queryFooterActionControl(footer, "submit");
  if (!submitButton) return { bound: false, actions: undefined };

  const busy = isButtonBusy(submitButton);
  const canReset = resetButton !== null && !isButtonDisabled(resetButton) && !busy;
  const canSave = !isButtonDisabled(submitButton) && !busy;

  return {
    bound: true,
    actions: {
      canReset,
      canSave,
      busy,
      onReset: () => {
        if (!resetButton || isButtonDisabled(resetButton)) return;
        resetButton.click();
      },
      onSave: () => {
        if (isButtonDisabled(submitButton)) return;
        if (submitButton.form && typeof submitButton.form.requestSubmit === "function") {
          submitButton.form.requestSubmit();
        } else {
          submitButton.click();
        }
      },
    },
  };
}
