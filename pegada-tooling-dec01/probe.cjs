const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

const root = createRequire(path.join(process.cwd(), "package.json"));
const mobile = createRequire(path.join(process.cwd(), "apps/mobile/package.json"));

function packageMetadata(req, name) {
  let directory = path.dirname(req.resolve(name));
  for (;;) {
    const file = path.join(directory, "package.json");
    if (fs.existsSync(file)) {
      const metadata = JSON.parse(fs.readFileSync(file, "utf8"));
      if (metadata.name === name) return { file, metadata };
    }
    const parent = path.dirname(directory);
    if (parent === directory) throw new Error(`Package metadata missing: ${name}`);
    directory = parent;
  }
}

async function main() {
  const globConsumers = [
    "@bacons/apple-targets", "@expo/cli", "@expo/config", "@expo/config-plugins",
    "@expo/fingerprint", "@expo/metro-config", "expo-updates", "sucrase",
  ];
  const spawnConsumers = [
    "@expo/spawn-async", "@react-native/debugger-shell", "dotenv-cli", "eslint", "execa",
  ];

  for (const consumer of globConsumers) {
    const { file } = packageMetadata(mobile, consumer);
    const req = createRequire(file);
    assert.equal(packageMetadata(req, "glob").metadata.version, "14.0.6");
    const { glob, globSync } = req("glob");
    const matching = ["e2e-mobile.yml", "release-mobile.yml"];
    const options = { cwd: ".github/workflows", ignore: "deploy-*.yml" };
    assert.deepEqual(globSync("*mobile.yml", options).sort(), matching);
    assert.deepEqual((await glob("*mobile.yml", options)).sort(), matching);
    const globRequire = createRequire(packageMetadata(req, "glob").file);
    assert.equal(packageMetadata(globRequire, "minimatch").metadata.version, "11.0.9");
    console.log(`PASS  ${consumer.padEnd(30)} glob 14.0.6  sync + async workflow discovery`);
  }

  const args = ["pegada team", "check status"];
  for (const consumer of spawnConsumers) {
    // dotenv-cli has a bin entry and no library entry.
    const file = consumer === "dotenv-cli"
      ? root.resolve("dotenv-cli/package.json")
      : packageMetadata(mobile, consumer).file;
    const req = createRequire(file);
    assert.equal(packageMetadata(req, "cross-spawn").metadata.version, "7.1.0");
    const spawn = req("cross-spawn");
    const script = "console.log(JSON.stringify(process.argv.slice(1)))";
    const command = ["-e", script, ...args];
    const sync = spawn.sync(process.execPath, command, { encoding: "utf8" });
    assert.equal(sync.status, 0);
    assert.deepEqual(JSON.parse(sync.stdout), args);
    const child = spawn(process.execPath, command);
    let stdout = "";
    child.stdout.setEncoding("utf8").on("data", chunk => { stdout += chunk; });
    const status = await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });
    assert.equal(status, 0);
    assert.deepEqual(JSON.parse(stdout), args);
    console.log(`PASS  ${consumer.padEnd(30)} cross-spawn 7.1.0  sync + async args`);
  }

  console.log("\nAll 13 installed consumers passed on macOS.");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
