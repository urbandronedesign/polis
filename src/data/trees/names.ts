/**
 * Scientific names: cleaned, completed with a French name, foliage and outline.
 *
 * GENERA and SPECIES are written by hand and checked against the names the French registers print (Paris, Lyon, Rennes, Bordeaux).
 * The last lines of SPECIES are names given by GBIF's checklists (gbif.org, 27 December 2026), for the species met most often.
 * What is not in them keeps its Latin name: a missing French name is better than a wrong one.
 */

import type { Latin, LeafCycle, LeafType, Shape } from './model';

interface Genus { name: string; leaf: LeafType; cycle: LeafCycle | null; shape: Shape }

const LEAF: Record<string, LeafType> = { f: 'feuillu', c: 'conifere', p: 'palmier' };
const CYCLE: Record<string, LeafCycle | null> = { d: 'caduc', e: 'persistant', '-': null };
const SHAPE: Record<string, Shape> = { r: 'rond', k: 'cone', i: 'colonne', w: 'pleureur', p: 'palmier' };

/**
 * genus · foliage (f broadleaved, c conifer, p palm), cycle (d deciduous, e evergreen, - differs between species), usual outline · French name.
 * Outline of a free-growing adult: r rounded, k conical, i columnar, w weeping, p palm. Pruning is a fact of each tree (`TreeRecord.form`), not of the genus.
 */
