import { readFile } from "node:fs/promises";
import process from "node:process";
import { pathToFileURL } from "node:url";

import { parseUrlList, probeUrl } from "./probe.ts";
import type { ProbeOptions, ProbeResult } from "./probe.ts";

export type CliOptions = {
  file: string;
  method: string;
  timeoutMs: number;
  concurrency: number;
  help: boolean;
};

const USAGE = [
  "usage: cacheprobe <urls.txt> [--method HEAD|GET] [--timeout MS] [--concurrency N]",
  "reads one url per line, skipping blanks and # comments, then writes one jsonl",
  "record per url to stdout. exit code 1 means at least one probe failed.",
].join("\n");

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    file: "",
    method: "HEAD",
    timeoutMs: 5000,
    concurrency: 4,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--method") {
      options.method = (argv[i + 1] ?? "").toUpperCase();
      i += 1;
    } else if (arg === "--timeout") {
      options.timeoutMs = Number(argv[i + 1]);
      i += 1;
    } else if (arg === "--concurrency") {
      options.concurrency = Number(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith("-")) {
      throw new Error(`unknown flag: ${arg}`);
    } else if (options.file === "") {
      options.file = arg;
    } else {
      throw new Error(`unexpected argument: ${arg}`);
    }
  }
  if (options.help) {
    return options;
  }
  if (options.file === "") {
    throw new Error("missing url list file");
  }
  if (options.method !== "HEAD" && options.method !== "GET") {
    throw new Error(`unsupported method: ${options.method}`);
  }
  if (!Number.isInteger(options.timeoutMs) || options.timeoutMs <= 0) {
    throw new Error("timeout must be a positive integer");
  }
  if (!Number.isInteger(options.concurrency) || options.concurrency < 1 || options.concurrency > 32) {
    throw new Error("concurrency must be between 1 and 32");
  }
  return options;
}

export async function readUrlFile(path: string): Promise<string[]> {
  const text = await readFile(path, "utf8");
  return parseUrlList(text);
}

export async function runProbes(
  urls: string[],
  options: CliOptions,
  emit: (result: ProbeResult) => void = (result) => {
    process.stdout.write(`${JSON.stringify(result)}\n`);
  },
): Promise<number> {
  const probeOptions: ProbeOptions = {
    method: options.method,
    timeoutMs: options.timeoutMs,
  };
  let cursor = 0;
  let failures = 0;
  const width = Math.max(1, Math.min(options.concurrency, urls.length));
  const workers = Array.from({ length: width }, async () => {
    while (cursor < urls.length) {
      const url = urls[cursor];
      cursor += 1;
      const result = await probeUrl(url, probeOptions);
      if (!result.ok || result.error !== null) {
        failures += 1;
      }
      emit(result);
    }
  });
  await Promise.all(workers);
  return failures;
}

export async function main(argv: string[]): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 2;
  }
  if (options.help) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  let urls: string[];
  try {
    urls = await readUrlFile(options.file);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`cannot read ${options.file}: ${message}\n`);
    return 2;
  }
  if (urls.length === 0) {
    process.stderr.write("no urls to probe\n");
    return 2;
  }
  const failures = await runProbes(urls, options);
  return failures > 0 ? 1 : 0;
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await main(process.argv.slice(2));
}
