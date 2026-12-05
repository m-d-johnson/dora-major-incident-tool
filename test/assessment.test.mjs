// Tests for the classification logic in assessment.js, checked against the
// criteria in Commission Delegated Regulation (EU) 2024/1772.
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import assessment from "../assessment.js";

const {
  flowchart,
  START_NODE,
  EVALUATE_OUTCOME,
  RESTART_TEXT,
  TOTAL_THRESHOLDS,
  MAJOR_THRESHOLD_COUNT,
  stripTags,
  formatTimestamp,
  outcomeForThresholdCount,
  thresholdProgress,
  initialState,
  applyDecision,
  formatDecisionLog,
} = assessment;

const THRESHOLD_NODES = Object.keys(flowchart).filter(
  (id) => flowchart[id].type === "threshold"
);

const fixedTimestamp = () => "2025-01-15 10:00:00 (Europe/Dublin)";

function choose(state, text) {
  const option = flowchart[state.currentNode].options.find(
    (o) => o.text === text
  );
  assert.ok(option, `node ${state.currentNode} has no option "${text}"`);
  return applyDecision(state, option, fixedTimestamp);
}

/**
 * Walks the real flowchart answering each question in turn, the way a user
 * clicking buttons would, and returns the final state plus the questions asked.
 */
function runAssessment({ criticalServices, maliciousAccess, thresholds = [] }) {
  let state = initialState();
  const asked = [];
  const answers = [criticalServices, maliciousAccess, ...thresholds];
  let announcements = [];
  while (flowchart[state.currentNode].type !== "outcome-major" &&
         flowchart[state.currentNode].type !== "outcome-not-major") {
    assert.ok(answers.length > 0, `ran out of answers at ${state.currentNode}`);
    asked.push(state.currentNode);
    const result = choose(state, answers.shift() ? "Yes" : "No");
    state = result.state;
    announcements = result.announcements;
  }
  return { state, asked, announcements, unused: answers.length };
}

function thresholdCombinations() {
  const combos = [];
  for (let mask = 0; mask < 2 ** TOTAL_THRESHOLDS; mask++) {
    combos.push(
      Array.from({ length: TOTAL_THRESHOLDS }, (_, i) => Boolean(mask & (1 << i)))
    );
  }
  return combos;
}

describe("DORA classification (Regulation (EU) 2024/1772)", () => {
  it("Article 6: an incident not affecting critical services is not major, and no further questions are asked", () => {
    const { state, asked, unused } = runAssessment({
      criticalServices: false,
      maliciousAccess: true,
      thresholds: Array(6).fill(true),
    });
    assert.equal(state.currentNode, "notMajor");
    assert.deepEqual(asked, ["start"]);
    assert.equal(unused, 7);
  });

  it("Article 8(1)(a) / 9(5)(b): malicious unauthorised access with data-loss risk is major on its own", () => {
    const { state, asked, announcements } = runAssessment({
      criticalServices: true,
      maliciousAccess: true,
    });
    assert.equal(state.currentNode, "majorSecurityIncident");
    assert.deepEqual(asked, ["start", "maliciousIntrusion"]);
    assert.equal(flowchart[state.currentNode].type, "outcome-major");
    // The thresholds are never asked, so nothing is counted
    assert.equal(state.yesCount, 0);
    assert.equal(announcements.length, 1);
  });

  it("asks all six materiality thresholds in order when there is no malicious access", () => {
    const { asked } = runAssessment({
      criticalServices: true,
      maliciousAccess: false,
      thresholds: Array(6).fill(false),
    });
    assert.deepEqual(asked, [
      "start",
      "maliciousIntrusion",
      "clientsFinancialCounterpartsTransactions",
      "reputationalImpact",
      "durationServiceDowntime",
      "geographicScope",
      "economicImpact",
      "dataLosses",
    ]);
  });

  it("Article 8(1)(b): major exactly when two or more of the six thresholds are met (all 64 combinations)", () => {
    for (const thresholds of thresholdCombinations()) {
      const met = thresholds.filter(Boolean).length;
      const { state, announcements } = runAssessment({
        criticalServices: true,
        maliciousAccess: false,
        thresholds,
      });
      const expected = met >= 2 ? "majorOperationalIncident" : "notMajor";
      assert.equal(state.currentNode, expected, `thresholds ${JSON.stringify(thresholds)}`);
      assert.equal(
        announcements.at(-1),
        met >= 2
          ? "This is a MAJOR OPERATIONAL INCIDENT under DORA"
          : "This is NOT a major incident under DORA"
      );
      // The counter is reset ready for the next assessment
      assert.equal(state.yesCount, 0);
      assert.equal(state.history.length, 8);
    }
  });

  it("every single threshold on its own is not enough", () => {
    for (let i = 0; i < TOTAL_THRESHOLDS; i++) {
      const thresholds = Array(6).fill(false);
      thresholds[i] = true;
      const { state } = runAssessment({ criticalServices: true, maliciousAccess: false, thresholds });
      assert.equal(state.currentNode, "notMajor", THRESHOLD_NODES[i]);
    }
  });

  it("outcomeForThresholdCount applies the 2-threshold rule", () => {
    assert.equal(MAJOR_THRESHOLD_COUNT, 2);
    assert.equal(outcomeForThresholdCount(0), "notMajor");
    assert.equal(outcomeForThresholdCount(1), "notMajor");
    assert.equal(outcomeForThresholdCount(2), "majorOperationalIncident");
    assert.equal(outcomeForThresholdCount(6), "majorOperationalIncident");
  });
});

