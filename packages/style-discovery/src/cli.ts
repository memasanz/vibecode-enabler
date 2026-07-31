#!/usr/bin/env node
import { writeFile } from "node:fs/promises";

import { discoverWebsiteStyle } from "./discovery.js";
import { nodeDnsResolver, nodeFetcher } from "./fetch.js";

interface Arguments {
  url?: string;
  authorized: boolean;
  customerConfirmation?: string;
  allowlistedPaths: string[];
  maxPages: number;
  output?: string;
  allowedPorts: number[];
}

async function main(): Promise<void> {
  const args = parseArguments(process.argv.slice(2));
  if (args.url === undefined || args.customerConfirmation === undefined) {
    usage("Missing --url or --customer-confirmation");
  }
  const report = await discoverWebsiteStyle(
    {
      sourceUrl: args.url,
      authorized: args.authorized as true,
      customerConfirmation: args.customerConfirmation,
      allowlistedPaths: args.allowlistedPaths,
      maxPages: args.maxPages,
    },
    { fetcher: nodeFetcher, dnsResolver: nodeDnsResolver },
    { allowedPorts: args.allowedPorts },
  );
  const json = `${JSON.stringify(report, null, 2)}\n`;
  if (args.output === undefined) process.stdout.write(json);
  else await writeFile(args.output, json, { encoding: "utf8", mode: 0o600 });
}

function parseArguments(argv: string[]): Arguments {
  const result: Arguments = {
    authorized: false,
    allowlistedPaths: [],
    maxPages: 10,
    allowedPorts: [],
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const next = argv[index + 1];
    if (argument === "--authorized") result.authorized = true;
    else if (argument === "--url" && next !== undefined) {
      result.url = next;
      index += 1;
    }
    else if (argument === "--customer-confirmation" && next !== undefined) {
      result.customerConfirmation = next;
      index += 1;
    } else if (argument === "--allow-path" && next !== undefined) {
      result.allowlistedPaths.push(next);
      index += 1;
    } else if (argument === "--max-pages" && next !== undefined) {
      result.maxPages = Number(next);
      index += 1;
    } else if (argument === "--output" && next !== undefined) {
      result.output = next;
      index += 1;
    }
    else if (argument === "--allow-port" && next !== undefined) {
      result.allowedPorts.push(Number(next));
      index += 1;
    } else usage(`Unknown or incomplete argument: ${argument ?? ""}`);
  }
  if (!result.authorized) usage("--authorized is required");
  if (result.allowlistedPaths.length === 0) usage("At least one --allow-path is required");
  return result;
}

function usage(message: string): never {
  throw new Error(
    `${message}\nUsage: vibecode-style-discovery --url URL --authorized ` +
      `--customer-confirmation TEXT --allow-path PATH [--allow-path PATH] ` +
      `[--max-pages N] [--allow-port N] [--output FILE]`,
  );
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Style discovery failed"}\n`);
  process.exitCode = 1;
});
