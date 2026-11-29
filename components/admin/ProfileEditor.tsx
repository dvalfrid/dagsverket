"use client";

import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Copy,
  GripVertical,
  Lightbulb,
  MonitorSmartphone,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { apiFetch, useLiveData } from "@/lib/useLiveData";
import { WIDGET_TYPES, WIDGET_SIZES, type WidgetConfig } from "@/lib/widgets";
import {
  isBlocking,
  moveWidget,
  newWidget,
  profileIssues,
  suggestedWidgets,
  type ProfileIssue,
  type ProfileType,
} from "@/lib/profileChecks";
import { Button, Field, inputClass, cn } from "../ui";
import { Section, ListCard, ListRow, EmptyRow, Check } from "./parts";
import { LayoutPreview, Segmented, TypeChoice, WIDGET_ICON } from "./profileParts";

interface Person {
  id: string;
  name: string;
  avatarEmoji: string;
}
interface Feed {
  id: string;
  name: string;
  color: string;
}
interface Device {
  id: string;
  name: string;
  lastSeenAt: string | null;
  profileId: string | null;
}
export interface AdminProfile {
  id: string;
  name: string;
  type: ProfileType;
  locale: string | null;
  theme: "dark" | "light";
  personId: string | null;
  person?: Person | null;
  widgets: WidgetConfig[];
}

const SAVE_DELAY_MS = 600;

/** The page for one profile. Loads it from the profile list and edits it in place. */
export function ProfileEditor({ id }: { id: string }) {
  const t = useTranslations("admin.profiles");
  const { data, error, mutate } = useLiveData<AdminProfile[]>("/api/profiles");
  const profile = data?.find((p) => p.id === id);

  if (!data && !error) return <p className="text-sm text-text-subtle">{t("loading")}</p>;
  if (!profile) {
    return (
      <div className="card max-w-lg p-5">
        <p className="text-sm text-text-muted">{t("notFound")}</p>
        <Link href="/admin/profiles" className="mt-3 inline-block text-sm text-accent">
          {t("backToList")}
        </Link>
      </div>
    );
  }
  // Keyed so another profile's page never reuses this one's unsaved tiles.
  return <Editor key={profile.id} profile={profile} onChanged={() => mutate()} />;
}

