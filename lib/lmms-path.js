// LMMS 可执行文件发现——只有两个来源：显式配置、PATH。
// 刻意不猜任何「默认安装位置」：猜错（例如装在 D 盘）会把「装了」误报成「没装」，
// 还会让探测结果与引擎实际执行的目标漂移。PATH 语义与 `where lmms` 一致。
import { existsSync } from "node:fs";
import path from "node:path";

/** 无显式配置时在 PATH 上查找的命令名。 */
const COMMAND = "lmms";

/**
 * 解析 LMMS 可执行文件。
 * 优先级：config/env 的显式 LMMS_EXECUTABLE → PATH 扫描 → 未找到。
 *
 * @param {object} [options]
 * @param {string} [options.configured] 显式配置（最高优先级）。
 * @param {Record<string, string|undefined>} [options.env] 环境（读 LMMS_EXECUTABLE 与 PATH）。
 * @param {(p: string) => boolean} [options.exists] 存在性检查（测试注入）。
 * @param {string} [options.platform] 平台（测试注入）。
 * @returns {{path: string, found: boolean}} found=false 时 path 为被检查的显式值或空串。
 */
export function findLmmsExecutable(options = {}) {
  const {
    configured = "",
    env = process.env,
    exists = existsSync,
    platform = process.platform,
  } = options;
  const explicit =
    String(configured ?? "").trim() || String(env.LMMS_EXECUTABLE ?? "").trim();
  if (explicit) {
    const resolved = resolveExplicit(explicit, { env, exists, platform });
    // 显式配置即用户意图：解析不到也如实回显，不偷偷换来源。
    return { path: resolved || explicit, found: Boolean(resolved) };
  }
  const hit = searchPath(COMMAND, { env, exists, platform });
  return hit ? { path: hit, found: true } : { path: "", found: false };
}

function resolveExplicit(explicit, { env, exists, platform }) {
  const p = platform === "win32" ? path.win32 : path.posix;
  // 固定语义：绝对路径只做存在性检查；非绝对值一律按命令名走 PATH。
  // 不做 cwd 相对路径猜测——那是隐式 fallback。
  if (p.isAbsolute(explicit)) return exists(explicit) ? explicit : "";
  return searchPath(explicit, { env, exists, platform });
}

function searchPath(command, { env, exists, platform }) {
  const p = platform === "win32" ? path.win32 : path.posix;
  const delimiter = platform === "win32" ? ";" : ":";
  const names =
    platform === "win32" && !/\.exe$/i.test(command)
      ? [command + ".exe", command]
      : [command];
  for (const dir of String(env.PATH ?? "").split(delimiter)) {
    const trimmed = dir.trim().replace(/^"|"$/g, "");
    if (!trimmed) continue;
    for (const name of names) {
      const full = p.join(trimmed, name);
      if (exists(full)) return full;
    }
  }
  return "";
}
