import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";

import { readFileSync } from "node:fs";

const persona = readFileSync("data/persona.md", "utf8");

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
