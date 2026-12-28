import { plainText } from './guard';
import type { Talk } from './history';
import { newConversation, type Conversation } from './loop';

const day = (at: string) => new Date(at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
/**
 * What the model gets when the person goes on. No extract, no tool result and no joined file: the guard then finds
 * nothing behind an old rule said again. What made the first conversation stricter still does.
 */
export function goOn(t: Talk): Conversation {
  const c = newConversation();
  for (const x of t.turns) {
    const note = `[Question posée le ${day(x.at)}. Parcelle ouverte alors : ${x.parcel || 'aucune'}. Rien de ce qui a été lu ce jour-là n’est plus ici : rappelez les outils avant toute règle ou tout chiffre.${x.files.length ? ' Des fichiers étaient joints ; ils ne sont plus ici, et leurs numéros PJ ne valent plus.' : ''}]`;
    c.messages.push({ role: 'user', content: `${x.question || x.method}\n\n${note}` }, { role: 'assistant', content: plainText(x.checked) || 'Non déterminé.' });
    c.userText.push(x.question);
  }
  c.readers = [...t.readers];
  c.joined = t.joined;
  if (t.own) c.ownText.push('');
  return c;
}