const TABLE = `
abies cek Sapin|acacia fer Acacia|acer fdr Érable|aesculus fdr Marronnier|ailanthus fdr Ailante|albizia fdr Arbre à soie|alnus fdk Aulne
amelanchier fdr Amélanchier|araucaria cek Araucaria|arbutus fer Arbousier|aria fdr Alisier|betula fdr Bouleau|broussonetia fdr Mûrier à papier
butia pep Palmier butia|buxus fer Buis|calocedrus cei Calocèdre|camellia fer Camélia|carpinus fdr Charme|carya fdr Caryer|castanea fdr Châtaignier
catalpa fdr Catalpa|cedrela fdr Cédrèle|cedrus cek Cèdre|celtis fdr Micocoulier|cephalotaxus cer Cephalotaxus|cercidiphyllum fdr Arbre à caramel|cercis fdr Gainier
chamaecyparis cek Faux-cyprès|chamaerops pep Palmier nain|chitalpa fdr Chitalpa|cladrastis fdr Virgilier|clerodendrum fdr Clérodendron|cormus fdr Cormier|callitropsis cek Callitropsis|xanthocyparis cek Xanthocyparis|cornus fdr Cornouiller
corylus fdr Noisetier|cotinus fdr Arbre à perruque|crataegus fdr Aubépine|cryptomeria cek Cryptomeria|hesperotropsis cei Cyprès de Leyland
cupressus cei Cyprès|cydonia fdr Cognassier|davidia fdr Arbre aux mouchoirs|diospyros fdr Plaqueminier|elaeagnus f-r Chalef|eriobotrya fer Néflier du Japon
eucalyptus fer Eucalyptus|euonymus f-r Fusain|fagus fdr Hêtre|ficus fdr Figuier|firmiana fdr Firmiana|fraxinus fdr Frêne|ginkgo fdr Ginkgo
gleditsia fdr Févier|gymnocladus fdr Chicot|hesperocyparis cei Cyprès|hibiscus fdr Hibiscus|hippophae fdr Argousier|hovenia fdr Raisinier de Chine
ilex fer Houx|juglans fdr Noyer|juniperus cei Genévrier|koelreuteria fdr Savonnier|laburnum fdr Cytise|lagerstroemia fdr Lilas des Indes
larix cdk Mélèze|laurus fer Laurier|ligustrum f-r Troène|liquidambar fdk Copalme|liriodendron fdr Tulipier|maclura fdr Oranger des Osages|magnolia f-r Magnolia
malus fdr Pommier|melia fdr Lilas de Perse|mespilus fdr Néflier|metasequoia cdk Métaséquoia|morus fdr Mûrier|nerium fer Laurier-rose|nyssa fdr Tupélo
olea fer Olivier|ostrya fdr Charme-houblon|parrotia fdr Parrotie|paulownia fdr Paulownia|phellodendron fdr Phellodendron|phillyrea fer Filaire
phoenix pep Palmier phénix|photinia fer Photinia|picea cek Épicéa|pinus cer Pin|pistacia f-r Pistachier|platanus fdr Platane|platycladus cei Thuya de Chine
populus fdr Peuplier|prunus f-r Prunus|pseudotsuga cek Douglas|pterocarya fdr Ptérocaryer|punica fdr Grenadier|pyrus fdr Poirier|quercus f-r Chêne
rhamnus f-r Nerprun|rhus fdr Sumac|robinia fdr Robinier|salix fdr Saule|sambucus fdr Sureau|sassafras fdr Sassafras|sequoia cek Séquoia
sequoiadendron cek Séquoia géant|sorbus fdr Sorbier|staphylea fdr Staphylier|styphnolobium fdr Sophora|syringa fdr Lilas|tamarix fdr Tamaris|taxodium cdk Cyprès chauve
taxus cer If|tetradium fdr Arbre à miel|thuja cek Thuya|tilia fdr Tilleul|toona fdr Cédrèle|torminalis fdr Alisier torminal|trachycarpus pep Palmier chanvre
tsuga cek Tsuga|ulmus fdr Orme|washingtonia pep Palmier washingtonia|zelkova fdr Zelkova|glyptostrobus cdk Glyptostrobus|pseudolarix cdk Faux mélèze
heptacodium fdr Heptacodium|ehretia fdr Ehretia|fontanesia fdr Fontanesia|chionanthus fdr Arbre de neige|cinnamomum fer Cinnamomum|hamamelis fdr Hamamélis|viburnum f-r Viorne|halesia fdr Halésia
zanthoxylum f-r Zanthoxylum|ptelea fdr Ptéléa|nothofagus f-r Nothofagus|pittosporum fer Pittosporum|eucommia fdr Eucommia|schinus fer Faux-poivrier|cordyline fer Cordyline|cytisus f-r Cytisus|alangium fdr Alangium
cotoneaster f-r Cotonéaster|osmanthus fer Osmanthe|citrus f-r Agrume|poncirus fdr Oranger trifolié|styrax fdr Styrax|vitex fdr Gattilier|asimina fdr Asiminier|grevillea fer Grevillea|sophora f-r Sophora
sycoparrotia f-r Sycoparrotia|parrotiopsis fdr Parrotiopsis|chimonanthus fdr Chimonanthe|ziziphus fdr Jujubier|eriolobus fdr Eriolobus|maackia fdr Maackia|stewartia fdr Stewartia|aralia fdr Aralia|idesia fdr Idésia
pterostyrax fdr Pterostyrax|chaenomeles fdr Cognassier du Japon|pseudocydonia fdr Pseudocydonia|caragana fdr Caraganier|ceratonia fer Caroubier
sciadopitys cek Pin parasol du Japon|podocarpus cer Podocarpus|torreya cer Torreya|cunninghamia cek Cunninghamia|thujopsis cek Thujopsis|taiwania cek Taiwania|wollemia cek Pin de Wollemi`;

const GENERA = new Map(TABLE.trim().split(/[|\n]/).map((row): [string, Genus] => {
  const [, genus, l, c, s, name] = /^(\S+) (\w)([\w-])(\w) (.+)$/.exec(row)!;
  return [genus, { name, leaf: LEAF[l], cycle: CYCLE[c], shape: SHAPE[s] }];
}));

