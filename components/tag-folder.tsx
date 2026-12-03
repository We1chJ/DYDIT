"use client";

import { ChevronRightIcon } from "lucide-react";

type TagFolderProps = {
  label: string;
  done: number;
  total: number;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
};

/**
 * One tag's slice of a list, in the All view. The heading stays put when it is
 * closed and keeps its count, so a folded list still says what is in it.
 */
export function TagFolder({ label, done, total, open, onToggle, children }: TagFolderProps) {
  return (
    <div className="mt-1 first:mt-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-[12px] text-muted-foreground transition-colors hover:bg-[var(--hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronRightIcon
          className={`size-3.5 shrink-0 text-faint transition-transform ${open ? "rotate-90" : ""}`}
        />
        <span className="font-medium">{label}</span>
        <span className="tnum text-faint">
          {done}/{total}
        </span>
      </button>
      {open ? children : null}
    </div>
  );
}
