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

interface ShellSegment {
  readonly tokens: readonly string[];
  readonly separatorBefore?: string;
}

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

/** Extract heredoc bodies (`<<'EOF' ... EOF`, `<<-EOF ... EOF`, etc.) from a shell script. */
function extractHeredocBodies(script: string): readonly string[] {
  const normalized = script.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const bodies: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const match = /<<(-?)\s*(?:'([^'\s]+)'|"([^"\s]+)"|\\?([A-Za-z0-9_.-]+))/.exec(line);
    if (!match) {
      i += 1;
      continue;
    }
    const stripTabs = match[1] === "-";
    const delimiter = match[2] ?? match[3] ?? match[4] ?? "";
    if (!delimiter) {
      i += 1;
      continue;
    }
    const bodyLines: string[] = [];
    i += 1;
    while (i < lines.length) {
      const candidate = stripTabs ? lines[i]!.replace(/^\t+/, "") : lines[i]!;
      if (candidate.trimEnd() === delimiter || candidate.trimEnd() === `${delimiter})`) {
        i += 1;
        break;
      }
      bodyLines.push(candidate);
      i += 1;
    }
    const body = bodyLines.join("\n").trim();
    if (body) bodies.push(body);
  }
  return bodies;
}

/** Extract simple shell variable assignments (`VAR='...'` or `VAR=$(cat <<'EOF'\n...\nEOF\n)`). */
function extractShellVariableValues(script: string): ReadonlyMap<string, string> {
  const vars = new Map<string, string>();
  const normalized = script.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const assignMatch =
      /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=\$\(\s*cat\s+<<(-?)\s*(?:'([^'\s]+)'|"([^"\s]+)"|\\?([A-Za-z0-9_.-]+))/
        .exec(line);
    if (!assignMatch) continue;
    const varName = assignMatch[1]!;
    const stripTabs = assignMatch[2] === "-";
    const delim = assignMatch[3] ?? assignMatch[4] ?? assignMatch[5] ?? "";
    if (!delim) continue;
    const bodyLines: string[] = [];
    let j = i + 1;
    while (j < lines.length) {
      const candidate = stripTabs ? lines[j]!.replace(/^\t+/, "") : lines[j]!;
      if (candidate.trim() === delim || candidate.trim() === `${delim})`) break;
      bodyLines.push(candidate);
      j += 1;
    }
    const content = bodyLines.join("\n").trim();
    if (content) vars.set(varName, content);
    i = j;
  }

  const singleQuoteAssignRe = /(?:^|[;\n])\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)='((?:[^']|'\\''|'"'"')*)'/g;
  for (const m of normalized.matchAll(singleQuoteAssignRe)) {
    const varName = m[1];
    const raw = m[2];
    if (varName && raw !== undefined) {
      vars.set(varName, raw.replaceAll(`'\\''`, "'").replaceAll(`'"'"'`, "'"));
    }
  }
  return vars;
}

/** Splits a shell script into command segments separated by unquoted control operators or newlines. */
function tokenizeShellSegments(commandLine: string): readonly ShellSegment[] {
  const normalized = commandLine.replace(/\r\n/g, "\n").replace(/\\\n/g, " ");
  const segments: ShellSegment[] = [];
  let current: string[] = [];
  let separatorBefore: string | undefined;
  let token = "";
  let hasToken = false;
  let quote: "'" | "\"" | undefined;
  const pushToken = () => {
    if (!hasToken) return;
    current.push(token);
    token = "";
    hasToken = false;
  };
  const pushSegment = (nextSep?: string) => {
    pushToken();
    if (current.length > 0) {
      segments.push({ tokens: current, ...(separatorBefore ? { separatorBefore } : {}) });
      current = [];
    }
    separatorBefore = nextSep;
  };
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i]!;
    if (quote === "'") {
      if (ch === "'") quote = undefined;
      else token += ch;
      continue;
    }
    if (quote === "\"") {
      if (ch === "\"") {
        quote = undefined;
      } else if (ch === "\\" && i + 1 < normalized.length) {
        const next = normalized[i + 1]!;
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
    if (ch === "\\" && i + 1 < normalized.length) {
      token += normalized[i + 1]!;
      hasToken = true;
      i += 1;
      continue;
    }
    if (ch === "\n") {
      pushSegment("\n");
      continue;
    }
    if (/\s/.test(ch)) {
      pushToken();
      continue;
    }
    const next = normalized[i + 1];
    if (ch === ";" || ch === "|" || ch === "&") {
      let sep = ch;
      if ((ch === "&" && next === "&") || (ch === "|" && next === "|")) {
        sep = `${ch}${next}`;
        i += 1;
      }
      pushSegment(sep);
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
    || base === "cordisx-cli"
    || base === "cordisx-cli.js"
    || base === "cordisx-cli.mjs"
    || base === "cli.js"
    || base === "cli.mjs"
    || base === "cli.cjs";
}

function extractPipedJsonBefore(
  segments: readonly ShellSegment[],
  channelSegIndex: number,
): Record<string, unknown> | undefined {
  const seg = segments[channelSegIndex];
  if (!seg || seg.separatorBefore !== "|" || channelSegIndex === 0) return undefined;
  const prev = segments[channelSegIndex - 1];
  if (!prev || prev.tokens.length === 0) return undefined;
  const cmd = baseName(prev.tokens[0]!).toLowerCase();
  if (cmd === "echo" || cmd === "printf") {
    for (let i = prev.tokens.length - 1; i >= 1; i -= 1) {
      const parsed = tryParseJsonObject(prev.tokens[i]);
      if (parsed) return parsed;
    }
  }
  return undefined;
}

export function extractChannelCliInvocation(
  commandLine: string | undefined,
  stdinText?: string,
): ParsedChannelCliInvocation | undefined {
  if (!commandLine) return undefined;
  const segments = tokenizeShellSegments(commandLine);
  for (let segIdx = 0; segIdx < segments.length; segIdx += 1) {
    const segment = segments[segIdx]!.tokens;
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

    let rawInputFlag: string | undefined;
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
        rawInputFlag = value;
      } else {
        flags[flagName.slice(2)] = value;
      }
    }

    let input = tryParseJsonObject(rawInputFlag);
    if (!input && rawInputFlag) {
      const varMatch = /^\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?$/.exec(rawInputFlag.trim());
      if (varMatch?.[1]) {
        const vars = extractShellVariableValues(commandLine);
        input = tryParseJsonObject(vars.get(varMatch[1]));
      }
    }
    if (!input) {
      input = extractPipedJsonBefore(segments, segIdx);
    }
    if (!input) {
      const heredocs = extractHeredocBodies(commandLine);
      for (let i = heredocs.length - 1; i >= 0; i -= 1) {
        const parsed = tryParseJsonObject(heredocs[i]);
        if (parsed) {
          input = parsed;
          break;
        }
      }
    }
    if (!input && stdinText) {
      input = tryParseJsonObject(stdinText);
    }
    return { kind: subcommand, input, flags };
  }
  return undefined;
}

