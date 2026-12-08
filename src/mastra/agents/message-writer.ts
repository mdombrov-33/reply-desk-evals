import { Agent } from "@mastra/core/agent";

export const messageWriter = new Agent({
  id: "message-writer",
  name: "Message Writer",
  instructions: `You write realistic incoming messages that a freelancer might receive.
You are given a language, a sender type, an intent and a tone.
Write ONLY the message text, as the sender would write it. Vary length and style.
Do not mention that you are generating test data.`,
  model: "openrouter/anthropic/claude-sonnet-5.5",
});
