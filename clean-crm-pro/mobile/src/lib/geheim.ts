import * as SecureStore from "expo-secure-store";
/** De sleutelbos van de telefoon (iOS Keychain, Android Keystore). Alleen leesbaar op dit toestel. */
const o = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
export const geheim = { get: (k: string) => SecureStore.getItemAsync(k, o), set: (k: string, v: string) => SecureStore.setItemAsync(k, v, o), del: (k: string) => SecureStore.deleteItemAsync(k, o) };
