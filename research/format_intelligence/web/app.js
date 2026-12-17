"use strict";
const $ = (id) => document.getElementById(id);
let session = null,
  report = null,
  chosen = null,
  videos = false,
  request = 0,
  preparing = false,
  visibleLimit = 60;
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const number = (x) =>
  x === null || x === undefined
    ? "Unknown"
    : new Intl.NumberFormat("en", {
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(x);
async function api(path, body) {
  const r = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  const v = await r.json();
  if (!r.ok) throw Error(v.error || "Could not load this workspace.");
  return v;
}
function error(e) {
  $("error").textContent = e.message;
}
function options(id, values, empty) {
  const select = $(id),
    prior = select.value;
  select.replaceChildren();
  if (empty) select.add(new Option(empty, ""));
  values.forEach((v) => select.add(new Option(v.name || v, v.id || v)));
  if ([...select.options].some((o) => o.value === prior)) select.value = prior;
}
async function start() {
  try {
    session = await api("/api/session");
    $("login").hidden = true;
    $("explore").hidden = false;
    $("logout").hidden = false;
    options("brand", session.brands, "Choose your brand");
    await load();
  } catch (e) {
    $("login").hidden = false;
    $("explore").hidden = true;
  }
}
$("signin").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("/session", {
      email: $("email").value,
      password: $("password").value,
    });
    $("password").value = "";
    $("error").textContent = "";
    await start();
  } catch (e) {
    error(e);
  }
});
$("logout").onclick = async () => {
  await api("/logout", {});
  ++request;
  session = null;
  report = null;
  chosen = null;
  $("prepare").reset();
  $("results").replaceChildren();
  $("drafts").replaceChildren();
  $("detail").close();
  $("login").hidden = false;
  $("explore").hidden = true;
  $("logout").hidden = true;
};
async function load() {
  const current = ++request;
  try {
    const q = new URLSearchParams();
    [
      "source",
      "brand",
      "order",
      "topic",
      "hook_type",
      "delivery_style",
      "editing_pace",
      "creator",
      "from",
      "to",
    ].forEach((k) => {
      if ($(k).value) q.set(k, $(k).value);
    });
    const result = await api("/api/intelligence?" + q);
    if (current !== request || !session) return;
    report = result;
    ["topic", "hook_type", "delivery_style", "editing_pace"].forEach((k) =>
      options(
        k,
        report.facets[k],
        "All " +
          ({
            hook_type: "hooks",
            delivery_style: "delivery",
            editing_pace: "pacing",
          }[k] || "topics"),
      ),
    );
    options("creator", report.creators, "All creators");
    visibleLimit = 60;
    render();
  } catch (e) {
    error(e);
  }
}
function coverage() {
  const c = report.coverage;
  $("coverage").replaceChildren();
  [
    [c.filtered_reels, "real Reels"],
    [new Set(report.videos.map((v) => v.creator)).size, "creator handles"],
    [c.sealed_annotations, "annotations reserved"],
  ].forEach(([n, s]) => {
    const x = el("div");
    x.append(el("strong", String(n)), el("span", s));
    $("coverage").append(x);
  });
}
function render() {
  coverage();
  const root = $("results");
  root.replaceChildren();
  const showingVideos =
    videos || report.source.source_id === "brightdata-reels";
  $("results-title").textContent = showingVideos
    ? "Observed videos"
    : "Historical format candidates";
  $("view").hidden = report.source.source_id === "brightdata-reels";
  $("view").textContent = videos ? "View formats" : "View videos";
  const records = showingVideos ? report.videos : report.formats;
  if (!records.length)
    root.append(el("p", "No eligible records match these filters."));
  records.slice(0, visibleLimit).forEach((v) => {
    const c = el("article", undefined, "card");
    if (showingVideos) {
      c.append(
        el(
          "span",
          v.source_id === "educational-reels"
            ? "Published annotation"
            : "Metadata only",
          "pill",
        ),
        el("h2", "@" + v.creator),
        el("p", number(v.views) + " observed views", "metric"),
        el(
          "p",
          v.reference.descriptive_ratio === null
            ? "Creator-relative reference unavailable"
            : v.reference.descriptive_ratio.toFixed(2) +
                "× coarse-age creator reference",
          "muted",
        ),
        el(
          "p",
          (v.labels.hook_type || "Hook unknown") +
            " · " +
            (v.labels.delivery_style || "Delivery unknown"),
          "muted",
        ),
      );
      support(c, v);
    } else {
      c.append(
        el(
          "span",
          v.rank ? "RESEARCH CANDIDATE " + v.rank : "INSUFFICIENT EVIDENCE",
          "pill",
        ),
        el("h2", v.name),
        el(
          "p",
          v.median_creator_reference_ratio === null
            ? "Unranked"
            : v.median_creator_reference_ratio.toFixed(2) + "×",
          "metric",
        ),
        el(
          "p",
          "Median across creator reference ratios · coarse age bands",
          "muted",
        ),
      );
      const facts = el("div", undefined, "facts");
      [
        [v.posts, "examples"],
        [v.creator_handles, "creator handles"],
        [v.reference_creators, "reference creators"],
        [v.reference_posts, "reference posts"],
      ].forEach(([n, t]) => {
        const f = el("div");
        f.append(el("strong", String(n)), el("span", t, "muted"));
        facts.append(f);
      });
      c.append(
        facts,
        el(
          "p",
          v.creator_stability_range
            ? "Creator stability range " +
                v.creator_stability_range
                  .map((n) => n.toFixed(2) + "×")
                  .join(" – ")
            : "Stability range unavailable: fewer than 5 reference creators.",
          "muted",
        ),
        el(
          "p",
          v.brand_relevance.status === "unassessed"
            ? "Choose a brand to inspect topic overlap."
            : v.brand_relevance.matching_topics.length
              ? "Literal topic overlap: " +
                v.brand_relevance.matching_topics.join(", ")
              : "No literal brand-topic overlap; relevance remains unverified.",
          "muted",
        ),
      );
      const b = el("button", "Inspect evidence ↗");
      b.onclick = () => inspect(v);
      c.append(b);
    }
    root.append(c);
  });
  const count = el(
    "p",
    "Showing " +
      Math.min(visibleLimit, records.length) +
      " of " +
      records.length +
      (showingVideos ? " videos" : " format combinations"),
    "muted",
  );
  root.append(count);
  if (records.length > visibleLimit) {
    const more = el("button", "Show more");
    more.onclick = () => {
      visibleLimit += 60;
      render();
    };
    root.append(more);
  }
  $("provenance").replaceChildren(
    el("p", report.source.attribution || report.source.name),
    el("p", "Source digest: " + report.source.sha256, "muted"),
    el(
      "p",
      "Observed date precision: " +
        (report.source.metric_observed_at ||
          "No exact metric-observation timestamp."),
    ),
    el("p", "Commercial serving and media processing: not approved."),
  );
  report.limits.forEach((s) => $("provenance").append(el("p", s)));
  if (report.source.repository) {
    const a = el("a", "Source and license");
    a.href = report.source.repository;
    a.target = "_blank";
    a.rel = "noreferrer noopener";
    $("provenance").append(a);
  }
}
function support(root, v) {
  const n = el("div", undefined, "support"),
    a = el("a", v.id);
  a.href = v.url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  n.append(
    a,
    el(
      "span",
      number(v.views) + " views · " + (v.published_at || "publication unknown"),
    ),
  );
  root.append(n);
  root.append(
    el(
      "p",
      "Observed: " +
        (v.metric_observed_at ||
          v.metric_observed_date ||
          "timestamp unavailable") +
        " · age " +
        (v.age_calendar_days === null
          ? "unknown"
          : v.age_calendar_days + " calendar days"),
      "muted",
    ),
  );
}
function inspect(v) {
  chosen = v;
  $("saved").textContent = "";
  $("prepare").reset();
  $("detail-title").textContent = v.name;
  const root = $("detail-evidence");
  root.replaceChildren(
    el(
      "p",
      v.posts +
        " examples from " +
        v.creator_handles +
        " handles. This is a coarse label combination, not a complete observed script structure.",
    ),
  );
  report.videos
    .filter((x) => v.post_ids.includes(x.id))
    .slice(0, 8)
    .forEach((x) => support(root, x));
  $("prepare").hidden = !v.rank || !$("brand").value;
  $("detail").showModal();
  if (!$("brand").value)
    root.append(
      el("p", "Choose one of your brands before preparing a script.", "muted"),
    );
}
$("close").onclick = () => $("detail").close();
for (let i = 0; i < 3; i++) {
  const b = el("div", undefined, "beat");
  b.append(el("strong", "Your beat " + (i + 1)));
  [
    ["say", "Spoken words", "textarea"],
    ["do", "Your visual direction", "textarea"],
    ["seconds", "Your target seconds", "input"],
  ].forEach(([key, title, tag]) => {
    const l = el("label", title),
      input = el(tag);
    input.id = "beat-" + i + "-" + key;
    input.required = true;
    if (tag === "input") {
      input.type = "number";
      input.min = "1";
      input.max = "60";
      input.defaultValue = "5";
    } else input.maxLength = 3000;
    l.append(input);
    b.append(l);
  });
  $("beats").append(b);
}
$("prepare").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (preparing) return;
  preparing = true;
  const button = $("prepare").querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const beats = Array.from({ length: 3 }, (_, i) => ({
      say: $("beat-" + i + "-say").value,
      do: $("beat-" + i + "-do").value,
      seconds: Number($("beat-" + i + "-seconds").value),
    }));
    const r = await api("/api/preparations", {
      candidate_id: chosen.id,
      brand_id: $("brand").value,
      acknowledged: $("ack").checked,
      script: { hook: $("hook").value, cta: $("cta").value, beats },
    });
    $("saved").textContent =
      "Saved for your account. Open Prepared Formats in the internal Lynxr app, or inspect it under Prepared scripts. No provider was called.";
    if (r.diagnostics.hook_repeated)
      $("saved").append(" Review: the hook may repeat in your first beat.");
  } catch (e) {
    $("saved").textContent = e.message;
  } finally {
    ((preparing = false), (visibleLimit = 60));
    button.disabled = false;
  }
});
[
  "source",
  "brand",
  "order",
  "topic",
  "hook_type",
  "delivery_style",
  "editing_pace",
  "creator",
  "from",
  "to",
].forEach(
  (id) =>
    ($(id).onchange = () => {
      if (id === "source")
        [
          "topic",
          "hook_type",
          "delivery_style",
          "editing_pace",
          "creator",
          "from",
          "to",
        ].forEach((k) => ($(k).value = ""));
      void load();
    }),
);
$("reset").onclick = () => {
  [
    "topic",
    "hook_type",
    "delivery_style",
    "editing_pace",
    "creator",
    "from",
    "to",
  ].forEach((k) => ($(k).value = ""));
  void load();
};
$("view").onclick = () => {
  videos = !videos;
  render();
};
$("export").onclick = () => {
  const file = new Blob([JSON.stringify(report, null, 2)], {
      type: "application/json",
    }),
    a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = "lynxr-historical-evidence.json";
  a.click();
  URL.revokeObjectURL(a.href);
};
$("prepared-tab").onclick = async () => {
  try {
    const owner = session?.owner;
    const r = await api("/api/preparations");
    if (!session || owner !== session.owner) return;
    $("catalog").hidden = true;
    $("prepared").hidden = false;
    $("prepared-tab").className = "active";
    $("explore-tab").className = "";
    $("drafts").replaceChildren();
    r.preparations.forEach((p) => {
      const c = el("article", undefined, "card");
      c.append(
        el("span", "YOUR AUTHORED SCRIPT", "pill"),
        el("h2", p.adaptation.title),
        el("p", p.adaptation.adaptation.hook),
        el(
          "p",
          p.adaptation.adaptation.beats.map((b) => b.say).join(" "),
          "muted",
        ),
        el(
          "p",
          "Ready in Lynxr → Prepared Formats. Source beats and reveal remain unknown.",
          "muted",
        ),
      );
      $("drafts").append(c);
    });
  } catch (e) {
    error(e);
  }
};
$("explore-tab").onclick = () => {
  $("catalog").hidden = false;
  $("prepared").hidden = true;
  $("explore-tab").className = "active";
  $("prepared-tab").className = "";
};
void start();
