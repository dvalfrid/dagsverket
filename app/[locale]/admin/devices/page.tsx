"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { useTranslations, useFormatter } from "next-intl";
import { useLiveData, apiFetch } from "@/lib/useLiveData";
import { Button, Field, inputClass } from "@/components/ui";
import {
  PageTitle,
  Section,
  ListCard,
  ListRow,
  EmptyRow,
  DeleteButton,
} from "@/components/admin/parts";

interface Device {
  id: string;
  name: string;
  pairingCode: string | null;
  lastSeenAt: string | null;
  profile?: { id: string; name: string } | null;
}
interface Profile {
  id: string;
  name: string;
  type: string;
}

export default function DevicesAdmin() {
  const t = useTranslations("admin.devices");
  const ta = useTranslations("admin");
  const f = useFormatter();
  const { data, mutate } = useLiveData<{ pending: Device[]; paired: Device[] }>("/api/devices");
  const { data: profiles } = useLiveData<Profile[]>("/api/profiles");
  const noProfiles = profiles !== undefined && profiles.length === 0;

  return (
    <>
      <PageTitle intro={t("intro")}>{t("title")}</PageTitle>

      <Section
        title={t("pending")}
        hint={data?.pending.length ? t("pendingHint") : undefined}
        action={
          data && data.pending.length > 1 ? (
            <button
              onClick={() =>
                apiFetch("/api/devices/prune", { method: "POST" }).then(() => mutate())
              }
              className="text-sm text-text-subtle underline-offset-2 hover:text-danger hover:underline"
            >
              {t("clearPending")}
            </button>
          ) : null
        }
      >
        {noProfiles && data?.pending.length ? (
          <Link
            href="/admin/profiles"
            className="mb-3 block rounded-xl border border-accent/40 bg-accent-soft px-4 py-3 text-sm text-accent"
          >
            {t("noProfiles")} →
          </Link>
        ) : null}
        <ListCard>
          {data?.pending.length ? (
            data.pending.map((d) => (
              <PendingRow key={d.id} device={d} profiles={profiles ?? []} onDone={mutate} />
            ))
          ) : (
            <EmptyRow>{t("pendingEmpty")}</EmptyRow>
          )}
        </ListCard>
      </Section>

      <Section title={t("paired")} hint={data?.paired.length ? ta("autosave") : undefined}>
        <ListCard>
          {data?.paired.length ? (
            data.paired.map((d) => (
              <ListRow key={d.id} className="items-end">
                <Field label={t("name")} className="flex-1 basis-48">
                  <input
                    defaultValue={d.name}
                    onBlur={(e) =>
                      e.target.value.trim() &&
                      e.target.value !== d.name &&
                      apiFetch(`/api/devices/${d.id}`, {
                        method: "PATCH",
                        json: { name: e.target.value },
                      }).then(() => mutate())
                    }
                    className={inputClass()}
                  />
                </Field>
                <Field label={t("profile")} className="flex-1 basis-48">
                  <select
                    value={d.profile?.id ?? ""}
                    onChange={(e) =>
                      apiFetch(`/api/devices/${d.id}`, {
                        method: "PATCH",
                        json: { profileId: e.target.value || null },
                      }).then(() => mutate())
                    }
                    className={inputClass()}
                  >
                    {(profiles ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="flex w-full items-center justify-between gap-2 sm:w-52 sm:justify-end">
                  <span className="text-xs text-text-subtle">
                    {t("lastSeen")}:{" "}
                    {d.lastSeenAt ? f.relativeTime(new Date(d.lastSeenAt)) : t("never")}
                  </span>
                  <DeleteButton
                    name={d.name}
                    onConfirm={() =>
                      apiFetch(`/api/devices/${d.id}`, { method: "DELETE" }).then(() => mutate())
                    }
                  />
                </div>
              </ListRow>
            ))
          ) : (
            <EmptyRow>{t("pairedEmpty")}</EmptyRow>
          )}
        </ListCard>
      </Section>
    </>
  );
}

function PendingRow({
  device,
  profiles,
  onDone,
}: {
  device: Device;
  profiles: Profile[];
  onDone: () => void;
}) {
  const t = useTranslations("admin.devices");
  const [profileId, setProfileId] = useState(profiles[0]?.id ?? "");
  const [name, setName] = useState(device.name === "Ny enhet" ? "" : device.name);
  const [busy, setBusy] = useState(false);
  // Profiles may load after the row; fall back to the first one until a choice is made.
  const chosen = profileId || profiles[0]?.id || "";

  async function pair() {
    if (!device.pairingCode || !chosen) return;
    setBusy(true);
    try {
      await apiFetch("/api/devices/pair", {
        json: { code: device.pairingCode, profileId: chosen, name: name || undefined },
      });
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <ListRow className="items-end">
      <div className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-text-muted">{t("code")}</span>
        <span className="rounded-lg bg-surface-2 px-3 py-1.5 font-mono text-lg font-semibold tracking-[0.25em]">
          {device.pairingCode}
        </span>
      </div>
      <Field label={t("name")} className="flex-1 basis-44">
        <input
          placeholder={t("namePlaceholder")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass()}
        />
      </Field>
      <Field label={t("profile")} className="flex-1 basis-44">
        <select
          value={chosen}
          onChange={(e) => setProfileId(e.target.value)}
          className={inputClass()}
        >
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>
      <Button variant="primary" onClick={pair} disabled={busy || !chosen} className="max-sm:w-full">
        {t("approve")}
      </Button>
    </ListRow>
  );
}