describe("flowchart structure", () => {
  it("every option leads to a real node (or the evaluation step)", () => {
    for (const [id, node] of Object.entries(flowchart)) {
      assert.ok(node.options.length > 0, `${id} has no options`);
      for (const option of node.options) {
        assert.ok(
          option.next === EVALUATE_OUTCOME || option.next in flowchart,
          `${id} -> ${option.next}`
        );
      }
    }
  });

  it("every node is reachable from the start", () => {
    const seen = new Set([START_NODE]);
    const queue = [START_NODE];
    while (queue.length) {
      const id = queue.shift();
      const nexts = flowchart[id].options.map((o) => o.next);
      if (nexts.includes(EVALUATE_OUTCOME)) {
        nexts.push("majorOperationalIncident", "notMajor");
      }
      for (const next of nexts) {
        if (next in flowchart && !seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    assert.deepEqual([...seen].sort(), Object.keys(flowchart).sort());
  });

  it("has six threshold questions numbered 1-6, each citing its Article 9 paragraph", () => {
    assert.equal(TOTAL_THRESHOLDS, 6);
    assert.deepEqual(
      THRESHOLD_NODES.map((id) => [flowchart[id].thresholdNumber, flowchart[id].label.match(/Article [^)]*\)(\([a-z]\))?/)[0]]),
      [
        [1, "Article 9(1)"],
        [2, "Article 9(2)"],
        [3, "Article 9(3)"],
        [4, "Article 9(4)"],
        [5, "Article 9(6)"],
        [6, "Article 9(5)(a)"],
      ]
    );
  });

  it("threshold options count Yes answers and not No answers", () => {
    for (const id of THRESHOLD_NODES) {
      const byText = Object.fromEntries(flowchart[id].options.map((o) => [o.text, o]));
      assert.equal(byText.Yes.count, true, id);
      assert.equal(byText.No.count, false, id);
      assert.equal(byText.Yes.next, byText.No.next, `${id}: Yes and No should lead to the same question`);
    }
  });

  it("gate options do not count towards the thresholds", () => {
    for (const id of ["start", "maliciousIntrusion"]) {
      for (const option of flowchart[id].options) {
        assert.equal(option.count, undefined, id);
      }
    }
  });

  it("states the materiality figures from Article 9", () => {
    const text = (id) => flowchart[id].text;
    // 9(1): clients, counterparts and transactions
    for (const figure of [">10% of all clients", ">100,000 clients", ">30% of all financial counterparts", ">10% of the daily average number of transactions", ">10% of the daily average amount of transactions"]) {
      assert.ok(text("clientsFinancialCounterpartsTransactions").includes(figure), figure);
    }
    // 9(3): duration and downtime
    assert.match(text("durationServiceDowntime"), /longer than 24 hours/);
    assert.match(text("durationServiceDowntime"), /more than 2 hours/);
    // 9(4): geographical spread
    assert.match(text("geographicScope"), /2 or more EU member states/);
    // 9(6): economic impact
    assert.match(text("economicImpact"), /EUR 100,000/);
  });

  it("outcome nodes offer only a restart", () => {
    for (const id of ["majorSecurityIncident", "majorOperationalIncident", "notMajor"]) {
      assert.deepEqual(flowchart[id].options, [{ text: RESTART_TEXT, next: START_NODE }]);
    }
  });

  it("the not-major outcome reminds about recurring incidents (Article 8(2))", () => {
    assert.match(flowchart.notMajor.text, /Recurring Incidents \(Article 8\(2\)\)/);
    assert.match(flowchart.notMajor.text, /6 months/);
  });
});

describe("applyDecision", () => {
  it("records the node, answer and timestamp and announces the choice", () => {
    const { state, announcements } = choose(initialState(), "Yes");
    assert.equal(state.currentNode, "maliciousIntrusion");
    assert.deepEqual(state.history, [
      { node: "start", decision: "Yes", timestamp: fixedTimestamp() },
    ]);
    assert.equal(announcements.length, 1);
    assert.ok(announcements[0].startsWith("Selected Yes for: Does the incident affect critical services"));
  });

  it("does not modify the state it is given", () => {
    const before = initialState();
    const snapshot = structuredClone(before);
    choose(before, "Yes");
    assert.deepEqual(before, snapshot);
  });

  it("counts Yes answers to threshold questions", () => {
    let state = { currentNode: "clientsFinancialCounterpartsTransactions", history: [], yesCount: 0 };
    state = choose(state, "Yes").state;
    assert.equal(state.yesCount, 1);
    state = choose(state, "No").state;
    assert.equal(state.yesCount, 1);
    state = choose(state, "Yes").state;
    assert.equal(state.yesCount, 2);
  });

  it("strips HTML from the announced question text", () => {
    const state = { currentNode: "notMajor", history: [], yesCount: 0 };
    const option = { text: "Something else", next: "start" };
    const { announcements } = applyDecision(state, option, fixedTimestamp);
    assert.ok(!announcements[0].includes("<strong>"));
    assert.ok(announcements[0].includes("Recurring Incidents (Article 8(2)):"));
  });

  it("restarting clears the history and the counter without recording an entry", () => {
    const { state: finished } = runAssessment({
      criticalServices: true,
      maliciousAccess: true,
    });
    const dirty = { ...finished, yesCount: 3 };
    const { state, announcements } = choose(dirty, RESTART_TEXT);
    assert.deepEqual(state, initialState());
    assert.deepEqual(announcements, ["Starting a new assessment"]);
  });

  it("uses the real clock when no timestamp function is given", () => {
    const { state } = applyDecision(initialState(), flowchart.start.options[0]);
    assert.match(state.history[0].timestamp, /\(.+\)$/);
  });
});

describe("thresholdProgress", () => {
  it("is hidden on gates and outcomes", () => {
    for (const id of ["start", "maliciousIntrusion", "majorSecurityIncident", "majorOperationalIncident", "notMajor"]) {
      assert.equal(thresholdProgress(flowchart[id]), null, id);
    }
  });

  it("shows the threshold number and the share already answered", () => {
    assert.deepEqual(thresholdProgress(flowchart.clientsFinancialCounterpartsTransactions), {
      percent: 0,
      label: "Threshold 1 of 6",
      valueNow: 1,
    });
    const last = thresholdProgress(flowchart.dataLosses);
    assert.equal(last.label, "Threshold 6 of 6");
    assert.equal(last.valueNow, 6);
    assert.ok(Math.abs(last.percent - (5 / 6) * 100) < 1e-9);
  });

  it("is hidden for a threshold node without a number", () => {
    assert.equal(thresholdProgress({ type: "threshold" }), null);
  });
});

describe("formatDecisionLog", () => {
  it("lists each answer with its label and states a major security outcome", () => {
    const { state } = runAssessment({ criticalServices: true, maliciousAccess: true });
    assert.equal(
      formatDecisionLog(state.history, state.currentNode),
      "DORA Major Incident Assessment Log\n\n" +
        `1. [${fixedTimestamp()}] Critical services (Article 6) → Yes\n` +
        `2. [${fixedTimestamp()}] Malicious access with data loss risk (Article 9(5)(b)) → Yes\n` +
        "\n" +
        "\nOUTCOME: This is a MAJOR SECURITY INCIDENT under DORA."
    );
  });

  it("states a major operational outcome", () => {
    const { state } = runAssessment({
      criticalServices: true,
      maliciousAccess: false,
      thresholds: [true, true, false, false, false, false],
    });
    const log = formatDecisionLog(state.history, state.currentNode);
    assert.equal(log.split("\n").filter((l) => /^\d+\. /.test(l)).length, 8);
    assert.match(log, /3\. \[.*\] Clients, counterparts & transactions \(Article 9\(1\)\) → Yes/);
    assert.ok(log.endsWith("\nOUTCOME: This is a MAJOR OPERATIONAL INCIDENT under DORA."));
  });

  it("states a not-major outcome", () => {
    const { state } = runAssessment({ criticalServices: false });
    assert.ok(
      formatDecisionLog(state.history, state.currentNode).endsWith(
        "\nOUTCOME: This is NOT a major incident under DORA."
      )
    );
  });

  it("has no outcome line while the assessment is in progress", () => {
    const { state } = choose(initialState(), "Yes");
    assert.equal(
      formatDecisionLog(state.history, state.currentNode),
      "DORA Major Incident Assessment Log\n\n" +
        `1. [${fixedTimestamp()}] Critical services (Article 6) → Yes\n\n`
    );
  });

  it("falls back to the node id when a node has no label", () => {
    const history = [{ node: "start", decision: "No", timestamp: "t" }];
    const saved = flowchart.start.label;
    try {
      delete flowchart.start.label;
      assert.match(formatDecisionLog(history, "start"), /1\. \[t\] start → No/);
    } finally {
      flowchart.start.label = saved;
    }
  });
});

describe("helpers", () => {
  it("stripTags removes HTML tags but keeps the text", () => {
    assert.equal(stripTags("<strong>Bold</strong> and <em>it</em>"), "Bold and it");
    assert.equal(stripTags("no tags"), "no tags");
  });

  it("formatTimestamp includes the date, the time and the time zone", () => {
    const date = new Date(2025, 0, 15, 9, 5, 7);
    const ts = formatTimestamp(date);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    assert.ok(ts.endsWith(` (${tz})`), ts);
    assert.match(ts, /2025/);
    assert.match(ts, /15/);
    assert.match(ts, /05/);
    assert.match(ts, /07/);
  });
});
