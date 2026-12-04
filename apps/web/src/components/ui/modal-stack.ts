/**
 * Top-layer native `<dialog>` stack manager for `useNativeModalDialog`.
 *
 * HTML `<dialog>.showModal()` stacks dialogs in invocation order regardless of
 * DOM source order, whereas CSS sibling selectors (`~`) reflect DOM order only.
 * Tracking the open modal LIFO stack via `data-modal-top` and
 * `data-modal-underlay` ensures backdrop blur, inner mist suppression, focus
 * trapping, and opener focus restoration always target the true topmost modal.
 */

export interface ModalDialogNode {
  readonly open: boolean;
  readonly isConnected: boolean;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  "iframe",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

const DIRECT_CONTROL_OPENER_SELECTOR = [
  "button:not([disabled])",
  "a[href]",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  '[role="button"]:not([aria-disabled="true"])',
].join(", ");

const FALLBACK_TABINDEX_OPENER_SELECTOR = '[tabindex]:not([tabindex="-1"])';

const RECENT_POINTER_WINDOW_MS = 500;

export class ModalStackManager<T extends ModalDialogNode = HTMLDialogElement> {
  private readonly stack: T[] = [];

  private pruneClosed(): void {
    for (let i = this.stack.length - 1; i >= 0; i -= 1) {
      const dialog = this.stack[i];
      if (!dialog || !dialog.isConnected || !dialog.open) {
        if (dialog) {
          this.clearAttributes(dialog);
        }
        this.stack.splice(i, 1);
      }
    }
  }

  private clearAttributes(dialog: T): void {
    dialog.removeAttribute("data-modal-top");
    dialog.removeAttribute("data-modal-underlay");
    dialog.removeAttribute("data-modal-depth");
  }

  private syncAttributes(): void {
    this.pruneClosed();
    const topIndex = this.stack.length - 1;
    for (let i = 0; i < this.stack.length; i += 1) {
      const dialog = this.stack[i];
      if (!dialog) {
        continue;
      }
      dialog.setAttribute("data-modal-depth", String(i + 1));
      if (i === topIndex) {
        dialog.setAttribute("data-modal-top", "true");
        dialog.removeAttribute("data-modal-underlay");
      } else {
        dialog.removeAttribute("data-modal-top");
        dialog.setAttribute("data-modal-underlay", "true");
      }
    }
  }

  register(dialog: T): void {
    const existingIndex = this.stack.indexOf(dialog);
    if (existingIndex !== -1) {
      this.stack.splice(existingIndex, 1);
    }
    this.stack.push(dialog);
    this.syncAttributes();
  }

  unregister(dialog: T): void {
    const existingIndex = this.stack.indexOf(dialog);
    if (existingIndex !== -1) {
      this.stack.splice(existingIndex, 1);
    }
    this.clearAttributes(dialog);
    this.syncAttributes();
  }

  getTop(): T | null {
    this.syncAttributes();
    return this.stack[this.stack.length - 1] ?? null;
  }

  isTop(dialog: T): boolean {
    return this.getTop() === dialog;
  }

  size(): number {
    this.syncAttributes();
    return this.stack.length;
  }

  reset(): void {
    for (const dialog of this.stack) {
      this.clearAttributes(dialog);
    }
    this.stack.length = 0;
  }
}

export const modalStack = new ModalStackManager<HTMLDialogElement>();

interface RecentPointerOpener {
  readonly element: HTMLElement;
  readonly timestamp: number;
}

let recentPointerOpener: RecentPointerOpener | null = null;
let pointerTrackerInstalled = false;

function resolvePointerOpener(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) {
    return null;
  }
  const directControl = target.closest<HTMLElement>(DIRECT_CONTROL_OPENER_SELECTOR);
  if (directControl) {
    return directControl;
  }
  // Clickable table rows open detail drawers; prefer the row's semantic dialog trigger
  // button over an ancestor scrollable container with tabindex="0".
  const clickableRow = target.closest<HTMLElement>("tr.erp-row-clickable");
  if (clickableRow) {
    const rowTrigger = clickableRow.querySelector<HTMLElement>(
      'button[aria-haspopup="dialog"]:not([disabled])',
    );
    if (rowTrigger) {
      return rowTrigger;
    }
  }
  return target.closest<HTMLElement>(FALLBACK_TABINDEX_OPENER_SELECTOR);
}

export function ensureModalPointerTracker(): void {
  if (pointerTrackerInstalled || typeof document === "undefined") {
    return;
  }
  pointerTrackerInstalled = true;
  document.addEventListener(
    "pointerdown",
    (event) => {
      const opener = resolvePointerOpener(event.target);
      if (opener) {
        recentPointerOpener = { element: opener, timestamp: Date.now() };
      }
    },
    { capture: true, passive: true },
  );
}

function isUsableOpener(
  element: HTMLElement | null,
  openingDialog: HTMLDialogElement,
  currentTopModal: HTMLDialogElement | null,
): element is HTMLElement {
  if (
    !element ||
    !element.isConnected ||
    element === document.body ||
    element === document.documentElement ||
    openingDialog.contains(element)
  ) {
    return false;
  }
  if (currentTopModal && !currentTopModal.contains(element)) {
    return false;
  }
  return true;
}

/**
 * Captures the control that triggered a modal before `showModal()` runs.
 * Handles both keyboard activation (`document.activeElement`) and macOS
 * Safari/WebKit mouse clicks on `<button>` elements (which do not move
 * `document.activeElement` by default).
 */
