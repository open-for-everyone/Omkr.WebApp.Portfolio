export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  /**
   * For messages the site itself writes (greeting, delivery errors): a translation key rendered in the
   * visitor's current language, so switching language re-words them. `content` is empty then.
   */
  contentKey?: string;
  createdUtc: string; // ISO timestamp
}

export interface ChatSession {
  id: string;
  messages: ChatMessage[];
  createdUtc: string;
  updatedUtc: string;
}
