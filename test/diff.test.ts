import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { diffAgentCards } from "../src/diff.js";
import { toMarkdown, toSummary } from "../src/format.js";
import { BREAKING_REASONS, type AgentCard } from "../src/types.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const fixture = (name: string): AgentCard =>
  JSON.parse(readFileSync(`${here}/../fixtures/${name}`, "utf8")) as AgentCard;

describe("diffAgentCards", () => {
  it("returns no changes when cards are equivalent", () => {
    const v1 = fixture("card-v1.json");
    const r = diffAgentCards(v1, JSON.parse(JSON.stringify(v1)));
    expect(r.changes).toEqual([]);
    expect(r.breaking).toBe(false);
  });

  it("flags v1 → v2-breaking as breaking with the right reasons", () => {
    const r = diffAgentCards(fixture("card-v1.json"), fixture("card-v2-breaking.json"));
    expect(r.breaking).toBe(true);
    const reasons = r.changes.map((c) => c.reason);
    expect(reasons).toContain("autonomy-escalated");
    expect(reasons).toContain("memory-persistence-escalated");
    expect(reasons).toContain("max-context-tokens-decreased");
    expect(reasons).toContain("model-removed");
    expect(reasons).toContain("tool-removed");
    expect(reasons).toContain("tool-added");
    expect(reasons).toContain("refusal-category-removed");
    expect(reasons).toContain("incident-response-uri-removed");
    expect(reasons).toContain("agent-version-changed");
  });

  it("flags v1 → v2-nonbreaking as non-breaking", () => {
    const r = diffAgentCards(fixture("card-v1.json"), fixture("card-v2-nonbreaking.json"));
    expect(r.breaking).toBe(false);
    const reasons = r.changes.map((c) => c.reason);
    expect(reasons).toContain("model-added");
    expect(reasons).toContain("tool-added");
    expect(reasons).toContain("max-context-tokens-increased");
    expect(reasons).toContain("refusal-category-added");
    expect(reasons).not.toContain("tool-removed");
    expect(reasons).not.toContain("model-removed");
  });

  it("populates added / removed maps", () => {
    const r = diffAgentCards(fixture("card-v1.json"), fixture("card-v2-breaking.json"));
    expect(r.added.tools).toEqual(["draft-memo"]);
    expect(r.removed.tools).toEqual(["summarize"]);
    expect(r.removed.models).toEqual(["text-embedding-3-small"]);
    expect(r.removed.refusalCategories).toEqual(["out-of-scope"]);
  });

  it("detects deployment-changed via shallow object compare", () => {
    const v1 = fixture("card-v1.json");
    const v2 = JSON.parse(JSON.stringify(v1)) as AgentCard;
    v2.deployment.status = "deprecated";
    const r = diffAgentCards(v1, v2);
    expect(r.changes.map((c) => c.reason)).toContain("deployment-changed");
  });

  it("flags autonomy-relaxed and memory-relaxed when going down", () => {
    const v1 = fixture("card-v1.json");
    const v2 = JSON.parse(JSON.stringify(v1)) as AgentCard;
    v2.capabilities.autonomy_level = "assistive";
    v2.capabilities.memory_persistence = "none";
    const r = diffAgentCards(v1, v2);
    const reasons = r.changes.map((c) => c.reason);
    expect(reasons).toContain("autonomy-relaxed");
    expect(reasons).toContain("memory-persistence-relaxed");
    // relaxing both is NOT breaking
    expect(r.breaking).toBe(false);
  });

  it("notes incident-response-uri-added when previously missing", () => {
    const v1 = JSON.parse(JSON.stringify(fixture("card-v1.json"))) as AgentCard;
    delete v1.safety_posture.incident_response_uri;
    const v2 = fixture("card-v1.json");
    const r = diffAgentCards(v1, v2);
    expect(r.changes.map((c) => c.reason)).toContain("incident-response-uri-added");
    expect(r.breaking).toBe(false);
  });

  it("notes agent-name and provider changes", () => {
    const v1 = fixture("card-v1.json");
    const v2 = JSON.parse(JSON.stringify(v1)) as AgentCard;
    v2.agent.name = "RA";
    v2.agent.provider = "other";
    const r = diffAgentCards(v1, v2);
    expect(r.changes.map((c) => c.reason)).toContain("agent-name-changed");
    expect(r.changes.map((c) => c.reason)).toContain("agent-provider-changed");
  });

  it("notes card-version-changed when schema version differs", () => {
    const v1 = fixture("card-v1.json");
    const v2 = JSON.parse(JSON.stringify(v1)) as AgentCard;
    v2.agent_card_version = "0.2";
    const r = diffAgentCards(v1, v2);
    expect(r.changes.map((c) => c.reason)).toContain("card-version-changed");
  });

  it("notes evaluation-added and evaluation-removed", () => {
    const v1 = fixture("card-v1.json");
    const v2 = JSON.parse(JSON.stringify(v1)) as AgentCard;
    v2.evaluations = [
      ...(v2.evaluations ?? []),
      { suite: "human-feedback", result_uri: "https://example.com/eval/human-feedback.json", ran_at: "2026-05-26T00:00:00Z" }
    ];
    const r = diffAgentCards(v1, v2);
    expect(r.changes.map((c) => c.reason)).toContain("evaluation-added");
    const v3 = JSON.parse(JSON.stringify(v1)) as AgentCard;
    v3.evaluations = [];
    const r2 = diffAgentCards(v1, v3);
    expect(r2.changes.map((c) => c.reason)).toContain("evaluation-removed");
  });

  it("throws on malformed input", () => {
    expect(() => diffAgentCards(null as unknown as AgentCard, fixture("card-v1.json"))).toThrow();
    expect(() =>
      diffAgentCards({ agent: { id: "x" } } as unknown as AgentCard, fixture("card-v1.json"))
    ).toThrow();
  });
});

describe("formatters", () => {
  it("toMarkdown highlights BREAKING when applicable", () => {
    const r = diffAgentCards(fixture("card-v1.json"), fixture("card-v2-breaking.json"));
    const md = toMarkdown(r);
    expect(md).toContain("BREAKING");
    expect(md).toContain("Autonomy level escalated");
  });

  it("toMarkdown returns 'No changes.' on equivalent cards", () => {
    const v1 = fixture("card-v1.json");
    const md = toMarkdown(diffAgentCards(v1, JSON.parse(JSON.stringify(v1))));
    expect(md).toContain("No changes");
  });

  it("toSummary collapses to one line", () => {
    const r = diffAgentCards(fixture("card-v1.json"), fixture("card-v2-breaking.json"));
    const s = toSummary(r);
    expect(s).toMatch(/^BREAKING \d+ changes$/);
  });

  it("toSummary returns 'no changes' when none", () => {
    const v1 = fixture("card-v1.json");
    expect(toSummary(diffAgentCards(v1, JSON.parse(JSON.stringify(v1))))).toBe("no changes");
  });
});

describe("BREAKING_REASONS catalogue", () => {
  it("includes the headline escalations", () => {
    expect(BREAKING_REASONS.has("autonomy-escalated")).toBe(true);
    expect(BREAKING_REASONS.has("memory-persistence-escalated")).toBe(true);
    expect(BREAKING_REASONS.has("incident-response-uri-removed")).toBe(true);
  });
  it("does not flag pure additions as breaking", () => {
    expect(BREAKING_REASONS.has("tool-added")).toBe(false);
    expect(BREAKING_REASONS.has("model-added")).toBe(false);
  });
});
