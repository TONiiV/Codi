// oxlint-disable effecttsgo/node-builtin-import -- Transcripts reach hundreds of MB; node:readline streams them a line at a time.
import * as NodeFS from "node:fs";
import * as NodeReadline from "node:readline";

import { parseTimestampMs, tokenCount } from "@t3tools/provider-core/server/usage";

export interface ToolCall {
  readonly name: string;
  readonly filePath?: string;
  /** Read's offset and limit, so reading another part of a file is not a repeat. */
  readonly range?: string;
  /** Set on a subagent's calls, which share the parent's session id. */
  readonly agentId?: string;
  resultTokens: number;
}

/** What one Claude session did inside the report window. */
export interface SessionActivity {
  readonly sessionId: string;
  cwd: string;
  startMs: number;
  endMs: number;
  cachedInputTokens: number;
  cacheCreationTokens: number;
  /** Assistant messages with usage: one per model request. */
  turns: number;
  userPrompts: number;
  readonly toolCalls: ToolCall[];
}

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Json)
    : undefined;
const asBlocks = (value: unknown): Json[] =>
  Array.isArray(value)
    ? value.flatMap((block: unknown) => {
        const object = asObject(block);
        return object === undefined ? [] : [object];
      })
    : [];
const asString = (value: unknown) => (typeof value === "string" ? value : undefined);

// User records the harness writes: background task results, slash commands, interrupt markers.
const HARNESS_PREFIXES = [
  "<task-notification>",
  "<command-",
  "<local-command-",
  "[Request interrupted",
];

/** Text length over four is the usual estimate; transcripts do not record result tokens. */
const textTokens = (content: unknown): number => {
  if (typeof content === "string") return Math.ceil(content.length / 4);
  return asBlocks(content).reduce((sum, block) => sum + textTokens(block["text"] ?? ""), 0);
};

/** Folds Claude Code transcript lines into per-session activity, keeping lines inside the window. */
export const makeSessionCollector = (window: {
  readonly sinceMs: number;
  readonly untilMs: number;
}) => {
  const sessions = new Map<string, SessionActivity>();
  const pendingResults = new Map<string, ToolCall>();
  const countedMessages = new Set<string>();
  const seenRecords = new Set<string>();
  const calledAt = new Map<ToolCall, number>();

  const add = (line: string) => {
    let record: Json | undefined;
    try {
      record = asObject(JSON.parse(line));
    } catch {
      return;
    }
    const sessionId = asString(record?.["sessionId"]);
    const at = parseTimestampMs(record?.["timestamp"]);
    const message = asObject(record?.["message"]);
    if (record === undefined || sessionId === undefined || at === null || message === undefined)
      return;
    if (at < window.sinceMs || at >= window.untilMs) return;
    // A resumed session can leave copies of the same records in two project directories.
    const uuid = asString(record["uuid"]);
    if (uuid !== undefined && seenRecords.has(uuid)) return;
    if (uuid !== undefined) seenRecords.add(uuid);
    let session = sessions.get(sessionId);
    if (session === undefined) {
      session = {
        sessionId,
        cwd: "",
        startMs: at,
        endMs: at,
        cachedInputTokens: 0,
        cacheCreationTokens: 0,
        turns: 0,
        userPrompts: 0,
        toolCalls: [],
      };
      sessions.set(sessionId, session);
    }
    session.cwd ||= asString(record["cwd"]) ?? "";
    session.startMs = Math.min(session.startMs, at);
    session.endMs = Math.max(session.endMs, at);
    const blocks = asBlocks(message["content"]);

    if (record["type"] === "assistant") {
      // Every content block of one message repeats that message's usage.
      const usage = asObject(message["usage"]);
      const messageId = asString(message["id"]);
      if (usage !== undefined && (messageId === undefined || !countedMessages.has(messageId))) {
        if (messageId !== undefined) countedMessages.add(messageId);
        session.turns += 1;
        session.cachedInputTokens += tokenCount(usage["cache_read_input_tokens"]);
        session.cacheCreationTokens += tokenCount(usage["cache_creation_input_tokens"]);
      }
      for (const block of blocks) {
        const id = asString(block["id"]);
        const name = asString(block["name"]);
        if (block["type"] !== "tool_use" || id === undefined || name === undefined) continue;
        const input = asObject(block["input"]) ?? {};
        const filePath = asString(input["file_path"]) ?? asString(input["notebook_path"]);
        const range =
          input["offset"] === undefined && input["limit"] === undefined
            ? undefined
            : `${String(input["offset"] ?? "")}:${String(input["limit"] ?? "")}`;
        const agentId = asString(record["agentId"]);
        const call: ToolCall = {
          name,
          resultTokens: 0,
          ...(filePath === undefined ? {} : { filePath }),
          ...(range === undefined ? {} : { range }),
          ...(agentId === undefined ? {} : { agentId }),
        };
        session.toolCalls.push(call);
        calledAt.set(call, at);
        pendingResults.set(id, call);
      }
    } else if (record["type"] === "user") {
      const results = blocks.filter((block) => block["type"] === "tool_result");
      for (const result of results) {
        const call = pendingResults.get(asString(result["tool_use_id"]) ?? "");
        if (call !== undefined) call.resultTokens += textTokens(result["content"]);
      }
      const text =
        asString(message["content"]) ??
        asString(blocks.find((block) => block["type"] === "text")?.["text"]);
      if (
        text !== undefined &&
        results.length === 0 &&
        record["isMeta"] !== true &&
        record["isSidechain"] !== true &&
        record["isCompactSummary"] !== true &&
        !HARNESS_PREFIXES.some((prefix) => text.trimStart().startsWith(prefix))
      )
        session.userPrompts += 1;
    }
  };

  // One session spans several files, so calls are put back in time order.
  const sessionsInOrder = (): ReadonlyArray<SessionActivity> =>
    [...sessions.values()].map((session) => {
      session.toolCalls.sort((a, b) => calledAt.get(a)! - calledAt.get(b)!);
      return session;
    });
  return { add, sessions: sessionsInOrder };
};

/** Resolves false when the file cannot be read; a partial read keeps the lines it got. */
export const readLines = async (filePath: string, onLine: (line: string) => void) => {
  const input = NodeFS.createReadStream(filePath, { encoding: "utf8" });
  try {
    for await (const line of NodeReadline.createInterface({ input, crlfDelay: Infinity }))
      onLine(line);
    return true;
  } catch {
    return false;
  } finally {
    input.destroy();
  }
};
