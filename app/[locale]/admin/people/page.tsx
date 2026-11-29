"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useLiveData, apiFetch } from "@/lib/useLiveData";
import { Field, inputClass } from "@/components/ui";
import {
  PageTitle,
  ListCard,
  ListRow,
  EmptyRow,
  AddForm,
  Check,
  ColorInput,
  DeleteButton,
} from "@/components/admin/parts";

interface Person {
  id: string;
  name: string;
  color: string;
  avatarEmoji: string;
  isChild: boolean;
}

export default function PeopleAdmin() {
  const t = useTranslations("admin.people");
  const ta = useTranslations("admin");
  const { data, mutate } = useLiveData<Person[]>("/api/people");
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("🙂");
  const [color, setColor] = useState("#6c8cff");
  const [isChild, setIsChild] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await apiFetch("/api/people", { json: { name, avatarEmoji: emoji, color, isChild } });
    setName("");
    setIsChild(false);
    mutate();
  }

  async function patch(id: string, body: Partial<Person>) {
    await apiFetch(`/api/people/${id}`, { method: "PATCH", json: body });
    mutate();
  }
  async function remove(id: string) {
    await apiFetch(`/api/people/${id}`, { method: "DELETE" });
    mutate();
  }

  return (
    <>
      <PageTitle intro={`${t("intro")} ${ta("autosave")}`}>{t("title")}</PageTitle>

      <ListCard>
        {data && data.length === 0 ? <EmptyRow>{t("empty")}</EmptyRow> : null}
        {(data ?? []).map((p) => (
          <ListRow key={p.id}>
            <ColorInput
              value={p.color}
              onChange={(color) => patch(p.id, { color })}
              label={`${t("color")} – ${p.name}`}
            />
            <input
              value={p.avatarEmoji}
              onChange={(e) => patch(p.id, { avatarEmoji: e.target.value })}
              aria-label={`${t("emoji")} – ${p.name}`}
              title={t("emojiHint")}
              className={inputClass("w-14 shrink-0 px-2 text-center text-lg")}
            />
            <input
              defaultValue={p.name}
              onBlur={(e) =>
                e.target.value.trim() &&
                e.target.value !== p.name &&
                patch(p.id, { name: e.target.value })
              }
              aria-label={t("name")}
              className={inputClass("min-w-0 flex-1 basis-40 font-medium")}
            />
            <div className="flex items-center gap-1 max-sm:w-full max-sm:justify-between">
              <Check
                checked={p.isChild}
                onChange={(isChild) => patch(p.id, { isChild })}
                label={t("isChild")}
              />
              <DeleteButton name={p.name} onConfirm={() => remove(p.id)} />
            </div>
          </ListRow>
        ))}
      </ListCard>

      <AddForm title={t("newTitle")} submitLabel={t("add")} disabled={!name.trim()} onSubmit={add}>
        <Field label={t("name")} className="flex-1 basis-48">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("namePlaceholder")}
            className={inputClass()}
          />
        </Field>
        <Field label={t("emoji")}>
          <input
            value={emoji}
            onChange={(e) => setEmoji(e.target.value)}
            title={t("emojiHint")}
            className={inputClass("w-20 text-center text-lg")}
          />
        </Field>
        <Field label={t("color")}>
          <ColorInput value={color} onChange={setColor} label={t("color")} className="w-16" />
        </Field>
        <div className="pb-0.5">
          <Check checked={isChild} onChange={setIsChild} label={t("isChild")} />
        </div>
      </AddForm>
    </>
  );
}
