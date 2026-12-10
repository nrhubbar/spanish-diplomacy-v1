// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Fold } from "../../main/components/Fold";
import { LineIcon } from "../../main/components/LineIcon";
import { NatoMarker } from "../../main/components/NatoMarker";
import { RoleBadge } from "../../main/components/RoleBadge";

afterEach(cleanup);

describe("Revision 2 shared pieces", () => {
  it("a fold is closed unless asked open, and shows its count only when given", () => {
    const { container } = render(
      <>
        <Fold section="units" title="Units" count={3} open>
          <p>inside</p>
        </Fold>
        <Fold section="build" title="Build">
          <p>hidden</p>
        </Fold>
      </>
    );
    const [units, build] = Array.from(container.querySelectorAll("details"));
    expect(units).toHaveAttribute("open");
    expect(units).toHaveAttribute("data-section", "units");
    expect(units?.querySelector(".fold-count")).toHaveTextContent("3");
    expect(build).not.toHaveAttribute("open");
    expect(build?.querySelector(".fold-count")).toBeNull();
  });

  it("a line icon is spoken only when it has a label", () => {
    const { container } = render(
      <>
        <LineIcon label="Attack" name="attack">
          <path d="M0 0" />
        </LineIcon>
        <LineIcon name="move">
          <path d="M0 0" />
        </LineIcon>
      </>
    );
    expect(screen.getByRole("img", { name: "Attack" })).toHaveAttribute("data-icon", "attack");
    expect(container.querySelector("[data-icon='move']")).toHaveAttribute("aria-hidden", "true");
  });

  it("a NATO marker draws its sign in the side's colour, or an empty frame", () => {
    const { container } = render(
      <>
        <NatoMarker color="#c33" symbol="infantry" />
        <NatoMarker />
      </>
    );
    const [marked, blank] = Array.from(container.querySelectorAll("svg"));
    expect(marked).toHaveAttribute("data-symbol", "infantry");
    expect(marked?.getAttribute("style")).toContain("--marker-fill: #c33");
    expect(blank?.querySelector(".nato-sign")).toBeNull();
  });

  it("a role badge says Attacker or Defender beside the attack or defence icon (Revision 4, item 7)", () => {
    const { container } = render(
      <>
        <RoleBadge role="attacker" />
        <RoleBadge role="defender" />
      </>
    );
    const [attacker, defender] = Array.from(container.querySelectorAll(".role-badge"));
    expect(attacker).toHaveTextContent("Attacker");
    expect(attacker?.querySelector('[data-icon="attack"]')).not.toBeNull();
    expect(defender).toHaveTextContent("Defender");
    expect(defender?.querySelector('[data-icon="defence"]')).not.toBeNull();
  });
});
