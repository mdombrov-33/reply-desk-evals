import { resolve } from "node:path";
import { Mastra } from "@mastra/core/mastra";
import { LibSQLStore } from "@mastra/libsql";
import { MastraCompositeStore } from "@mastra/core/storage";
import { drafter } from "./agents/drafter";
import { messageWriter } from "./agents/message-writer";

const root = process.env.REPLY_DESK_ROOT ?? process.cwd();

export const mastra = new Mastra({
  agents: { drafter, messageWriter },
  storage: new MastraCompositeStore({
    id: "composite-storage",
    default: new LibSQLStore({
      id: "mastra-storage",
      url:
        process.env.TURSO_DATABASE_URL || `file:${resolve(root, "mastra.db")}`,
    }),
  }),
});
