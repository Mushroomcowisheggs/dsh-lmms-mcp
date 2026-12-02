// 回归测试：LMMS 发现只认「显式配置 + PATH」，绝不探测默认安装位置。
// 红线背景：默认位置猜错会把「装了」误报成「没装」（实测：装在 D 盘、C 盘默认
// 位置不存在 → lmmsFound:false 假阴性），并让探测与引擎执行目标漂移。
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { findLmmsExecutable } from "../lib/lmms-path.js";

/** 记录 exists 调用并按集合回答的假 fs。 */
function fakeFs(paths) {
  const checked = [];
  const set = new Set(paths);
  return {
    checked,
    exists: (p) => {
      checked.push(p);
      return set.has(p);
    },
  };
}

const WIN = "win32";

test("PATH 命中：win32 上补 .exe 后缀，与 where lmms 同语义", () => {
  const dir = path.join("D:", "Program Files", "LMMS");
  const fs = fakeFs([path.join(dir, "lmms.exe")]);
  const result = findLmmsExecutable({
    env: { PATH: `C:\\other;${dir}` },
    exists: fs.exists,
    platform: WIN,
  });
  assert.deepEqual(result, { path: path.join(dir, "lmms.exe"), found: true });
});

test("显式配置优先且如实回显：配置错不偷偷回退 PATH", () => {
  const dir = path.join("D:", "Program Files", "LMMS");
  const fs = fakeFs([path.join(dir, "lmms.exe")]);
  const missing = path.join("E:", "nope", "lmms.exe");
  const result = findLmmsExecutable({
    configured: missing,
    env: { PATH: dir },
    exists: fs.exists,
    platform: WIN,
  });
  assert.deepEqual(result, { path: missing, found: false });
});

test("显式配置命中绝对路径", () => {
  const file = path.join("D:", "Program Files", "LMMS", "lmms.exe");
  const fs = fakeFs([file]);
  const result = findLmmsExecutable({
    configured: file,
    env: {},
    exists: fs.exists,
    platform: WIN,
  });
  assert.deepEqual(result, { path: file, found: true });
});

test("env.LMMS_EXECUTABLE 是显式来源（无 config 时）", () => {
  const file = path.join("E:", "lmms", "lmms.exe");
  const fs = fakeFs([file]);
  const result = findLmmsExecutable({
    env: { LMMS_EXECUTABLE: file },
    exists: fs.exists,
    platform: WIN,
  });
  assert.deepEqual(result, { path: file, found: true });
});

test("PATH 未命中 → 未找到，不猜任何默认位置", () => {
  const fs = fakeFs([]);
  const result = findLmmsExecutable({
    env: { PATH: "C:\\a;D:\\b" },
    exists: fs.exists,
    platform: WIN,
  });
  assert.deepEqual(result, { path: "", found: false });
  for (const checked of fs.checked) {
    assert.ok(
      checked.startsWith("C:\\a") || checked.startsWith("D:\\b"),
      `只应探测 PATH 目录下的候选，实际探测了 ${checked}`
    );
  }
});

test("非绝对显式值只走 PATH：不做 cwd 相对路径猜测（fixed）", () => {
  const fs = fakeFs([path.join("D:", "bin", "lmms-custom.exe")]);
  const result = findLmmsExecutable({
    configured: "lmms-custom",
    env: { PATH: path.join("D:", "bin") },
    exists: fs.exists,
    platform: WIN,
  });
  assert.deepEqual(result, { path: path.join("D:", "bin", "lmms-custom.exe"), found: true });
});

test("非 win32 平台查裸命令名 lmms", () => {
  const fs = fakeFs(["/usr/bin/lmms"]);
  const result = findLmmsExecutable({
    env: { PATH: "/usr/local/bin:/usr/bin" },
    exists: fs.exists,
    platform: "linux",
  });
  assert.deepEqual(result, { path: "/usr/bin/lmms", found: true });
});
