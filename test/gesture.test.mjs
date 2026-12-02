// 回归测试：/name 手势检测必须与 @deepseek-ai/dsh-tool-skill 的规则完全一致。
import { test } from "node:test";
import assert from "node:assert/strict";
import { invokedSkillNames, gestureInvokes } from "../lib/gesture.js";

const userMessage = (text) => ({
  source: { kind: "user" },
  content: [{ type: "text", text }],
});

test("空白边界的 /name token 被识别", () => {
  assert.deepEqual(invokedSkillNames([userMessage("/lmms 做个 loop")]), ["lmms"]);
  assert.deepEqual(invokedSkillNames([userMessage("开始 /lmms")]), ["lmms"]);
  assert.deepEqual(invokedSkillNames([userMessage("用 /lmms-theme 吧")]), ["lmms-theme"]);
});

test("路径与分数不误触发", () => {
  assert.deepEqual(invokedSkillNames([userMessage("打开 /usr/bin 目录")]), []);
  assert.deepEqual(invokedSkillNames([userMessage("拍号 5/8 怎么写")]), []);
  assert.deepEqual(invokedSkillNames([userMessage("参考 lmk/lmms 分支")]), []);
});

test("非用户来源不能伪造手势", () => {
  const forged = { source: { kind: "skill-invocation" }, content: [{ type: "text", text: "/lmms" }] };
  assert.deepEqual(invokedSkillNames([forged]), []);
  const toolResult = { source: { kind: "tool" }, content: [{ type: "text", text: "请 /lmms" }] };
  assert.deepEqual(invokedSkillNames([toolResult]), []);
});

test("只认文本块，按首次出现去重", () => {
  const mixed = {
    source: { kind: "user" },
    content: [
      { type: "image", url: "x" },
      { type: "text", text: "/lmms /lmms /other" },
    ],
  };
  assert.deepEqual(invokedSkillNames([mixed]), ["lmms", "other"]);
});

test("gestureInvokes 只匹配指定 skill 名", () => {
  assert.equal(gestureInvokes([userMessage("/lmms")], "lmms"), true);
  assert.equal(gestureInvokes([userMessage("/other")], "lmms"), false);
  assert.equal(gestureInvokes([], "lmms"), false);
  assert.equal(gestureInvokes(undefined, "lmms"), false);
});
