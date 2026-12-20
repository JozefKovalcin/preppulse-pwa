import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandMark } from "./BrandMark";

describe("BrandMark", () => {
  it("renders adaptive inline SVG monogram P and pulse with CSS variables", () => {
    const { container } = render(<BrandMark />);
    const wrapper = container.querySelector(".brand-mark");
    expect(wrapper).toBeInTheDocument();
    expect(wrapper).toHaveAttribute("aria-hidden", "true");

    const svg = wrapper?.querySelector("svg");
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute("viewBox", "0 0 512 512");

    const paths = svg?.querySelectorAll("path") ?? [];
    expect(paths).toHaveLength(2);
    expect(paths[0]).toHaveAttribute(
      "d",
      "M 104 366 V 146 H 178 C 216 146 240 170 240 206 C 240 242 216 266 178 266 H 104"
    );
    expect(paths[0]).toHaveAttribute("stroke", "var(--text-primary)");
    expect(paths[0]).toHaveAttribute("stroke-width", "38");
    expect(paths[0]).toHaveAttribute("stroke-linecap", "square");

    expect(paths[1]).toHaveAttribute(
      "d",
      "M 244 294 H 274 L 292 328 L 324 174 L 356 366 L 382 266 L 400 294 H 416"
    );
    expect(paths[1]).toHaveAttribute("stroke", "var(--accent-forest)");
    expect(paths[1]).toHaveAttribute("stroke-width", "26");
    expect(paths[1]).toHaveAttribute("stroke-linecap", "round");

    const circle = svg?.querySelector("circle");
    expect(circle).toBeInTheDocument();
    expect(circle).toHaveAttribute("cx", "418");
    expect(circle).toHaveAttribute("cy", "294");
    expect(circle).toHaveAttribute("r", "16");
    expect(circle).toHaveAttribute("fill", "var(--accent-forest)");
  });
});
