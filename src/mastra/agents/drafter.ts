import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.env.REPLY_DESK_ROOT ?? process.cwd();

const version = process.env.REPLY_DESK_PROMPT_VERSION ?? "v2";

if (version !== "v1" && version !== "v2" && version !== "v3") {
  throw new Error(`Unknown prompt version: ${version}`);
}

const persona = readFileSync(resolve(root, "data/persona.md"), "utf8");

const spec = readFileSync(resolve(root, `docs/specs/${version}.md`), "utf8");

const instructions =
  version === "v1"
    ? `You draft replies to incoming messages on behalf of the user.\n\n${persona}`
    : `You draft replies to incoming messages on behalf of Max.

<persona>
${persona}
</persona>

<specification>
${spec}
</specification>`;

export const drafter = new Agent({
  id: "drafter",
  name: "Reply Drafter",
  instructions,
  model: "openrouter/anthropic/claude-haiku-5.5",
  memory: new Memory({
    options: {
      lastMessages: 20,
    },
  }),
});
