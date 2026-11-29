"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useLiveData, apiFetch } from "@/lib/useLiveData";
import { Button, Field, inputClass } from "@/components/ui";
import { PageTitle, Section } from "@/components/admin/parts";

export default function SettingsAdmin() {
  const t = useTranslations("admin.settings");
  const ta = useTranslations("admin");
  const { data, mutate } = useLiveData<{ timezone: string; defaultLocale: string }>(
    "/api/admin/settings",
  );
  const [newPin, setNewPin] = useState("");
  const [pinChanged, setPinChanged] = useState(false);
  const pinValid = /^\d{4,10}$/.test(newPin);

  async function save(body: Record<string, unknown>) {
    await apiFetch("/api/admin/settings", { method: "PATCH", json: body });
    mutate();
  }

  return (
    <>
      <PageTitle intro={`${t("intro")} ${ta("autosave")}`}>{t("title")}</PageTitle>

      <div className="card max-w-lg space-y-5 p-4 sm:p-5">
        <Field label={t("timezone")} hint={t("timezoneHint")}>
          <input
            // Remount once the stored value arrives, so the field shows it.
            key={data?.timezone ?? "loading"}
            defaultValue={data?.timezone ?? ""}
            onBlur={(e) =>
              e.target.value.trim() &&
              e.target.value !== data?.timezone &&
              save({ timezone: e.target.value.trim() })
            }
            className={inputClass()}
          />
        </Field>

        <Field label={t("defaultLocale")} hint={t("defaultLocaleHint")}>
          <select
            value={data?.defaultLocale ?? "sv"}
            onChange={(e) => save({ defaultLocale: e.target.value })}
            className={inputClass()}
          >
            <option value="sv">Svenska</option>
            <option value="en">English</option>
          </select>
        </Field>
      </div>

      <Section title={t("security")} className="mt-8">
        <form
          className="card max-w-lg p-4 sm:p-5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!pinValid) return;
            await save({ newPin });
            setNewPin("");
            setPinChanged(true);
          }}
        >
          <Field label={t("newPin")} hint={pinChanged ? undefined : t("pinHint")}>
            <div className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                value={newPin}
                onChange={(e) => {
                  setNewPin(e.target.value);
                  setPinChanged(false);
                }}
                className={inputClass("min-w-0 flex-1 tracking-[0.3em]")}
              />
              <Button type="submit" variant="primary" className="shrink-0" disabled={!pinValid}>
                {t("changePin")}
              </Button>
            </div>
          </Field>
          {pinChanged ? <p className="mt-2 text-sm text-success">✓ {t("pinChanged")}</p> : null}
        </form>
      </Section>
    </>
  );
}
