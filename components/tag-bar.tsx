"use client";

import { useState } from "react";
import { PencilIcon, PlusIcon, XIcon } from "lucide-react";
import { normalizeTagName } from "@/lib/tags";
import type { Tag } from "@/lib/types";

type TagBarProps = {
  tags: Tag[];
  /** Live tasks per tag id, shown beside each chip. */
  counts: Map<string, number>;
  selected: string | null;
  onSelect: (tagId: string | null) => void;
  onAdd: (name: string) => void;
  onRename: (tagId: string, name: string) => void;
  onRemove: (tagId: string) => void;
};

const CHIP =
  "flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The filter above the lists, and the place tags are managed.
 *
 * At rest it is a row of chips: pick one and every list shows only what carries
 * it. The pencil turns the same row into an editor — click a name to rename it,
 * ✕ to delete it — so there is no separate settings screen to find.
 */
export function TagBar({
  tags,
  counts,
  selected,
  onSelect,
  onAdd,
  onRename,
  onRemove,
}: TagBarProps) {
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  function commitAdd() {
    const name = normalizeTagName(newName);
    if (name && !tags.some((t) => t.name === name)) onAdd(name);
    setNewName("");
    setAdding(false);
  }

  function commitRename(tag: Tag) {
    setRenamingId(null);
    const name = normalizeTagName(draft);
    if (name && name !== tag.name) onRename(tag.id, name);
  }

  const preview = normalizeTagName(newName);

  return (
    <div className="mb-4 flex flex-wrap items-center gap-1.5">
      <span className="mr-0.5 text-[11.5px] text-faint">Tags</span>

      {editing ? null : (
        <button
          type="button"
          onClick={() => onSelect(null)}
          aria-pressed={selected === null}
          className={`${CHIP} ${
            selected === null
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border text-muted-foreground hover:bg-[var(--hover)]"
          }`}
        >
          All
        </button>
      )}

      {tags.map((tag) => {
        const count = counts.get(tag.id) ?? 0;

        if (editing && renamingId === tag.id) {
          return (
            <input
              key={tag.id}
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              onBlur={() => commitRename(tag)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitRename(tag);
                }
                if (e.key === "Escape") setRenamingId(null);
              }}
              aria-label={`Rename tag ${tag.name}`}
              className="w-24 rounded-full border border-primary/40 bg-transparent px-2 py-0.5 text-[12px] text-foreground focus:outline-none"
            />
          );
        }

        if (editing && confirmingId === tag.id) {
          return (
            <span
              key={tag.id}
              className="flex items-center gap-1 rounded-full border border-destructive/30 px-2 py-0.5 text-[12px]"
            >
              <span className="text-faint">
                Delete {tag.name}?{count > 0 ? ` Off ${count} ${count === 1 ? "task" : "tasks"}` : ""}
              </span>
              <button
                type="button"
                // Keeps focus on Cancel, whose blur would otherwise close
                // this prompt before the click lands.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setConfirmingId(null);
                  onRemove(tag.id);
                }}
                className="rounded px-1 font-medium text-destructive hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Yes
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmingId(null)}
                onBlur={() => setConfirmingId(null)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setConfirmingId(null);
                }}
                className="rounded px-1 text-muted-foreground hover:bg-[var(--hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Cancel
              </button>
            </span>
          );
        }

        if (editing) {
          return (
            <span
              key={tag.id}
              className={`${CHIP} border-dashed border-border pr-1 text-foreground`}
            >
              <button
                type="button"
                onClick={() => {
                  setDraft(tag.name);
                  setRenamingId(tag.id);
                }}
                title="Click to rename"
                className="focus-visible:outline-none"
              >
                {tag.name}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingId(tag.id)}
                aria-label={`Delete tag ${tag.name}`}
                className="rounded-full p-0.5 text-faint hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <XIcon className="size-3" />
              </button>
            </span>
          );
        }

        const isSelected = selected === tag.id;
        return (
          <button
            key={tag.id}
            type="button"
            // Picking the selected one again goes back to everything.
            onClick={() => onSelect(isSelected ? null : tag.id)}
            aria-pressed={isSelected}
            className={`${CHIP} ${
              isSelected
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:bg-[var(--hover)]"
            }`}
          >
            {tag.name}
            <span className="tnum opacity-55">{count}</span>
          </button>
        );
      })}

      {adding ? (
        <span className="flex items-center gap-1.5">
          <input
            autoFocus
            value={newName}
            placeholder="new tag"
            onChange={(e) => setNewName(e.target.value)}
            onBlur={commitAdd}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitAdd();
              }
              if (e.key === "Escape") {
                setNewName("");
                setAdding(false);
              }
            }}
            aria-label="New tag name"
            className="w-24 rounded-full border border-primary/40 bg-transparent px-2 py-0.5 text-[12px] text-foreground placeholder:text-faint focus:outline-none"
          />
          {newName && preview !== newName ? (
            <span className="text-[11px] text-faint">
              {preview ? `saves as ${preview}` : "one word: letters, numbers, - or _"}
            </span>
          ) : null}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          aria-label="New tag"
          title="New tag"
          className={`${CHIP} border-transparent text-faint hover:text-muted-foreground`}
        >
          <PlusIcon className="size-3" />
          {tags.length === 0 ? "New tag" : null}
        </button>
      )}

      {tags.length > 0 ? (
        <button
          type="button"
          onClick={() => {
            setEditing((e) => !e);
            setRenamingId(null);
            setConfirmingId(null);
          }}
          aria-pressed={editing}
          title={editing ? "Done editing tags" : "Rename or delete tags"}
          className={`${CHIP} ml-auto border-transparent ${
            editing ? "text-primary" : "text-faint hover:text-muted-foreground"
          }`}
        >
          {editing ? "Done" : <PencilIcon className="size-3" />}
        </button>
      ) : null}
    </div>
  );
}