function Editor({ profile, onChanged }: { profile: AdminProfile; onChanged: () => void }) {
  const t = useTranslations("admin.profiles");
  const ta = useTranslations("admin");
  const router = useRouter();
  const { data: people } = useLiveData<Person[]>("/api/people");
  const { data: devices } = useLiveData<{ paired: Device[] }>("/api/devices");
  const shownOn = (devices?.paired ?? []).filter((d) => d.profileId === profile.id);

  // Tiles are edited locally and saved shortly after the last change, so
  // dragging or typing a number doesn't send a request per step.
  const [widgets, setWidgets] = useState<WidgetConfig[]>(profile.widgets);
  const [selected, setSelected] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<WidgetConfig[] | null>(null);

  async function patch(body: Partial<Omit<AdminProfile, "id" | "person">>) {
    await apiFetch(`/api/profiles/${profile.id}`, { method: "PATCH", json: body });
    onChanged();
  }

  function flush() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const next = pending.current;
    pending.current = null;
    if (next) void patch({ widgets: next });
  }

  function update(next: WidgetConfig[]) {
    setWidgets(next);
    pending.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  }

  // Leaving the page saves whatever is still waiting.
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const current = { type: profile.type, personId: profile.personId, widgets };
  const issues = profileIssues(current);
  const profileWide = issues.filter((i) => !i.widgetId);

  function select(id: string) {
    setSelected(id);
    document.getElementById(`tile-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function addTile(type: WidgetConfig["type"]) {
    const w = newWidget(type, profile.type);
    update([...widgets, w]);
    setSelected(w.id);
    requestAnimationFrame(() =>
      document
        .getElementById(`tile-${w.id}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
  }

  async function duplicate() {
    flush();
    const copy = await apiFetch<{ id: string }>("/api/profiles", {
      json: {
        name: t("copyName", { name: profile.name }),
        type: profile.type,
        locale: profile.locale,
        theme: profile.theme,
        personId: profile.personId,
        widgets,
      },
    });
    onChanged();
    router.push(`/admin/profiles/${copy.id}`);
  }

  async function remove() {
    const message = t("confirmDeleteProfile", { name: profile.name, count: shownOn.length });
    if (!confirm(message)) return;
    if (timer.current) clearTimeout(timer.current);
    pending.current = null;
    await apiFetch(`/api/profiles/${profile.id}`, { method: "DELETE" });
    onChanged();
    router.push("/admin/profiles");
  }

  return (
    <>
      <Link
        href="/admin/profiles"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-text-muted hover:text-text"
      >
        <ArrowLeft size={16} />
        {t("backToList")}
      </Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{profile.name}</h1>
          <p className="mt-1.5 max-w-prose text-sm text-text-muted">
            {t("editIntro")} {ta("autosave")}
          </p>
        </div>
        <Button onClick={duplicate}>
          <Copy size={16} />
          {t("duplicate")}
        </Button>
      </div>

      {profileWide.length ? (
        <div className="mb-6 space-y-2">
          {profileWide.map((i) => (
            <IssueNote key={i.code} issue={i} />
          ))}
        </div>
      ) : null}

      <Section title={t("about")}>
        <div className="card space-y-5 p-4 sm:p-5">
          <Field label={t("name")} hint={t("nameHint")} className="max-w-md">
            <input
              defaultValue={profile.name}
              onBlur={(e) =>
                e.target.value.trim() &&
                e.target.value !== profile.name &&
                patch({ name: e.target.value.trim() })
              }
              className={inputClass()}
            />
          </Field>

          <TypeChoice
            name={`type-${profile.id}`}
            value={profile.type}
            onChange={(type) => patch({ type })}
          />

          <Field
            label={profile.type === "child" ? t("personChild") : t("person")}
            hint={profile.type === "child" ? t("personChildHint") : t("personHint")}
            className="max-w-md"
          >
            <select
              value={profile.personId ?? ""}
              onChange={(e) => patch({ personId: e.target.value || null })}
              className={inputClass()}
            >
              <option value="">{profile.type === "child" ? t("pickChild") : t("noPerson")}</option>
              {(people ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.avatarEmoji} {p.name}
                </option>
              ))}
            </select>
          </Field>

          <div className="grid max-w-md gap-4 sm:grid-cols-2">
            <Field label={t("theme")}>
              <Segmented
                label={t("theme")}
                value={profile.theme}
                onChange={(theme) => patch({ theme })}
                options={[
                  { value: "dark", label: t("themeDark") },
                  { value: "light", label: t("themeLight") },
                ]}
              />
            </Field>
            <Field label={t("locale")}>
              <select
                value={profile.locale ?? ""}
                onChange={(e) => patch({ locale: e.target.value || null })}
                className={inputClass()}
              >
                <option value="">{t("localeDefault")}</option>
                <option value="sv">Svenska</option>
                <option value="en">English</option>
              </select>
            </Field>
          </div>
        </div>
      </Section>

      <Section
        title={t("widgets")}
        hint={t("widgetsHint")}
        action={
          <button
            type="button"
            onClick={() => {
              if (confirm(t("confirmReset"))) update(suggestedWidgets(profile.type));
            }}
            className="inline-flex items-center gap-1.5 text-sm text-text-subtle hover:text-text"
          >
            <RotateCcw size={14} />
            {t("reset")}
          </button>
        }
      >
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start">
          <TileList
            widgets={widgets}
            issues={issues}
            selected={selected}
            onSelect={setSelected}
            onUpdate={update}
          />
          <div className="space-y-2 max-lg:order-first lg:sticky lg:top-4">
            <LayoutPreview
              widgets={widgets}
              theme={profile.theme}
              selectedId={selected}
              onSelect={select}
            />
            <p className="text-xs text-text-subtle">{t("previewHint")}</p>
          </div>
        </div>

        <div className="mt-5">
          <h3 className="mb-2 text-sm font-medium text-text-muted">{t("addWidget")}</h3>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {WIDGET_TYPES.map((type) => {
              const Icon = WIDGET_ICON[type];
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => addTile(type)}
                  className="group flex items-start gap-3 rounded-xl border border-dashed border-border px-3.5 py-3 text-left transition-colors hover:border-accent"
                >
                  <Icon
                    size={20}
                    className="mt-0.5 shrink-0 text-text-subtle group-hover:text-accent"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 text-sm font-medium">
                      <Plus size={14} />
                      {t(`tiles.${type}.title`)}
                    </span>
                    <span className="mt-0.5 block text-xs text-text-subtle">
                      {t(`tiles.${type}.description`)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </Section>

      <Section title={t("shownOn")} hint={t("shownOnHint")}>
        <ListCard>
          {devices && shownOn.length === 0 ? (
            <EmptyRow>
              {t("shownOnEmpty")}{" "}
              <Link href="/admin/devices" className="text-accent hover:underline">
                {t("goToDevices")}
              </Link>
            </EmptyRow>
          ) : null}
          {shownOn.map((d) => (
            <DeviceLine key={d.id} device={d} />
          ))}
        </ListCard>
      </Section>

      <Section title={t("dangerZone")}>
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
          <p className="max-w-prose text-sm text-text-muted">
            {t("deleteHint", { count: shownOn.length })}
          </p>
          <Button variant="danger" onClick={remove} className="max-sm:w-full">
            <Trash2 size={16} />
            {t("deleteProfile")}
          </Button>
        </div>
      </Section>
    </>
  );
}

function DeviceLine({ device }: { device: Device }) {
  const t = useTranslations("admin.devices");
  const f = useFormatter();
  return (
    <ListRow>
      <MonitorSmartphone size={18} className="shrink-0 text-text-subtle" />
      <span className="min-w-0 flex-1 font-medium">{device.name}</span>
      <span className="text-sm text-text-subtle">
        {t("lastSeen")}:{" "}
        {device.lastSeenAt ? f.relativeTime(new Date(device.lastSeenAt)) : t("never")}
      </span>
    </ListRow>
  );
}

function IssueNote({ issue }: { issue: ProfileIssue }) {
  const t = useTranslations("admin.profiles.issues");
  const blocking = isBlocking(issue);
  const Icon = blocking ? AlertTriangle : Lightbulb;
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-xl border px-3 py-2 text-sm",
        blocking
          ? "border-warning/40 bg-warning/10 text-text"
          : "border-border bg-surface-2 text-text-muted",
      )}
    >
      <Icon size={16} className={cn("mt-0.5 shrink-0", blocking && "text-warning")} />
      {t(issue.code)}
    </p>
  );
}

