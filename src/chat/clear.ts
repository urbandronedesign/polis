/**
 * Another project is opened: the assistant forgets what was said, read and joined for the one before.
 * One function to call from anywhere in the page, without knowing the chat.
 */

let clear: (() => void) | null = null;

/** Called by the chat once, when it is made (src/ui/chat.ts). */
export const onClearChat = (f: () => void): void => { clear = f; };

/** Stops the answer being written, empties the conversation, the files waiting and the text field. Asks nothing. */
export const clearChat = (): void => clear?.();
