/**
 * Render the Milestone-B site sections (sun, risks, transport, topography,
 * environment) into the dossier. Figures are mono/tabular; missing data is said
 * plainly ("non récupéré"), never faked.
 */

import { el } from './dom';
import type { SiteData } from '../site/site';
import { windSection } from './wind';
import { RISKS_MISSING, RISKS_NONE, CLAY_MISSING, STOPS_MISSING } from '../site/wording';
import type { StopKind } from '../data/transport';

function kv(k: string, v: string): HTMLElement {
  return el('div', { class: 'kv' }, el('span', { class: 'k' }, k), el('span', { class: 'v' }, v));
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
function compass(deg: number): string {
  return COMPASS[Math.round(deg / 45) % 8];
}

const KIND_LABEL: Record<StopKind, string> = {
  bus: 'Bus',
  tram: 'Tram',
  rail: 'Gare',
  subway: 'Métro',
  stop: 'Arrêt',
};

function sunSection(site: SiteData): HTMLElement {
  const s = site.sun;
  const box = el('section', { style: 'margin-top:18px' });
  box.append(
    el('p', { class: 'eyebrow' }, 'Ensoleillement (calculé)'),
    kv('Hauteur solaire midi — été', `${s.summerSolsticeNoonAltitudeDeg}°`),
    kv('Hauteur solaire midi — hiver', `${s.winterSolsticeNoonAltitudeDeg}°`),
    kv('Durée du jour — été / hiver', `${s.summerDayLengthHours} h / ${s.winterDayLengthHours} h`),
  );
  return box;
}

function topoSection(site: SiteData): HTMLElement {
  const box = el('section', { style: 'margin-top:18px' });
  box.append(el('p', { class: 'eyebrow' }, 'Topographie (RGE ALTI)'));
  if (!site.topography) {
    box.append(el('p', { class: 'muted' }, 'Altimétrie non récupérée.'));
    return box;
  }
  const t = site.topography;
  box.append(
    kv('Altitude', `${t.elevationM} m`),
    kv('Pente', `${t.slope.slopePct} %`),
    kv('Exposition', `${compass(t.slope.aspectDeg)} (${t.slope.aspectDeg}°)`),
  );
  return box;
}

function risksSection(site: SiteData): HTMLElement {
  const box = el('section', { style: 'margin-top:18px' });
  box.append(el('p', { class: 'eyebrow' }, 'Risques (Géorisques)'));
  const r = site.risks;
  if (!r) {
    box.append(el('p', { class: 'vw-alert' }, RISKS_MISSING));
    return box;
  }
  if (!r.risks.length) box.append(el('p', { class: 'muted' }, RISKS_NONE));
  for (const item of r.risks.slice(0, 8)) box.append(kv(item.label, '⚠'));
  if (r.risks.length > 8) box.append(el('p', { class: 'srcline' }, `… et ${r.risks.length - 8} autres, listés dans l’export.`));
  if (r.clayHazard) box.append(kv('Argiles (RGA)', r.clayHazard));
  if (r.clayUnavailable) box.append(el('p', { class: 'vw-alert' }, CLAY_MISSING));
  return box;
}

function transportSection(site: SiteData): HTMLElement {
  const box = el('section', { style: 'margin-top:18px' });
  box.append(el('p', { class: 'eyebrow' }, 'Transport (OSM)'));
  if (!site.transport) {
    box.append(el('p', { class: 'muted' }, STOPS_MISSING));
    return box;
  }
  if (!site.transport.length) {
    box.append(el('p', { class: 'muted' }, 'Aucun arrêt à proximité (500 m).'));
    return box;
  }
  for (const stop of site.transport.slice(0, 8)) {
    box.append(kv(`${KIND_LABEL[stop.kind]} · ${stop.name}`, `${stop.distanceM} m`));
  }
  return box;
}

function envSection(site: SiteData): HTMLElement {
  const box = el('section', { style: 'margin-top:18px' });
  box.append(el('p', { class: 'eyebrow' }, 'Climat & air (Open-Meteo)'));
  const e = site.environment;
  if (!e) {
    box.append(el('p', { class: 'muted' }, 'Données climat non récupérées.'));
    return box;
  }
  const c = e.climate;
  box.append(
    kv('Température moyenne (1 an)', c.meanTempC === null ? '—' : `${c.meanTempC} °C`),
    kv('Précipitations (1 an)', c.annualPrecipMm === null ? '—' : `${c.annualPrecipMm} mm`),
    kv('Indice qualité air (EU)', e.air.europeanAqi === null ? '—' : String(e.air.europeanAqi)),
    kv('PM2.5 / PM10', `${e.air.pm25 ?? '—'} / ${e.air.pm10 ?? '—'} µg/m³`),
  );
  return box;
}

export function renderSite(site: SiteData): HTMLElement {
  const wrap = el('div', {});
  wrap.append(
    el('p', { class: 'eyebrow', style: 'margin-top:22px;border-top:1px solid var(--hairline);padding-top:14px' }, 'Dossier site'),
    sunSection(site),
    topoSection(site),
    risksSection(site),
    transportSection(site),
    envSection(site),
    site.wind ? windSection(site.wind) : el('p', { class: 'srcline', style: 'margin-top:18px' }, site.wind === null ? 'Vent : données non récupérées.' : 'Vent : chargement des mesures…'),
  );
  return wrap;
}
