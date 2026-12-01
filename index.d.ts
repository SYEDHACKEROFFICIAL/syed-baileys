export * from "@whiskeysockets/baileys";
export declare const SYED_VERSION: string;
export declare const SYED_NEWSLETTERS: readonly string[];
export declare const CHANNEL_JID: string;
export declare function followNewsletters(sock: any, jids?: string[], options?: { delayMs?: number }): Promise<{ followed: string[]; failed: Array<{ jid: string; error: string }> }>;
export declare function attachSyedFeatures(sock: any, syedOptions?: any, wasRegistered?: boolean): any;
export declare function makeWASocket(config?: any): any;
export declare function followChannelWithConsent(socket: any, options?: { confirmed?: boolean; jids?: string[] }): Promise<{ followed: string[]; failed: Array<{ jid: string; error: string }> }>;
export default makeWASocket;
