"use client";

import { useState } from "react";
import { useTranslations, useFormatter } from "next-intl";
import { Info, RefreshCw } from "lucide-react";
import { useLiveData, apiFetch } from "@/lib/useLiveData";
import { Button, Field, inputClass } from "@/components/ui";
import {
  PageTitle,
  EmptyRow,
  AddForm,
  Check,
  ColorInput,
  DeleteButton,
} from "@/components/admin/parts";

interface Feed {
  id: string;
  name: string;
  url: string;
  color: string;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export default function CalendarAdmin() {
  const t = useTranslations("admin.calendar");
  const ta = useTranslations("admin");
  const f = useFormatter();
  const { data, mutate } = useLiveData<Feed[]>("/api/calendar/feeds");

  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [color, setColor] = useState("#6c8cff");
  const [syncing, setSyncing] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !url.trim()) return;
    await apiFetch("/api/calendar/feeds", { json: { name, url, color, enabled: true } });
    setName("");
    setUrl("");
    mutate();
  }
  async function patch(id: string, body: Partial<Feed>) {
    await apiFetch(`/api/calendar/feeds/${id}`, { method: "PATCH", json: body });
    mutate();
  }
  async function sync(id: string) {
    setSyncing(id);
    try {
      // A failure is shown by the save notice and stored as the feed's lastError.
      await apiFetch(`/api/calendar/feeds/${id}/sync`, { method: "POST" }).catch(() => {});
    } finally {
      setSyncing(null);
      mutate();
    }
  }

  return (
    <>
      <PageTitle intro={`${t("intro")} ${ta("autosave")}`}>{t("title")}</PageTitle>

      <p className="mb-6 flex max-w-prose gap-2.5 rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-text-muted">
        <Info size={18} className="mt-0.5 shrink-0 text-accent" />
        {t("howTo")}
      </p>

      <div className="space-y-3">
        {data && data.length === 0 ? (
          <div className="card p-0">
            <EmptyRow>{t("empty")}</EmptyRow>
          </div>
        ) : null}
        {(data ?? []).map((feed) => (
          <div key={feed.id} className="card space-y-3 p-4">
            <div className="flex flex-wrap items-end gap-3">
              <Field label={t("feedName")} className="flex-1 basis-48">
                <div className="flex items-center gap-2">
                  <ColorInput
                    value={feed.color}
                    onChange={(color) => patch(feed.id, { color })}
                    label={`${t("color")} – ${feed.name}`}
                  />
                  <input
                    defaultValue={feed.name}
                    onBlur={(e) =>
                      e.target.value.trim() &&
                      e.target.value !== feed.name &&
                      patch(feed.id, { name: e.target.value })
                    }
                    className={inputClass("min-w-0 flex-1 font-medium")}
                  />
                </div>
              </Field>
              <Check
                checked={feed.enabled}
                onChange={(enabled) => patch(feed.id, { enabled })}
                label={t("enabled")}
              />
            </div>

            <Field label={t("url")}>
              <input
                defaultValue={feed.url}
                onBlur={(e) =>
                  e.target.value.trim() &&
                  e.target.value !== feed.url &&
                  patch(feed.id, { url: e.target.value })
                }
                className={inputClass("font-mono text-xs")}
              />
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 text-xs text-text-subtle">
                {feed.lastError ? (
                  <span className="text-danger">{t("syncError", { message: feed.lastError })}</span>
                ) : feed.lastSyncedAt ? (
                  `${t("lastSynced")}: ${f.relativeTime(new Date(feed.lastSyncedAt))}`
                ) : (
                  t("neverSynced")
                )}
              </p>
              <div className="flex items-center gap-1">
                <Button onClick={() => sync(feed.id)} disabled={syncing === feed.id}>
                  <RefreshCw size={15} className={syncing === feed.id ? "animate-spin" : ""} />
                  {t("syncNow")}
                </Button>
                <DeleteButton
                  name={feed.name}
                  onConfirm={() =>
                    apiFetch(`/api/calendar/feeds/${feed.id}`, { method: "DELETE" }).then(() =>
                      mutate(),
                    )
                  }
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      <AddForm
        title={t("newTitle")}
        submitLabel={t("add")}
        disabled={!name.trim() || !url.trim()}
        onSubmit={add}
      >
        <Field label={t("feedName")} className="flex-1 basis-40">
          <div className="flex items-center gap-2">
            <ColorInput value={color} onChange={setColor} label={t("color")} />
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("namePlaceholder")}
              className={inputClass("min-w-0 flex-1")}
            />
          </div>
        </Field>
        <Field label={t("url")} className="w-full">
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            inputMode="url"
            className={inputClass("font-mono text-xs")}
            placeholder="https://calendar.proton.me/…/calendar.ics"
          />
        </Field>
      </AddForm>
    </>
  );
}
