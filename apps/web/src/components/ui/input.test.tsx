import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Input } from "./input";

describe("Input", () => {
  it("связывает подпись и поле", () => {
    render(<Input label="Название задачи" />);
    expect(screen.getByLabelText("Название задачи")).toBeInTheDocument();
  });

  it("выводит ошибку, помечает поле и связывает сообщение через aria-describedby", () => {
    render(<Input label="Ключ" error="Только заглавные буквы" />);
    const field = screen.getByLabelText("Ключ");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription("Только заглавные буквы");
  });
});
