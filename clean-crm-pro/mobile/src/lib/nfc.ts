import NfcManager, { NfcTech } from "react-native-nfc-manager";
/** Leest het nummer van een NFC-tag op de locatie. */
export const nfc = {
  kan: async () => { try { if (!(await NfcManager.isSupported())) return false; await NfcManager.start(); return true; } catch { return false; } },
  aan: async () => { try { return await NfcManager.isEnabled(); } catch { return false; } },
  lees: async (melding: string): Promise<string | null> => { try { await NfcManager.requestTechnology([NfcTech.NfcA, NfcTech.MifareIOS, NfcTech.Iso15693IOS, NfcTech.IsoDep] as NfcTech[], { alertMessage: melding }); return (await NfcManager.getTag())?.id ?? null; } catch { return null; } finally { await NfcManager.cancelTechnologyRequest().catch(() => {}); } },
  stop: () => NfcManager.cancelTechnologyRequest().catch(() => {}),
};
