"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BellIcon, BellOffIcon } from "lucide-react";
import { formatClock, minuteOfDay } from "@/lib/periods";

/*
 * The evening reminder. It lives entirely in this tab: no server, no push
 * service. While a DYDIT tab is open, it looks at the clock every half minute
 * and, once your reminder time has passed, shows one browser notification
 * listing the daily tasks still unticked — or nothing at all if there are none.
 *
 * Settings are per browser, in localStorage, alongside the folded folders.
 */
const SETTINGS_KEY = "dydit:reminder";
/** The logical day a reminder last went out, so a reload or a second tab can't repeat it. */
const FIRED_KEY = "dydit:reminder-fired";
const EVENT = "dydit:reminder";
const DEFAULT_TIME = "21:00";
const CHECK_MS = 30_000;

type ReminderSettings = { on: boolean; time: string };

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

function readSettings(): string {
  try {
    return localStorage.getItem(SETTINGS_KEY) ?? "";
  } catch {
    return "";
  }
}

function parseSettings(raw: string): ReminderSettings {
  try {
    const parsed = JSON.parse(raw) as Partial<ReminderSettings>;
    return {
      on: parsed.on === true,
      time: /^\d{2}:\d{2}$/.test(parsed.time ?? "") ? parsed.time! : DEFAULT_TIME,
    };
  } catch {
    return { on: false, time: DEFAULT_TIME };
  }
}

function writeSettings(next: ReminderSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: the setting lasts until reload.
  }
  window.dispatchEvent(new Event(EVENT));
}

type Permission = NotificationPermission | "unsupported";

function readPermission(): Permission {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

function toMinute(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Minutes since your day began, so a 9pm reminder still counts as "passed" at 1am. */
function sinceDayStart(minute: number, dayStartHour: number) {
  return (minute - dayStartHour * 60 + 1440) % 1440;
}

function show(pending: string[]) {
  // A dot rather than a comma, since titles can have commas of their own.
  const names = pending.slice(0, 5).join(" · ");
  const more = pending.length > 5 ? ` +${pending.length - 5} more` : "";
  const n = new Notification(
    pending.length === 0
      ? "DYDIT: all done today"
      : `DYDIT: ${pending.length} left today`,
    {
      body: pending.length === 0 ? "This is what a reminder looks like." : names + more,
      // Same tag replaces rather than stacks, if two tabs ever race.
      tag: "dydit-reminder",
    },
  );
  n.onclick = () => {
    window.focus();
    n.close();
  };
}

type ReminderProps = {
  /** Titles of today's unticked daily tasks; null until the day is known. */
  pending: string[] | null;
  todayKey: string | null;
  dayStartHour: number;
  /** Pulls fresh data, in case something was ticked on another device. */
  onRefresh: () => void;
};

export function Reminder({ pending, todayKey, dayStartHour, onRefresh }: ReminderProps) {
  const settings = parseSettings(useSyncExternalStore(subscribe, readSettings, () => ""));
  const permission = useSyncExternalStore(subscribe, readPermission, () => "default" as Permission);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // The interval reads the latest list through a ref so it isn't restarted on every tick.
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  const refreshedFor = useRef<string | null>(null);
  const firedFor = useRef<string | null>(null);
  const active = settings.on && permission === "granted";

  useEffect(() => {
    if (!active || !todayKey) return;
    const due = sinceDayStart(toMinute(settings.time), dayStartHour);

    function check() {
      if (sinceDayStart(minuteOfDay(new Date()), dayStartHour) < due) return;
      if (firedFor.current === todayKey) return;
      try {
        if (localStorage.getItem(FIRED_KEY) === todayKey) return;
      } catch {
        // Without storage, firedFor still stops repeats in this tab.
      }
      /*
       * A tab left open in the background doesn't hear about ticks made on
       * your phone or through Claude, so refresh first and decide on the next
       * check, half a minute later, with the fresh list.
       */
      if (refreshedFor.current !== todayKey) {
        refreshedFor.current = todayKey;
        onRefresh();
        return;
      }
      const list = pendingRef.current;
      if (!list || list.length === 0) return;
      firedFor.current = todayKey;
      try {
        localStorage.setItem(FIRED_KEY, todayKey!);
      } catch {
        // Covered by firedFor above.
      }
      show(list);
    }

    check();
    const id = setInterval(check, CHECK_MS);
    return () => clearInterval(id);
  }, [active, todayKey, settings.time, dayStartHour, onRefresh]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function toggle() {
    if (settings.on) {
      writeSettings({ ...settings, on: false });
      return;
    }
    // Browsers only show the permission prompt in answer to a click, which this is.
    const result =
      permission === "default" ? await Notification.requestPermission() : permission;
    window.dispatchEvent(new Event(EVENT));
    if (result === "granted") writeSettings({ ...settings, on: true });
  }

  if (permission === "unsupported") return null;

  const label = formatClock(toMinute(settings.time));

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={active ? `Reminder on at ${label}` : "Set a reminder"}
        title={active ? `Reminder at ${label}` : "Reminder off"}
        className={`flex size-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--hover)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          active ? "text-foreground" : "text-muted-foreground"
        }`}
      >
        {active ? <BellIcon className="size-4" /> : <BellOffIcon className="size-4" />}
      </button>

      {open ? (
        <div className="absolute right-0 top-9 z-20 w-64 rounded-lg border border-border bg-card p-3 text-[12.5px] shadow-lg">
          <div className="flex items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={settings.on}
              onClick={toggle}
              disabled={permission === "denied"}
              className={`relative h-4 w-7 shrink-0 rounded-full transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                settings.on ? "bg-primary" : "bg-muted-foreground/30"
              }`}
            >
              <span
                className={`absolute top-0.5 size-3 rounded-full bg-background transition-all ${
                  settings.on ? "left-3.5" : "left-0.5"
                }`}
              />
            </button>
            <label htmlFor="reminder-time" className="text-foreground">
              Remind me at
            </label>
            <input
              id="reminder-time"
              type="time"
              value={settings.time}
              onChange={(e) => {
                if (e.target.value) writeSettings({ ...settings, time: e.target.value });
              }}
              className="ml-auto rounded-md border border-border bg-transparent px-1.5 py-0.5 text-[12px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <p className="mt-2 leading-snug text-muted-foreground">
            {permission === "denied"
              ? "Notifications are blocked for this site. Allow them in your browser's site settings, then come back."
              : settings.on
                ? `Once a day at ${label}, if any daily tasks are still unticked. Needs a DYDIT tab open.`
                : "One notification a day listing daily tasks still unticked. Nothing if you're done."}
          </p>

          {active ? (
            <button
              type="button"
              onClick={() => show(pending ?? [])}
              className="mt-2 text-[12px] text-faint underline underline-offset-2 hover:text-muted-foreground"
            >
              Send a test now
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
