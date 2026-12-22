import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TreeOverviewButton } from "./TreeOverviewButton";

afterEach(() => cleanup());

describe("TreeOverviewButton (MFW-173)", () => {
  it("TO1 a named 44 px toggle", () => {
    const onToggle = vi.fn();
    const { rerender } = render(<TreeOverviewButton open={false} onToggle={onToggle} />);
    const button = screen.getByRole("button", { name: "ดูต้นไม้ทั้งต้น" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button).toHaveClass("min-h-11", "min-w-11");
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);
    rerender(<TreeOverviewButton open onToggle={onToggle} />);
    expect(button).toHaveAttribute("aria-pressed", "true");
  });
});
