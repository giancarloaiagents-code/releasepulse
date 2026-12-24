const form = document.querySelector("#release-form");
const submitButton = document.querySelector("#submit-button");
const errorElement = document.querySelector("#error");
const resultsElement = document.querySelector("#results");
const copyButton = document.querySelector("#copy-button");

let generatedChangelog = "";

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorElement.hidden = true;
  resultsElement.hidden = true;
  submitButton.disabled = true;
  submitButton.textContent = "Analyzing...";

  const formData = new FormData(form);
  const payload = Object.fromEntries(formData.entries());

  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Analysis failed");

    document.querySelector("#commit-count").textContent = data.commitCount;
    document.querySelector("#file-count").textContent = data.fileCount;
    document.querySelector("#line-count").textContent = data.changedLines;
    document.querySelector("#risk-level").textContent = data.risk.level;
    document.querySelector("#changelog").textContent = data.changelog;

    const riskReasons = document.querySelector("#risk-reasons");
    riskReasons.replaceChildren();
    const reasons = data.risk.reasons.length
      ? data.risk.reasons
      : ["No notable risk signals detected"];
    for (const reason of reasons) {
      const item = document.createElement("li");
      item.textContent = reason;
      riskReasons.append(item);
    }

    generatedChangelog = data.changelog;
    resultsElement.hidden = false;
  } catch (error) {
    errorElement.textContent = error.message;
    errorElement.hidden = false;
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Generate report";
  }
});

copyButton.addEventListener("click", async () => {
  await navigator.clipboard.writeText(generatedChangelog);
  copyButton.textContent = "Copied";
  setTimeout(() => {
    copyButton.textContent = "Copy Markdown";
  }, 1200);
});