export function captureModalOpener(openingDialog: HTMLDialogElement): HTMLElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  const currentTop = modalStack.getTop();
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const activeUsable = isUsableOpener(active, openingDialog, currentTop);

  const pointerFresh =
    recentPointerOpener !== null &&
    Date.now() - recentPointerOpener.timestamp <= RECENT_POINTER_WINDOW_MS;
  const pointerEl = pointerFresh ? recentPointerOpener!.element : null;
  const pointerUsable = isUsableOpener(pointerEl, openingDialog, currentTop);

  if (pointerUsable && (!activeUsable || active !== pointerEl)) {
    return pointerEl;
  }
  if (activeUsable) {
    return active;
  }
  return null;
}

function isElementVisibleForFocus(element: HTMLElement): boolean {
  if (!element.isConnected || element.hasAttribute("hidden")) {
    return false;
  }
  if (element.closest("[inert]")) {
    return false;
  }
  const style = window.getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden") {
    return false;
  }
  return element.getClientRects().length > 0;
}

export function getFocusableElements(container: HTMLDialogElement): HTMLElement[] {
  const candidates = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  const focusables: HTMLElement[] = [];
  for (const el of candidates) {
    const closestDialog = el.closest("dialog");
    if (closestDialog && closestDialog !== container) {
      continue;
    }
    if (!isElementVisibleForFocus(el)) {
      continue;
    }
    focusables.push(el);
  }
  return focusables;
}

export function focusModalEntry(dialog: HTMLDialogElement): void {
  if (typeof document === "undefined") {
    return;
  }
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== dialog && dialog.contains(active)) {
    return;
  }
  const focusables = getFocusableElements(dialog);
  const explicitAutoFocus = focusables.find((el) => el.hasAttribute("autofocus"));
  const target = explicitAutoFocus ?? focusables[0];
  if (target) {
    target.focus({ preventScroll: true });
    return;
  }
  if (!dialog.hasAttribute("tabindex")) {
    dialog.setAttribute("tabindex", "-1");
  }
  dialog.focus({ preventScroll: true });
}

export function restoreModalOpener(opener: HTMLElement | null): boolean {
  if (typeof document === "undefined" || !opener || !opener.isConnected) {
    return false;
  }
  if (opener.hasAttribute("disabled") || opener.getAttribute("aria-disabled") === "true") {
    return false;
  }
  const currentTop = modalStack.getTop();
  if (currentTop && !currentTop.contains(opener)) {
    return false;
  }
  if (!isElementVisibleForFocus(opener)) {
    return false;
  }
  opener.focus({ preventScroll: true });
  return document.activeElement === opener;
}

export interface TabCandidate {
  readonly tagName: string;
  readonly type?: string;
  readonly name?: string;
  readonly checked?: boolean;
}

/**
 * Collapses native named radio groups to a single tab stop (the checked radio
 * if one exists, otherwise the first radio in the group), matching standard
 * browser Tab semantics while traversing every control deterministically
 * (including `<button>` and `<input type="checkbox">` on macOS Safari/WebKit).
 */
export function filterTabbableFocusables<T extends TabCandidate>(candidates: readonly T[]): T[] {
  const checkedRadioByName = new Map<string, T>();
  for (const el of candidates) {
    if (el.tagName.toUpperCase() === "INPUT" && el.type === "radio" && el.name && el.checked) {
      checkedRadioByName.set(el.name, el);
    }
  }

  const seenRadioGroups = new Set<string>();
  const result: T[] = [];
  for (const el of candidates) {
    if (el.tagName.toUpperCase() === "INPUT" && el.type === "radio" && el.name) {
      const checkedPeer = checkedRadioByName.get(el.name);
      if (checkedPeer) {
        if (el !== checkedPeer) {
          continue;
        }
      } else {
        if (seenRadioGroups.has(el.name)) {
          continue;
        }
        seenRadioGroups.add(el.name);
      }
    }
    result.push(el);
  }
  return result;
}

/**
 * Resolves the next focus target for a deterministic Tab / Shift+Tab step
 * inside the topmost modal dialog.
 */
export function resolveNextTabTarget<T>(
  tabbables: readonly T[],
  activeElement: T | null,
  shiftKey: boolean,
): T | null {
  if (tabbables.length === 0) {
    return null;
  }
  if (tabbables.length === 1) {
    return tabbables[0] ?? null;
  }
  const activeIndex = activeElement !== null ? tabbables.indexOf(activeElement) : -1;
  if (activeIndex === -1) {
    return shiftKey ? (tabbables[tabbables.length - 1] ?? null) : (tabbables[0] ?? null);
  }
  const nextIndex = shiftKey
    ? (activeIndex - 1 + tabbables.length) % tabbables.length
    : (activeIndex + 1) % tabbables.length;
  return tabbables[nextIndex] ?? null;
}

export function handleModalFocusTrapKeyDown(
  event: { readonly key: string; readonly shiftKey: boolean; preventDefault: () => void },
  dialog: HTMLDialogElement,
): boolean {
  if (event.key !== "Tab" || !modalStack.isTop(dialog)) {
    return false;
  }
  const tabbables = filterTabbableFocusables(getFocusableElements(dialog));
  if (tabbables.length === 0) {
    event.preventDefault();
    if (!dialog.hasAttribute("tabindex")) {
      dialog.setAttribute("tabindex", "-1");
    }
    dialog.focus({ preventScroll: true });
    return true;
  }

  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const activeInTabbables = active && dialog.contains(active) ? active : null;
  const nextTarget = resolveNextTabTarget(tabbables, activeInTabbables, event.shiftKey);
  if (!nextTarget) {
    return false;
  }
  // Explicitly manage every Tab / Shift+Tab step inside the topmost modal so
  // macOS Safari/WebKit (without Full Keyboard Access) never skips checkboxes
  // or action buttons and escapes focus to `document.body`.
  event.preventDefault();
  nextTarget.focus();
  return true;
}
