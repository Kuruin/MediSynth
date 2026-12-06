// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * ADR 0003: patient data goes browser → API directly, never through Next.js
 * server code, middleware or logs. These checks keep it that way.
 */

const root = fileURLToPath(new URL("..", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const appFiles = [
  ...sourceFiles(join(root, "app")),
  ...sourceFiles(join(root, "components")),
];
const rel = (path: string) => relative(root, path).replaceAll("\\", "/");

describe("API calls stay in the browser", () => {
  it("has no Next.js middleware or proxy", () => {
    const present = [
      "middleware.ts",
      "proxy.ts",
      "src/middleware.ts",
      "src/proxy.ts",
    ].filter((name) => {
      try {
        return statSync(join(root, name)).isFile();
      } catch {
        return false;
      }
    });
    expect(present).toEqual([]);
  });

  it("has no route handlers or server actions", () => {
    const offenders = appFiles.filter(
      (path) =>
        /(^|\/)route\.(ts|tsx)$/.test(rel(path)) ||
        /^\s*["']use server["']/m.test(readFileSync(path, "utf8")),
    );
    expect(offenders.map(rel)).toEqual([]);
  });

  it("uses the API and Supabase clients only from client components", () => {
    const offenders = appFiles.filter((path) => {
      const source = readFileSync(path, "utf8");
      const usesClient = /from\s+["']@\/lib\/(api\/client|supabase)["']/.test(
        source,
      );
      return usesClient && !/^\s*["']use client["']/.test(source);
    });
    expect(offenders.map(rel)).toEqual([]);
  });
});
