/**
 * DORA Major Incident Assessment Tool - page behaviour
 *
 * Wires the flowchart and decision logic in assessment.js (loaded first by
 * index.html) to the page.
 */

const {
  flowchart,
  initialState,
  applyDecision,
  formatDecisionLog,
  thresholdProgress,
  stripTags,
} = window.DoraAssessment;

// Assessment state: current node, decision history and count of "Yes" answers
let state = initialState();

// Get DOM elements for manipulation
const currentNodeElement = document.getElementById("current-node");
const nodeContentElement = document.getElementById("node-content");
const optionsElement = document.getElementById("options");
const historyListElement = document.getElementById("history-list");
const copyLogButton = document.getElementById("copy-log");
const copyFeedbackElement = document.getElementById("copy-feedback");
const progressBar = document.getElementById("progress-bar");
const progressFill = document.getElementById("progress-fill");
const progressLabel = document.getElementById("progress-label");

/**
 * Updates the display with the current node's content and options
 */
function updateDisplay() {
  const node = flowchart[state.currentNode];

  // Set the node content with HTML support
  nodeContentElement.innerHTML = node.text;

  // Apply node type class
  currentNodeElement.className = "node";
  if (node.type === "gate") {
    currentNodeElement.classList.add("node-gate");
  } else if (node.type === "threshold") {
    currentNodeElement.classList.add("node-threshold");
  } else if (node.type === "outcome-major") {
    currentNodeElement.classList.add("node-outcome-major");
  } else if (node.type === "outcome-not-major") {
    currentNodeElement.classList.add("node-outcome-not-major");
  }

  // Update progress bar for threshold questions
  const progress = thresholdProgress(node);
  if (progress) {
    progressBar.classList.add("visible");
    progressFill.style.width = progress.percent + "%";
    progressLabel.textContent = progress.label;
    progressBar.setAttribute("aria-valuenow", progress.valueNow);
  } else {
    progressBar.classList.remove("visible");
  }

  // Update ARIA attributes for accessibility
  currentNodeElement.setAttribute(
    "aria-label",
    `Current Question: ${stripTags(node.text)}`
  );

  // Clear previous options
  optionsElement.innerHTML = "";

  // Add new options
  node.options.forEach((option) => {
    const button = document.createElement("button");
    button.textContent = option.text;
    button.setAttribute("aria-label", `Select: ${option.text}`);
    button.onclick = () => makeDecision(option);
    optionsElement.appendChild(button);
  });
}

/**
 * Handles the decision-making process when an option is selected
 * @param {Object} option - The selected option object
 */
function makeDecision(option) {
  const result = applyDecision(state, option);
  state = result.state;

  // Update history display
  updateHistory();

  // Announce the decision (and any outcome) to screen readers
  result.announcements.forEach(announceToScreenReader);

  updateDisplay();
}

/**
 * Announces a message to screen readers
 * @param {string} message - The message to announce
 */
function announceToScreenReader(message) {
  // Create a temporary element for screen reader announcements
  const announcement = document.createElement("div");
  announcement.setAttribute("aria-live", "polite");
  announcement.setAttribute("aria-atomic", "true");
  announcement.classList.add("visually-hidden");
  announcement.textContent = message;

  document.body.appendChild(announcement);

  // Remove the element after it's been announced
  setTimeout(() => {
    document.body.removeChild(announcement);
  }, 1000);
}

/**
 * Updates the decision history display
 */
function updateHistory() {
  historyListElement.innerHTML = "";
  state.history.forEach((item) => {
    const li = document.createElement("li");
    const node = flowchart[item.node];
    const label = node.label || item.node;

    const labelSpan = document.createElement("span");
    labelSpan.className = "history-label";
    labelSpan.textContent = label;

    const answerSpan = document.createElement("span");
    answerSpan.className =
      item.decision === "Yes" ? "history-answer-yes" : "history-answer-no";
    answerSpan.textContent = " " + item.decision;

    const timeSpan = document.createElement("span");
    timeSpan.className = "history-timestamp";
    timeSpan.textContent = " — " + item.timestamp;

    li.appendChild(labelSpan);
    li.appendChild(answerSpan);
    li.appendChild(timeSpan);
    historyListElement.appendChild(li);
  });

  // Update ARIA attributes for the history list
  if (state.history.length > 0) {
    historyListElement.setAttribute(
      "aria-label",
      `Decision history with ${state.history.length} entries`
    );
  } else {
    historyListElement.setAttribute("aria-label", "No decisions made yet");
  }
}

/**
 * Copies the decision log to the clipboard
 */
function copyDecisionLog() {
  // Create a formatted text version of the decision log
  const logText = formatDecisionLog(state.history, state.currentNode);

  // Copy to clipboard
  navigator.clipboard
    .writeText(logText)
    .then(() => {
      // Show feedback
      copyFeedbackElement.style.display = "inline";
      copyFeedbackElement.textContent = "Copied to clipboard!";

      // Change button color temporarily
      copyLogButton.style.backgroundColor = "#FF9800";
      copyLogButton.textContent = "Copied!";

      setTimeout(() => {
        copyFeedbackElement.style.display = "none";
        copyLogButton.style.backgroundColor = "#4CAF50";
        copyLogButton.textContent = "Copy Log";
      }, 2000);
    })
    .catch((err) => {
      console.error("Failed to copy text: ", err);
      copyFeedbackElement.style.display = "inline";
      copyFeedbackElement.textContent = "Failed to copy!";
      copyFeedbackElement.style.color = "#F44336";

      setTimeout(() => {
        copyFeedbackElement.style.display = "none";
        copyFeedbackElement.style.color = "#4CAF50";
      }, 2000);
    });
}

// Add event listener for the copy button
copyLogButton.addEventListener("click", copyDecisionLog);

// Initialize the display
updateDisplay();
