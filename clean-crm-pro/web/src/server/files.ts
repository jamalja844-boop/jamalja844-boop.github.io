import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, normalize } from "node:path";
import { randomToken, encryptBuf, decryptBuf } from "./crypto";
export const dataDir = () => process.env.DATA_DIR ?? "./data";
const abs = (p: string) => { const n = normalize(join(dataDir(), "files", p)); if (!n.startsWith(normalize(join(dataDir(), "files")))) throw new Error("Ongeldig pad"); return n; };
/** Bestanden worden versleuteld op schijf bewaard. */
export async function saveFile(buf: Buffer): Promise<string> {
  const now = new Date(); const p = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${randomToken(18)}.bin`;
  await mkdir(dirname(abs(p)), { recursive: true }); await writeFile(abs(p), encryptBuf(buf)); return p;
}
export const loadFile = async (p: string) => decryptBuf(await readFile(abs(p)));
export const removeFile = (p: string) => rm(abs(p), { force: true });
const OK = /^(image\/(png|jpe?g|webp|gif|heic)|application\/pdf|text\/(plain|csv)|application\/(msword|zip|vnd\.(openxmlformats|ms-|oasis)[\w.+-]*))$/i;
export const allowedMime = (m: string) => OK.test(m);
