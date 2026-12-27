/**
 * The one registry of what the assistant can do in Polis. Each tool becomes an MCP tool
 * (mcp.ts). Rules of the house:
 *  - a règlement value leaves here only with its verbatim quote, article and link;
 *  - missing data says "non récupéré", never "none";
 *  - nothing here can confirm or retain a rule: only the user's click in the dossier does;
 *  - no capacity, no GO / NO-GO, and not the workshop's invented test rule either;
 *  - an action goes through `approve` (a click) before it changes anything.
 */

import type { GeocodeHit } from '../data/geocode';
import { titled } from '../data/climate';
import { CLIMATE_LIMIT, CLIMATE_MISSING, climateSentences, noStation } from '../ui/climate';
import { mainSectors, roseOf, SEASONS } from '../data/wind';
import { articlesForZone, splitArticles } from '../plu/articles';
import { RULE_CATALOG } from '../plu/catalog';
import type { ParcelDossier } from '../plu/fetch';
import { findZoneChapter } from '../kb/chunk';
import { pageAt } from '../plu/pdfText';
import { statements, type Reading } from '../plu/readings';
import { validateRule, type PluRule } from '../plu/rules';
import type { SiteData } from '../site/site';
import { CLAY_MISSING, RISKS_MISSING, RISKS_NONE, STOPS_MISSING } from '../site/wording';
import type { WorkshopHandle } from '../volume/handle';
import { MAX_LEVELS, floorAreaOf, footprintOf, heightOf } from '../volume/model';
import { floorsOf, resize, setRing, topOf } from '../volume/blocks';
import { edge, setWallLength } from '../volume/shape';
import { BREAKS } from '../volume/sunhours';

/** Shown beside the answer, straight from here: never rebuilt from the model's text. */
export interface ChatSource {
  /** 'extrait' = règlement text; 'zonage' and 'plan' = GPU / city data; 'donnee' = site data. */
  kind: 'extrait' | 'zonage' | 'plan' | 'donnee';
  parcelId: string;
  label: string;
  /** Verbatim. */
  quote?: string;
  /** Where it applies, as printed in the document. */
  scope?: string;
  /** The value Polis read in the quote, with its unit. */
  value?: string;
  article?: string;
  page?: number;
  document?: string;
  url?: string;
  status?: string;
}

export interface ToolOutput {
  /** What the model reads. */
  data: unknown;
  sources?: ChatSource[];
}

/** A change waiting for the user's click. */
export interface Proposal {
  title: string;
  details: string[];
}

export interface AppContext {
  dossier(): ParcelDossier | null;
  site(): SiteData | null;
  workshop(): WorkshopHandle | null;
  reglementText(gpuDocId: string): Promise<string | undefined>;
  geocode(query: string): Promise<GeocodeHit[]>;
  /** Same path as a click on the map. */
  openParcel(lon: number, lat: number): Promise<void>;
  /** True only after the user's click. */
  approve(p: Proposal, signal: AbortSignal): Promise<boolean>;
}

export interface PolisTool {
  name: string;
  title: string;
  description: string;
  /** JSON Schema of the arguments. */
  input: { type: 'object'; properties: Record<string, object>; required?: string[]; additionalProperties: false };
  /** Actions change the app and always ask for a click. */
  action: boolean;
  run(args: Record<string, unknown>, signal: AbortSignal): Promise<ToolOutput> | ToolOutput;
}

/** A refusal the model can read and explain. */
export class ToolError extends Error {}

