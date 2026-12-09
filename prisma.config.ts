import { defineConfig } from "prisma/config";
import { DB_URL } from "./src/lib/paths";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: DB_URL },
});
