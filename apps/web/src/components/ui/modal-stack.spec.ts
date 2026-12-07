import { describe, expect, it } from "vitest";
import {
  filterTabbableFocusables,
  ModalStackManager,
  resolveNextTabTarget,
  type ModalDialogNode,
  type TabCandidate,
} from "./modal-stack";
import { shouldIgnoreDialogCloseEvent } from "./use-native-modal-dialog";

class FakeDialog implements ModalDialogNode {
  open = true;
  isConnected = true;
  readonly attributes = new Map<string, string>();

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
}

describe("ModalStackManager", () => {
  it("marks a single open modal as top without underlay", () => {
    const manager = new ModalStackManager<FakeDialog>();
    const drawer = new FakeDialog();

    manager.register(drawer);

    expect(manager.size()).toBe(1);
    expect(manager.getTop()).toBe(drawer);
    expect(manager.isTop(drawer)).toBe(true);
    expect(drawer.attributes.get("data-modal-top")).toBe("true");
    expect(drawer.attributes.has("data-modal-underlay")).toBe(false);
    expect(drawer.attributes.get("data-modal-depth")).toBe("1");
  });

  it("tracks LIFO stacking order regardless of DOM order and restores underlying drawer on unwind", () => {
    const manager = new ModalStackManager<FakeDialog>();
    const drawer = new FakeDialog();
    const creditsModal = new FakeDialog();
    const portalModal = new FakeDialog();

    // Drawer opens first
    manager.register(drawer);
    // Child modal opens on top of drawer
    manager.register(creditsModal);

    expect(manager.size()).toBe(2);
    expect(manager.isTop(creditsModal)).toBe(true);
    expect(manager.isTop(drawer)).toBe(false);
    expect(creditsModal.attributes.get("data-modal-top")).toBe("true");
    expect(creditsModal.attributes.has("data-modal-underlay")).toBe(false);
    expect(creditsModal.attributes.get("data-modal-depth")).toBe("2");
    expect(drawer.attributes.has("data-modal-top")).toBe(false);
    expect(drawer.attributes.get("data-modal-underlay")).toBe("true");
    expect(drawer.attributes.get("data-modal-depth")).toBe("1");

    // Child modal closes -> drawer returns to topmost state
    creditsModal.open = false;
    manager.unregister(creditsModal);

    expect(manager.size()).toBe(1);
    expect(manager.isTop(drawer)).toBe(true);
    expect(creditsModal.attributes.size).toBe(0);
    expect(drawer.attributes.get("data-modal-top")).toBe("true");
    expect(drawer.attributes.has("data-modal-underlay")).toBe(false);
    expect(drawer.attributes.get("data-modal-depth")).toBe("1");

    // Second child modal opens over the still-open drawer
    manager.register(portalModal);
    expect(manager.size()).toBe(2);
    expect(manager.isTop(portalModal)).toBe(true);
    expect(drawer.attributes.get("data-modal-underlay")).toBe("true");

    // Unwind both completely
    portalModal.open = false;
    manager.unregister(portalModal);
    drawer.open = false;
    manager.unregister(drawer);

    expect(manager.size()).toBe(0);
    expect(manager.getTop()).toBeNull();
    expect(drawer.attributes.size).toBe(0);
    expect(portalModal.attributes.size).toBe(0);
  });

  it("automatically prunes closed or disconnected dialogs and promotes the remaining top modal", () => {
    const manager = new ModalStackManager<FakeDialog>();
    const baseDrawer = new FakeDialog();
    const nestedModal = new FakeDialog();

    manager.register(baseDrawer);
    manager.register(nestedModal);

    // Simulate abrupt unmount without explicit unregister
    nestedModal.isConnected = false;

    expect(manager.getTop()).toBe(baseDrawer);
    expect(manager.size()).toBe(1);
    expect(nestedModal.attributes.size).toBe(0);
    expect(baseDrawer.attributes.get("data-modal-top")).toBe("true");
    expect(baseDrawer.attributes.has("data-modal-underlay")).toBe(false);
  });

  it("re-promotes an already registered dialog to the top without duplicating entries", () => {
    const manager = new ModalStackManager<FakeDialog>();
    const first = new FakeDialog();
    const second = new FakeDialog();

    manager.register(first);
    manager.register(second);
    manager.register(first);

    expect(manager.size()).toBe(2);
    expect(manager.getTop()).toBe(first);
    expect(first.attributes.get("data-modal-top")).toBe("true");
    expect(first.attributes.get("data-modal-depth")).toBe("2");
    expect(second.attributes.get("data-modal-underlay")).toBe("true");
    expect(second.attributes.get("data-modal-depth")).toBe("1");
  });
});

