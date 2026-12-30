/**
 * "Frozen Pizza", "frozen pizzas" and "The frozen pizza!" are the same topic: compares
 * topics without capitals, punctuation, a leading article or plurals.
 */
export function topicKey(topic: string): string {
  const words = topic
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  if (words.length > 1 && ["the", "a", "an"].includes(words[0])) words.shift();
  const key = words.map((word) => (word.length > 3 && /[^s]s$/.test(word) ? word.slice(0, -1) : word)).join(" ");
  // Nothing but emoji or symbols: compare it as typed.
  return key || topic.trim().toLowerCase();
}
