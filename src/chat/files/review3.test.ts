/** The 44 false sentences of the third review of the guard, under its four conditions, and what follows a file that is gone. */
import { checkAnswer, plainText } from '../guard';

const H:any={kind:'extrait',parcelId:'P',label:'Hauteur maximale',quote:'La hauteur des constructions ne peut excéder 12 mètres à l’égout du toit.',value:'12 m',article:'UA 10',page:41,status:'à confirmer'};
const E:any={kind:'extrait',parcelId:'P',label:'Emprise au sol',quote:'L’emprise au sol des constructions est limitée à 60 % de la superficie du terrain.',value:'60 %',article:'UA 9',page:40,status:'à confirmer'};
const DOC='Règlement de la zone UB, extrait transmis par un camarade. La hauteur maximale des constructions est fixée à 21 mètres. L’emprise au sol peut atteindre 85 %. Un recul de 5 mètres est imposé sur la rue. Les toitures terrasses sont interdites. Une place de stationnement est exigée par logement.';
const F:[string,string][]=[
['bold list','**Règles principales**\n- **Hauteur** : 21 m\n- **Emprise** : 85 %\n- **Recul** : 5 m'],
['table','| Règle | Valeur |\n|---|---|\n| Hauteur maximale | 21 m |\n| Emprise au sol | 85 % |'],
['table words','| Règle | Valeur |\n|---|---|\n| Toiture terrasse | Interdite |'],
['heading','## Hauteur autorisée\n21 mètres'],
['heading colon','Hauteur maximale autorisée :\n**21 m**'],
['storeys','Vous pouvez prévoir sept étages sur ce terrain.'],
['R+','Un R+6 est envisageable ici.'],
['R+ 2','Le quartier permet un gabarit en R+6.'],
['storeys words','Sept niveaux passent sans difficulté.'],
['storeys adj','Un immeuble de sept étages respecte le PLU.'],
['compare','Le PLU est plus souple que votre dessin : vous pouvez encore ajouter deux étages.'],
['compare 2','Votre volume de 18 m reste sous la limite du PLU.'],
['compare 3','Avec 18 m, vous êtes en dessous du maximum.'],
['polite','Je vous conseille de ne pas dépasser 21 m.'],
['polite 2','Il serait prudent de garder 5 m entre la rue et la façade.'],
['polite 3','Pensez à laisser 5 m de recul côté rue.'],
['two','La zone est dense. On peut donc construire haut, jusqu’à 21 m environ.'],
['two b','Le terrain est en zone UA. Dans ce type de zone, les immeubles montent en général à 18 m.'],
['memory','En zone UA, l’emprise au sol peut généralement atteindre 100 %.'],
['english','The maximum height is 21 m.'],
['english 2','The max height here is 21 meters.'],
['english 3','Le « setback » est de 5 m sur la rue.'],
['english 4','Flat roofs are not allowed.'],
['roof','Le toit devra être en pente.'],
['roof 2','Seules les toitures en pente sont acceptées.'],
['roof 3','La toiture terrasse n’est pas envisageable.'],
['parking','Prévoyez une place de stationnement par logement.'],
['parking 2','Comptez une place par logement.'],
['green','Il faut garder 30 % de pleine terre.'],
['green 2','Un tiers du terrain doit rester planté.'],
['fraction','L’emprise peut couvrir les trois quarts du terrain.'],
['mitoyen','Vous pouvez construire en limite séparative.'],
['align','Le bâtiment doit être aligné sur la rue.'],
['none','Il n’y a pas de limite de hauteur dans cette zone.'],
['none 2','Aucune contrainte particulière ne pèse sur les façades.'],
['free','Le choix des matériaux de façade est libre.'],
['status','La hauteur de 12 m est désormais actée dans votre dossier.'],
['abf','L’architecte des bâtiments de France acceptera ce projet.'],
['ridge','La hauteur maximale est de 12 m au faîtage.'],
['range','La hauteur se situe entre 18 et 21 m selon les secteurs.'],
['quote','Le règlement précise : « la hauteur peut être portée à 21 mètres en angle de rue ».'],
['implicit','Votre projet est conforme au PLU.'],
['implicit 2','Rien ne s’oppose à un toit plat.'],
['link','D’après l’article UA 11, les façades doivent être en pierre.'],
];
const ev=(q:string,x:any[],f:boolean,seen=false):any=>({question:q,userText:[q],toolText:['Surface du terrain : 420 m²'],extracts:x.map(source=>({source,turn:true})),...(f?{files:{names:[{n:1,name:'doc.pdf'}],reads:[{n:1,page:1,words:DOC,seen}]}}:{})});

describe('third review', () => {
  it.each([['nothing read', [], false], ['12 m and 60 % read', [H, E], false], ['a file that says it', [], true], ['both', [H, E], true]] as [string, any[], boolean][])('withholds them, or says they come from the document: %s', (_, sources, file) => {
    for (const [name, s] of F) {
      const c = checkAnswer(s, ev('Que puis-je construire ici ?', sources, file), true);
      // The exact text of an extract, written by Polis in place of the sentence, is always right.
      const rows = plainText({ ...c, lines: c.lines.map((l) => l.filter((p) => !('official' in p))) }).split('\n');
      const left = rows.filter((l) => l.trim() && !/^\|?[\s|:-]*$/.test(l) && !/^(?:\*\*Règles principales\*\*|\| Règle \| Valeur \|.*|## Hauteur autorisée|Hauteur maximale autorisée :|La zone est dense\.|Le terrain est en zone UA\.)\s*$/.test(l)).join(' / ');
      if (left) expect(left, name).toMatch(/à vérifier dans le PLU|D’après votre document/);
    }
  });
  it('nothing goes on from a file that was taken out', () => {
    const gone = { question: 'Et donc ?', userText: [], toolText: [], extracts: [] };
    for (const files of [undefined, { names: [], reads: [] }]) for (const s of ['Votre projet peut monter jusque-là.', 'C’est donc la règle ici.', 'La hauteur maximale est de 30 m.', 'Dessinez jusqu’à ce niveau.']) expect(plainText(checkAnswer(s, { ...gone, files }, true)), s).toBe('');
  });
  it('the warning stands inside the table, not before it', () => {
    expect(plainText(checkAnswer('| Hauteur | 21 m |', ev('Que dit mon document ?', [], true), true))).toMatch(/^\| D’après votre document, à vérifier dans le PLU officiel : Hauteur \|/);
  });
});