function flattenRichtextNode(node: unknown, depth = 0): string {
  if (depth > 6 || node === null || node === undefined) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) {
    return node.map(item => flattenRichtextNode(item, depth + 1)).filter(Boolean).join("");
  }
  const rec = asRecord(node);
  if (!rec) return "";
  const parts: string[] = [];
  if (typeof rec.text === "string" && rec.text) parts.push(rec.text);
  else if (typeof rec.label === "string" && rec.label) parts.push(rec.label);
  else if (typeof rec.title === "string" && rec.title) parts.push(rec.title);
  else if (typeof rec.alt === "string" && rec.alt) parts.push(rec.alt);
  for (const childKey of ["children", "spans", "elements", "items", "blocks", "paragraphs"] as const) {
    const child = rec[childKey];
    if (Array.isArray(child) && child.length > 0) {
      const sep = childKey === "blocks" || childKey === "paragraphs" || childKey === "items" ? "\n" : "";
      const nested = child.map(entry => flattenRichtextNode(entry, depth + 1)).filter(Boolean).join(sep);
      if (nested) parts.push(nested);
    }
  }
  return parts.join("");
}

/** Flatten plain text, richtext blocks, card title+body, or media captions from an outbound payload. */
export function flattenChannelContent(rawContent: unknown): string | undefined {
  if (typeof rawContent === "string") return rawContent.trim() ? rawContent.trimEnd() : undefined;
  const content = asRecord(rawContent);
  if (!content) return undefined;
  const directText = typeof content.text === "string" && content.text.trim()
    ? content.text.trimEnd()
    : typeof content.markdown === "string" && content.markdown.trim()
    ? content.markdown.trimEnd()
    : typeof content.body === "string" && content.body.trim()
    ? content.body.trimEnd()
    : undefined;
  const contentType = typeof content.type === "string" ? content.type.trim().toLowerCase() : undefined;

  if (contentType === "card") {
    const title = typeof content.title === "string" ? content.title.trim() : "";
    const subtitle = typeof content.subtitle === "string" ? content.subtitle.trim() : "";
    const bodyText = directText
      ?? (Array.isArray(content.blocks)
        ? content.blocks.map(b => flattenRichtextNode(b)).filter(l => l.trim().length > 0).join("\n")
        : undefined)
      ?? (Array.isArray(content.elements)
        ? content.elements.map(e => flattenRichtextNode(e)).filter(l => l.trim().length > 0).join("\n")
        : undefined);
    const sections = [title, subtitle, bodyText].filter((s): s is string => Boolean(s && s.trim()));
    if (sections.length > 0) return sections.join("\n");
  }

  if (Array.isArray(content.blocks) && content.blocks.length > 0) {
    const joined = content.blocks.map(b => flattenRichtextNode(b)).filter(l => l.trim().length > 0).join("\n");
    if (joined.trim()) return joined.trimEnd();
  }

  if (Array.isArray(content.paragraphs) && content.paragraphs.length > 0) {
    const joined = content.paragraphs.map(p => flattenRichtextNode(p)).filter(l => l.trim().length > 0).join("\n");
    if (joined.trim()) return joined.trimEnd();
  }

  if (directText) return directText;
  if (typeof content.caption === "string" && content.caption.trim()) return content.caption.trimEnd();
  return undefined;
}
