import { type JSX, lazy, Suspense } from "react";
import { useAppSelector } from "../hooks";
import { guideLive } from "../state/tutorialSlice";
import type { TutorialProps } from "./Tutorial";

const Tutorial = lazy(() => import("./Tutorial"));

/**
 * The only part of the guide the screens carry: it loads the rest (the machine, the pointer, the
 * words) the first time the guide is wanted, so a game without it never pays for it.
 */
export function TutorialLoader(props: TutorialProps): JSX.Element | null {
  const live = useAppSelector((state) => guideLive(state));
  if (!live) return null;
  return (
    <Suspense fallback={null}>
      <Tutorial {...props} />
    </Suspense>
  );
}
