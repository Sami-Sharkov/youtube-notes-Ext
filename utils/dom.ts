// Tiny helpers so we don't need a UI framework.

// Creates an element, sets its properties and appends children:
//   el('button', { className: 'x', onclick: save }, ['Save'])
// Text is always added as text (never as HTML), so a note containing "<script>"
// is shown as plain text and can't run code (no XSS).
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

// Downloads text as a file, without needing the "downloads" permission.
export function downloadFile(filename: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  el('a', { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
