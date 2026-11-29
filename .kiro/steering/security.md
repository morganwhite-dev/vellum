# Security

- Use only the fake data in `data/sample-secrets.json` for tests, examples and demos. Never use, request or invent realistic-looking real secrets.
- Never write secrets, passphrases or decrypted output to logs, files, URLs or error messages.
- Encrypt before encoding to a page. The printed page must never contain plaintext secrets unless the user explicitly chooses a clearly labelled plaintext mode.
- Do not add telemetry, analytics or any outbound request.
- UI copy must not overpromise. Say what a page protects against and what it does not.
- Do not commit anything that looks like a real key. A hook checks this.
