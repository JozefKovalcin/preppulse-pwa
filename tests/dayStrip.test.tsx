import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { DayStrip } from "../src/app/components/DayStrip";
import type { LocalDate } from "../src/domain/types";

function Harness({
  today,
  initialSelected,
  loggedDates
}: {
  today: LocalDate;
  initialSelected: LocalDate;
  loggedDates: ReadonlySet<LocalDate>;
}) {
  const [selected, setSelected] = useState<LocalDate>(initialSelected);
  return (
    <DayStrip
      today={today}
      selectedDate={selected}
      onSelectDate={setSelected}
      loggedDates={loggedDates}
      inputId="test-date-picker"
      inputLabel="Dátum záznamu"
      loggedAriaSuffix="záznam uložený"
      emptyAriaSuffix="bez záznamu"
    />
  );
}

describe("DayStrip", () => {
  it("renders a rolling 7-day window ending on today so Sunday is 1 tap away on Monday", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        today="2026-12-28"
        initialSelected="2026-12-28"
        loggedDates={new Set<LocalDate>(["2026-12-27", "2026-12-25"])}
      />
    );

    const sundayBtn = screen.getByRole("button", {
      name: /nedeľa 27\. 12\. 2026, záznam uložený/i
    });
    expect(sundayBtn).toBeVisible();
    expect(
      screen.getByRole("button", {
        name: /pondelok 28\. 12\. 2026, bez záznamu/i
      })
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Nasledujúcich 7 dní" })
    ).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Späť na dnešok" })
    ).not.toBeInTheDocument();

    await user.click(sundayBtn);
    expect(sundayBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Dátum záznamu")).toHaveValue("2026-12-27");

    // Return to today
    const backBtn = screen.getByRole("button", { name: "Späť na dnešok" });
    await user.click(backBtn);
    expect(screen.getByLabelText("Dátum záznamu")).toHaveValue("2026-12-28");
  });

  it("navigates across previous 7-day windows and allows direct native date input jumps", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        today="2026-11-24"
        initialSelected="2026-11-24"
        loggedDates={new Set<LocalDate>(["2026-11-15"])}
      />
    );

    await user.click(
      screen.getByRole("button", { name: "Predchádzajúcich 7 dní" })
    );
    expect(
      screen.getByRole("button", { name: /nedeľa 15\. 11\. 2026, záznam uložený/i })
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Nasledujúcich 7 dní" })
    ).toBeEnabled();

    await user.click(
      screen.getByRole("button", { name: "Nasledujúcich 7 dní" })
    );
    expect(
      screen.getByRole("button", { name: /utorok 24\. 11\. 2026/i })
    ).toBeVisible();
  });
});
