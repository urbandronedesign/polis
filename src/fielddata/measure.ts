/** A simple measure taken on site. Asked with its value: an item without one would be read as zero. */

import { el } from '../ui/dom';
import type { Item } from './model';

export const MEASURES: [what: string, unit: string][] = [['Température de l’air', '°C'], ['Température d’une surface', '°C'], ['Niveau sonore (téléphone)', 'dB'], ['Largeur', 'm'], ['Hauteur', 'm'], ['Humidité', '%']];
export const advice = (what: string): string => (/sonore/.test(what) ? 'Indicatif : un téléphone se trompe facilement de 5 à 10 dB. Comparez deux endroits avec le même téléphone, ne citez pas la valeur seule.' : 'Indicatif : appareil non étalonné. Notez à l’ombre ou au soleil, et comparez avec le même appareil.');
/** « 12,5 » → 12.5; null when it is no number. */
export const readValue = (s: string): number | null => { const t = s.replace(/\s/g, '').replace(',', '.').replace('−', '-'); const v = Number(t); return t && Number.isFinite(v) && Math.abs(v) < 1e6 ? v : null; };

export function openMeasure(done: (m: NonNullable<Item['measure']>) => void): void {
  const bad = el('p', { class: 'missing', hidden: true });
  const help = el('p', { class: 'srcline' }, advice(MEASURES[0][0]));
  const what = el('select', { class: 'inp', onchange: () => { help.textContent = advice(MEASURES[what.selectedIndex][0]); } }, ...MEASURES.map(([w, u]) => el('option', {}, `${w} (${u})`)));
  const value = el('input', { class: 'inp', type: 'text', inputmode: 'decimal', maxlength: '12', autocomplete: 'off' });
  const close = () => { box.close(); box.remove(); };
  const box = el('dialog', { class: 'fd-dialog', 'aria-label': 'Mesurer' }, el('form', { onsubmit: (e: Event) => {
    e.preventDefault();
    const v = readValue(value.value);
    if (v === null) { bad.hidden = false; bad.textContent = 'Écrivez le nombre lu sur l’appareil, par exemple 12,5.'; return; }
    const [w, unit] = MEASURES[what.selectedIndex];
    close();
    done({ what: w, unit, value: v });
  } }, el('h2', {}, 'Mesurer'), el('label', { class: 'fd-field' }, 'Mesure', what), el('label', { class: 'fd-field' }, 'Valeur lue', value), help, bad,
  el('div', { class: 'actions' }, el('button', { type: 'submit', class: 'btn primary' }, 'Placer sur la carte'), el('button', { type: 'button', class: 'btn', onclick: close }, 'Fermer'))));
  box.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  document.body.append(box);
  box.showModal();
  value.focus();
}