describe("Modal deterministic Tab focus cycling (WebKit/Safari safe)", () => {
  interface FakeControl extends TabCandidate {
    readonly id: string;
  }

  it("cycles through middle inputs, checkboxes, and action buttons on Tab and Shift+Tab without skipping", () => {
    const controls: FakeControl[] = [
      { id: "portal-phone", tagName: "INPUT", type: "text" },
      { id: "portal-passcode", tagName: "INPUT", type: "password" },
      { id: "portal-email", tagName: "INPUT", type: "email" },
      { id: "portal-active", tagName: "INPUT", type: "checkbox" },
      { id: "portal-cancel", tagName: "BUTTON", type: "button" },
      { id: "portal-save", tagName: "BUTTON", type: "submit" },
    ];
    const tabbables = filterTabbableFocusables(controls);
    expect(tabbables.map((c) => c.id)).toEqual([
      "portal-phone",
      "portal-passcode",
      "portal-email",
      "portal-active",
      "portal-cancel",
      "portal-save",
    ]);

    // Advancing from middle email input must move explicitly to checkbox (not escape in WebKit)
    expect(resolveNextTabTarget(tabbables, controls[2]!, false)?.id).toBe("portal-active");
    expect(resolveNextTabTarget(tabbables, controls[3]!, false)?.id).toBe("portal-cancel");
    expect(resolveNextTabTarget(tabbables, controls[4]!, false)?.id).toBe("portal-save");
    // Wrap forward from last -> first
    expect(resolveNextTabTarget(tabbables, controls[5]!, false)?.id).toBe("portal-phone");
    // Reverse Shift+Tab wraps first -> last and steps cleanly across buttons & checkbox
    expect(resolveNextTabTarget(tabbables, controls[0]!, true)?.id).toBe("portal-save");
    expect(resolveNextTabTarget(tabbables, controls[5]!, true)?.id).toBe("portal-cancel");
    expect(resolveNextTabTarget(tabbables, controls[4]!, true)?.id).toBe("portal-active");
    expect(resolveNextTabTarget(tabbables, controls[3]!, true)?.id).toBe("portal-email");
    // Out-of-list / dialog focus entry recovers cleanly
    expect(resolveNextTabTarget(tabbables, null, false)?.id).toBe("portal-phone");
    expect(resolveNextTabTarget(tabbables, null, true)?.id).toBe("portal-save");
  });

  it("collapses named radio groups to the checked radio (or first radio if none checked)", () => {
    const controls: FakeControl[] = [
      { id: "r-a1", tagName: "INPUT", type: "radio", name: "mode", checked: false },
      { id: "r-a2", tagName: "INPUT", type: "radio", name: "mode", checked: true },
      { id: "r-a3", tagName: "INPUT", type: "radio", name: "mode", checked: false },
      { id: "r-b1", tagName: "INPUT", type: "radio", name: "tier", checked: false },
      { id: "r-b2", tagName: "INPUT", type: "radio", name: "tier", checked: false },
      { id: "submit", tagName: "BUTTON", type: "submit" },
    ];
    const tabbables = filterTabbableFocusables(controls);
    expect(tabbables.map((c) => c.id)).toEqual(["r-a2", "r-b1", "submit"]);
  });

  it("keeps focus locked on a single-control modal", () => {
    const single: FakeControl[] = [{ id: "close", tagName: "BUTTON", type: "button" }];
    expect(resolveNextTabTarget(single, single[0]!, false)?.id).toBe("close");
    expect(resolveNextTabTarget(single, single[0]!, true)?.id).toBe("close");
  });
});

describe("shouldIgnoreDialogCloseEvent (React Strict Mode & dynamic mount safety)", () => {
  it("ignores stale queued close events when Strict Mode remount has already re-opened the dialog", () => {
    expect(shouldIgnoreDialogCloseEvent({ open: true, isConnected: true }, true)).toBe(true);
  });

  it("ignores close events emitted after component unmount or DOM detachment", () => {
    expect(shouldIgnoreDialogCloseEvent({ open: false, isConnected: true }, false)).toBe(true);
    expect(shouldIgnoreDialogCloseEvent({ open: false, isConnected: false }, true)).toBe(true);
  });

  it("processes genuine user Escape, backdrop, and cancel closes on a mounted closed dialog", () => {
    expect(shouldIgnoreDialogCloseEvent({ open: false, isConnected: true }, true)).toBe(false);
  });
});
