import { Component, type ErrorInfo, type ReactNode } from "react";
// A class component cannot use hooks: it reads the words when it renders.
import { t } from "../i18n";
import "../i18n/en/home";
import { LucideIcon } from "./icons/lucide";

interface ErrorBoundaryProps {
  readonly children: ReactNode;
  /** Told that a screen failed; the error itself goes to the console, never to the player. */
  readonly onError: () => void;
  readonly onReset: () => void;
}

interface ErrorBoundaryState {
  readonly failed: boolean;
}

/** Catches render errors, reports them to the notification shelf, and offers a way home. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // An error's message is the code's own (an internal id, a rule's name): the player reads a plain sentence.
    this.props.onError();
    console.error(error, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="screen card-screen" aria-labelledby="error-title">
        <p className="screen-kicker">{t("home.error.kicker")}</p>
        <h1 id="error-title">{t("home.error.title")}</h1>
        <p className="screen-copy">{t("home.error.copy")}</p>
        <button
          className="with-icon"
          onClick={() => {
            this.setState({ failed: false });
            this.props.onReset();
          }}
          type="button"
        >
          <LucideIcon name="house" />
          {t("home.error.home")}
        </button>
      </main>
    );
  }
}
