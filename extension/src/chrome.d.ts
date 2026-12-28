/** The part of Chrome this extension uses, and all of it: anything else is a type error. */
interface ChromeTab {
  id?: number;
  /** The one showing in its window. */
  active: boolean;
}

interface MessageSender {
  /** The extension that sent it. A web page has none. */
  id?: string;
  origin?: string;
  /** 0 for the page itself, more for a frame in it. */
  frameId?: number;
  documentLifecycle?: string;
  tab?: ChromeTab;
}

declare const chrome: {
  runtime: {
    getManifest(): { externally_connectable: { matches: string[] } };
    onMessageExternal: {
      addListener(heard: (message: unknown, sender: MessageSender, answer: (said: unknown) => void) => boolean): void;
    };
  };
  scripting: {
    executeScript<T>(injection: { target: { tabId: number }; func: () => T }): Promise<{ result?: T }[]>;
  };
  tabs: {
    create(tab: { url: string; active: boolean }): Promise<ChromeTab>;
    get(id: number): Promise<ChromeTab>;
    remove(id: number): Promise<void>;
  };
};
