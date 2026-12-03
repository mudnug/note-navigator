# Developer Readme

### Releasing new releases

*   For updates to the Obsidian API run `npm update` in the command line under your repo folder.
*   Update your `manifest.json` with your new version number, such as `1.0.1`, and the minimum Obsidian version required for your latest release.
*   Update your `versions.json` file with `"new-plugin-version": "minimum-obsidian-version"` so older versions of Obsidian can download an older version of your plugin that's compatible.
*   Create new GitHub release using your new version number as the "Tag version". Use the exact version number, don't include a prefix `v`. See here for an example: [https://github.com/obsidianmd/obsidian-sample-plugin/releases](https://github.com/obsidianmd/obsidian-sample-plugin/releases)
*   Upload the files `manifest.json`, `main.js`, and `styles.css` as binary attachments. Note: The manifest.json file must be in two places, first the root path of your repository and also in the release.
*   Publish the release.

> You can simplify the version bump process by running `npm version patch`, `npm version minor` or `npm version major` after updating `minAppVersion` manually in `manifest.json`. The command will bump version in `manifest.json` and `package.json`, and add the entry for the new version to `versions.json`
> It will also add a tag for the github workflow. Run `git push origin --tags` to kick off the workflow to create a draft release.

### Adding your plugin to the community plugin list

*   Check the [plugin guidelines](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines).
*   Publish an initial version.
*   Make sure you have a `README.md` file in the root of your repo.
*   Make a pull request at [https://github.com/obsidianmd/obsidian-releases](https://github.com/obsidianmd/obsidian-releases) to add your plugin.

### How to use the code

*   Clone this repo.
*   Make sure Node.js is at least v18.18.0 (`node --version`); the release workflow uses Node 24.
*   `npm i` or `yarn` to install dependencies.
*   `npm run dev` to start compilation in watch mode.

## API Documentation

The plugin API (defined in `src/api.ts`) is bundled into `main.js` and exposed at runtime on the plugin instance (`app.plugins.getPlugin('note-navigator')?.api`), with a `note-navigator:api-ready` workspace event emitted on load. API version 1 lets other plugins open the categorized-note modal and register bottom-row buttons; button registrations return a disposer that should be registered with the caller plugin's lifecycle.

See [https://github.com/obsidianmd/obsidian-api](https://github.com/obsidianmd/obsidian-api)