const SPECIES = new Map(`
acer buergerianum=Érable trifide|acer campestre=Érable champêtre|acer cappadocicum=Érable de Cappadoce|acer freemanii=Érable de Freeman|acer griseum=Érable à écorce de papier
acer monspessulanum=Érable de Montpellier|acer negundo=Érable negundo|acer opalus=Érable à feuilles d’obier|acer palmatum=Érable du Japon|acer platanoides=Érable plane
acer pseudoplatanus=Érable sycomore|acer rubrum=Érable rouge|acer saccharinum=Érable argenté|acer saccharum=Érable à sucre|acer tataricum=Érable de Tartarie
aesculus carnea=Marronnier rouge|aesculus hippocastanum=Marronnier d’Inde|ailanthus altissima=Ailante|albizia julibrissin=Arbre à soie
alnus cordata=Aulne de Corse|alnus glutinosa=Aulne glutineux|alnus incana=Aulne blanc|alnus spaethii=Aulne de Spaeth|amelanchier canadensis=Amélanchier du Canada
amelanchier lamarckii=Amélanchier de Lamarck|arbutus unedo=Arbousier|betula pendula=Bouleau verruqueux|betula pubescens=Bouleau pubescent|betula utilis=Bouleau de l’Himalaya
broussonetia papyrifera=Mûrier à papier|calocedrus decurrens=Calocèdre|carpinus betulus=Charme commun|castanea sativa=Châtaignier|catalpa bignonioides=Catalpa commun
cedrus atlantica=Cèdre de l’Atlas|cedrus deodara=Cèdre de l’Himalaya|cedrus libani=Cèdre du Liban|celtis australis=Micocoulier de Provence|celtis occidentalis=Micocoulier de Virginie
celtis sinensis=Micocoulier de Chine|cercidiphyllum japonicum=Arbre à caramel|cercis siliquastrum=Arbre de Judée|camellia japonica=Camélia|cornus kousa=Cornouiller du Japon|cornus mas=Cornouiller mâle|crataegus laevigata=Aubépine à deux styles|cupressus arizonica=Cyprès de l’Arizona|hesperotropsis leylandii=Cyprès de Leyland|xanthocyparis nootkatensis=Cyprès de Nootka|corylus avellana=Noisetier commun
corylus colurna=Noisetier de Byzance|crataegus monogyna=Aubépine monogyne|cupressus sempervirens=Cyprès de Provence|davidia involucrata=Arbre aux mouchoirs|eriobotrya japonica=Néflier du Japon
fagus sylvatica=Hêtre commun|ficus carica=Figuier|fraxinus americana=Frêne d’Amérique|fraxinus angustifolia=Frêne à feuilles étroites|fraxinus excelsior=Frêne commun|fraxinus ornus=Frêne à fleurs
ginkgo biloba=Ginkgo, arbre aux quarante écus|gleditsia triacanthos=Févier d’Amérique|gymnocladus dioica=Chicot du Canada|ilex aquifolium=Houx commun|juglans nigra=Noyer noir|juglans regia=Noyer commun
koelreuteria paniculata=Savonnier|lagerstroemia indica=Lilas des Indes|larix decidua=Mélèze d’Europe|laurus nobilis=Laurier-sauce|liquidambar styraciflua=Copalme d’Amérique|liriodendron tulipifera=Tulipier de Virginie
magnolia grandiflora=Magnolia à grandes fleurs|magnolia kobus=Magnolia de Kobé|magnolia soulangeana=Magnolia de Soulange|melia azedarach=Lilas de Perse|metasequoia glyptostroboides=Métaséquoia
morus alba=Mûrier blanc|morus nigra=Mûrier noir|olea europaea=Olivier|ostrya carpinifolia=Charme-houblon|parrotia persica=Parrotie de Perse|paulownia tomentosa=Paulownia
picea abies=Épicéa commun|pinus halepensis=Pin d’Alep|pinus nigra=Pin noir|pinus pinaster=Pin maritime|pinus pinea=Pin parasol|pinus sylvestris=Pin sylvestre
platanus hispanica=Platane commun|platanus orientalis=Platane d’Orient|populus alba=Peuplier blanc|populus nigra=Peuplier noir|populus tremula=Peuplier tremble
prunus armeniaca=Abricotier|prunus persica=Pêcher|prunus avium=Merisier|prunus cerasifera=Prunier myrobolan|prunus cerasus=Griottier|prunus domestica=Prunier domestique|prunus dulcis=Amandier|prunus laurocerasus=Laurier-cerise
prunus lusitanica=Laurier du Portugal|prunus padus=Cerisier à grappes|prunus serrulata=Cerisier du Japon|prunus subhirtella=Cerisier d’hiver|pseudotsuga menziesii=Douglas
pterocarya fraxinifolia=Ptérocaryer du Caucase|pyrus calleryana=Poirier de Callery|pyrus communis=Poirier commun|quercus castaneifolia=Chêne à feuilles de châtaignier|quercus canariensis=Chêne zéen|quercus cerris=Chêne chevelu
quercus coccinea=Chêne écarlate|quercus frainetto=Chêne de Hongrie|quercus ilex=Chêne vert|quercus imbricaria=Chêne à lattes|quercus palustris=Chêne des marais|quercus petraea=Chêne sessile|quercus pubescens=Chêne pubescent
quercus robur=Chêne pédonculé|quercus rubra=Chêne rouge d’Amérique|quercus suber=Chêne-liège|robinia pseudoacacia=Robinier faux-acacia|salix alba=Saule blanc|salix babylonica=Saule pleureur
salix fragilis=Saule fragile|salix caprea=Saule marsault|sequoia sempervirens=Séquoia toujours vert|sequoiadendron giganteum=Séquoia géant|sorbus aria=Alisier blanc|sorbus domestica=Cormier|sorbus torminalis=Alisier torminal|sorbus aucuparia=Sorbier des oiseleurs|styphnolobium japonicum=Sophora du Japon
taxodium distichum=Cyprès chauve|taxus baccata=If commun|tilia cordata=Tilleul à petites feuilles|tilia euchlora=Tilleul de Crimée|tilia europaea=Tilleul commun|tilia platyphyllos=Tilleul à grandes feuilles
tilia tomentosa=Tilleul argenté|toona sinensis=Cédrèle de Chine|trachycarpus fortunei=Palmier chanvre|ulmus glabra=Orme de montagne|ulmus laevis=Orme lisse|ulmus minor=Orme champêtre
ulmus pumila=Orme de Sibérie|zelkova carpinifolia=Zelkova du Caucase|zelkova serrata=Zelkova du Japon
malus domestica=Pommier commun|platanus occidentalis=Platane d’Occident|chamaecyparis lawsoniana=Cyprès de Lawson|populus canadensis=Peuplier du Canada|tilia americana=Tilleul d’Amérique|pinus radiata=Pin de Monterey
ligustrum lucidum=Troène luisant|ligustrum japonicum=Troène du Japon|ligustrum vulgare=Troène commun|malus floribunda=Pommier du Japon|malus sylvestris=Pommier sauvage|prunus serrula=Cerisier du Tibet|prunus yedoensis=Cerisier Yoshino
prunus sargentii=Cerisier de Sargent|prunus mahaleb=Bois de Sainte-Lucie|tilia dasystyla=Tilleul du Caucase|tilia mongolica=Tilleul de Mongolie|tilia henryana=Tilleul de Henry|thuja plicata=Thuya géant|thuja occidentalis=Thuya d’Occident
pinus wallichiana=Pin pleureur de l’Himalaya|pinus strobus=Pin Weymouth|abies nordmanniana=Sapin de Nordmann|cydonia oblonga=Cognassier|tetradium daniellii=Arbre à miel|sambucus nigra=Sureau noir|acer ginnala=Érable du fleuve Amour
acer davidii=Érable du Père David|amelanchier arborea=Amélanchier arborescent|buxus sempervirens=Buis commun|pyrus salicifolia=Poirier à feuilles de saule|elaeagnus angustifolia=Olivier de Bohême|fraxinus pennsylvanica=Frêne rouge de Pennsylvanie
diospyros lotus=Plaqueminier d’Europe|diospyros kaki=Plaqueminier du Japon|eucalyptus gunnii=Eucalyptus de Gunn|betula nigra=Bouleau noir|betula papyrifera=Bouleau à papier|laburnum anagyroides=Cytise faux ébénier|populus canescens=Peuplier grisard
magnolia stellata=Magnolia étoilé|magnolia virginiana=Magnolia de Virginie|salix viminalis=Saule des vanniers|cladrastis kentukea=Virgilier à bois jaune|mespilus germanica=Néflier commun
quercus turneri=Chêne de Turner|quercus acutissima=Chêne du Japon|quercus glauca=Chêne bleu du Japon|quercus libani=Chêne du Liban|quercus nigra=Chêne noir|nothofagus antarctica=Hêtre austral`.trim().split(/[|\n]/).map((r) => r.split('=') as [string, string]));

