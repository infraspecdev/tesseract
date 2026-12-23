// Builds the dashboard card grid + pipeline strip from window.SHIELD_MANIFEST.
// index.html sits at docs/shield root, so root prefix is "".
(function () {
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  var PIPELINE = [
    ["Research", function (a) { return a.research; }],
    ["PRD", function (a) { return a.prd; }],
    ["Plan", function (a, f) {
      return a.plan_md || a.plan_json || (f.pages || []).some(function (p) { return p.tag === "plan"; });
    }],
    ["Implement", function (a, f) { return (f.reviews && f.reviews.code && f.reviews.code.count) > 0; }],
  ];
  function pipelineState(f) {
    return PIPELINE.map(function (p) { return [p[0], !!p[1](f.artifacts || {}, f)]; });
  }

  // Export pure logic for unit tests (Node); a no-op in browsers.
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { pipelineState: pipelineState };
  }
  if (typeof document === "undefined") return;

  function card(f) {
    var c = el("div", "dash-card");
    var head = el("div");
    head.appendChild(el("h3", null, f.name));
    head.appendChild(el("span", "date", f.updated ? f.updated.slice(0, 10) : ""));
    c.appendChild(head);
    var pipe = el("div", "pipeline");
    pipelineState(f).forEach(function (s) {
      pipe.appendChild(el("span", "pipe-step" + (s[1] ? " done" : ""), s[0]));
    });
    c.appendChild(pipe);
    var links = el("div", "dash-links");
    (f.pages || []).forEach(function (p) {
      var a = el("a", null, p.label);
      a.setAttribute("href", p.href);
      links.appendChild(a);
    });
    c.appendChild(links);
    return c;
  }
  document.addEventListener("DOMContentLoaded", function () {
    var mount = document.getElementById("shield-dashboard");
    if (!mount) return;
    var features = (window.SHIELD_MANIFEST && window.SHIELD_MANIFEST.features) || [];
    if (!features.length) {
      mount.appendChild(el("div", "dash-empty", "No features yet — run /research or /plan to get started."));
      return;
    }
    var grid = el("div", "dash-grid");
    features.forEach(function (f) { grid.appendChild(card(f)); });
    mount.appendChild(grid);
  });
})();
