import type { TerritoryId, UnitId } from "../engine/types";
import { dragThreshold } from "./gesture";

/**
 * Units dragged onto a place. A press on a unit card (on the map or in the
 * card's Units list) or on a place's marker becomes a drag once the pointer travels past the
 * map's own drag threshold, so a tap still ticks or opens. A finger in a list that scrolls holds
 * still a moment first, so a swipe still scrolls. While dragging, the place under the pointer is
 * read from the map's hit areas; on release over one the drop handler (the screen's, `DragLayer`)
 * gives the order. Escape, a second finger or the browser taking the pointer cancels. One drag
 * at a time, kept here so the card and the map, in different trees, share it.
 */
export interface UnitDrag {
  /** The place under the pointer, if it is one of the map's. */
  readonly over?: TerritoryId;
  readonly unitIds: readonly UnitId[];
  readonly x: number;
  readonly y: number;
}

type DropHandler = (unitIds: readonly UnitId[], territoryId: TerritoryId) => void;

/** How long a finger holds still on a card in a scrolling list before it drags. */
export const holdDelay = 350;

let current: UnitDrag | undefined;
let dropHandler: DropHandler | undefined;
let endPress: (() => void) | undefined;
const listeners = new Set<() => void>();

function publish(next: UnitDrag | undefined): void {
  current = next;
  for (const listener of listeners) listener();
}

/** The drag in progress, if any (for `useSyncExternalStore`). */
export function currentDrag(): UnitDrag | undefined {
  return current;
}

export function subscribeDrag(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether a drag has started: the map leaves the pointer alone (no pan) while one has. */
export function dragging(): boolean {
  return current !== undefined;
}

/** The screen that gives orders by drop says so; without one, presses never become drags. */
export function setDropHandler(handler: DropHandler): () => void {
  dropHandler = handler;
  return () => {
    if (dropHandler === handler) dropHandler = undefined;
  };
}

/**
 * What is under a screen point: whether the page can say (`known`), and the place of the map's
 * there, if any (a region, a marker, a stack, a pin).
 */
function hitAt(x: number, y: number): { readonly known: boolean; readonly place?: TerritoryId } {
  if (typeof document.elementFromPoint !== "function") return { known: false };
  const hit = document.elementFromPoint(x, y);
  const value =
    hit?.closest(".map-surface") == null
      ? undefined
      : hit.closest("[data-territory-id]")?.getAttribute("data-territory-id");
  return value === null || value === undefined ? { known: true } : { known: true, place: value as TerritoryId };
}

/** The place of the map's under a screen point, if any. */
export function placeAt(x: number, y: number): TerritoryId | undefined {
  return hitAt(x, y).place;
}

/** Stops the click a finished or cancelled drag would end with, so it neither ticks nor opens. */
function swallowClick(): void {
  const swallow = (event: MouseEvent): void => {
    event.stopPropagation();
    event.preventDefault();
  };
  window.addEventListener("click", swallow, { capture: true, once: true });
  window.setTimeout(() => {
    window.removeEventListener("click", swallow, { capture: true });
  }, 0);
}

/** Ends whatever press or drag is under way, dropping nothing. */
export function cancelDrag(): void {
  endPress?.();
  if (current !== undefined) publish(undefined);
}

export interface PressEvent {
  readonly clientX: number;
  readonly clientY: number;
  readonly button: number;
  readonly pointerId: number;
  readonly pointerType: string;
}

export interface PressOptions {
  /** A finger must hold still first (a list that scrolls, a map that pans). */
  readonly hold?: boolean;
  /**
   * Where the drag ended when that was not on a place of the map's, for a
   * drop target of the card's own (an order group of the place's Units).
   */
  readonly onRelease?: (unitIds: readonly UnitId[], x: number, y: number) => void;
}

/**
 * A press on something draggable. `unitIds` is asked when the drag starts (what is ticked
 * then). `hold` is for what a finger also scrolls or pans with (a card in a list, a marker on
 * the map): a finger must hold still first, so a quick swipe still scrolls or pans.
 */
export function pressUnits(event: PressEvent, unitIds: () => readonly UnitId[], options: PressOptions = {}): void {
  if (dropHandler === undefined || event.button > 0) return;
  cancelDrag();
  const start = { x: event.clientX, y: event.clientY };
  const { pointerId } = event;
  const waitForHold = options.hold === true && event.pointerType === "touch";
  let held = !waitForHold;
  let cancelled = false;
  const timer = waitForHold
    ? window.setTimeout(() => {
        held = true;
      }, holdDelay)
    : undefined;

  const begin = (x: number, y: number): void => {
    const ids = unitIds();
    if (ids.length === 0) {
      finish();
      return;
    }
    const over = placeAt(x, y);
    publish({ unitIds: ids, x, y, ...(over === undefined ? {} : { over }) });
  };
  const move = (moved: PointerEvent): void => {
    if (moved.pointerId !== pointerId) return;
    if (current === undefined) {
      if (cancelled || Math.hypot(moved.clientX - start.x, moved.clientY - start.y) <= dragThreshold) return;
      // A finger that moves before it has held still is scrolling the list.
      if (!held) {
        finish();
        return;
      }
      begin(moved.clientX, moved.clientY);
      return;
    }
    const over = placeAt(moved.clientX, moved.clientY);
    publish({ unitIds: current.unitIds, x: moved.clientX, y: moved.clientY, ...(over === undefined ? {} : { over }) });
  };
  const up = (released: PointerEvent): void => {
    if (released.pointerId !== pointerId) return;
    const drag = current;
    if (drag !== undefined || cancelled) swallowClick();
    finish();
    if (drag === undefined) return;
    publish(undefined);
    // Only on the place whose label the player last saw, and only if the pointer is still on it.
    const there = hitAt(released.clientX, released.clientY);
    if (drag.over !== undefined && (!there.known || there.place === drag.over)) dropHandler?.(drag.unitIds, drag.over);
    else if (there.place === undefined) options.onRelease?.(drag.unitIds, released.clientX, released.clientY);
  };
  const lost = (event: PointerEvent): void => {
    if (event.pointerId === pointerId) cancelDrag();
  };
  // A second finger is a pinch: the map's, not a drag.
  const another = (event: PointerEvent): void => {
    if (event.pointerId !== pointerId) cancelDrag();
  };
  const key = (pressed: KeyboardEvent): void => {
    if (pressed.key !== "Escape" || current === undefined) return;
    pressed.preventDefault();
    pressed.stopPropagation();
    cancelled = true;
    publish(undefined);
  };
  // Once dragging, a finger must not scroll the list or the page under it.
  const still = (touch: TouchEvent): void => {
    if (current !== undefined) touch.preventDefault();
  };
  const finish = (): void => {
    window.clearTimeout(timer);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", lost, true);
    window.removeEventListener("pointerdown", another, true);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("touchmove", still);
    if (endPress === finish) endPress = undefined;
  };
  // Capture, so the drag sees each move before the map does and the map can stand aside.
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", lost, true);
  window.addEventListener("pointerdown", another, true);
  window.addEventListener("keydown", key, true);
  window.addEventListener("touchmove", still, { passive: false });
  endPress = finish;
}
