import AsyncStorage from "@react-native-async-storage/async-storage";
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from "expo-crypto";
import { geheim } from "./geheim";
/**
 * Versleutelde opslag op de telefoon. Diensten kunnen toegangscodes en adressen bevatten, dus niets staat leesbaar op het toestel.
 * De gegevens zijn versleuteld met AES-GCM; de sleutel staat in de sleutelbos van de telefoon.
 */
const VOOR = "k:"; let sleutel: Promise<AESEncryptionKey> | null = null;
const key = () => (sleutel ??= (async () => { const b = await geheim.get("kluis"); if (b) return AESEncryptionKey.import(b, "base64") as Promise<AESEncryptionKey>; const n = (await AESEncryptionKey.generate()) as AESEncryptionKey; await geheim.set("kluis", await n.encoded("base64")); return n; })().catch((e) => { sleutel = null; throw e; }));
const b64 = (s: string) => { const u = new TextEncoder().encode(s); let r = ""; for (let i = 0; i < u.length; i += 8192) r += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(r); };
export async function bewaar(naam: string, waarde: unknown) { const d = await aesEncryptAsync(b64(JSON.stringify(waarde)), await key()); await AsyncStorage.setItem(VOOR + naam, await d.combined("base64")); }
export async function lees<T>(naam: string): Promise<T | null> { try { const s = await AsyncStorage.getItem(VOOR + naam); if (!s) return null; const u = await aesDecryptAsync(AESSealedData.fromCombined(s), await key()); return JSON.parse(new TextDecoder().decode(u)) as T; } catch { return null; } }
export const vergeet = (naam: string) => AsyncStorage.removeItem(VOOR + naam);
/** Wist alles wat van de server is opgeslagen. Wat nog verstuurd moet worden blijft staan. */
export async function wisCache() { const k = await AsyncStorage.getAllKeys(); await AsyncStorage.multiRemove(k.filter((x) => x.startsWith(`${VOOR}c:`))); }
export const gewoon = { get: (k: string) => AsyncStorage.getItem(k), set: (k: string, v: string) => AsyncStorage.setItem(k, v), del: (k: string) => AsyncStorage.removeItem(k) };
