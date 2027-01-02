import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  interface ProvidedContext {
    routeDatabase: string;
  }
}

export default async function setup(project: TestProject) {
  const dir = await mkdtemp(join(tmpdir(), "dagsverket-routes-"));
  const url = `file:${join(dir, "test.db")}`;
  const cleanup = () => rm(dir, { recursive: true, force: true });
  try {
    const prisma = createRequire(import.meta.url).resolve("prisma/build/index.js");
    execFileSync(process.execPath, [prisma, "migrate", "deploy"], {
      env: { ...process.env, DATABASE_URL: url },
    });
    const db = new PrismaClient({ datasourceUrl: url });
    try {
      await db.chore.create({ data: { id: "bins", title: "Take out the bins" } });
      await db.profile.create({ data: { id: "family", name: "Family" } });
    } finally {
      await db.$disconnect();
    }
    project.provide("routeDatabase", url);
    return cleanup;
  } catch (error) {
    await cleanup();
    throw error;
  }
}
