/** Alleen voor de schermtests in een browser: daar bestaat geen sleutelbos. De app zelf gebruikt geheim.ts. */
export const geheim = { get: async (k: string) => sessionStorage.getItem(k), set: async (k: string, v: string) => sessionStorage.setItem(k, v), del: async (k: string) => sessionStorage.removeItem(k) };