/** In genera that hold both, only these species are said deciduous or evergreen; the others stay undetermined. */
const BY_SPECIES: Record<string, LeafCycle> = {};
const say = (cycle: LeafCycle, genus: string, list: string) => { for (const s of list.split(' ')) BY_SPECIES[`${genus} ${s}`] = cycle; };
say('persistant', 'quercus', 'ilex suber coccifera myrsinifolia');
say('caduc', 'quercus', 'robur petraea pubescens cerris rubra palustris coccinea frainetto imbricaria castaneifolia acutissima phellos macranthera velutina pyrenaica bicolor alba macrocarpa nuttallii texana dentata shumardii ellipsoidalis');
say('persistant', 'magnolia', 'grandiflora');
say('caduc', 'magnolia', 'kobus soulangeana stellata loebneri denudata acuminata liliiflora tripetala obovata macrophylla');
say('persistant', 'prunus', 'laurocerasus lusitanica');
say('caduc', 'prunus', 'avium serrulata cerasifera cerasus padus domestica subhirtella serotina persica dulcis armeniaca mahaleb sargentii yedoensis hillieri spinosa maackii triloba incisa virginiana mume serrula salicina eminens fruticosa schmittii');
say('persistant', 'citrus', 'limon sinensis aurantium reticulata paradisi maxima');
say('caduc', 'citrus', 'trifoliata');
say('caduc', 'viburnum', 'opulus lantana');
say('persistant', 'viburnum', 'tinus rhytidophyllum');
say('persistant', 'ligustrum', 'lucidum japonicum');
say('caduc', 'elaeagnus', 'angustifolia umbellata');
say('persistant', 'elaeagnus', 'ebbingei pungens');
say('caduc', 'euonymus', 'europaeus alatus');
say('persistant', 'euonymus', 'japonicus');
say('caduc', 'pistacia', 'chinensis terebinthus vera');
say('persistant', 'pistacia', 'lentiscus');
say('persistant', 'rhamnus', 'alaternus');
say('caduc', 'rhamnus', 'cathartica');

