# Note Navigator

## E2E Testing

- `reloadObsidian` preserves the temp vault's `.obsidian`, so plugin `data.json` (and thus settings) leaks between tests/runs. Defaults are NOT reliable at runtime (e.g. `showConfirmationPrompt` may be `false`).
- Always set every setting a test depends on explicitly via `browser.executeObsidian` (and reset counters you assert on) instead of relying on `DEFAULT_SETTINGS`.