function TileList({
  widgets,
  issues,
  selected,
  onSelect,
  onUpdate,
}: {
  widgets: WidgetConfig[];
  issues: ProfileIssue[];
  selected: string | null;
  onSelect: (id: string) => void;
  onUpdate: (next: WidgetConfig[]) => void;
}) {
  const t = useTranslations("admin.profiles");
  const { data: feeds } = useLiveData<Feed[]>("/api/calendar/feeds/list");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = widgets.findIndex((w) => w.id === active.id);
    const to = widgets.findIndex((w) => w.id === over.id);
    onUpdate(arrayMove(widgets, from, to));
  }

  if (widgets.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-text-subtle">
        {t("noWidgets")}
      </p>
    );
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={widgets.map((w) => w.id)} strategy={verticalListSortingStrategy}>
        <ol className="space-y-2">
          {widgets.map((w, i) => (
            <WidgetRow
              key={w.id}
              index={i}
              count={widgets.length}
              widget={w}
              issues={issues.filter((x) => x.widgetId === w.id)}
              selected={selected === w.id}
              onFocus={() => onSelect(w.id)}
              feeds={feeds ?? []}
              onChange={(next) => onUpdate(widgets.map((x, xi) => (xi === i ? next : x)))}
              onMove={(step) => onUpdate(moveWidget(widgets, i, step))}
              onRemove={() => onUpdate(widgets.filter((_, xi) => xi !== i))}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

/** A number box that only hands on whole numbers within range; it shows what you type meanwhile. */
function NumberInput({
  value,
  min,
  max,
  onChange,
  className,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  className?: string;
}) {
  const [text, setText] = useState(String(value));
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(String(value));
  }
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && Number.isInteger(n) && n >= min && n <= max) onChange(n);
      }}
      onBlur={() => setText(String(value))}
      className={className}
    />
  );
}

