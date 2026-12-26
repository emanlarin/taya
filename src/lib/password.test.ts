import { describe, expect, it } from "vitest";
import { passwordProblem } from "./password";

const who = { name: "Juan Dela Cruz", email: "juandc@email.com" };

describe("passwordProblem", () => {
  it("requires 12 characters", () => {
    expect(passwordProblem("Ab3!efgh", who)).toMatch(/at least 12/);
    expect(passwordProblem("blue mango 7", who)).toBeNull();
  });

  it("rejects easy guesses, with or without extra digits and symbols", () => {
    for (const p of ["password1234", "P@ssw0rd2026!", "123456789012", "aaaaaaaaaaaa", "abcabcabcabc", "qwertyuiopas", "iloveyou2026", "passwordpassword1", "sinoangtaya!!"]) {
      expect(passwordProblem(p, who), p).toMatch(/easy to guess/);
    }
  });

  it("rejects passwords made from the name or email", () => {
    for (const p of ["juandelacruz1", "JuanDC@2026!!", "delacruz2026!"]) {
      expect(passwordProblem(p, who), p).toMatch(/name or email/);
    }
  });

  it("allows passphrases without symbols or capitals", () => {
    for (const p of ["kape sa umaga palagi", "correct horse battery", "juan likes green mangoes"]) {
      expect(passwordProblem(p, who), p).toBeNull();
    }
  });
});
