import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { MentionTextarea } from "./mention-textarea";

vi.mock("./chat-provider", () => ({
  useChat: () => ({ audienceOf: () => [{ user_id: "1", display_name: "Илья Котов" }] }),
}));

function Field() {
  const [value, setValue] = useState("");
  return (
    <MentionTextarea
      aria-label="Сообщение"
      value={value}
      channelId="c"
      onValue={setValue}
      onSubmit={() => {}}
      onChoose={() => {}}
    />
  );
}

test("после выбора упоминания курсор сразу стоит за ним, а не в следующем кадре", () => {
  // Кадр может прийти, когда человек уже печатает: тогда прыжок курсора перемешал бы буквы.
  const frame = vi.spyOn(window, "requestAnimationFrame").mockReturnValue(0);
  render(<Field />);
  const field = screen.getByRole<HTMLTextAreaElement>("combobox", { name: "Сообщение" });
  fireEvent.change(field, { target: { value: "Второй, @Иль, смотри", selectionStart: 12 } });
  field.setSelectionRange(12, 12);
  fireEvent.change(field, { target: { value: "Второй, @Иль! смотри", selectionStart: 12 } });
  fireEvent.mouseDown(screen.getByRole("option", { name: "Илья Котов" }));

  const head = "Второй, @Илья Котов ";
  expect(field).toHaveValue(`${head}! смотри`);
  expect(field).toHaveFocus();
  expect([field.selectionStart, field.selectionEnd]).toEqual([head.length, head.length]);
  frame.mockRestore();
});
