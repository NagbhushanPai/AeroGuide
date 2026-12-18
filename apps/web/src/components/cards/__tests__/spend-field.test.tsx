import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SpendField } from "../spend-field";

describe("SpendField", () => {
  it("shows a clear message and no spend input when no structured rule exists", () => {
    render(
      <SpendField
        requirement={undefined}
        id="spend"
        name="Example card"
        value="70000"
        onChange={vi.fn()}
        error={null}
        describedBy="help"
      />,
    );
    expect(
      screen.getByText("Spend requirement isn't checked for this card yet."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
