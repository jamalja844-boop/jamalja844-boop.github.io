/** Een browser heeft geen NFC. */
export const nfc = { kan: async () => false, aan: async () => false, lees: async (_: string): Promise<string | null> => null, stop: async () => {} };
