import type { JSX } from "react";
import type { Mark } from "../../presentation/screens/manifest/model";

/** One small picture for each mark, drawn in the text's colour on a 24-unit grid: the shape that tells the marks apart without colour. */
const paths: Readonly<Record<Mark, string>> = {
  active: "M6 3h12M6 21h12M7 3c0 5 10 6 10 9s-10 4-10 9M17 3c0 5-10 6-10 9s10 4 10 9",
  closed: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.6 5.6l12.8 12.8",
  done: "M4 12.5l5 5L20 6.5",
  locked: "M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  open: "M4 12h15M13 6l6 6-6 6",
  paused: "M8 5v14M16 5v14",
  planned: "M7 4v16l12-8z",
  taken: "M5 21V4h11l-2 4 2 4H5"
};

/** Decorative: the word beside it says the same. */
export function MarkIcon({ mark }: { readonly mark: Mark }): JSX.Element {
  return (
    <svg aria-hidden="true" className="manifest-icon" data-mark={mark} focusable="false" viewBox="0 0 24 24">
      <path d={paths[mark]} />
    </svg>
  );
}
