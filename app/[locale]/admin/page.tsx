"use client";

import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { CheckCircle2, ChevronRight, Circle } from "lucide-react";
import { useLiveData } from "@/lib/useLiveData";
import { PageTitle, Section } from "@/components/admin/parts";

export default function AdminOverview() {
  const t = useTranslations("admin");
  const { data: people } = useLiveData<unknown[]>("/api/people");
  const { data: profiles } = useLiveData<unknown[]>("/api/profiles");
  const { data: devices } = useLiveData<{ pending: unknown[]; paired: unknown[] }>("/api/devices");
  const { data: feeds } = useLiveData<unknown[]>("/api/calendar/feeds");

  // The order a new household sets things up in; each step links to its page.
  const steps = [
    { key: "people", href: "/admin/people", count: people?.length },
    { key: "calendar", href: "/admin/calendar", count: feeds?.length },
    { key: "profiles", href: "/admin/profiles", count: profiles?.length },
    { key: "devices", href: "/admin/devices", count: devices?.paired.length },
  ] as const;

  return (
    <>
      <PageTitle intro={t("overview.intro")}>{t("nav.overview")}</PageTitle>

      {devices && devices.pending.length > 0 ? (
        <Link
          href="/admin/devices"
          className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-accent/40 bg-accent-soft px-4 py-3 text-sm font-medium text-accent"
        >
          {t("overview.pendingBanner", { n: devices.pending.length })}
          <ChevronRight size={18} className="shrink-0" />
        </Link>
      ) : null}

      <Section title={t("overview.gettingStarted")}>
        <ol className="card divide-y divide-border p-0">
          {steps.map((s, i) => {
            const done = (s.count ?? 0) > 0;
            return (
              <li key={s.key}>
                <Link
                  href={s.href}
                  className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-surface-hover"
                >
                  {done ? (
                    <CheckCircle2 size={24} className="shrink-0 text-success" />
                  ) : (
                    <Circle size={24} className="shrink-0 text-text-subtle" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {i + 1}. {t(`overview.steps.${s.key}.title`)}
                    </p>
                    <p className="text-sm text-text-subtle">{t(`overview.steps.${s.key}.text`)}</p>
                  </div>
                  {done ? (
                    <span className="shrink-0 text-sm tabular-nums text-text-muted">{s.count}</span>
                  ) : null}
                  <ChevronRight size={18} className="shrink-0 text-text-subtle" />
                </Link>
              </li>
            );
          })}
        </ol>
      </Section>
    </>
  );
}
