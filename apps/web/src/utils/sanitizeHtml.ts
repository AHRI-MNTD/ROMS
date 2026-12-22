/**
 * Allowlist HTML sanitizer for rich text authored in ROMS (SOP editor etc.).
 *
 * Anything not on the allowlist is removed: <script>, <iframe>, <style>, event
 * handler attributes (onerror, onclick, ...), javascript:/data: URLs, etc.
 * Rich text is stored in the database and shown to other users, so it must be
 * sanitized before every render to prevent stored XSS (which would expose the
 * viewer's login token).
 */
const ALLOWED_TAGS = new Set([
  "a", "b", "strong", "i", "em", "u", "s", "strike", "sub", "sup", "br", "p", "div", "span",
  "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "code", "hr",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "colgroup", "col", "font", "img",
]);
const DROP_WITH_CONTENT = new Set(["script", "style", "iframe", "object", "embed", "noscript", "template", "svg", "math", "link", "meta", "base", "form", "textarea", "select", "button", "input"]);
const ALLOWED_ATTRS = new Set(["href", "title", "colspan", "rowspan", "align", "valign", "width", "height", "color", "size", "face", "src", "alt", "style", "target", "rel"]);
const SAFE_URL = /^(https?:|mailto:|tel:|#|\/(?!\/))/i;
const SAFE_IMG = /^(https?:|\/(?!\/)|data:image\/(png|jpe?g|gif|webp);base64,)/i;
const UNSAFE_STYLE = /expression\s*\(|url\s*\(|javascript:|@import|behavior\s*:|[<>\\]/i;
// Only formatting properties an SOP editor produces; layout/positioning (position, z-index,
// top/left, display, opacity...) is dropped so content cannot overlay or hide the app UI.
const ALLOWED_CSS = new Set([
  "color", "background-color", "font-weight", "font-style", "font-size", "font-family",
  "text-decoration", "text-decoration-line", "text-align", "text-indent", "line-height",
  "vertical-align", "white-space", "list-style-type",
  "margin", "margin-left", "margin-right", "margin-top", "margin-bottom",
  "padding", "padding-left", "padding-right", "padding-top", "padding-bottom",
  "border", "border-collapse", "border-color", "border-style", "border-width",
  "border-top", "border-bottom", "border-left", "border-right",
  "width", "height", "max-width", "min-width",
]);

function cleanStyle(value: string): string {
  if (UNSAFE_STYLE.test(value)) return "";
  return value
    .split(";")
    .map((decl) => {
      const i = decl.indexOf(":");
      if (i < 0) return "";
      const prop = decl.slice(0, i).trim().toLowerCase();
      const val = decl.slice(i + 1).trim();
      return ALLOWED_CSS.has(prop) && val ? `${prop}: ${val}` : "";
    })
    .filter(Boolean)
    .join("; ");
}

function cleanNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) return doc.createTextNode(node.textContent ?? "");
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (DROP_WITH_CONTENT.has(tag)) return null;

  const children = Array.from(el.childNodes).map((c) => cleanNode(c, doc)).filter(Boolean) as Node[];
  if (!ALLOWED_TAGS.has(tag)) {
    // Unknown tag: keep its (sanitized) content, drop the tag itself
    const frag = doc.createDocumentFragment();
    children.forEach((c) => frag.appendChild(c));
    return frag;
  }

  const out = doc.createElement(tag);
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    const value = attr.value.trim();
    if (!ALLOWED_ATTRS.has(name)) continue;
    if (name === "href" && !SAFE_URL.test(value)) continue;
    if (name === "src" && (tag !== "img" || !SAFE_IMG.test(value))) continue;
    if (name === "style") {
      const css = cleanStyle(value);
      if (css) out.setAttribute("style", css);
      continue;
    }
    out.setAttribute(name, value);
  }
  if (tag === "a") {
    out.setAttribute("rel", "noopener noreferrer");
    if (out.getAttribute("target") && out.getAttribute("target") !== "_blank") out.removeAttribute("target");
  }
  children.forEach((c) => out.appendChild(c));
  return out;
}

export function sanitizeHtml(html: string | null | undefined): string {
  if (!html) return "";
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return String(html).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
  }
  const parsed = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const target = document.implementation.createHTMLDocument("");
  const container = target.createElement("div");
  Array.from(parsed.body.childNodes).forEach((n) => {
    const cleaned = cleanNode(n, target);
    if (cleaned) container.appendChild(cleaned);
  });
  return container.innerHTML;
}
