import { loadJudge } from "../lib/judge";
import { readJson, type Case } from "../lib/records";

const dataset = readJson<{
  train: Case[];
}>("data/experiments/judge-splits.json");

const judge = loadJudge();

const examples = [
  dataset.train.find((c) => c.human === "pass")!,
  dataset.train.find((c) => c.human === "fail")!,
];

console.log("Judge model:", judge.model);
console.log("Judge key:", judge.key);

for (const example of examples) {
  console.log("\n------------------------");
  console.log("Message:", example.message);
  console.log("\nReply:", example.reply);
  console.log("\nHuman:", example.human);

  const started = Date.now();

  const result = await judge.score(example);

  console.log("Judge:", result.answer);
  console.log("Reason:", result.reasoning);
  console.log("Latency:", Date.now() - started, "ms");
  console.log("Agreement:", result.answer === example.human);
}
