"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useLiveData, apiFetch } from "@/lib/useLiveData";
import { Field, inputClass } from "@/components/ui";
import { PageTitle, AddForm, EmptyRow } from "@/components/admin/parts";
import { ProfileEditor, type AdminProfile } from "@/components/admin/ProfileEditor";

interface Person {
  id: string;
  name: string;
  avatarEmoji: string;
}

export default function ProfilesAdmin() {
  const t = useTranslations("admin.profiles");
  const { data, mutate } = useLiveData<AdminProfile[]>("/api/profiles");
  const { data: people } = useLiveData<Person[]>("/api/people");
  const [name, setName] = useState("");

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await apiFetch("/api/profiles", { json: { name, type: "family" } });
    setName("");
    mutate();
  }

  return (
    <>
      <PageTitle intro={t("intro")}>{t("title")}</PageTitle>

      <div className="space-y-4">
        {data && data.length === 0 ? (
          <div className="card p-0">
            <EmptyRow>{t("empty")}</EmptyRow>
          </div>
        ) : null}
        {(data ?? []).map((profile) => (
          <ProfileEditor
            key={profile.id + profile.widgets.length}
            profile={profile}
            people={people ?? []}
            onChanged={mutate}
          />
        ))}
      </div>

      <AddForm title={t("newTitle")} submitLabel={t("add")} disabled={!name.trim()} onSubmit={add}>
        <Field label={t("name")} className="flex-1 basis-56">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("namePlaceholder")}
            className={inputClass()}
          />
        </Field>
      </AddForm>
    </>
  );
}
