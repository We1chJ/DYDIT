"use client";

import { useState } from "react";
import { normalizeTagName } from "@/lib/tags";
import type { Tag } from "@/lib/types";

type TagPickerProps = {
  tags: Tag[];
  selected: string[];
  onToggle: (tagId: string) => void;
  /** Makes a tag that doesn't exist yet and puts it on the task. */
  onCreate: (name: string) => void;
};

/**
 * A task's tags, as toggles. Typing a name that isn't a chip yet and pressing
 * Enter creates it on the spot, so tagging never needs a trip to the editor.
 */
export function TagPicker({ tags, selected, onToggle, onCreate }: TagPickerProps) {
  const [value, setValue] = useState("");
  const name = normalizeTagName(value);

  function commit() {
    if (!name) return;
    const existing = tags.find((t) => t.name === name);
    if (existing) {
      if (!selected.includes(existing.id)) onToggle(existing.id);
    } else {
      onCreate(name);
    }
    setValue("");
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11.5px] text-faint">Tags</span>
      {tags.map((tag) => {
        const on = selected.includes(tag.id);
        return (
          <button
            key={tag.id}
            type="button"
            onClick={() => onToggle(tag.id)}
            aria-pressed={on}
            className={`rounded-full border px-2 py-0.5 text-[11.5px] transition-colors ${
              on
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:bg-[var(--hover)]"
            }`}
          >
            {tag.name}
          </button>
        );
      })}
      <input
        value={value}
        placeholder={tags.length === 0 ? "first tag" : "new tag"}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
        aria-label="Add a tag"
        className="w-20 bg-transparent px-1 text-[11.5px] text-foreground placeholder:text-faint focus:outline-none"
      />
    </div>
  );
}
