/**
 * Seal error taxonomy (design: Error Handling).
 *
 * A wrong passphrase and a damaged page cannot be told apart from the
 * decrypted bytes alone, so both classes carry the identical
 * plain-language `userMessage` (Requirement 6). Neither class exposes raw
 * crypto errors, byte offsets, or input values.
 */

export const USER_MESSAGE =
  "That passphrase doesn't unlock this page, or the page is damaged. Check for typos or try another page.";

export class WrongPassphraseError extends Error {
  readonly userMessage: string;

  constructor() {
    super("seal: wrong passphrase");
    this.name = "WrongPassphraseError";
    this.userMessage = USER_MESSAGE;
  }
}

export class CorruptPageError extends Error {
  readonly userMessage: string;

  constructor() {
    super("seal: corrupt page");
    this.name = "CorruptPageError";
    this.userMessage = USER_MESSAGE;
  }
}
