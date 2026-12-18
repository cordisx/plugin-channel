import assert from "node:assert/strict";
import { test } from "node:test";
import { inspectHostedConnectionFormFooter } from "../dist/connection-form-actions.js";

test("inspectHostedConnectionFormFooter binds TDesign disabled div controls when pristine and clicks buttons when dirty", () => {
  let resetClicks = 0;
  let submitClicks = 0;

  const makeControl = ({ tagName, type, classes, attrs = {}, disabled }) => ({
    tagName,
    type,
    disabled,
    classList: { contains: token => classes.includes(token) },
    hasAttribute: name => Object.prototype.hasOwnProperty.call(attrs, name),
    getAttribute: name => (Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null),
    click() {
      if (type === "button") resetClicks += 1;
      if (type === "submit") submitClicks += 1;
    },
  });

  // TDesign renders disabled <Button> as <div type="..." class="t-button t-is-disabled">
  // when no explicit tag="button" prop is passed.
  let controls = [
    makeControl({
      tagName: "DIV",
      type: "button",
      classes: ["t-button", "t-is-disabled"],
      attrs: { type: "button", disabled: "" },
    }),
    makeControl({
      tagName: "DIV",
      type: "submit",
      classes: ["t-button", "t-is-disabled"],
      attrs: { type: "submit" },
    }),
  ];

  const matchesSelector = (control, selector) => {
    const trimmed = selector.trim();
    const typeMatch = /\[type="([^"]+)"\]/.exec(trimmed);
    if (!typeMatch || control.type !== typeMatch[1]) return false;
    if (/(?:^|\s)button\[/.test(trimmed) && control.tagName !== "BUTTON") return false;
    return true;
  };

  const footer = {
    querySelector(selector) {
      for (const candidate of selector.split(",")) {
        const found = controls.find(control => matchesSelector(control, candidate));
        if (found) return found;
      }
      return null;
    },
  };
  const rootPage = {
    hasAttribute: () => false,
    querySelector: selector => (selector.includes("cxf-form-page-footer") ? footer : null),
  };
  const seat = {
    querySelector: selector => (selector === ".cxf-form-page-root" ? rootPage : null),
  };

  const pristine = inspectHostedConnectionFormFooter(seat);
  assert.equal(pristine.bound, true);
  assert.equal(pristine.actions?.canReset, false);
  assert.equal(pristine.actions?.canSave, false);
  assert.equal(pristine.actions?.busy, false);
  pristine.actions?.onReset();
  pristine.actions?.onSave();
  assert.equal(resetClicks, 0);
  assert.equal(submitClicks, 0);

  // Once the user edits a field, TDesign swaps the controls to enabled <button> elements.
  controls = [
    makeControl({
      tagName: "BUTTON",
      type: "button",
      classes: ["t-button"],
      attrs: { type: "button" },
      disabled: false,
    }),
    makeControl({
      tagName: "BUTTON",
      type: "submit",
      classes: ["t-button"],
      attrs: { type: "submit" },
      disabled: false,
    }),
  ];

  const dirty = inspectHostedConnectionFormFooter(seat);
  assert.equal(dirty.bound, true);
  assert.equal(dirty.actions?.canReset, true);
  assert.equal(dirty.actions?.canSave, true);
  dirty.actions?.onReset();
  dirty.actions?.onSave();
  assert.equal(resetClicks, 1);
  assert.equal(submitClicks, 1);
});
