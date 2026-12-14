// Patterns written by people (the checks of a form, REGEX_* in a formula, whose pattern may even come from a value typed in a public
// form) run on the server. JavaScript's regular expressions backtrack: a pattern like `(a+)+$` takes seconds or minutes on a short
// text that almost matches, and blocks the server (ReDoS). The patterns that can do it have a repetition (or an optional part, `?`)
// inside a repetition, a repeated choice, or a back-reference: those are refused, every other pattern is fine. A check of the shape, as `safe-regex` does,
// with no dependency.

/** What repeats the thing before it: a group followed by one of these runs its contents again and again. */
const REPEAT = /^(?:[*+]|\{\d*,\d*\}|\{\d+\})/;
/** What makes the thing before it vary in length (a repetition, or `?`): inside a repeated group it lets the same text match in many ways, as in (a?a?)+. */
const VARIES = /^(?:[*+?]|\{\d*,\d*\}|\{\d+\})/;

/** Why a pattern could take too long on some text, or null. */
export function slowPattern(source: string): string | null {
  // a group being read: does it repeat something, or choose between alternatives?
  const groups: { repeats: boolean; chooses: boolean }[] = [{ repeats: false, chooses: false }];
  const top = () => groups[groups.length - 1]!;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (c === "\\") {
      const next = source[i + 1] ?? "";
      if (/[1-9]/.test(next) || next === "k") return "A back-reference (\\1, \\k<…>) can take too long: write the pattern without it";
      i++;
      if (VARIES.test(source.slice(i + 1))) top().repeats = true;
      continue;
    }
    if (c === "[") {
      // a class of characters is one character: skip to its end
      let j = i + 1;
      if (source[j] === "^") j++;
      if (source[j] === "]") j++;
      while (j < source.length && source[j] !== "]") j += source[j] === "\\" ? 2 : 1;
      i = j;
      if (VARIES.test(source.slice(i + 1))) top().repeats = true;
      continue;
    }
    if (c === "(") {
      groups.push({ repeats: false, chooses: false });
      continue;
    }
    if (c === "|") {
      top().chooses = true;
      continue;
    }
    if (c === ")") {
      const inner = groups.length > 1 ? groups.pop()! : { repeats: false, chooses: false };
      const repeated = REPEAT.test(source.slice(i + 1));
      if (repeated && inner.repeats) return "A repetition inside a repetition, like (a+)+ or (a?b?)+, can take too long: write it with one";
      if (repeated && inner.chooses) return "A repeated choice, like (a|ab)*, can take too long: write it without repeating the choice";
      if (inner.repeats || VARIES.test(source.slice(i + 1))) top().repeats = true;
      continue;
    }
    if (VARIES.test(source.slice(i + 1)) && c !== "^" && c !== "$" && c !== "(" && c !== "|") top().repeats = true;
  }
  return null;
}
