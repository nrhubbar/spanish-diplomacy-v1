import { useLayoutEffect, useRef } from "react";

/**
 * Keeps a pressed control where it was on the screen through the change its press makes (Revision
 * 2: the Recruit list doesn't move under the hand). Revision 3 put the queue above the list, so an
 * order can add a queue row above the control; the card's scroll then takes up what it added.
 * Call the returned function with the control before dispatching.
 */
export function useHoldStill(): (control: Element) => void {
  const held = useRef<{ readonly control: Element; readonly top: number } | undefined>(undefined);
  useLayoutEffect(() => {
    const hold = held.current;
    if (hold === undefined) return;
    held.current = undefined;
    const scroller = hold.control.closest(".card-body");
    const moved = hold.control.getBoundingClientRect().top - hold.top;
    if (scroller !== null && moved !== 0) scroller.scrollTop += moved;
  });
  return (control) => { held.current = { control, top: control.getBoundingClientRect().top }; };
}
