/** Los atajos globales del montaje no deben atravesar ventanas modales. */
export function hayModalAbierto(): boolean {
  return !!document.querySelector('dialog[open], [aria-modal="true"], .ef-ventana')
}
