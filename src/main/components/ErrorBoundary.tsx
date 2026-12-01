import { Component, type ErrorInfo, type ReactNode } from "react";
// A class component cannot use hooks: it reads the words when it renders.
import { t } from "../i18n";
import "../i18n/en/app";

interface ErrorBoundaryProps {
  readonly children: ReactNode;
  readonly onError: (message: string) => void;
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
    this.props.onError(`Something went wrong: ${error.message}`);
    console.error(error, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="screen card-screen" aria-labelledby="error-title">
        <p className="screen-kicker">{t("app.error.kicker")}</p>
        <h1 id="error-title">{t("app.error.title")}</h1>
        <p className="screen-copy">{t("app.error.copy")}</p>
        <button
          onClick={() => {
            this.setState({ failed: false });
            this.props.onReset();
          }}
          type="button"
        >
          {t("app.error.home")}
        </button>
      </main>
    );
  }
}