/** Old names and spellings met in the registers, under the name used today: one species must not be counted twice. */
const RENAMED: Record<string, string> = {
  'sophora japonica': 'styphnolobium japonicum', 'styphnolobium japonica': 'styphnolobium japonicum', 'cedrela sinensis': 'toona sinensis',
  'platanus acerifolia': 'platanus hispanica', 'platanus hybrida': 'platanus hispanica', 'evodia daniellii': 'tetradium daniellii', 'betula verrucosa': 'betula pendula',
  'fraxinus oxycarpa': 'fraxinus angustifolia', 'cedrus libani atlantica': 'cedrus atlantica', 'pterocarya caucasica': 'pterocarya fraxinifolia', 'tilia vulgaris': 'tilia europaea',
  // Spellings that made two species of one, in the seven registers (27 December 2026).
  'olea europea': 'olea europaea', 'fraxinus pensylvanica': 'fraxinus pennsylvanica', 'acer pennsylvanicum': 'acer pensylvanicum', 'prunus yedonensis': 'prunus yedoensis', 'prunus yedoense': 'prunus yedoensis',
  'prunus hillierii': 'prunus hillieri', 'prunus schmitii': 'prunus schmittii', 'prunus institia': 'prunus insititia', 'tilia dasystila': 'tilia dasystyla', 'magnolia soulangiana': 'magnolia soulangeana',
  'gymnocladus dioicus': 'gymnocladus dioica', 'acer campestris': 'acer campestre', 'acer buergeranium': 'acer buergerianum', 'ulmus parviflora': 'ulmus parvifolia', 'cedrus libanii': 'cedrus libani',
  'crataegus lavalleei': 'crataegus lavallei', 'crataegus lavalleri': 'crataegus lavallei', 'calocedrus deccurens': 'calocedrus decurrens', 'picea omorica': 'picea omorika', 'sorbus thuringiana': 'sorbus thuringiaca',
  'betula albo-sinensis': 'betula albosinensis', 'metasequoia glybtostroboides': 'metasequoia glyptostroboides', 'quercus dendata': 'quercus dentata', 'carya illinoinessis': 'carya illinoinensis',
  'chionanthus retesus': 'chionanthus retusus', 'cercidiphyllum japonica': 'cercidiphyllum japonicum', 'styrax japonica': 'styrax japonicus', 'sequoia giganteum': 'sequoiadendron giganteum',
  'clerodendrum trichotonum': 'clerodendrum trichotomum', 'cupressus leylandii': 'hesperotropsis leylandii', 'callitropsis leylandii': 'hesperotropsis leylandii', 'cephalotaxus harringtonii': 'cephalotaxus harringtonia',
  'callitropsis nootkatensis': 'xanthocyparis nootkatensis', 'chamaecyparis nootkatensis': 'xanthocyparis nootkatensis', 'cupressus nootkatensis': 'xanthocyparis nootkatensis', 'hesperocyparis arizonica': 'cupressus arizonica',
  // One tree under two botanical names: French registers and nurseries still say Sorbus.
  'aria edulis': 'sorbus aria', 'torminalis glaberrima': 'sorbus torminalis', 'cormus domestica': 'sorbus domestica',
  'quercus pedonculata': 'quercus robur', 'quercus pedunculata': 'quercus robur', 'quercus conferta': 'quercus frainetto', 'quercus mirbeckii': 'quercus canariensis', 'malus communis': 'malus domestica',
  'crataegus oxyacantha': 'crataegus laevigata', 'trachycarpus excelsa': 'trachycarpus fortunei', 'aesculus hyppocastanum': 'aesculus hippocastanum',
  'trachycarpus excelsus': 'trachycarpus fortunei', 'quercus accutissima': 'quercus acutissima', 'ginkgo biloba femina': 'ginkgo biloba', 'eleagnus angustifolia': 'elaeagnus angustifolia',
};
const SPELT: Record<string, string> = { pirus: 'pyrus', albizzia: 'albizia', thuya: 'thuja', gincko: 'ginkgo', eleagnus: 'elaeagnus', cladastris: 'cladrastis', evodia: 'tetradium', clerodendron: 'clerodendrum', sambuscus: 'sambucus', lagestroemia: 'lagerstroemia', cupressocyparis: 'hesperotropsis', cinnamonum: 'cinnamomum', cladrastris: 'cladrastis', cercidyphyllum: 'cercidiphyllum', camelia: 'camellia', arbustus: 'arbutus' };
/** Cultivars that registers write in the place of the species. A pissard plum is Prunus cerasifera. */
const SOLD: Record<string, string | null> = { accolade: null, kanzan: null, pissardii: 'cerasifera' };
const HYBRIDS = new Set(['platanus hispanica', 'aesculus carnea', 'tilia euchlora', 'tilia europaea', 'alnus spaethii', 'acer freemanii', 'magnolia soulangeana', 'magnolia loebneri', 'prunus hillieri', 'elaeagnus ebbingei',
  'populus canadensis', 'populus canescens', 'malus floribunda', 'prunus yedoensis', 'prunus schmittii', 'prunus blireana', 'photinia fraseri', 'tilia flavescens', 'quercus hispanica', 'quercus turneri', 'magnolia brooklynensis', 'ilex koehneana']);
