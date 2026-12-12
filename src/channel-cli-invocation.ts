export type ChannelToolKind = "send" | "send-many" | "ask" | "reaction";

export interface ParsedChannelCliInvocation {
  readonly kind: ChannelToolKind;
  readonly input: Record<string, unknown> | undefined;
  readonly flags: Readonly<Record<string, string>>;
}

const CHANNEL_SUBCOMMANDS: ReadonlySet<ChannelToolKind> = new Set([
  "send",
  "send-many",
  "ask",
  "reaction",
]);

const SENSITIVE_FLAGS: ReadonlySet<string> = new Set([
  "--context",
  "--progress-token",
  "--token",
  "--secret",
  "--app-secret",
  "--api-key",
  "--cookie",
]);

const EXECUTABLE_WRAPPERS: ReadonlySet<string> = new Set([
  "env",
  "node",
  "bun",
  "deno",
  "tsx",
  "npx",
  "timeout",
  "command",
  "exec",
]);

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function stripJsonFence(text: string): string {
  const trimmed = text.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match?.[1] ? match[1].trim() : trimmed;
}

export function tryParseJsonObject(raw: string | undefined): Record<string, unknown> | undefined {
  if (!raw) return undefined;
  const cleaned = stripJsonFence(raw);
  if (!cleaned.startsWith("{")) return undefined;
  try {
    return asRecord(JSON.parse(cleaned));
  } catch {
    return undefined;
  }
}

/** Splits a shell line into command segments separated by unquoted control operators. */
function tokenizeShellSegments(commandLine: string): string[][] {
  const segments: string[][] = [];
  let current: string[] = [];
  let token = "";
  let hasToken = false;
  let quote: "'" | "\"" | undefined;
  const pushToken = () => {
    if (!hasToken) return;
    current.push(token);
    token = "";
    hasToken = false;
  };
  const pushSegment = () => {
    pushToken();
    if (current.length > 0) {
      segments.push(current);
      current = [];
    }
  };
  for (let i = 0; i < commandLine.length; i += 1) {
    const ch = commandLine[i]!;
    if (quote === "'") {
      if (ch === "'") quote = undefined;
      else token += ch;
      continue;
    }
    if (quote === "\"") {
      if (ch === "\"") {
        quote = undefined;
      } else if (ch === "\\" && i + 1 < commandLine.length) {
        const next = commandLine[i + 1]!;
        if (next === "\"" || next === "\\" || next === "$" || next === "`" || next === "\n") {
          token += next;
          i += 1;
        } else {
          token += ch;
        }
      } else {
        token += ch;
      }
      continue;
    }
    if (ch === "'") {
      quote = "'";
      hasToken = true;
      continue;
    }
    if (ch === "\"") {
      quote = "\"";
      hasToken = true;
      continue;
    }
    if (ch === "\\" && i + 1 < commandLine.length) {
      token += commandLine[i + 1]!;
      hasToken = true;
      i += 1;
      continue;
    }
    if (/\s/.test(ch)) {
      pushToken();
      continue;
    }
    const next = commandLine[i + 1];
    if (ch === ";" || ch === "|" || ch === "&") {
      if ((ch === "&" && next === "&") || (ch === "|" && next === "|")) {
        i += 1;
      }
      pushSegment();
      continue;
    }
    token += ch;
    hasToken = true;
  }
  pushSegment();
  return segments;
}

function baseName(token: string): string {
  const normalized = token.replaceAll("\\", "/");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

function isCordisXCliToken(token: string): boolean {
  const base = baseName(token).toLowerCase();
  return base === "cordisx"
    || base === "cordisx.js"
    || base === "cordisx.mjs"
    || base === "cli.js"
    || base === "cli.mjs"
    || base === "cli.cjs";
}

export function extractChannelCliInvocation(commandLine: string | undefined): ParsedChannelCliInvocation | undefined {
  if (!commandLine) return undefined;
  for (const segment of tokenizeShellSegments(commandLine)) {
    let index = 0;
    while (index < segment.length) {
      const part = segment[index]!;
      if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(part)) {
        index += 1;
        continue;
      }
      const lowerBase = baseName(part).toLowerCase();
      if (EXECUTABLE_WRAPPERS.has(lowerBase)) {
        index += 1;
        while (index < segment.length && segment[index]!.startsWith("-")) {
          index += 1;
        }
        continue;
      }
      break;
    }
    const binary = segment[index];
    if (!binary || !isCordisXCliToken(binary)) continue;
    if (segment[index + 1] !== "channel") continue;
    const subcommand = segment[index + 2] as ChannelToolKind | undefined;
    if (!subcommand || !CHANNEL_SUBCOMMANDS.has(subcommand)) continue;

    let input: Record<string, unknown> | undefined;
    const flags: Record<string, string> = {};
    for (let i = index + 3; i < segment.length; i += 1) {
      const arg = segment[i]!;
      if (!arg.startsWith("--")) continue;
      const eq = arg.indexOf("=");
      const flagName = eq >= 0 ? arg.slice(0, eq) : arg;
      const inlineValue = eq >= 0 ? arg.slice(eq + 1) : undefined;
      if (SENSITIVE_FLAGS.has(flagName)) {
        if (inlineValue === undefined && i + 1 < segment.length) i += 1;
        continue;
      }
      let value = inlineValue;
      if (value === undefined && i + 1 < segment.length && !segment[i + 1]!.startsWith("--")) {
        value = segment[i + 1]!;
        i += 1;
      }
      if (value === undefined) continue;
      if (flagName === "--input") {
        input = tryParseJsonObject(value);
      } else {
        flags[flagName.slice(2)] = value;
      }
    }
    return { kind: subcommand, input, flags };
  }
  return undefined;
}
