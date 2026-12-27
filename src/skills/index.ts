/** The skills of the assistant, for the MCP server (as prompts) and the chat bar. No Vite, Node or page code here. */

import { SKILLS as LIST } from './generated';

export interface Skill {
  name: string;
  title: string;
  description: string;
  /** Raised with each change of the text (skills/README.md). */
  version: string;
  updated: string;
  /** Instructions, written as the start of a user message. */
  body: string;
}

export const SKILLS: Skill[] = LIST;

/** The user message for a skill. Give the PLU guard `demande` alone, never this text: these words are not the person's. */
export const skillMessage = (skill: Pick<Skill, 'body'>, demande = ''): string => `${skill.body}\n\nDemande de la personne : ${demande.trim() || 'faire cette tâche pour la parcelle ouverte dans Polis.'}`;
