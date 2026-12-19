const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises"),
  path = require("node:path");
const { promisify } = require("node:util"),
  { execFile } = require("node:child_process");
const { binary, inspect } = require("./publish.cjs");
function decode(png) {
  if (
    typeof png !== "string" ||
    png.length > 16 * 1024 * 1024 ||
    !png.startsWith("data:image/png;base64,")
  )
    throw Error("无法读取画面");
  const data = Buffer.from(png.slice(22), "base64");
  if (
    data.length < 32 ||
    data.readUInt32BE(0) !== 0x89504e47 ||
    ![1080, 1920].includes(data.readUInt32BE(16)) ||
    data.readUInt32BE(16) + data.readUInt32BE(20) !== 3000
  )
    throw Error("请使用高清横屏或竖屏尺寸");
  return data;
}
async function movie(frames, root) {
  if (!Array.isArray(frames) || frames.length !== 3)
    throw Error("需要三张推广画面");
  const ffmpeg = binary("ffmpeg");
  const tmp = path.join(root, randomUUID());
  await fs.mkdir(tmp, { recursive: true, mode: 0o700 });
  try {
    const args = [
      "-nostdin",
      "-loglevel",
      "error",
      "-filter_complex_threads",
      "2",
    ];
    for (const [i, frame] of frames.entries()) {
      const file = path.join(tmp, i + ".png");
      await fs.writeFile(file, decode(frame), { mode: 0o600 });
      args.push("-loop", "1", "-framerate", "25", "-t", "4.4", "-i", file);
    }
    const out = path.join(tmp, "Promo.mp4");
    args.push(
      "-filter_complex",
      "[0:v][1:v]xfade=transition=fade:duration=0.4:offset=4[v1];[v1][2:v]xfade=transition=fade:duration=0.4:offset=8,format=yuv420p[out]",
      "-map",
      "[out]",
      "-t",
      "12",
      "-c:v",
      "libx264",
      "-crf",
      "19",
      "-preset",
      "veryfast",
      "-movflags",
      "+faststart",
      out,
    );
    await promisify(execFile)(ffmpeg, args, { timeout: 90000 }).catch(() => {
      throw Error("视频制作失败，请检查 FFmpeg 与可用空间");
    });
    await inspect(out);
    return out;
  } catch (e) {
    await fs.rm(tmp, { recursive: true, force: true });
    throw e;
  } finally {
    await Promise.all(
      [0, 1, 2].map((i) => fs.rm(path.join(tmp, i + ".png"), { force: true })),
    );
  }
}
module.exports = { movie, decode };
