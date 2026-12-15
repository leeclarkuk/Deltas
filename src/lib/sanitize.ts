import sanitizeHtml from "sanitize-html";

/**
 * Job descriptions come from third-party boards. Keep text structure only:
 * no scripts, styles, images, classes or inline styles; links open safely in a new tab.
 */
export function sanitizeDescription(html: string): string {
  const clean = sanitizeHtml(html, {
    allowedTags: ["p", "br", "ul", "ol", "li", "strong", "b", "em", "i", "u", "a", "h3", "h4", "blockquote", "code", "pre", "hr"],
    allowedAttributes: { a: ["href", "target", "rel"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
    transformTags: {
      h1: "h3",
      h2: "h3",
      h5: "h4",
      h6: "h4",
      div: "p",
      a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer nofollow" }),
    },
    exclusiveFilter: (frame) =>
      ["p", "li", "h3", "h4", "strong", "b", "em"].includes(frame.tag) && !frame.text.trim() && !frame.mediaChildren.length,
  });
  // Boards often pad with runs of <br>.
  return clean.replace(/(<br \/>\s*){3,}/g, "<br /><br />").trim();
}