export const UNDETERMINED = 'non déterminé';
const NOT_FETCHED = 'non récupéré';
const NO_LINK = 'lien non fourni par le GPU';
const NOT_READ = 'Règlement non récupéré pour cette parcelle. L’utilisateur doit cliquer « Récupérer via le GPU » dans le dossier. D’ici là, toute règle est non déterminée.';
const fr = (v: number, d = 1) => v.toLocaleString('fr-FR', { maximumFractionDigits: d });
/** The parcel's own rules, then side measures, then other sectors. */
const rank = (r: Reading) => (r.otherSector ? 2 : r.detail ? 1 : 0);
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()} […]` : s);

const KIND: Record<Reading['kind'], string> = {
  value: 'valeur', formula: 'formule à calculer selon le projet', non_reglemente: 'non réglementé', plan: 'voir le document graphique',
  renvoi: 'voir les dispositions générales', a_lire: 'à lire',
};

function shown(rule: PluRule, value: PluRule['value']): string {
  if (Array.isArray(value)) return value.join(', ');
  if (rule.unit === '%' || rule.key === 'ces') return `${fr(Number(value) * 100)} %`;
  return `${typeof value === 'number' ? fr(value, 2) : value}${rule.unit ? ` ${rule.unit}` : ''}`;
}

/** Lower case, no accents, same length: positions stay valid in the original text. */
const fold = (s: string) => Array.from({ length: s.length }, (_, i) => s[i].normalize('NFD')[0].toLowerCase()).join('');
const STOP = new Set(['les', 'des', 'une', 'aux', 'est', 'que', 'qui', 'quoi', 'quel', 'quelle', 'quels', 'quelles', 'pour', 'par', 'sur', 'dans', 'avec', 'sont', 'zone', 'plu', 'reglement', 'regle', 'regles', 'article']);

export function createTools(ctx: AppContext): PolisTool[] {
  const need = (): ParcelDossier => {
    const d = ctx.dossier();
    if (!d) throw new ToolError('Aucune parcelle ouverte. Demandez une adresse à l’utilisateur, ou invitez-le à cliquer sur la carte.');
    return d;
  };
  const text = (d: ParcelDossier) => (d.tierA.gpuDocId ? ctx.reglementText(d.tierA.gpuDocId) : Promise.resolve(undefined));

  /** Read on the city's plans: shown first, because a plan value replaces the written general rule. */
  const planGroup = (d: ParcelDossier) => ({
    data: (d.planFacts ?? []).map((p) => ({ sujet: p.label, valeur: p.value, source: p.source, lien: p.url })),
    sources: (d.planFacts ?? []).map((p): ChatSource => ({
      kind: 'plan', parcelId: d.parcel.id, label: p.label, quote: p.value, document: p.source, url: p.url, status: 'lu sur le plan de la Ville, à vérifier au plan',
    })),
  });

  let hits: GeocodeHit[] = [];
  let index: { key: string; zone: Unit[]; elsewhere: Unit[] } | null = null;

  const none = { type: 'object', properties: {}, additionalProperties: false } as const;

  return [
    {
      name: 'parcelle_actuelle',
      title: 'Parcelle et zonage',
      description: 'La parcelle ouverte dans Polis : référence, surface, zone du PLU, document, prescriptions, servitudes, hauteurs lues sur les plans, avertissements.',
      input: none,
      action: false,
      run() {
        const d = need();
        const { tierA: a, parcel } = d;
        const list = (items: string[]) => (items.length ? items : 'aucune trouvée dans le GPU pour cette parcelle');
        const sources: ChatSource[] = [];
        if (a.zoneCode) {
          sources.push({
            kind: 'zonage', parcelId: parcel.id, label: `Zone ${a.zoneCode}`, quote: a.citation.quote, document: a.partition,
            url: a.citation.url, status: 'Géoportail de l’urbanisme',
          });
        }
        for (const [label, items] of [['Prescriptions', a.prescriptions], ['Servitudes (SUP)', a.servitudes]] as const) {
          if (items.length) sources.push({ kind: 'zonage', parcelId: parcel.id, label, quote: items.join(', '), document: a.partition, url: a.citation.url, status: 'Géoportail de l’urbanisme' });
        }
        const plan = planGroup(d);
        sources.push(...plan.sources);
        return {
          data: {
            parcelle: parcel.id,
            commune_insee: parcel.codeInsee,
            surface: `${fr(d.terrainAreaM2, 0)} m² (cadastre)`,
            zone: a.zoneCode ?? UNDETERMINED,
            libelle_zone: a.zoneLabel ?? a.citation.quote,
            document: a.documentType,
            rnu: a.isRnu ? 'oui : aucun document local, le règlement national s’applique' : 'non établi comme RNU',
            approuve_le: a.approvalDate ?? 'date non fournie par le GPU',
            lien: a.citation.url ?? NO_LINK,
            autres_zones: (d.zones ?? []).filter((z) => !z.limitOnly && z.zoneCode !== a.zoneCode).map((z) => z.zoneCode),
            prescriptions: a.isRnu ? 'sans objet' : list(a.prescriptions),
            servitudes: list(a.servitudes),
            ...(plan.data.length ? { lu_sur_le_plan_de_la_ville_a_verifier: plan.data } : {}),
            largeur_de_voie: d.streetWidthM ? `${fr(d.streetWidthM, 2)} m, mesurée par l’utilisateur` : 'non mesurée',
            avertissements: d.warnings ?? [],
          },
          sources,
        };
      },
    },
    {
      name: 'regles_plu',
      title: 'Règles du PLU',
      description: 'Les règles pour la parcelle : d’abord ce que Polis a lu sur le plan de la Ville (hauteurs, filets, secteurs), puis les extraits du règlement de la zone avec article, page, lien, et si l’utilisateur a retenu une valeur. Sans argument : état de toutes les règles. Avec `regle` : tous les extraits de cette règle. À appeler avant toute phrase sur une règle.',
      input: {
        type: 'object',
        properties: { regle: { type: 'string', enum: RULE_CATALOG.map((r) => r.key), description: RULE_CATALOG.map((r) => `${r.key} = ${r.label}`).join(' ; ') } },
        additionalProperties: false,
      },
      action: false,
      async run({ regle }) {
        const d = need();
        if (d.tierA.isRnu) return { data: { statut: UNDETERMINED, raison: 'Commune au règlement national d’urbanisme : aucun règlement local à lire.' } };
        const link = d.tierA.citation.url;
        const document = [d.tierA.documentType, d.tierA.partition].filter(Boolean).join(' ');
        const sources: ChatSource[] = [];
        const rules = d.rules.filter((r) => !regle || r.key === regle).map((raw) => {
          const r = validateRule(raw); // unsourced value ⇒ not determined, whatever was stored
          const base = { regle: r.key, sujet: r.label, ...(r.review ? { a_revoir: 'une valeur retenue auparavant a été retirée après une meilleure lecture ; l’utilisateur doit choisir de nouveau' } : {}) };
          const readings = (r.readings ?? []).filter((x) => x.quote.trim() && x.article.trim())
            .sort((a, b) => rank(a) - rank(b)); // the parcel's own rules first: the list is cut below
          const read = {
            extraits: regle ? readings.slice(0, 10).map((x) => {
              const value = x.kind === 'value' && x.value !== undefined ? shown(r, x.value) : undefined;
              const status = x.otherSector ? 'autre secteur, à vérifier' : x.detail ? 'mesure secondaire, pas la règle' : 'extrait lu, non retenu';
              sources.push({
                kind: 'extrait', parcelId: d.parcel.id, label: r.label, quote: x.quote, scope: x.scope, value, article: x.article, page: x.page, document, url: link, status,
              });
              return {
                nature: KIND[x.kind], ...(value ? { valeur: value } : {}), citation: cut(oneLine(x.quote), 700), article: x.article,
                page: x.page ?? 'inconnue', lien: link ?? NO_LINK, ou: x.scope ?? 'non précisé', ...(x.otherSector ? { attention: 'concerne un autre secteur ou un cas particulier' } : x.detail ? { attention: 'mesure secondaire (profondeur, dépassement, seuil…) : ce n’est pas la valeur de la règle' } : {}),
              };
            }) : `${readings.length} extrait(s) : rappelez regles_plu avec regle="${r.key}"`,
            ...(regle && readings.length > 10 ? { non_montres: readings.length - 10 } : {}),
          };
          if (r.value === null || r.provenance !== 'confirmed') {
            return { ...base, valeur: UNDETERMINED, statut: readings.length ? 'extraits lus, l’utilisateur n’a retenu aucune valeur' : 'aucun extrait lu', ...(readings.length ? read : {}) };
          }
          const c = r.citation!;
          const url = c.url ?? link;
          const status = r.confirmed ? 'retenue par l’utilisateur' : 'proposée, non confirmée par l’utilisateur';
          const value = shown(r, r.value);
          sources.unshift({
            kind: 'extrait', parcelId: d.parcel.id, label: r.label, quote: c.quote, scope: r.note, value, article: c.article, page: c.page, document: c.documentTitle ?? document, url, status,
          });
          return { ...base, valeur: value, statut: status, citation: cut(oneLine(c.quote), 700), article: c.article, page: c.page ?? 'inconnue', lien: url ?? NO_LINK, ...(readings.length ? read : {}) };
        });
        const plan = planGroup(d);
        const anything = d.rules.some((r) => r.readings?.length || r.value !== null) || !!(await text(d));
        return {
          data: {
            ...(plan.data.length ? { lu_sur_le_plan_de_la_ville_a_verifier: plan.data } : {}),
            zone: d.tierA.zoneCode ?? UNDETERMINED, document, ...(anything ? {} : { avertissement: NOT_READ }), regles: rules,
            rappel: 'Seul l’utilisateur peut retenir une règle, dans le dossier. Un extrait non retenu n’est pas une règle confirmée. Donnez toujours la condition ou le lieu où l’extrait s’applique (« ou »).',
          },
          sources: [...sources, ...plan.sources],
        };
      },
    },
    {
      name: 'chercher_reglement',
      title: 'Recherche dans le règlement',
      description: 'Cherche des mots dans le texte du règlement déjà récupéré, au chapitre de la zone de la parcelle. Rend des extraits exacts avec article et page.',
      input: {
        type: 'object',
        properties: {
          mots: { type: 'string', minLength: 3, maxLength: 120, description: 'Un à quatre mots du sujet, ex. « toiture terrasse végétalisée »' },
          tout_le_document: { type: 'boolean', description: 'Chercher aussi hors du chapitre de la zone (dispositions générales, autres zones).' },
        },
        required: ['mots'],
        additionalProperties: false,
      },
      action: false,
      async run({ mots, tout_le_document }) {
        const d = need();
        const zone = d.tierA.zoneCode;
        const full = await text(d);
        if (!full || !zone) return { data: { statut: NOT_FETCHED, raison: zone ? NOT_READ : 'Aucune zone connue pour cette parcelle.' } };
        const key = `${d.tierA.gpuDocId}|${zone}|${full.length}`;
        if (index?.key !== key) index = { key, ...indexReglement(full, zone) };
        const words = [...new Set(fold(String(mots)).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => (w.length > 4 ? w.replace(/[sx]$/, '') : w)))];
        if (!words.length) throw new ToolError('Donnez au moins un mot du sujet cherché.');
        const search = (units: Unit[], max: number) => units
          .map((u) => ({ u, score: words.filter((w) => u.folded.includes(w)).length }))
          .filter((x) => x.score >= Math.max(1, Math.ceil(words.length / 2)))
          .sort((a, b) => b.score - a.score) // stable: document order inside a score
          .slice(0, max).map((x) => x.u);
        const inZone = search(index.zone, 6);
        const link = d.tierA.citation.url;
        const show = (u: Unit) => ({ ...(u.title ? { titre_article: u.title } : {}), ...(u.before ? { juste_avant: u.before } : {}), citation: cut(oneLine(u.text), 600), article: u.article ?? 'article non identifié : ne pas citer comme règle', page: u.page ?? 'inconnue', lien: link ?? NO_LINK });
        return {
          data: {
            zone, mots: words, attention: 'Un extrait est isolé de son contexte : « juste_avant » peut porter la condition ou le terrain visé. Ne le présentez jamais comme la règle générale de la parcelle.',
            extraits: inZone.length ? inZone.map(show)
              : index.zone.length ? 'Ces mots n’ont pas été trouvés dans le chapitre de la zone. Cela ne prouve pas qu’aucune règle n’existe : le sujet reste non déterminé.'
                : 'Chapitre de la zone introuvable dans ce document : non déterminé.',
            ...(tout_le_document ? {
              hors_zone: { avertissement: 'Hors du chapitre de la zone : peut viser une autre zone. À lire dans le document, ne pas présenter comme une règle de la parcelle.', extraits: search(index.elsewhere, 4).map(show) },
            } : {}),
          },
          // Without an article a passage is not a citable rule, so it is not offered as a source.
          sources: inZone.filter((u) => u.article).map((u): ChatSource => ({
            kind: 'extrait', parcelId: d.parcel.id, label: `Règlement, zone ${zone}`, quote: cut(u.text, 1500), article: u.article, page: u.page, scope: u.title,
            document: [d.tierA.documentType, d.tierA.partition].filter(Boolean).join(' '), url: link, status: 'extrait trouvé, non retenu',
          })),
        };
      },
    },
    {
      name: 'donnees_site',
      title: 'Données du site',
      description: 'Données du site de la parcelle : hauteur du soleil et durée du jour, topographie, risques, transport, climat et air, vent. Pas les heures de soleil reçues au sol : pour elles, volume_dessine. « non récupéré » veut dire inconnu, pas absent.',
      input: {
        type: 'object',
        properties: { theme: { type: 'string', enum: ['tout', 'soleil', 'topographie', 'risques', 'transport', 'climat', 'vent'] } },
        additionalProperties: false,
      },
      action: false,
      run({ theme = 'tout' }) {
        const d = need();
        const s = ctx.site();
        if (!s) return { data: { statut: `${NOT_FETCHED} : les données du site chargent encore, ou n’ont pas pu être chargées. Réessayez dans quelques secondes.` } };
        return siteOutput(s, d.parcel.id, String(theme));
      },
    },
    {
      name: 'volume_dessine',
      title: 'Volume dessiné',
      description: 'Le bâtiment dessiné dans l’atelier volume : niveaux, hauteurs, emprise, murs. C’est aussi le seul outil pour les heures de soleil reçues au sol par la parcelle et ses abords (carte à afficher dans l’atelier).',
      input: none,
      action: false,
      run() {
        const w = workshopFor(ctx, need());
        const p = w.model.project;
        const foot = footprintOf(p);
        const out = w.outside();
        const sun = w.sun();
        const hours = sun.state === 'off' ? 'non calculé : dites à l’utilisateur de cliquer « Afficher la carte » (Heures de soleil au sol) dans l’atelier, puis de reposer la question'
          : sun.state === 'waiting' ? 'calcul en cours, réessayez dans quelques secondes'
            : {
                jour: sun.day,
                objet: 'Soleil direct au sol pour ce seul jour, choisi par l’utilisateur. Ce n’est ni le pire ni le meilleur jour de l’année.',
                sol_libre_de_la_parcelle_avec_le_projet_dessine: sun.parcel ? `${fr(sun.parcel.mean)} h` : 'aucun sol libre',
                repartition_de_ce_sol_libre: sun.parcel?.shares.map((v, i) => `${BREAKS[i + 1] ? `${BREAKS[i]} à ${BREAKS[i + 1]} h` : `${BREAKS[i]} h et plus`} : ${Math.round(v * 100)} %`),
                sol_autour_de_la_parcelle_sur_20_m: sun.around ? `${fr(sun.around.with)} h avec le projet dessiné, ${fr(sun.around.without)} h sans lui` : NOT_FETCHED,
                limites: `Ciel dégagé. ${sun.limits ?? ''} Indicatif, pas une étude réglementaire.`,
              };
        return {
          data: {
            volumes: p.blocks.length ? p.blocks.map((b, i) => ({
              volume: i + 1, niveaux: b.levels, ...(p.blocks.length === 1 ? { niveaux_au_dessus_du_rez: `R+${b.levels - 1}` } : {}), hauteur_etage: `${fr(b.floorH, 2)} m`,
              du_bas_au_haut: `de ${fr(b.from, 2)} m à ${fr(topOf(b), 2)} m au-dessus du sol fini`, cours_ou_percements: b.holes.length,
              murs: b.outline.map((_, k) => `mur ${k + 1} : ${fr(edge(b.outline, k).len, 2)} m`),
            })) : 'aucun volume dessiné',
            planchers: floorsOf(p.blocks).map((f) => `${f.name} : ${fr(f.area)} m²`),
            hauteur_totale: `${fr(heightOf(p), 2)} m`, emprise_dessinee: `${fr(foot)} m²`, somme_des_planchers_bruts: `${fr(floorAreaOf(p))} m²`,
            sol_fini: `${fr(p.baseZ, 2)} m NGF`,
            depassement_de_la_parcelle: out > 0.05 ? `${fr(out)} m²` : 'aucun',
            heures_de_soleil: hours,
            rappel: 'Mesures brutes du dessin, non vérifiées au PLU. Ce n’est ni une surface de plancher réglementaire, ni une capacité.',
          },
        };
      },
    },
    {
      name: 'chercher_adresse',
      title: 'Recherche d’adresse',
      description: 'Cherche une adresse française et rend une liste numérotée. N’ouvre rien : utilisez ensuite ouvrir_parcelle.',
      input: {
        type: 'object',
        properties: { adresse: { type: 'string', minLength: 3, maxLength: 160, description: 'Numéro, rue, ville. Rien d’autre : ce texte part au service d’adresses de l’IGN.' } },
        required: ['adresse'],
        additionalProperties: false,
      },
      action: false,
      async run({ adresse }) {
        try {
          hits = await ctx.geocode(String(adresse));
        } catch {
          hits = [];
          return { data: { statut: `${NOT_FETCHED} : le service d’adresses ne répond pas.` } };
        }
        return { data: { resultats: hits.length ? hits.map((h, i) => ({ numero: i + 1, adresse: h.label, precision: h.type === 'housenumber' ? 'numéro exact' : 'approximative' })) : 'Aucune adresse trouvée pour ce texte.' } };
      },
    },
    {
      name: 'ouvrir_parcelle',
      title: 'Ouvrir une parcelle',
      description: 'Ouvre la parcelle d’un résultat de chercher_adresse, à la place de la parcelle actuelle. L’utilisateur doit autoriser d’un clic.',
      input: { type: 'object', properties: { numero: { type: 'integer', minimum: 1, description: 'Numéro dans la dernière liste de chercher_adresse.' } }, required: ['numero'], additionalProperties: false },
      action: true,
      async run({ numero }, signal) {
        const h = hits[Number(numero) - 1];
        if (!h) throw new ToolError('Ce numéro n’est pas dans la dernière liste. Appelez d’abord chercher_adresse.');
        const closed = () => { if (ctx.workshop()) throw new ToolError('Pas fait, et rien n’est en attente : l’atelier volume est ouvert. L’utilisateur doit cliquer « Fermer l’atelier », puis redemander.'); };
        closed();
        await approved(ctx, { title: 'Ouvrir une autre parcelle', details: [h.label] }, signal);
        closed();
        const before = ctx.dossier();
        await ctx.openParcel(h.lon, h.lat);
        const d = ctx.dossier();
        if (!d || d === before) throw new ToolError('Parcelle non ouverte : aucune parcelle à ce point, ou cadastre indisponible.');
        return { data: { fait: 'parcelle ouverte', parcelle: d.parcel.id, zone: d.tierA.zoneCode ?? UNDETERMINED, suite: 'Les extraits lus avant concernaient une autre parcelle : rappelez les outils.' } };
      },
    },
    {
      name: 'modifier_volume',
      title: 'Modifier le bâtiment',
      description: 'Change le bâtiment dessiné dans l’atelier volume, en une étape annulable. L’utilisateur doit autoriser d’un clic. Ne vérifie aucune règle du PLU.',
      input: {
        type: 'object',
        properties: {
          volume: { type: 'integer', minimum: 1, description: 'Numéro du volume dans volume_dessine. Obligatoire s’il y en a plusieurs.' },
          niveaux: { type: 'integer', minimum: 1, maximum: MAX_LEVELS, description: 'Nombre total de niveaux de ce volume (s’il part du sol, rez-de-chaussée compris : R+3 = 4).' },
          hauteur_etage_m: { type: 'number', minimum: 2, maximum: 8 },
          mur: { type: 'object', properties: { numero: { type: 'integer', minimum: 1 }, longueur_m: { type: 'number', minimum: 0.5, maximum: 500 } }, required: ['numero', 'longueur_m'], additionalProperties: false },
        },
        additionalProperties: false,
      },
      action: true,
      async run(args, signal) {
        const d = need();
        const w = workshopFor(ctx, d);
        const p = w.model.project;
        const count = p.blocks.length;
        if (!count) throw new ToolError('Aucun volume dessiné : l’utilisateur doit d’abord en dessiner un dans l’atelier.');
        if (count > 1 && typeof args.volume !== 'number') throw new ToolError(`Il y a ${count} volumes : indiquez lequel (volume), d’après volume_dessine.`);
        const b = p.blocks[(typeof args.volume === 'number' ? args.volume : 1) - 1];
        if (!b) throw new ToolError(`Le dessin n’a que ${count} volume(s).`);
        const of = count > 1 ? `Volume ${p.blocks.indexOf(b) + 1}, ` : '';
        const name = (text: string) => (of ? of + text[0].toLowerCase() + text.slice(1) : text);
        let blocks = p.blocks;
        const details: string[] = [];
        if (typeof args.niveaux === 'number' && args.niveaux !== b.levels) {
          blocks = resize(blocks, b.id, { levels: args.niveaux }) ?? blocks;
          details.push(name(`Niveaux : ${b.levels} → ${args.niveaux}`));
        }
        if (typeof args.hauteur_etage_m === 'number' && args.hauteur_etage_m !== b.floorH) {
          blocks = resize(blocks, b.id, { floorH: args.hauteur_etage_m }) ?? blocks;
          details.push(name(`Hauteur d’étage : ${fr(b.floorH, 2)} m → ${fr(args.hauteur_etage_m, 2)} m`));
        }
        const wall = args.mur as { numero: number; longueur_m: number } | undefined;
        if (wall) {
          if (wall.numero > b.outline.length) throw new ToolError(`Ce volume n’a que ${b.outline.length} murs.`);
          const outline = setWallLength(b.outline, wall.numero - 1, wall.longueur_m);
          const next = outline && setRing(blocks, b.id, 0, outline);
          if (!next) throw new ToolError('Cette longueur de mur donne un bâtiment impossible.');
          details.push(name(`Mur ${wall.numero} : ${fr(edge(b.outline, wall.numero - 1).len, 2)} m → ${fr(wall.longueur_m, 2)} m`));
          blocks = next;
        }
        if (!details.length) throw new ToolError('Rien à changer : ces valeurs sont déjà celles du dessin.');
        const after = { ...p, blocks };
        details.push(`Hauteur totale : ${fr(heightOf(p), 2)} m → ${fr(heightOf(after), 2)} m`);
        await approved(ctx, { title: 'Modifier le bâtiment dessiné', details }, signal);
        // The user may have edited, or left, while the request was waiting.
        if (ctx.workshop() !== w || w.model.project !== p) throw new ToolError('Le dessin a changé entre-temps : rien n’a été modifié. Relisez volume_dessine.');
        w.model.edit({ blocks });
        return { data: { fait: details, annulable: 'bouton « Annuler » de l’atelier', rappel: 'Non vérifié au PLU.' } };
      },
    },
  ];
}

async function approved(ctx: AppContext, p: Proposal, signal: AbortSignal): Promise<void> {
  if (!(await ctx.approve(p, signal)) || signal.aborted) throw new ToolError('L’utilisateur a refusé. Rien n’a été modifié. Ne reproposez pas la même action.');
}

function workshopFor(ctx: AppContext, d: ParcelDossier): WorkshopHandle {
  const w = ctx.workshop();
  if (!w || w.parcelId !== d.parcel.id) throw new ToolError('L’atelier volume n’est pas ouvert. L’utilisateur doit l’ouvrir (étape 4), et y afficher la carte pour connaître les heures de soleil au sol.');
  return w;
}

// --- règlement text ----------------------------------------------------------

interface Unit {
  text: string;
  folded: string;
  article?: string;
  title?: string;
  /** End of the text that precedes it in the same article: often the condition. */
  before?: string;
  page?: number;
}

/** Whole statements of the zone's chapter with their article, and those of the rest of the document. */
function indexReglement(full: string, zone: string): { zone: Unit[]; elsewhere: Unit[] } {
  const chapter = findZoneChapter(full, zone);
  const unit = (t: string, page?: number, article?: string): Unit => ({ text: t, folded: fold(t), page, article });
  const long = (s: { text: string }) => s.text.length > 25;
  if (chapter.whole) return { zone: [], elsewhere: statements(full).filter(long).map((s) => unit(s.text, pageAt(full, s.start))) };
  const articles = articlesForZone(splitArticles(chapter.text, chapter.firstPage), zone);
  const inside = statements(chapter.text).filter(long).map((s) => {
    const page = pageAt(chapter.text, s.start);
    const at = articles.filter((a) => a.start <= s.start && s.start < a.end).at(-1); // innermost
    const before = at ? oneLine(chapter.text.slice(Math.max(at.start, s.start - 350), s.start)) : '';
    return { ...unit(s.text, page && chapter.firstPage ? chapter.firstPage + page - 1 : undefined, at?.ref), title: at?.title, before };
  });
  const from = full.indexOf(chapter.text.slice(0, 400));
  const to = from + chapter.text.length;
  return {
    zone: inside,
    elsewhere: statements(full).filter((s) => long(s) && (from < 0 || s.start < from || s.start >= to)).map((s) => unit(s.text, pageAt(full, s.start))),
  };
}

// --- site data ---------------------------------------------------------------

const STOPS = { bus: 'bus', tram: 'tram', rail: 'gare', subway: 'métro', stop: 'arrêt' };

function siteOutput(s: SiteData, parcelId: string, theme: string): ToolOutput {
  const data: Record<string, unknown> = {};
  const sources: ChatSource[] = [];
  const want = (t: string) => theme === 'tout' || theme === t;
  const cite = (label: string, url?: string, status?: string) => sources.push({ kind: 'donnee', parcelId, label, url, status });

  if (want('soleil')) {
    data.soleil = {
      hauteur_midi_ete: `${s.sun.summerSolsticeNoonAltitudeDeg}°`, hauteur_midi_equinoxe: `${s.sun.equinoxNoonAltitudeDeg}°`, hauteur_midi_hiver: `${s.sun.winterSolsticeNoonAltitudeDeg}°`,
      duree_du_jour_ete: `${s.sun.summerDayLengthHours} h`, duree_du_jour_hiver: `${s.sun.winterDayLengthHours} h`, note: 'Calcul astronomique, sans les masques des voisins.',
    };
    cite('Soleil : calcul astronomique de Polis');
  }
  if (want('topographie')) {
    const t = s.topography;
    data.topographie = t ? { altitude: `${t.elevationM} m`, pente: `${t.slope.slopePct} %`, exposition: `${t.slope.aspectDeg}° depuis le nord` } : NOT_FETCHED;
    if (t) cite('IGN, RGE ALTI', 'https://geoservices.ign.fr/rgealti');
  }
  if (want('risques')) {
    const r = s.risks;
    data.risques = !r ? `${NOT_FETCHED}. ${RISKS_MISSING}` : {
      commune: r.risks.length ? r.risks.map((x) => x.label) : RISKS_NONE, echelle: 'commune, pas parcelle',
      argiles: r.clayUnavailable ? `${NOT_FETCHED}. ${CLAY_MISSING}` : r.clayHazard ?? 'aucune exposition listée à ce point',
    };
    if (r) cite('Géorisques', 'https://www.georisques.gouv.fr', 'échelle de la commune');
  }
  if (want('transport')) {
    const t = s.transport;
    data.transport = !t ? `${NOT_FETCHED}. ${STOPS_MISSING}`
      : t.length ? t.map((x) => `${STOPS[x.kind]} ${x.name} : ${x.distanceM} m`) : 'Aucun arrêt cartographié à moins de 500 m.';
    if (t) cite('© Contributeurs OpenStreetMap', 'https://www.openstreetmap.org/copyright', 'rayon de 500 m');
  }
  if (want('climat')) {
    const e = s.environment;
    const v = (x: number | null | undefined, unit: string) => (x === null || x === undefined ? NOT_FETCHED : `${x} ${unit}`.trim());
    const c = s.climate;
    // The same figures as the dossier: a model's only when no station answers for this place.
    const model = {
      nature: 'modèle météo, pas une mesure',
      temperature_moyenne: v(e?.climate.meanTempC, '°C'), precipitations_annuelles: v(e?.climate.annualPrecipMm, 'mm'),
      periode: e?.climate.from ? `${e.climate.from} à ${e.climate.to}` : NOT_FETCHED,
    };
    data.climat = {
      ...(c?.kind === 'measured' ? {
        nature: `mesures, station ${titled(c.main.name)} à ${fr(c.main.km)} km`, periode: `${c.from}-${c.to}`, saisons: climateSentences(c), limite: CLIMATE_LIMIT,
      } : { station: c ? noStation(c) : c === undefined ? `${NOT_FETCHED} : chargement en cours` : CLIMATE_MISSING, ...model }),
      indice_air_europeen: v(e?.air.europeanAqi, ''), pm2_5: v(e?.air.pm25, 'µg/m³'), pm10: v(e?.air.pm10, 'µg/m³'),
    };
    if (c?.kind === 'measured') cite('Météo-France, données climatologiques', c.main.url, `${c.from}-${c.to}`);
    if (e && ((c?.kind !== 'measured' && e.climate.meanTempC !== null) || e.air.europeanAqi !== null)) cite('Open-Meteo (ERA5, CAMS)', 'https://open-meteo.com');
  }
  if (want('vent')) {
    const w = s.wind;
    if (!w) data.vent = w === undefined ? `${NOT_FETCHED} : chargement en cours` : NOT_FETCHED;
    else {
      const rose = (k: number | null) => {
        const r = roseOf(w, k);
        return { vitesse_moyenne: `${fr(r.meanMs)} m/s`, calme: `${fr(r.calm, 0)} %`, vient_surtout_de: mainSectors(r).map((x) => `${x.name} (${fr(x.share, 0)} % du temps)`) };
      };
      data.vent = {
        annee: rose(null), ...Object.fromEntries(SEASONS.map((name, k) => [name.toLowerCase(), rose(k)])),
        source: w.source, periode: w.period, nature: w.measured ? `mesures, station à ${fr(w.distanceKm ?? 0)} km` : 'modèle météo, pas une mesure',
      };
      cite(w.source, w.url, w.period);
    }
  }
  return { data, sources };
}
