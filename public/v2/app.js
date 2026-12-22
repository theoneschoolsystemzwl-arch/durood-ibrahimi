// Durood Sharif Global 2.0 — isolated bootstrap.
// Deliberately does not import Firebase or touch production data yet.
const checks = document.querySelectorAll("[data-check]");
for (const item of checks) {
  item.dataset.state = item.dataset.check === "shell" || item.dataset.check === "isolated"
    ? "ready"
    : "pending";
}
document.documentElement.dataset.v2Ready = "true";
