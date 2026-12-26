// Signup password rules: length plus a block on easy guesses, with no forced symbols or capitals.
export const MIN_PASSWORD_LENGTH = 12;

// words people build weak passwords from; adding digits or symbols around them does not help
const COMMON = [
  "password", "passw0rd", "p@ssword", "p@ssw0rd", "qwerty", "qwertyuiop", "asdfghjkl", "zxcvbnm",
  "iloveyou", "mahalkita", "welcome", "letmein", "admin", "monkey", "dragon", "football",
  "basketball", "sunshine", "princess", "philippines", "pilipinas", "taya", "sinoangtaya",
];
const SEQUENCES = ["01234567890123456789", "98765432109876543210", "abcdefghijklmnopqrstuvwxyz", "qwertyuiopasdfghjklzxcvbnm"];

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9@]/g, "");
const lettersOf = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** Returns why the password is not allowed, or null if it is fine. */
export function passwordProblem(password: string, who: { name?: string; email?: string } = {}): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;

  const flat = squash(password);
  // the word left once leading and trailing digits and symbols are removed
  const core = password.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "").replace(/\s/g, "");
  const tooCommon =
    /^(.{1,4})\1+.{0,3}$/.test(password.toLowerCase()) ||
    /^\d+$/.test(flat) ||
    SEQUENCES.some((s) => s.includes(flat)) ||
    COMMON.some((w) => core === w || flat.replace(/\d/g, "") === w || new RegExp(`^(${w}){2,}\\d*$`).test(flat));
  if (tooCommon) return "That password is too easy to guess. Try a few unrelated words.";

  const letters = lettersOf(password);
  const personal = [who.email?.split("@")[0] ?? "", ...(who.name ?? "").split(/\s+/), (who.name ?? "")]
    .map(lettersOf)
    .filter((p) => p.length >= 3)
    .sort((a, b) => b.length - a.length);
  const rest = personal.reduce((left, p) => left.split(p).join(""), letters);
  if (rest !== letters && rest.length < 4) return "Don't build your password from your name or email.";

  return null;
}
