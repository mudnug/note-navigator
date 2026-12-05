import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import ObsidianWorkerService, { launcher } from "wdio-obsidian-service";

export { launcher };

export default class ObsidianWorkerServiceWithoutCli extends ObsidianWorkerService {
    async electronSetupConfigDir(cap) {
        await super.electronSetupConfigDir(cap);

        const userDataArg = cap["goog:chromeOptions"]?.args?.find((arg) => arg.startsWith("--user-data-dir="));
        if (!userDataArg) {
            throw new Error("WDIO Obsidian service did not configure a user-data directory.");
        }

        const configPath = path.join(userDataArg.slice("--user-data-dir=".length), "obsidian.json");
        const obsidianConfig = JSON.parse(await readFile(configPath, "utf8"));
        obsidianConfig.cli = false;
        await writeFile(configPath, JSON.stringify(obsidianConfig));
    }
}
