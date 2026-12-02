// Pure gesture detection — no DSH imports, unit-testable without stubs.
//
// The token rule is copied verbatim from @deepseek-ai/dsh-tool-skill's
// `/name` gesture listener so this plugin fires on exactly the same inputs
// that load the skill: a whitespace-bounded `/name` token anywhere in a
// *claimed user* message. A second `/` or any non-boundary character breaks
// the match, which keeps file paths (`/usr/bin`) and fractions (`5/8`) out.

/** A whitespace-bounded `/name` token (the public skill-name grammar). */
export const SKILL_GESTURE = /(^|\s)\/([a-z0-9]+(?:-[a-z0-9]+)*)(?=\s|$)/g;

/**
 * `/name` gesture tokens from the claimed user messages, deduplicated in
 * first-seen order. Every text block of direct user input is scanned; no
 * other source can forge a gesture.
 *
 * @param {Array<{source: {kind: string}, content: Array<{type: string, text?: string}>}>} messages
 *   the step's claimed batch.
 * @returns {string[]} candidate skill names, unvalidated against any registry.
 */
export function invokedSkillNames(messages) {
  const names = [];
  for (const message of messages ?? []) {
    if (message?.source?.kind !== "user") continue;
    for (const block of message?.content ?? []) {
      if (block?.type !== "text") continue;
      for (const match of String(block.text ?? "").matchAll(SKILL_GESTURE)) {
        const name = match[2];
        if (name !== void 0 && !names.includes(name)) names.push(name);
      }
    }
  }
  return names;
}

/**
 * True when this step's claimed user input invokes the given skill by gesture.
 *
 * @param {Array} messages the step's claimed batch.
 * @param {string} skillName the skill name to look for.
 */
export function gestureInvokes(messages, skillName) {
  return invokedSkillNames(messages).includes(skillName);
}