function Control({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
      {caption}
      {children}
    </label>
  );
}

function WidgetRow({
  widget,
  index,
  count,
  issues,
  selected,
  onFocus,
  feeds,
  onChange,
  onMove,
  onRemove,
}: {
  widget: WidgetConfig;
  index: number;
  count: number;
  issues: ProfileIssue[];
  selected: boolean;
  onFocus: () => void;
  feeds: Feed[];
  onChange: (w: WidgetConfig) => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("admin.profiles");
  const tWidget = useTranslations("widget");
  const label = tWidget(`${widget.type}.title`);
  const Icon = WIDGET_ICON[widget.type];
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: widget.id,
  });
  const setOpt = (patch: Record<string, unknown>) =>
    onChange({ ...widget, options: { ...widget.options, ...patch } });
  const isTimetable = widget.options.view === "week" || widget.options.view === "day";
  const iconButton =
    "rounded-lg p-1.5 text-text-subtle hover:bg-surface-hover hover:text-text disabled:opacity-30 disabled:hover:bg-transparent";

  return (
    <li
      id={`tile-${widget.id}`}
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      onFocusCapture={onFocus}
      onPointerDown={onFocus}
      className={cn(
        "scroll-mt-24 rounded-xl border bg-surface-2 px-3 py-3 transition-colors",
        selected ? "border-accent" : "border-border",
        isDragging && "relative z-10 opacity-80 shadow-lg",
      )}
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="cursor-grab touch-none rounded-lg p-1.5 text-text-subtle hover:bg-surface-hover active:cursor-grabbing"
          aria-label={t("drag", { name: label })}
          title={t("drag", { name: label })}
        >
          <GripVertical size={18} />
        </button>
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface text-xs text-text-subtle">
          {index + 1}
        </span>
        <Icon size={18} className="ml-1 shrink-0 text-text-muted" />
        <span className="ml-1 min-w-0 flex-1 truncate font-medium">{label}</span>
        <button
          type="button"
          onClick={() => onMove(-1)}
          disabled={index === 0}
          className={iconButton}
          aria-label={t("moveUp", { name: label })}
          title={t("moveUp", { name: label })}
        >
          <ChevronUp size={18} />
        </button>
        <button
          type="button"
          onClick={() => onMove(1)}
          disabled={index === count - 1}
          className={iconButton}
          aria-label={t("moveDown", { name: label })}
          title={t("moveDown", { name: label })}
        >
          <ChevronDown size={18} />
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="rounded-lg p-1.5 text-text-subtle hover:bg-danger/10 hover:text-danger"
          aria-label={t("removeWidget", { name: label })}
          title={t("removeWidget", { name: label })}
        >
          <X size={18} />
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-3 sm:pl-9">
        <Control caption={t("opt.size")}>
          <select
            value={widget.size}
            onChange={(e) => onChange({ ...widget, size: e.target.value as WidgetConfig["size"] })}
            className={inputClass("w-auto max-w-full py-1.5")}
          >
            {WIDGET_SIZES.map((s) => (
              <option key={s} value={s}>
                {t(`sizes.${s}`)}
              </option>
            ))}
          </select>
        </Control>

        {widget.type === "chores" ? (
          <>
            <Control caption={t("opt.scope")}>
              <select
                value={widget.options.scope ?? "all"}
                onChange={(e) => setOpt({ scope: e.target.value as "all" | "person" })}
                className={inputClass("w-48 py-1.5")}
              >
                <option value="all">{t("scopeAll")}</option>
                <option value="person">{t("scopePerson")}</option>
              </select>
            </Control>
            <Control caption={t("opt.view")}>
              <select
                value={widget.options.view ?? "today"}
                onChange={(e) => setOpt({ view: e.target.value as "today" | "week" })}
                className={inputClass("w-40 py-1.5")}
              >
                <option value="today">{t("viewToday")}</option>
                <option value="week">{t("viewWeek")}</option>
              </select>
            </Control>
          </>
        ) : null}

        {widget.type === "meals" ? (
          <Control caption={t("opt.days")}>
            <NumberInput
              value={widget.options.days ?? 7}
              min={1}
              max={21}
              onChange={(days) => setOpt({ days })}
              className={inputClass("w-20 py-1.5")}
            />
          </Control>
        ) : null}

        {widget.type === "calendar" ? (
          <>
            <Control caption={t("opt.view")}>
              <select
                value={isTimetable ? widget.options.view : "agenda"}
                onChange={(e) => setOpt({ view: e.target.value as "week" | "day" | "agenda" })}
                className={inputClass("w-52 py-1.5")}
              >
                <option value="agenda">{t("calViewAgenda")}</option>
                <option value="week">{t("calViewWeek")}</option>
                <option value="day">{t("calViewDay")}</option>
              </select>
            </Control>

            {isTimetable ? (
              <>
                <Control caption={t("opt.hourStart")}>
                  <NumberInput
                    value={widget.options.hourStart ?? 8}
                    min={0}
                    max={22}
                    onChange={(hourStart) => setOpt({ hourStart })}
                    className={inputClass("w-20 py-1.5")}
                  />
                </Control>
                <Control caption={t("opt.hourEnd")}>
                  <NumberInput
                    value={widget.options.hourEnd ?? 20}
                    min={1}
                    max={24}
                    onChange={(hourEnd) => setOpt({ hourEnd })}
                    className={inputClass("w-20 py-1.5")}
                  />
                </Control>
              </>
            ) : (
              <Control caption={t("opt.days")}>
                <NumberInput
                  value={widget.options.days ?? 14}
                  min={1}
                  max={90}
                  onChange={(days) => setOpt({ days })}
                  className={inputClass("w-20 py-1.5")}
                />
              </Control>
            )}

            {feeds.length > 0 ? (
              <div className="flex w-full flex-col gap-1 text-xs font-medium text-text-muted">
                {t("opt.feeds")}
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {feeds.map((fd) => {
                    const sel = widget.options.feedIds ?? [];
                    const on = sel.length === 0 || sel.includes(fd.id);
                    return (
                      <label
                        key={fd.id}
                        className="flex min-h-8 cursor-pointer items-center gap-1.5 text-sm font-normal text-text-muted"
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          className="h-4 w-4 accent-[var(--accent)]"
                          onChange={(e) => {
                            const base = sel.length === 0 ? feeds.map((x) => x.id) : sel;
                            let next = e.target.checked
                              ? [...new Set([...base, fd.id])]
                              : base.filter((x) => x !== fd.id);
                            if (next.length === feeds.length) next = [];
                            setOpt({ feedIds: next });
                          }}
                        />
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: fd.color }}
                        />
                        {fd.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {widget.type === "clock" ? (
          <>
            <Check
              checked={widget.options.showDate ?? true}
              onChange={(showDate) => setOpt({ showDate })}
              label={t("opt.showDate")}
            />
            <Check
              checked={widget.options.showWeek ?? false}
              onChange={(showWeek) => setOpt({ showWeek })}
              label={t("opt.showWeek")}
            />
          </>
        ) : null}
      </div>

      {issues.length ? (
        <div className="mt-3 space-y-2 sm:pl-9">
          {issues.map((i) => (
            <IssueNote key={i.code} issue={i} />
          ))}
        </div>
      ) : null}

      <p className="mt-3 max-w-prose text-sm text-text-subtle sm:pl-9">
        {t(`help.${widget.type}`)}
      </p>
    </li>
  );
}
