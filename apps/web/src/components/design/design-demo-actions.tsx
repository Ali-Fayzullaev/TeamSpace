"use client";

import { Plus, MoreHorizontal, Trash2, Pencil } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger, DialogClose } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";

export function DesignDemoActions() {
  const { notify } = useToast();

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="secondary">Открыть окно</Button>
        </DialogTrigger>
        <DialogContent
          title="Удалить задачу?"
          description="Задача WEB-24 и её история будут скрыты. Восстановить можно в течение 30 дней."
          footer={
            <>
              <DialogClose asChild>
                <Button variant="secondary">Отмена</Button>
              </DialogClose>
              <DialogClose asChild>
                <Button
                  variant="danger"
                  onClick={() =>
                    notify({
                      tone: "success",
                      title: "Задача удалена",
                      description: "WEB-24 скрыта.",
                    })
                  }
                >
                  Удалить
                </Button>
              </DialogClose>
            </>
          }
        >
          <p className="text-muted text-sm">Это действие можно отменить в разделе «Настройки».</p>
        </DialogContent>
      </Dialog>

      <Menu>
        <MenuTrigger asChild>
          <Button variant="secondary" size="icon" aria-label="Действия с карточкой">
            <MoreHorizontal className="size-5" aria-hidden="true" />
          </Button>
        </MenuTrigger>
        <MenuContent label="Действия с карточкой">
          <MenuItem icon={<Pencil className="size-4" />} shortcut="E">
            Редактировать
          </MenuItem>
          <MenuItem icon={<Plus className="size-4" />} shortcut="N">
            Создать подзадачу
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={<Trash2 className="size-4" />} danger>
            Удалить
          </MenuItem>
        </MenuContent>
      </Menu>

      <Button
        variant="ghost"
        onClick={() =>
          notify({
            tone: "error",
            title: "Не удалось сохранить",
            description: "Нет связи. Повторим попытку автоматически.",
          })
        }
      >
        Показать ошибку
      </Button>
    </div>
  );
}
