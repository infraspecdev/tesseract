// Unit tests for shield-dashboard.js pure logic. Run: node --test shield/templates/
const test = require("node:test");
const assert = require("node:assert/strict");
const { pipelineState } = require("./shield-dashboard.js");

const NONE = { count: 0, entries: [] };
const reviews = (code) => ({ prd: NONE, plan: NONE, code });

test("pipelineState: steps follow the documents that exist", () => {
  const f = { artifacts: { research: true, prd: false, plan_json: true }, pages: [], reviews: reviews(NONE) };
  assert.deepEqual(pipelineState(f), [
    ["Research", true], ["PRD", false], ["Plan", true], ["Implement", false],
  ]);
});

test("pipelineState: an HTML-only plan from an older project counts as planned", () => {
  const f = {
    artifacts: {}, reviews: reviews(NONE),
    pages: [{ label: "Plan", href: "f/plan/1-a/plan.html", tag: "plan" }],
  };
  assert.deepEqual(pipelineState(f)[2], ["Plan", true]);
});

test("pipelineState: a code review marks Implement done", () => {
  const f = { artifacts: {}, pages: [], reviews: reviews({ count: 1, entries: [] }) };
  assert.deepEqual(pipelineState(f)[3], ["Implement", true]);
});
