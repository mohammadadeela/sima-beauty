import fs from "fs";
import path from "path";
import { randomBytes } from "crypto";
import sharp from "sharp";

/** Where uploaded photos and videos live on the server, served at /uploads. */
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const newName = (ext: string) => `${Date.now().toString(36)}-${randomBytes(5).toString("hex")}.${ext}`;

/** A public /uploads/... address back to its file on disk, or null if it is not one of ours. */
export function uploadPath(url: string): string | null {
  const m = /^\/uploads\/([A-Za-z0-9._-]+)$/.exec(url || "");
  return m ? path.join(UPLOAD_DIR, m[1]) : null;
}

/** Every photo is turned upright, resized and saved as WebP so the store stays fast. */
export async function saveImage(buffer: Buffer): Promise<string> {
  const name = newName("webp");
  await sharp(buffer).rotate().resize(1400, 1400, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 84 }).toFile(path.join(UPLOAD_DIR, name));
  return `/uploads/${name}`;
}
