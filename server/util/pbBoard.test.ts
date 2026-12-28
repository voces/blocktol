import { test } from "node:test";
import { assertEquals, assertStringIncludes } from "@std/assert";
import { decidePbAction, pbEmbed, topPbToAnnounce } from "./pbBoard.ts";
import type { BestRow } from "./lostTop.ts";
import { CHARTREUSE, GOLD } from "./discordResults.ts";

const day: [number, number, number] = [2026, 7, 6];

const rows = (...pairs: [string, number][]): BestRow[] =>
  pairs.map(([user, best]) => ({ user, name: user, best }));

// A marker crediting "me" at 30 with a sole holder, unless overridden.
const mk = (
  over: Partial<{ topUser: string; topTime: number; holders: number }> = {},
) => ({
  topUser: "me",
  topTime: 30,
  holders: 1,
  ...over,
});

// ── topPbToAnnounce (replay-safe new-sole-top detection) ─────────────────────

test("topPbToAnnounce: passing the previous holder announces the passer", () => {
  assertEquals(topPbToAnnounce(rows(["me", 55], ["a", 50]), "me", 30), {
    name: "me",
    time: 55,
  });
});

test("topPbToAnnounce: the day's first PB (sole player) announces", () => {
  assertEquals(topPbToAnnounce(rows(["me", 40]), "me", null), {
    name: "me",
    time: 40,
  });
});

test("topPbToAnnounce: a non-topping build, a tie, and an extended lead announce nothing", () => {
  assertEquals(topPbToAnnounce(rows(["me", 45], ["a", 50]), "me", 20), null);
  assertEquals(topPbToAnnounce(rows(["me", 50], ["a", 50]), "me", 30), null);
  assertEquals(topPbToAnnounce(rows(["me", 70], ["a", 50]), "me", 60), null);
});

// ── decidePbAction (post / edit / none) ──────────────────────────────────────
// args: (isTop, me, count, newHolder, marker, actor, stale, improved)

test("decidePbAction: a new holder posts", () => {
  assertEquals(
    decidePbAction(true, 55, 1, true, mk({ topUser: "a" }), "me", false, true),
    "post",
  );
  assertEquals(
    decidePbAction(true, 40, 1, true, null, "me", false, true),
    "post",
  );
});

test("decidePbAction: a non-topping build with no prior record does nothing", () => {
  assertEquals(
    decidePbAction(false, 45, 1, false, null, "me", false, true),
    "none",
  );
});

test("decidePbAction: the same holder improving within the window (still sole) edits", () => {
  assertEquals(
    decidePbAction(true, 35, 1, false, mk(), "me", false, true),
    "edit",
  );
});

test("decidePbAction: the same holder improving past the window posts anew", () => {
  assertEquals(
    decidePbAction(true, 35, 1, false, mk(), "me", true, true),
    "post",
  );
});

test("decidePbAction: the same holder improving after a match posts anew (breaks the seal)", () => {
  // held supreme → someone matched (holders 2) → improve, retaking supreme → post.
  assertEquals(
    decidePbAction(true, 35, 1, false, mk({ holders: 2 }), "me", false, true),
    "post",
  );
});

test("decidePbAction: a build matching the announced top edits the tie count", () => {
  // "me" ties "a"'s announced top of 30; now two share it.
  assertEquals(
    decidePbAction(true, 30, 2, false, mk({ topUser: "a" }), "me", false, true),
    "edit",
  );
});

test("decidePbAction: matching an already-counted tie does nothing", () => {
  assertEquals(
    decidePbAction(
      true,
      30,
      2,
      false,
      mk({ topUser: "a", holders: 2 }),
      "me",
      false,
      true,
    ),
    "none",
  );
});

test("decidePbAction: the same holder not improving does nothing", () => {
  assertEquals(
    decidePbAction(true, 30, 1, false, mk(), "me", false, true),
    "none",
  );
});

test("decidePbAction: the announced holder who got passed does nothing", () => {
  assertEquals(
    decidePbAction(false, 30, 1, false, mk(), "me", false, true),
    "none",
  );
});

test("decidePbAction: matching a top no record post announced posts", () => {
  // The daily's sole winner held the top build, so the summary wrote no marker.
  assertEquals(
    decidePbAction(true, 30, 2, false, null, "me", false, true),
    "post",
  );
  // A marker left behind at 25 by a failed post: 30 was never announced.
  assertEquals(
    decidePbAction(
      true,
      30,
      2,
      false,
      mk({ topUser: "a", topTime: 25 }),
      "me",
      false,
      true,
    ),
    "post",
  );
});

test("decidePbAction: the winner extending an unannounced top posts", () => {
  assertEquals(
    decidePbAction(true, 35, 1, false, null, "me", false, true),
    "post",
  );
});

test("decidePbAction: a replay by a holder of an unannounced top does nothing", () => {
  assertEquals(
    decidePbAction(true, 30, 2, false, null, "me", false, false),
    "none",
  );
});

// ── pbEmbed ──────────────────────────────────────────────────────────────────

test("pbEmbed: a sole holder is gold, no tally", () => {
  const e = pbEmbed("alice", 30.5, 1, day);
  assertEquals(e.color, GOLD);
  assertEquals(e.title, "Top PB: Jul 6");
  assertStringIncludes(
    e.description,
    "**alice** set the top build of Jul 6 at **30.50s**.",
  );
  assertEquals(e.description.includes("matched"), false);
  assertStringIncludes(e.url, "20260706?board=pb");
});

test("pbEmbed: a matched top names who matched it", () => {
  const two = pbEmbed("alice", 30.5, 2, day, ["bob"]);
  assertEquals(two.color, CHARTREUSE);
  assertStringIncludes(
    two.description,
    "**alice**'s top build of Jul 6, **30.50s**, has been matched by **bob**.",
  );

  const four = pbEmbed("alice", 30.5, 4, day, ["bob", "carol", "dave"]);
  assertStringIncludes(
    four.description,
    "has been matched by:\n• bob\n• carol\n• dave",
  );
});

test("pbEmbed: without names it falls back to the tie count", () => {
  // The grey-out path: a superseded message is rebuilt from the marker, which
  // stores only how many shared the top.
  const two = pbEmbed("alice", 30.5, 2, day);
  assertEquals(two.color, CHARTREUSE);
  assertStringIncludes(two.description, "has been matched by 1 player.");

  const four = pbEmbed("alice", 30.5, 4, day);
  assertStringIncludes(four.description, "has been matched by 3 players.");
});

test("pbEmbed: more than ten matchers collapse to a count", () => {
  const names = Array.from({ length: 11 }, (_, i) => `p${i}`);
  const e = pbEmbed("alice", 30.5, 12, day, names);
  assertStringIncludes(e.description, "has been matched by 11 players.");
  assertEquals(e.description.includes("• p0"), false);
});

test("pbEmbed: exactly ten matchers are still named", () => {
  const names = Array.from({ length: 10 }, (_, i) => `p${i}`);
  assertStringIncludes(
    pbEmbed("alice", 30.5, 11, day, names).description,
    "• p9",
  );
});

test("pbEmbed: a name list that disagrees with the count is not trusted", () => {
  // The count is the authority: a short name list must not understate a tie.
  assertStringIncludes(
    pbEmbed("alice", 30.5, 4, day, ["bob"]).description,
    "has been matched by 3 players.",
  );
});
