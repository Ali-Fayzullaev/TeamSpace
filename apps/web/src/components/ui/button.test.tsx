import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button";

describe("Button", () => {
  it("вызывает обработчик по нажатию", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Создать</Button>);
    await userEvent.click(screen.getByRole("button", { name: "Создать" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("во время загрузки блокируется и сообщает о занятости", () => {
    render(<Button loading>Сохранить</Button>);
    const button = screen.getByRole("button", { name: "Сохранить" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("по умолчанию имеет тип button, чтобы не отправлять формы случайно", () => {
    render(<Button>Далее</Button>);
    expect(screen.getByRole("button", { name: "Далее" })).toHaveAttribute("type", "button");
  });
});
