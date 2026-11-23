import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Chip, Segmented, Switch, centsToInput, parseSoles } from "./field";

describe("Switch", () => {
  function Controlled() {
    const [on, setOn] = useState(false);
    return <Switch checked={on} onChange={setOn} label="Visible en reservas" />;
  }

  it("expone role=switch con nombre y alterna aria-checked con clic y teclado", async () => {
    const user = userEvent.setup();
    render(<Controlled />);
    const sw = screen.getByRole("switch", { name: "Visible en reservas" });
    expect(sw).toHaveAttribute("aria-checked", "false");

    await user.click(sw);
    expect(sw).toHaveAttribute("aria-checked", "true");

    sw.focus();
    await user.keyboard(" ");
    expect(sw).toHaveAttribute("aria-checked", "false");
  });
});

describe("Segmented", () => {
  it("marca la opción activa con aria-selected", async () => {
    const user = userEvent.setup();
    function Controlled() {
      const [v, setV] = useState<"day" | "week">("day");
      return (
        <Segmented
          value={v}
          onChange={setV}
          options={[
            { value: "day", label: "Día" },
            { value: "week", label: "Semana" },
          ]}
        />
      );
    }
    render(<Controlled />);
    await user.click(screen.getByRole("tab", { name: "Semana" }));
    expect(screen.getByRole("tab", { name: "Semana" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Día" })).toHaveAttribute("aria-selected", "false");
  });
});

describe("Chip", () => {
  it("es un botón conmutable con aria-pressed", () => {
    render(
      <Chip active onClick={() => {}}>
        Carlos
      </Chip>,
    );
    expect(screen.getByRole("button", { name: "Carlos" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("montos en soles", () => {
  it.each([
    ["30", 3000],
    ["30.5", 3050],
    ["30,50", 3050],
    [" 12 ", 1200],
  ])("parseSoles(%j) = %i céntimos", (input, cents) => {
    expect(parseSoles(input)).toBe(cents);
  });

  it("devuelve NaN para texto vacío o inválido", () => {
    expect(parseSoles("")).toBeNaN();
    expect(parseSoles("abc")).toBeNaN();
  });

  it("centsToInput omite decimales cuando no hacen falta", () => {
    expect(centsToInput(3000)).toBe("30");
    expect(centsToInput(3050)).toBe("30.50");
  });
});
