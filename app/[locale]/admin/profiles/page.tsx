"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, ChevronRight, MonitorSmartphone, Plus } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { useLiveData, apiFetch } from "@/lib/useLiveData";
import { isBlocking, profileIssues, type ProfileType } from "@/lib/profileChecks";
import { Button, Field, inputClass } from "@/components/ui";
import { PageTitle, Section, EmptyRow } from "@/components/admin/parts";
import { LayoutPreview, TypeChoice } from "@/components/admin/profileParts";
import type { AdminProfile } from "@/components/admin/ProfileEditor";

interface Person {
  id: string;
  name: string;
  avatarEmoji: string;
}
interface Device {
  id: string;
  name: string;
  profileId: string | null;
}

export default function ProfilesAdmin() {
  const t = useTranslations("admin.profiles");
  const { data } = useLiveData<AdminProfile[]>("/api/profiles");
  const { data: people } = useLiveData<Person[]>("/api/people");
  const { data: devices } = useLiveData<{ paired: Device[] }>("/api/devices");

  return (
    <>
      <PageTitle intro={t("intro")}>{t("title")}</PageTitle>

      {data && data.length === 0 ? (
        <div className="card p-0">
          <EmptyRow>{t("empty")}</EmptyRow>
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {(data ?? []).map((profile) => (
          <ProfileCard
            key={profile.id}
            profile={profile}
            screens={(devices?.paired ?? []).filter((d) => d.profileId === profile.id)}
          />
        ))}
      </div>

      <NewProfile people={people ?? []} />
    </>
  );
}

function ProfileCard({ profile, screens }: { profile: AdminProfile; screens: Device[] }) {
  const t = useTranslations("admin.profiles");
  const needsLook = profileIssues(profile).some(isBlocking);
  return (
    <Link
      href={`/admin/profiles/${profile.id}`}
      className="card group flex gap-4 p-4 transition-colors hover:border-accent sm:p-5"
    >
      <LayoutPreview
        widgets={profile.widgets}
        theme={profile.theme}
        compact
        className="w-28 shrink-0 self-start sm:w-36"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-semibold">{profile.name}</h2>
          <ChevronRight
            size={18}
            className="mt-0.5 shrink-0 text-text-subtle transition-colors group-hover:text-accent"
          />
        </div>
        <p className="mt-0.5 text-sm text-text-muted">
          {t(`types.${profile.type}.title`)}
          {profile.person ? ` · ${profile.person.avatarEmoji} ${profile.person.name}` : null}
        </p>
        <p className="mt-2 flex items-start gap-1.5 text-sm text-text-subtle">
          <MonitorSmartphone size={15} className="mt-0.5 shrink-0" />
          {screens.length
            ? t("shownOnList", { names: screens.map((s) => s.name).join(", ") })
            : t("shownOnNone")}
        </p>
        {needsLook ? (
          <p className="mt-2 flex items-center gap-1.5 text-sm text-warning">
            <AlertTriangle size={15} className="shrink-0" />
            {t("needsLook")}
          </p>
        ) : null}
      </div>
    </Link>
  );
}

function NewProfile({ people }: { people: Person[] }) {
  const t = useTranslations("admin.profiles");
  const router = useRouter();
  const [name, setName] = useState("");
  const [type, setType] = useState<ProfileType>("family");
  const [personId, setPersonId] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const created = await apiFetch<{ id: string }>("/api/profiles", {
        json: { name: name.trim(), type, personId: personId || null },
      });
      router.push(`/admin/profiles/${created.id}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={t("newTitle")} hint={t("newHint")} className="mt-8">
      <form onSubmit={add} className="card space-y-5 p-4 sm:p-5">
        <Field label={t("name")} hint={t("nameHint")} className="max-w-md">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("namePlaceholder")}
            className={inputClass()}
          />
        </Field>
        <TypeChoice name="new-profile-type" value={type} onChange={setType} />
        {type === "child" ? (
          <Field label={t("personChild")} hint={t("personChildHint")} className="max-w-md">
            <select
              value={personId}
              onChange={(e) => setPersonId(e.target.value)}
              className={inputClass()}
            >
              <option value="">{t("pickChild")}</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.avatarEmoji} {p.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Button
          type="submit"
          variant="primary"
          disabled={!name.trim() || busy}
          className="max-sm:w-full"
        >
          <Plus size={16} />
          {t("create")}
        </Button>
      </form>
    </Section>
  );
}
