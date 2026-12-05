import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const srcRoot = new URL("../src/", import.meta.url);

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    return nextResolve(new URL(`${specifier.slice(2)}.ts`, srcRoot).href, context);
  }
  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    extname(specifier) === ""
  ) {
    return nextResolve(`${specifier}.ts`, context);
  }
  if (specifier.endsWith(".json") && (specifier.startsWith("./") || specifier.startsWith("../"))) {
    const parent = context.parentURL ? new URL(specifier, context.parentURL) : pathToFileURL(specifier);
    return { url: parent.href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.endsWith(".json")) {
    const source = await readFile(fileURLToPath(url), "utf8");
    return { format: "json", source, shortCircuit: true };
  }
  return nextLoad(url, context);
}
