import { existsSync } from "node:fs";
import { writeJson } from "../lib/records";
import { validateCiFixture } from "../lib/ci-fixture";

const fixture = validateCiFixture();
if (!existsSync("data/persona.md")) throw new Error("Synthetic data/persona.md must be available in checkout");
if (process.argv.includes("--check-only")) {
  console.log("CI fixture validated. No files changed and no model calls made.");
  process.exit(0);
}
// Never overwrite the original local experiment data. This script materializes
// disposable runtime inputs only on a clean CI checkout.
if (process.env.CI !== "true") throw new Error("Use --check-only locally; materialization is intended for CI");
const paths = ["data/experiments/judge-splits.json", "data/experiments/judge-lock.json"];
if (paths.some(existsSync)) throw new Error("Runtime files already exist; refusing to overwrite experiment data. Use a clean checkout.");
writeJson(paths[0], fixture.split);
writeJson(paths[1], { judgeKey: fixture.judgeKey });
console.log("Minimal frozen judge runtime prepared. Dev/test records were not copied.");
