/*
 * Tag names, in the one shape every caller agrees on.
 *
 * A tag is one lowercase word: letters, digits, "-" and "_". That is what makes
 * "@work" typeable at the end of a title, and what lets the database's plain
 * unique index stand in for a case-insensitive one. The browser, the server
 * actions and the MCP tools all pass names through here before comparing or
 * storing them, so "Work", "@work" and " work " are the same tag everywhere.
 */

export const TAG_MAX = 30;

const SHAPE = /^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u;

/** The stored form of a tag name, or null if there is no valid tag in it. */
export function normalizeTagName(raw: string): string | null {
  const name = raw
    .trim()
    .replace(/^[@#]+/, "")
    .toLowerCase()
    .replace(/\s+/g, "-");
  if (!name || name.length > TAG_MAX || !SHAPE.test(name)) return null;
  return name;
}

/** "@word" tokens anywhere in a title. The lookbehind keeps emails out. */
const TAG_TOKEN = /(?<![\p{L}\p{N}_])@([\p{L}\p{N}][\p{L}\p{N}_-]*)/gu;

/**
 * Splits "Fix login bug @work @urgent" into the title and its tag names.
 *
 * Every "@word" is taken out of the title, wherever it sits, and the spaces it
 * leaves are closed up. A title that would be left empty keeps its text, since
 * a task with nothing to read is worse than a stray "@".
 */
export function parseTagTokens(value: string): { title: string; names: string[] } {
  const names: string[] = [];
  const title = value
    .replace(TAG_TOKEN, (_, word: string) => {
      const name = normalizeTagName(word);
      if (name && !names.includes(name)) names.push(name);
      return name ? "" : `@${word}`;
    })
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!title) return { title: value.trim(), names: [] };
  return { title, names };
}