const HYBRID_GENERA = new Set(['chitalpa', 'hesperotropsis', 'sycoparrotia']);

const NOT_A_NAME = /^(non|inconnue?|ind[eé]termin[eé]e?|essence|autres?|unknown|arbres?|vide|0_.*|esp[eè]ce|emplacement|souche|divers|a|z\.n\.r)$/i;
/** What registers write where they have no cultivar to give: "826", "Autre", "n. sp.", "Non renseigné". */
const NO_CULTIVAR = /^([\W\d_]*|autres?|n\.?\s*sp+\.?|sp+\.?|non\b.*|inconnue?|ind[eé]termin.*|vide|hybrides?|x|cv\.?|z\.?n\.?r\.?|[aà] .*)$/i;
/** The cultivar alone. After it Paris writes the trade name: "Nanguen'' LUTECE". */
function cultivarOf(s: string | null): string | null {
  const c = (s ?? '').replace(/(?<=\p{L})''(?=\p{L})/gu, "'").replace(/''.*$/, '').replace(/\s*[®™]/g, '').trim();
  return NO_CULTIVAR.test(c) ? null : c;
}
/** Without accents or capitals, to compare names. */
export const plain = (s: string): string => bare(s).toLowerCase();
const bare = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const capital = (s: string): string => s[0].toUpperCase() + s.slice(1);

