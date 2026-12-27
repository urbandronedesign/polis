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

/** A service that did not answer: never styled like "nothing there". */
const missing = (text: string) => el('p', { class: 'missing' }, text);
const fr = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const ABSENT = 'non récupéré';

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
    el('h3', { class: 'eyebrow' }, 'Ensoleillement (calculé)'),
    kv('Hauteur solaire midi — été', `${fr(s.summerSolsticeNoonAltitudeDeg)}°`),
    kv('Hauteur solaire midi — hiver', `${fr(s.winterSolsticeNoonAltitudeDeg)}°`),
    kv('Durée du jour — été / hiver', `${fr(s.summerDayLengthHours)} h / ${fr(s.winterDayLengthHours)} h`),
  );
  return box;
}

function topoSection(site: SiteData): HTMLElement {
  const box = el('section', { style: 'margin-top:18px' });
  box.append(el('h3', { class: 'eyebrow' }, 'Topographie (RGE ALTI)'));
  if (!site.topography) {
    box.append(missing('Altimétrie non récupérée : le service IGN ne répond pas.'));
    return box;
  }
  const t = site.topography;
  box.append(
    kv('Altitude', `${fr(t.elevationM)} m`),
    kv('Pente', `${fr(t.slope.slopePct)} %`),
    kv('Exposition', `${compass(t.slope.aspectDeg)} (${t.slope.aspectDeg}°)`),
  );
  return box;
}

function risksSection(site: SiteData): HTMLElement {
  const box = el('section', { style: 'margin-top:18px' });
  box.append(el('h3', { class: 'eyebrow' }, 'Risques (Géorisques)'));
  const r = site.risks;
  if (!r) {
    box.append(missing(RISKS_MISSING));
    return box;
  }
  if (!r.risks.length) box.append(el('p', { class: 'muted' }, RISKS_NONE));
  for (const item of r.risks.slice(0, 8)) box.append(kv(item.label, 'recensé'));
  if (r.risks.length > 8) box.append(el('p', { class: 'srcline' }, `… et ${r.risks.length - 8} autres, listés dans l’export.`));
  if (r.clayHazard) box.append(kv('Argiles (RGA)', r.clayHazard));
  if (r.clayUnavailable) box.append(missing(CLAY_MISSING));
  return box;
}

function transportSection(site: SiteData): HTMLElement {
  const box = el('section', { style: 'margin-top:18px' });
  box.append(el('h3', { class: 'eyebrow' }, 'Transport (OSM)'));
  if (!site.transport) {
    box.append(missing(STOPS_MISSING));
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
  box.append(el('h3', { class: 'eyebrow' }, 'Climat & air (Open-Meteo)'));
  const e = site.environment;
  if (!e) {
    box.append(missing('Climat et air non récupérés : Open-Meteo ne répond pas.'));
    return box;
  }
  const c = e.climate;
  box.append(
    kv('Température moyenne (1 an)', c.meanTempC === null ? ABSENT : `${fr(c.meanTempC)} °C`),
    kv('Précipitations (1 an)', c.annualPrecipMm === null ? ABSENT : `${fr(c.annualPrecipMm)} mm`),
    kv('Indice qualité air (EU)', e.air.europeanAqi === null ? ABSENT : String(e.air.europeanAqi)),
    kv('PM2.5 / PM10', e.air.pm25 === null && e.air.pm10 === null ? ABSENT : `${e.air.pm25 === null ? ABSENT : fr(e.air.pm25)} / ${e.air.pm10 === null ? ABSENT : fr(e.air.pm10)} µg/m³`),
  );
  return box;
}

export function renderSite(site: SiteData): HTMLElement {
  const wrap = el('section', {});
  wrap.append(
    el('h2', { style: 'margin-top:26px;border-top:1px solid var(--hairline);padding-top:16px' }, 'Site'),
    sunSection(site),
    topoSection(site),
    risksSection(site),
    transportSection(site),
    envSection(site),
    site.wind ? windSection(site.wind) : site.wind === null ? missing('Vent : données non récupérées.') : el('p', { class: 'srcline', style: 'margin-top:18px' }, 'Vent : chargement des mesures…'),
  );
  return wrap;
}
