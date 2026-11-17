const SLUG_INVALID = /[^a-z0-9]+/g;

/** URL-safe slug; caller appends a random suffix for uniqueness. */
export function createSlug(name: string): string {
  return name.toLowerCase().trim().replace(SLUG_INVALID, "-").replace(/^-+|-+$/g, "").slice(0, 48);
}
