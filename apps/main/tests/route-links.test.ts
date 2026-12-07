// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * Every page must be reachable from another screen: a link, or a
 * `router.push` / `router.replace` to it. `/emergency-card` once shipped with
 * no way in, and only a manual walkthrough found it.
 */

const root = fileURLToPath(new URL("..", import.meta.url));

/** Pages people reach from outside the app: typed, emailed or scanned. */
const ENTRY_POINTS = new Set([
  "/", // the landing page
  "/sign-in", // magic-link and sign-in emails
  "/share", // a Share link or its QR code
  "/emergency", // an Emergency card QR code
  "/invite/[token]", // a Doctor invite email
  "/demo", // the Avishkar demo page, opened directly
]);

/** Local design experiments, not part of the product. */
const EXCLUDED_PREFIXES = ["/prototype"];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const rel = (path: string) => relative(root, path).replaceAll("\\", "/");

function routeOf(pageFile: string): string {
  const dir = rel(pageFile)
    .replace(/^app\/?/, "")
    .replace(/\/?page\.tsx$/, "");
  return `/${dir}`;
}

/**
 * Source without comments or API calls, so a route named in a doc comment, or
 * an API path that shares a page's name (`api.GET("/emergency-card")`),
 * doesn't count as a link.
 */
function code(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1")
    .replace(/\.(GET|POST|PUT|PATCH|DELETE)\(\s*["'`][^"'`]*["'`]/g, "");
}

/**
 * A route as it appears in a string literal: `"/timeline"`, `"/share#..."`,
 * or a template for a dynamic segment, `` `/doctor/patients/${id}` ``.
 */
function literalPattern(route: string): RegExp {
  const escaped = route
    .split(/\[[^\]]+\]/)
    .map((part) => part.replace(/[.*+?^${}()|\\]/g, "\\$&"))
    .join("\\$\\{");
  const end = route.includes("[") ? "" : "[\"'`?#]";
  return new RegExp(`["'\`]${escaped}${end}`);
}

const pages = sourceFiles(join(root, "app")).filter((path) =>
  path.endsWith("page.tsx"),
);
const sources = [
  ...sourceFiles(join(root, "app")),
  ...sourceFiles(join(root, "components")),
  // lib/api holds the API client and its generated schema: API paths only.
  ...sourceFiles(join(root, "lib")).filter(
    (path) => !rel(path).startsWith("lib/api/"),
  ),
].map((path) => ({ path, text: code(path) }));

describe("every page has a way in", () => {
  it("finds the pages", () => {
    expect(pages.map(routeOf)).toContain("/emergency-card");
  });

  const checked = pages
    .map((page) => ({ page, route: routeOf(page) }))
    .filter(
      ({ route }) =>
        !ENTRY_POINTS.has(route) &&
        !EXCLUDED_PREFIXES.some((prefix) => route.startsWith(prefix)),
    );

  it.each(checked)("$route is linked from another file", ({ page, route }) => {
    const pattern = literalPattern(route);
    const linkedFrom = sources
      .filter(({ path, text }) => path !== page && pattern.test(text))
      .map(({ path }) => rel(path));
    expect(
      linkedFrom,
      `${route} has no link, router.push or router.replace to it. Link it from a screen, or add it to ENTRY_POINTS if people reach it from outside the app.`,
    ).not.toEqual([]);
  });
});
