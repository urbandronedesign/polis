/** "Passé" control on the map: pick a period, fade between then and now. */

import { el } from './dom';
import { coverageAt, PERIODS, type Period } from '../map/history';
import type { ParcelMap } from '../map/map';

export function mountHistory(stage: HTMLElement, bar: HTMLElement, map: ParcelMap): void {
  let period: Period = PERIODS.find((p) => p.id === 'p1950')!;
  let open = false;
  let check = 0;

  const toggle = el('button', { class: 'chip', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'history' }, 'Passé');
  const select = el('select', { class: 'inp', 'aria-label': 'Période' }, ...PERIODS.map((p) => el('option', { value: p.id }, p.label)));
  select.value = period.id;
  const slider = el('input', { type: 'range', min: 0, max: 100, step: 5, value: 100, 'aria-label': 'Fondu entre aujourd’hui et le passé' });
  const alert = el('p', { role: 'status', hidden: true });
  const note = el('p', { class: 'srcline' });
  const panel = el(
    'section',
    { class: 'history', id: 'history', 'aria-label': 'Le site dans le passé', hidden: true },
    el('h2', { class: 'eyebrow' }, 'Le site dans le passé'),
    select,
    el('div', { class: 'history-fade' }, el('span', {}, 'Aujourd’hui'), slider, el('span', {}, 'Passé')),
    alert,
    note,
  );

  const verify = async () => {
    if (!open) return;
    const n = ++check;
    const p = period;
    const c = map.map.getCenter();
    const state = await coverageAt(p, c.lng, c.lat, map.map.getZoom());
    if (n !== check || !open) return;
    alert.hidden = state === 'yes';
    alert.className = state === 'none' ? 'history-none' : 'missing';
    alert.textContent =
      state === 'none' ? 'Pas d’image ici pour cette période : vous voyez le fond actuel.' : 'Image non récupérée : le service IGN ne répond pas. Réessayez plus tard.';
  };
  const show = () => {
    check++;
    alert.hidden = true;
    note.textContent = `${period.note} Source : IGN Géoplateforme${period.id === 'cassini' ? ', BnF' : ''}.`;
    map.showHistory(open ? period : null, Number(slider.value) / 100);
    // Closer than this the image is only enlarged, down to a blur. The user can still zoom in.
    const sharp = period.maxzoom - 0.5;
    if (open && map.map.getZoom() > sharp) map.map.easeTo({ zoom: sharp, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 400 });
    void verify();
  };

  toggle.addEventListener('click', () => {
    open = !open;
    panel.hidden = !open;
    toggle.classList.toggle('on', open);
    toggle.setAttribute('aria-expanded', String(open));
    show();
  });
  select.addEventListener('change', () => {
    period = PERIODS.find((p) => p.id === select.value)!;
    show();
  });
  slider.addEventListener('input', () => map.fadeHistory(Number(slider.value) / 100));
  map.map.on('moveend', () => void verify());

  bar.append(toggle);
  stage.append(panel);
}
