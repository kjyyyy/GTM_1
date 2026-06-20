/**
 * Signal Engine embeddable widget.
 *
 * Usage on any external site:
 *   <script src="https://YOUR-DEPLOYMENT/widget.js" data-domain="acme.com"></script>
 *
 * Optional attributes:
 *   data-domain="acme.com"     prefill the input
 *   data-target="#mount-id"    mount into a specific element (default: after the script)
 *
 * The widget calls POST {origin}/api/demo (keyless; the server holds the API key
 * and rate-limits by IP). Styles are isolated in a Shadow DOM.
 */
(function () {
  "use strict";

  var script = document.currentScript;
  if (!script) return;
  var origin = new URL(script.src).origin;
  var prefill = script.getAttribute("data-domain") || "";
  var targetSel = script.getAttribute("data-target");

  var host = document.createElement("div");
  host.className = "signal-engine-widget";
  if (targetSel) {
    var target = document.querySelector(targetSel);
    (target || document.body).appendChild(host);
  } else {
    script.parentNode.insertBefore(host, script.nextSibling);
  }

  var root = host.attachShadow({ mode: "open" });
  root.innerHTML = [
    "<style>",
    ":host{all:initial}",
    "*{box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}",
    ".se{max-width:520px;border:1px solid #232c3d;border-radius:14px;padding:16px;background:#0f1422;color:#e6edf6}",
    ".se h3{margin:0 0 10px;font-size:14px;letter-spacing:.02em;color:#93a1b5;text-transform:uppercase}",
    ".se form{display:flex;gap:8px}",
    ".se input{flex:1;background:#121826;border:1px solid #232c3d;color:#e6edf6;border-radius:10px;padding:10px 12px;font-size:14px;outline:none}",
    ".se button{background:#4b7bff;color:#fff;border:0;border-radius:10px;padding:10px 16px;font-size:14px;font-weight:600;cursor:pointer}",
    ".se button:disabled{opacity:.5;cursor:not-allowed}",
    ".se .out{margin-top:12px;display:grid;gap:8px}",
    ".se .c{border:1px solid #232c3d;border-radius:10px;padding:10px 12px;background:#121826}",
    ".se .b{font-size:10px;font-weight:700;text-transform:uppercase;border:1px solid currentColor;border-radius:999px;padding:2px 7px;margin-right:8px}",
    ".se .hiring{color:#5b8cff}.se .tech{color:#b07bff}.se .growth{color:#36d399}.se .risk{color:#ff7b72}",
    ".se .t{font-weight:600;font-size:13px}.se .cf{float:right;color:#93a1b5;font-size:12px}",
    ".se .s{margin:8px 0 0;font-size:13px}.se .e{margin-top:6px;font-size:12px;color:#93a1b5}",
    ".se .e a{color:#5b8cff;text-decoration:none}",
    ".se .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}",
    ".se .chip{border:1px solid #232c3d;border-radius:999px;padding:4px 10px;font-size:12px;background:#121826}",
    ".se .msg{margin-top:12px;font-size:13px;color:#93a1b5}",
    ".se .err{color:#ffb3ad}",
    ".se .pw{margin-top:10px;font-size:11px;color:#5a677d}",
    "</style>",
    '<div class="se">',
    "<h3>Buying signals</h3>",
    '<form><input type="text" placeholder="acme.com" /><button type="submit">Analyze</button></form>',
    '<div class="out"></div>',
    '<div class="pw">Powered by Signal Engine</div>',
    "</div>",
  ].join("");

  var input = root.querySelector("input");
  var button = root.querySelector("button");
  var form = root.querySelector("form");
  var out = root.querySelector(".out");
  input.value = prefill;

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function render(report) {
    var html = "";
    if (!report.signals.length && !report.techStack.length) {
      html = '<div class="msg">No public signals detected for that domain.</div>';
    }
    report.signals.forEach(function (sig) {
      var pct = Math.round(sig.confidence * 100);
      html +=
        '<div class="c"><span class="b ' +
        esc(sig.category) +
        '">' +
        esc(sig.category) +
        '</span><span class="t">' +
        esc(sig.type.replace(/_/g, " ")) +
        '</span><span class="cf">' +
        pct +
        '%</span><div class="s">' +
        esc(sig.summary) +
        '</div><div class="e">' +
        '<a href="' +
        esc(sig.evidence.url) +
        '" target="_blank" rel="noopener">' +
        esc(sig.evidence.connector) +
        "</a></div></div>";
    });
    if (report.techStack.length) {
      html += '<div class="chips">';
      report.techStack.forEach(function (t) {
        html += '<span class="chip">' + esc(t.name) + "</span>";
      });
      html += "</div>";
    }
    out.innerHTML = html;
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var domain = (input.value || "").trim().toLowerCase();
    if (!domain) return;
    button.disabled = true;
    out.innerHTML = '<div class="msg">Analyzing…</div>';

    fetch(origin + "/api/demo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ domain: domain }),
    })
      .then(function (res) {
        if (res.status === 429) throw new Error("Rate limited — try again shortly.");
        if (res.status === 400) throw new Error("Enter a valid domain (e.g. vercel.com).");
        if (!res.ok) throw new Error("Could not analyze that domain.");
        return res.json();
      })
      .then(render)
      .catch(function (err) {
        out.innerHTML = '<div class="msg err">' + esc(err.message) + "</div>";
      })
      .finally(function () {
        button.disabled = false;
      });
  });
})();
