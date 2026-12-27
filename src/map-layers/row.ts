/** A panel row the map can show: a click there points at its shape (control.ts). */
export function linked<T extends HTMLElement>(row: T, map: string | undefined): T {
  if (!map) return row;
  row.dataset.map = map;
  row.tabIndex = 0;
  row.setAttribute('role', 'button');
  row.title = 'Montrer sur la carte';
  return row;
}
