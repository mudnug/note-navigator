import * as path from "path";
import { spawn } from "node:child_process";

async function cleanupExistingObsidianProcesses(): Promise<void> {
    return new Promise((resolve) => {
        const isWindows = process.platform === "win32";
        const command = isWindows ? "taskkill" : "pkill";
        const args = isWindows
            ? ["/F", "/IM", "Obsidian.exe", "/FI", "WINDOWTITLE eq *"]
            : ["-f", "Obsidian"];

        const killProcess = spawn(command, args, { windowsHide: true });

        killProcess.on("close", (code) => {
            if (code === 0 || code === 1 || code === 128) {
                // fine
            }
            setTimeout(resolve, 1000);
        });

        killProcess.on("error", () => {
            setTimeout(resolve, 1000);
        });
    });
}

export const config: WebdriverIO.Config = {
    runner: "local",
    framework: "mocha",
    specs: ["./test/specs/**/*.e2e.ts"],
    maxInstances: Number(process.env.WDIO_MAX_INSTANCES ?? 1),

    capabilities: [
        {
            browserName: "obsidian",
            browserVersion: "latest",
            "wdio:obsidianOptions": {
                installerVersion: "earliest",
                plugins: ["."],
                vault: "test/vaults/simple",
            },
        },
    ],

    services: [path.resolve("./wdio-obsidian-service.mjs")],
    reporters: ["obsidian"],

    cacheDir: path.resolve(".obsidian-cache"),
    mochaOpts: {
        ui: "bdd",
        timeout: 60000,
    },
    logLevel: "warn",

    onPrepare: async () => {
        await cleanupExistingObsidianProcesses();
    },

    beforeSession: async () => {
        await cleanupExistingObsidianProcesses();
    },

    afterTest: async () => {
        await browser.executeObsidian(({ app }) => {
            const leaves = app.workspace.getLeavesOfType("markdown");
            for (const leaf of leaves) {
                leaf.detach();
            }
            const emptyLeaves = app.workspace.getLeavesOfType("empty");
            for (const leaf of emptyLeaves) {
                leaf.detach();
            }
        });
        await browser.pause(200);
    },
};
