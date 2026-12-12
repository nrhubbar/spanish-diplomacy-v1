import type { JSX } from "react";

/** The sentence without its full stop or ellipsis: the dots are the component's to draw. */
export function loadingBase(text: string): string {
  return text.replace(/[.…\s]+$/u, "");
}

/**
 * A loading sentence with dots that cycle `.`, `..`, `...` (the stylesheet animates them; under
 * reduced motion it shows a still `…`). Screen readers get the sentence with `…`, once.
 */
export function LoadingText({ text }: { readonly text: string }): JSX.Element {
  const base = loadingBase(text);
  return (
    <span className="loading-text">
      <span className="visually-hidden">{`${base}…`}</span>
      <span aria-hidden="true">
        {base}
        <span className="loading-dots">
          <span>.</span>
          <span>.</span>
          <span>.</span>
        </span>
        <span className="loading-still">…</span>
      </span>
    </span>
  );
}
