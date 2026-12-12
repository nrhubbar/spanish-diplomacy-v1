// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LoadingText, loadingBase } from "../../main/components/LoadingText";
import { t } from "../../main/i18n";
import "../../main/i18n/en/home";
import "../../main/i18n/en/online";

afterEach(cleanup);

describe("LoadingText", () => {
  it("drops the sentence's full stop and any ellipsis, since the dots are drawn here", () => {
    expect(loadingBase(t("home.loading.board"))).toBe(t("home.loading.board").replace(/\.$/u, ""));
    expect(loadingBase("Loading…")).toBe("Loading");
    expect(loadingBase("Loading...")).toBe("Loading");
    expect(loadingBase(t("online.lobby.loading"))).toBe(t("online.lobby.loading"));
  });

  it("is spoken as the sentence with an ellipsis, once, and draws the dots and the still ellipsis for the stylesheet to choose", () => {
    const { container } = render(<LoadingText text={t("online.lobby.loading")} />);
    expect(screen.getByText(`${t("online.lobby.loading")}…`)).toHaveClass("visually-hidden");
    const drawn = container.querySelector("[aria-hidden='true']")!;
    expect(drawn.textContent).toContain(t("online.lobby.loading"));
    expect(drawn.querySelectorAll(".loading-dots > span")).toHaveLength(3);
    expect(drawn.querySelector(".loading-still")?.textContent).toBe("…");
  });
});