/** Reads any of the spellings met: "PLATANUS acerifolia (x)", "Styphnolobium - japonicum", "Populus nigra Italica", "Prunus sp.", "x Chitalpa". */
export function parseLatin(raw: string | null | undefined): Latin | null {
  let s = (raw ?? '').trim().replace(/[’‘`´"]/g, "'").replace(/\(\s*[x×]\s*\)/gi, ' × ');
  let cultivar: string | null = null;
  s = s.replace(/'+(.+?)'+(?=\s|$|[),;])/, (_, c: string) => { cultivar = c; return ' '; });
  s = s.replace(/\([^)]*\)?/g, ' ').replace(/×/g, ' × ').replace(/[;,].*$/, '');
  const words = s.split(/\s+/).filter((w) => w && w !== '-');
  let hybrid = false;
  const left = words.filter((w) => { if (/^[x×]$/i.test(w)) hybrid = true; return !/^[x×]$/i.test(w); });
  const first = bare(left[0] ?? '');
  if (!/^[a-z-]{3,}$/i.test(first) || NOT_A_NAME.test(first)) return null;
  let genus = SPELT[first.toLowerCase()] ?? first.toLowerCase();
  let species: string | null = null;
  let infra: string | null = null;
  const named: string[] = [];
  for (let i = 1; i < left.length; i++) {
    const w = bare(left[i]);
    if (/^(sp|spp|n|cv)\.?$/i.test(w) || /^(hybride?s?|vide|hyb\.?|autres?|[aà]|fleurs?|fruits?|[\d.]+)$/i.test(w)) continue;
    // Who named the species: "L.", "Mill.", "K.Koch".
    if (/^([A-Z][a-z]{0,5}\.)+$|^[A-Z]\.?$|^[A-Z]\.[A-Z][a-z]+$/.test(w)) continue;
    if (!species && !named.length && w.toLowerCase() in SOLD) {
      species = genus === 'prunus' ? SOLD[w.toLowerCase()] : null;
      cultivar ??= capital(w.toLowerCase());
      continue;
    }
    if (/^(subsp|ssp|var|f|forma)\.?$/i.test(w)) {
      const next = plain(left[++i] ?? '');
      if (/^[a-z-]+$/.test(next)) infra = `${/^s/i.test(w) ? 'subsp.' : /^v/i.test(w) ? 'var.' : 'f.'} ${next}`;
    } else if (!species && !named.length && /^[a-z][a-z-]+$/.test(w)) species = w;
    else if (/^[A-Z]/.test(w) || named.length) named.push(left[i]);
  }
  cultivar = cultivarOf(cultivar) ?? cultivarOf(named.join(' '));
  // Cedrela alone: Cedrela sinensis is Toona sinensis today (GBIF); the true Cedrela are tropical. In Paris, OpenStreetMap's "Cedrela"
  // are the register's Toona sinensis, which has no Cedrela at all. Other species of Cedrela keep their name.
  if (genus === 'cedrela' && !species) genus = 'toona';
  const now = RENAMED[`${genus} ${species} ${infra?.split(' ')[1] ?? ''}`.trim()] ?? RENAMED[`${genus} ${species}`];
  if (now) {
    [genus, species] = now.split(' ');
    if (`${genus} ${infra?.split(' ')[1]}` === now) infra = null;
  }
  if (!HYBRID_GENERA.has(genus)) hybrid = !!species && (hybrid || HYBRIDS.has(`${genus} ${species}`));
  else hybrid = false;
  return { genus: capital(genus), species, hybrid, infra, cultivar };
}

export function printLatin(t: Latin): string {
  const cross = HYBRID_GENERA.has(t.genus.toLowerCase()) ? '× ' : '';
  return [cross + t.genus, t.hybrid ? '×' : '', t.species ?? '', t.infra ?? '', t.cultivar ? `‘${t.cultivar}’` : ''].filter(Boolean).join(' ');
}

const key = (t: Latin): string => `${t.genus} ${t.species}`.toLowerCase();
/** From the table: the species, or the genus when only the genus is known. Null rather than the genus' name for a species the table does not hold. */
export const frenchName = (t: Latin): string | null => (t.species ? SPECIES.get(key(t)) ?? null : GENERA.get(t.genus.toLowerCase())?.name ?? null);
/** A lone word that is no genus of the table ("Betulus") may be a slip of the pen: said, not corrected. */
export const toCheck = (t: Latin): boolean => !t.species && !GENERA.has(t.genus.toLowerCase());
export const genusName = (t: Latin): string | null => GENERA.get(t.genus.toLowerCase())?.name ?? null;

/** A French name alone, when it is exactly one of the table: a translation, not a guess. */
export function latinOf(french: string | null | undefined): Latin | null {
  const want = plain(french ?? '').replace(/’/g, "'").trim();
  if (!want) return null;
  const same = (n: string) => plain(n).replace(/’/g, "'") === want;
  const s = [...SPECIES].find(([, n]) => same(n));
  const g = s ? null : [...GENERA].find(([, x]) => same(x.name));
  return s ? parseLatin(s[0]) : g ? parseLatin(g[0]) : null;
}

/** Foliage of the species in general; null where the genus holds both and the species is unknown or not listed. */
export function foliage(t: Latin | null): { leaf: LeafType | null; cycle: LeafCycle | null } {
  const g = t && GENERA.get(t.genus.toLowerCase());
  const sold = t?.genus === 'Prunus' && !t.species && /^(kanzan|accolade)$/i.test(t.cultivar ?? '') ? 'caduc' : null;
  return { leaf: g?.leaf ?? null, cycle: g ? g.cycle ?? (t.species ? BY_SPECIES[key(t)] ?? null : sold) : null };
}

const NARROW = /fastig|columnar|pyramidal|\bstricta\b|italica|amanogawa|dawyck|frans fon?tai?ne?|frans fountain|armstrong|minaret|\bspire\b|columella|raket|chanticleer/i;
/** Grafted heads kept round. */
const GLOBE = /globos|umbraculifer|bessoniana|gum\s?ball|mop\s?head|^\s*nana\b/i;
const WEEPING = /pendul|tristis|chrysocoma|youngii/i;
/** Outline of an adult left to grow. The cultivar decides first: 'Fastigiata' is a column, 'Pendula' weeps. `old`: said adult, or 15 m and more: a cedar then spreads in tiers. */
export function shapeOf(t: Latin | null, old = false): Shape {
  if (!t) return 'rond';
  const more = `${t.infra ?? ''} ${t.cultivar ?? ''}`;
  // "Betula pendula" is an ordinary birch: only the variety or the cultivar counts.
  if (WEEPING.test(more) || key(t) === 'salix babylonica') return 'pleureur';
  if (NARROW.test(more) && !/green\s?spire/i.test(more)) return 'colonne';
  if (GLOBE.test(more)) return 'boule';
  if (key(t) === 'pinus pinea') return 'parasol';
  if (old && /^cedrus (libani|atlantica)$/.test(key(t))) return 'tabulaire';
  return GENERA.get(t.genus.toLowerCase())?.shape ?? 'rond';
}
