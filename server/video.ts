import fs from "fs";
import path from "path";
import { spawn, spawnSync } from "child_process";
import { UPLOAD_DIR, newName, uploadPath } from "./uploads";

/**
 * Product videos. The file keeps its sound (it is needed again for Instagram and
 * TikTok), but the store always plays it muted.
 *
 * When ffmpeg is on the server, every video is made playable in every browser:
 * an iPhone HEVC/MOV clip becomes H.264 + AAC MP4, sound included, and the first
 * frame is saved as a poster so nothing empty shows while it loads. A clip that is
 * already H.264 is only repacked for fast start, which takes a second.
 */

const has = (cmd: string) => {
  try { return spawnSync(cmd, ["-version"], { stdio: "ignore", timeout: 5000 }).status === 0; } catch { return false; }
};
export const FFMPEG = has("ffmpeg") && has("ffprobe");

/** Videos still being prepared, by their final address. */
const jobs = new Map<string, "working" | "failed">();

function run(cmd: string, args: string[], timeoutMs: number): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    // nice: a video being prepared never slows the shop down for customers
    const child = spawn("nice", ["-n", "12", cmd, ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", () => {});
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("close", (code) => { clearTimeout(timer); resolve({ code: code ?? 1, out }); });
    child.on("error", () => { clearTimeout(timer); resolve({ code: 1, out }); });
  });
}

async function probe(file: string) {
  const { out } = await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name", "-of", "json", file], 30_000);
  try {
    const streams: { codec_type: string; codec_name: string }[] = JSON.parse(out).streams || [];
    return {
      video: streams.find((s) => s.codec_type === "video")?.codec_name || "",
      audio: streams.find((s) => s.codec_type === "audio")?.codec_name || "",
    };
  } catch { return { video: "", audio: "" }; }
}

async function prepare(src: string, dest: string) {
  const tmp = `${dest}.part.mp4`;
  const { video, audio } = await probe(src);
  const copyVideo = video === "h264";
  const copyAudio = !audio || audio === "aac";
  const args = ["-y", "-i", src, "-map", "0:v:0", "-map", "0:a:0?",
    ...(copyVideo ? ["-c:v", "copy"] : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
      "-vf", "scale='min(1080,iw)':-2", "-threads", "2"]),
    ...(copyAudio ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", "160k"]),
    "-movflags", "+faststart", tmp];
  let res = await run("ffmpeg", args, 20 * 60_000);
  if (res.code !== 0 && copyVideo) {
    // an odd H.264 file that will not repack: encode it after all
    res = await run("ffmpeg", ["-y", "-i", src, "-map", "0:v:0", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
      "-pix_fmt", "yuv420p", "-vf", "scale='min(1080,iw)':-2", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", tmp], 20 * 60_000);
  }
  if (res.code !== 0) throw new Error("ffmpeg could not read this video");
  fs.renameSync(tmp, dest);
  // poster: the first clear frame
  await run("ffmpeg", ["-y", "-ss", "0.3", "-i", dest, "-frames:v", "1", "-q:v", "3", posterPath(dest)], 60_000);
}

const posterPath = (file: string) => file.replace(/\.\w+$/, ".jpg");

/**
 * Takes a just-uploaded file (moved out of the temp folder) and returns its final
 * address straight away. With ffmpeg the video is prepared in the background;
 * `videoStatus` says when it is ready.
 */
export function acceptVideo(tmpFile: string, originalName: string): string {
  const ext = (path.extname(originalName).slice(1).toLowerCase() || "mp4").replace(/[^a-z0-9]/g, "");
  if (!FFMPEG) {
    const name = newName(["mp4", "webm", "mov", "m4v"].includes(ext) ? ext : "mp4");
    fs.renameSync(tmpFile, path.join(UPLOAD_DIR, name));
    return `/uploads/${name}`;
  }
  const name = newName("mp4");
  const url = `/uploads/${name}`;
  const src = path.join(UPLOAD_DIR, `${name}.src.${ext}`);
  fs.renameSync(tmpFile, src);
  jobs.set(url, "working");
  prepare(src, path.join(UPLOAD_DIR, name))
    .then(() => jobs.delete(url))
    .catch((err) => { console.error("[video]", err?.message || err); jobs.set(url, "failed"); })
    .finally(() => fs.rm(src, { force: true }, () => {}));
  return url;
}

export function videoStatus(url: string): "ready" | "working" | "failed" | "missing" {
  const job = jobs.get(url);
  if (job) return job;
  const file = uploadPath(url);
  return file && fs.existsSync(file) ? "ready" : "missing";
}
