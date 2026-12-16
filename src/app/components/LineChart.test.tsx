import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ProgressPoint } from "../../domain/progress";
import { LineChart } from "./LineChart";

const props = { title: "Hmotnosť", ariaLabel: "Graf hmotnosti", unit: " kg" };
const flat: ProgressPoint[] = [
  { date: "2026-11-11", value: 83 },
  { date: "2026-11-14", value: 83 }
];

describe("LineChart", () => {
  it("shows a real date and value for a single measurement and no plot until it has two", () => {
    const { rerender } = render(<LineChart {...props} compact points={[]} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("Potrebujeme aspoň 2 záznamy na vykreslenie trendu.")).toBeVisible();

    rerender(<LineChart {...props} compact points={flat.slice(0, 1)} />);
    expect(screen.getByText("83.0 kg")).toBeVisible();
    expect(screen.getByText("11. 11. 2026")).toBeVisible();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    rerender(<LineChart {...props} compact points={flat} />);
    const chart = screen.getByRole("img", { name: props.ariaLabel });
    expect(chart.querySelector(".chart-line")?.getAttribute("d"))
      .toMatch(/^M [\d.]+ ([\d.]+) L [\d.]+ \1$/);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("selects by elapsed time and returns to the latest value when the selected date leaves the range", () => {
    const points: ProgressPoint[] = [
      ...flat,
      { date: "2026-11-29", value: 82 }
    ];
    const { rerender } = render(<LineChart {...props} points={points} />);
    const chart = screen.getByRole("img", { name: props.ariaLabel });
    vi.spyOn(chart, "getBoundingClientRect").mockReturnValue(new DOMRect(30, 0, 360, 148));

    fireEvent.click(chart, { clientX: 130 });
    expect(screen.getByText("83.0 kg", { selector: ".chart-selection strong" })).toBeVisible();
    expect(screen.getByText(/14\. 11\. 2026 ·/, { selector: ".chart-selection p" })).toBeVisible();

    rerender(<LineChart {...props} points={[{ date: "2026-11-17", value: 82.5 }, points[2]]} />);
    expect(screen.getByText("82.0 kg", { selector: ".chart-selection strong" })).toBeVisible();
  });
});
