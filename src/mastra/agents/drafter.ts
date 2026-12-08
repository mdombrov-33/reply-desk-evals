import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.env.REPLY_DESK_ROOT ?? process.cwd();

const persona = readFileSync(resolve(root, "data/persona.md"), "utf8");
export const drafter = new Agent({
  id: "drafter",
  name: "Reply Drafter",
  instructions: `You draft replies to incoming messages on behalf of the user.\n\n${persona}`,
  model: "openrouter/anthropic/claude-haiku-5.5",
  memory: new Memory({
    options: {
      lastMessages: 20,
    },
  }),
});
