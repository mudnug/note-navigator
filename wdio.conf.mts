import * as path from "path";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";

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

const shardIndex = Number(process.env.SHARD_INDEX ?? 0);
const shardTotal = Number(process.env.SHARD_TOTAL ?? 1);

export const config: WebdriverIO.Config = {
    runner: "local",
    framework: "mocha",
    specs: ["./test/specs/**/*.e2e.ts"],
    maxInstances: Number(process.env.WDIO_MAX_INSTANCES ?? 1),
    shard: shardTotal > 1 ? { index: shardIndex, total: shardTotal } : undefined,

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

    afterTest: async (test, context, { passed }) => {
        if (!passed) {
            await mkdir(path.resolve("./test/screenshots"), { recursive: true });
            const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
            const filePath = path.resolve(`./test/screenshots/${test.title.replace(/[^a-z0-9]+/gi, "_")}-${timestamp}.png`);
            await (browser as any).saveScreenshot(filePath).catch(() => undefined);
        }
        await browser.executeObsidian(({ app }) => {
            const leaves = app.workspace.getLeavesOfType("markdown");
            for (const leaf of leaves) {
                leaf.detach();
            }
            const emptyLeaves = app.workspace.getLeavesOfType("empty");
            for (const emptyLeaf of emptyLeaves) {
                emptyLeaf.detach();
            }
        });
        await browser.pause(200);
    },
};
