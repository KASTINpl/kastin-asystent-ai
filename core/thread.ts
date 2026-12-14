// Numer rozmowy z czatu w temacie maila, np. "Pytanie o tort [K7M2QX]". Alfabet jak w store.ts.
const REF = /\[([A-HJ-NP-Z2-9]{6})\]/gi;

export function findRefs(subject: string | null | undefined) {
  if (!subject) return [];
  return [...new Set([...subject.matchAll(REF)].map((m) => m[1].toUpperCase()))];
}

const PREFIX = /^\s*((re|odp|odp\.|fwd?|pd|aw|sv|antw|wg)\s*(\[\d+\])?\s*:\s*)+/i;

export function baseSubject(subject: string | null | undefined) {
  return (subject ?? "").replace(/\s+/g, " ").replace(PREFIX, "").trim();
}

// Dokladnie jedno "Re:" i numer rozmowy, zeby kolejny mail trafil do niej nawet bez naglowkow.
export function replySubject(subject: string | null | undefined, ref: string) {
  const base = baseSubject(subject) || "Twoja wiadomość";
  const withRef = findRefs(base).includes(ref) ? base : `${base} [${ref}]`;
  return `Re: ${withRef}`.slice(0, 250);
}

export function parseReferences(header: string | null | undefined) {
  return header ? (header.match(/<[^<>\s]{1,500}>/g) ?? []) : [];
}

const MAX_REFERENCES = 20;

// References = lancuch rodzica + jego Message-ID. Dlugi lancuch skracamy do pierwszego
// i ostatnich wpisow, bo serwery odrzucaja zbyt dlugie naglowki.
export function buildReferences(parent: string[], parentId: string | null | undefined) {
  const all = [...new Set([...parent, ...(parentId ? [parentId] : [])])];
  if (all.length <= MAX_REFERENCES) return all;
  return [all[0], ...all.slice(-(MAX_REFERENCES - 1))];
}
