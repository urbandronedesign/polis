/** Which row of the right panel goes with which shape of the map. Light: the panel loads it, the layers do not come with it. Pure. */

import type { StopKind } from '../data/transport';

/** Written on a panel row as `data-map`: "layer#shape". */
export const ref = (layer: string, key = ''): string => `${layer}#${key}`;
export const parts = (r: string): { layer: string; key: string } => { const i = r.indexOf('#'); return { layer: r.slice(0, i), key: r.slice(i + 1) }; };

export const stopKey = (s: { name: string; kind: StopKind }): string => `${s.kind}|${s.name}`;
/** The panel adds the share of the parcel after the name the GPU gives. */
export const planKey = (text: string): string => text.replace(/ — (en limite de parcelle|(< )?\d+ % de la parcelle)$/, '');

/** Datasets of the City of Paris behind the "À vérifier au plan" facts of the panel, with a short name for the map. */
export const PARIS_SETS: [id: string, name: string, title: string][] = [
  ['plub_evp', 'Espace vert protégé (EVP)', 'EVP'], ['plub_elpv', 'Espace libre protégé à végétaliser (ELPV)', 'ELPV'], ['plub_ebc', 'Espace boisé classé (EBC)', 'EBC'],
  ['plub_eal', 'Espace à libérer (EAL)', 'EAL'], ['plub_vec', 'Volumétrie existante à conserver (VEC)', 'VEC'], ['plub_surf_pvp', 'Bâtiment protégé (PVP)', 'PVP'],
  ['plub_res_equi', 'Emplacement réservé pour équipement', 'Réservé : équipement'], ['plub_res_logt', 'Emplacement réservé pour logements', 'Réservé : logements'], ['plub_res_voie', 'Emplacement réservé pour voie', 'Réservé : voie'],
  ['plub_hmc', 'Hauteur maximale des constructions (HMC)', 'HMC'], ['plub_ecm', 'Emprise constructible maximale (ECM)', 'ECM'], ['plub_batmodrn', 'Bâtiments et ensembles modernes', 'Ensemble moderne'],
  ['plub_sectpart', 'Secteur à dispositions particulières', 'Secteur particulier'], ['plub_oap_perim', 'OAP sectorielle', 'OAP'], ['plub_fuseau', 'Fuseau de protection', 'Fuseau'],
  ['plub_srv_daev', 'Secteur de renforcement du végétal (DAEV)', 'Renforcement du végétal'], ['plub_srv_mce', 'Secteur de renforcement du végétal (MCE)', 'Renforcement du végétal'], ['plub_ceinture', 'Ceinture verte', 'Ceinture verte'],
];
export function planFactRef(label: string): string | undefined {
  const set = PARIS_SETS.find(([, name]) => name === label);
  if (set) return ref('plu-paris', set[0]);
  if (/végétal/i.test(label)) return ref('plu-paris', 'plub_srv_daev');
  if (/filet/i.test(label)) return ref('plu-filets', 'filet');
  return /plafond|hauteur/i.test(label) ? ref('plu-hauteurs', 'hauteur') : undefined;
}

/** Which map layer shows where a risk of the commune lies; undefined when no open map does. */
export function riskRef(label: string): string | undefined {
  const s = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/nappe/.test(s)) return ref('inondation-nappe');
  if (/inond|crue|submersion|ruissel/.test(s)) return ref('inondation-plan');
  if (/argile|retrait|gonflement/.test(s)) return ref('sol-argiles');
  if (/mouvement|cavit|carrier|effondrement|affaissement|eboulement|glissement|tassement/.test(s)) return ref('sol-carrieres');
  if (/industriel|installation|seveso/.test(s)) return ref('installations-classees');
  if (/pollu/.test(s)) return ref('sols-pollues');
  return undefined;
}

/** Step of the panel where a layer is read; the others have no row there. */
export const stepOf = (layer: string): 'site' | 'rules' | null =>
  (layer.startsWith('plu-') ? 'rules' : /^(fait|arrets-proches|soleil-vent-pente|inondation-|sol-|sols-|installations-|no2)/.test(layer) ? 'site' : null);
