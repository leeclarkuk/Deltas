/**
 * Likely board slugs for a company name, most likely first.
 * "Scale AI" -> scaleai, scale-ai, scale; "Hugging Face" -> huggingface, hugging-face.
 */
export function slugCandidates(name: string): string[] {
  const words = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (!words.length) return [];
  const joined = words.join("");
  const out = [joined, words.join("-")];
  // Companies often drop a trailing "AI", "Labs", "Inc"... from their slug.
  const trimmed = words.filter((w, i) => i === 0 || !["ai", "labs", "inc", "hq", "technologies", "the"].includes(w));
  out.push(trimmed.join(""));
  return [...new Set(out)].filter((s) => s.length >= 2);
}
