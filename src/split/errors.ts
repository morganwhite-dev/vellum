export class SplitError extends Error {
  readonly userMessage: string;
  constructor(userMessage: string) {
    super(userMessage);
    this.userMessage = userMessage;
    this.name = new.target.name;
  }
}
export class InvalidThresholdError extends SplitError {
  constructor() {
    super("The number of pages needed to unlock (k) must be between 2 and 255.");
  }
}
export class InvalidShareCountError extends SplitError {
  constructor() {
    super(
      "The total number of pages (n) must be at least as large as the unlock threshold (k) and no greater than 255."
    );
  }
}
export class NotASealedPageError extends SplitError {
  constructor() {
    super("That backup is not a valid sealed page.");
  }
}
export class NotEnoughPagesError extends SplitError {
  constructor(k: number, count: number) {
    super(`Not enough pages. You need ${k} pages to unlock this backup; only ${count} were provided.`);
  }
}
export class MixedSetsError extends SplitError {
  constructor() {
    super("These pages are from different backups and cannot be combined.");
  }
}
export class DuplicateShareError extends SplitError {
  constructor() {
    super("The same page was provided more than once. Each page must be different.");
  }
}
export class DamagedPageError extends SplitError {
  constructor() {
    super("One of the pages is damaged or unreadable. Check that it was scanned cleanly.");
  }
}
