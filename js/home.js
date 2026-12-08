/* Home: real route list and "Recently visited" from data/routes.json.
   The static list in index.html stays as a fallback if the data can't load. */
(function () {
  "use strict";
  if (document.documentElement.classList.contains("is-device")) return; // desktop: the page runs inside the phone frame instead
  const D = window.BBBData;
  const grid = document.getElementById("routes-grid");
  if (!D || !grid) return;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const MOBILE_VISIBLE = 7; // the mobile frame shows seven routes before "View All Routes"

  function item(r, i) {
    const extra = i >= MOBILE_VISIBLE ? " is-extra" : "";
    return `<li><a class="route-item${extra}" href="${D.routeHref(r.short)}" data-route="${esc(r.short)}"><span class="badge badge-lg">${esc(r.badge)}</span><span class="labels"><span class="t-strong">${esc(r.label)}</span><span class="t-small">${esc(r.name)}</span></span></a></li>`;
  }

  D.routes().then(({ routes }) => {
    // Like the Figma frame: desktop rows read 1, 2, 3 left to right; mobile stacks
    // the columns, so its first seven are column one plus the top of column two.
    const cols = [0, 1, 2].map((c) => routes.filter((_, i) => i % 3 === c));
    let n = 0;
    grid.innerHTML = cols.map((col) => `<li class="colwrap"><ul class="col">${col.map((r) => item(r, n++)).join("")}</ul></li>`).join("");
    grid.style.setProperty("--rows", cols[0].length);

    // Recently visited: the last two route pages opened in this browser
    const recentWrap = document.querySelector(".recent");
    const list = D.recent.get().map((s) => routes.find((r) => r.short === s)).filter(Boolean);
    if (recentWrap) {
      if (!list.length) recentWrap.hidden = true;
      else {
        recentWrap.hidden = false;
        recentWrap.querySelector(".badges").innerHTML = list.map((r) =>
          `<li><a class="badge" href="${D.routeHref(r.short)}" aria-label="${esc(r.label)}">${esc(r.badge)}</a></li>`).join("");
      }
    }
  }).catch(() => { /* keep the static list from the design */ });

  /* My Trips: stop pairs saved on a route page, each showing its next scheduled bus */
  const tripsWrap = document.querySelector(".my-trips");
  function renderTrips() {
    if (!tripsWrap) return;
    const saved = D.trips.get();
    tripsWrap.hidden = !saved.length;
    if (!saved.length) return;
    const list = tripsWrap.querySelector(".trip-list");
    // Stop indexes of one leg, or null when the schedule no longer has it
    const legIdx = (route, t) => {
      const d = route.directions[t.d];
      const i = d ? d.stops.findIndex((s) => s.id === t.from) : -1, k = d ? d.stops.findIndex((s) => s.id === t.to) : -1;
      return i < 0 || k <= i ? null : { d, i, k };
    };
    const dayWord = (n) => n.dayOffset === 0 ? "" : n.dayOffset === 1 ? "Tomorrow " :
      D.toDate(n.date).toLocaleDateString("en-US", { weekday: "long" }) + " ";
    const oneLeg = (t) => D.route(t.r).then((route) => {
      const a = legIdx(route, t);
      if (!a) return { t, gone: true };
      return { t, next: D.nextTrip(route, t.d, a.i, a.k, D.today(), D.laParts().minutes) };
    });
    // A transfer: the next first bus, then the first connecting bus after it arrives (plus the walk)
    const twoLeg = (t) => Promise.all([D.route(t.prev.r), D.route(t.r)]).then(([r1, r2]) => {
      const a = legIdx(r1, t.prev), b = legIdx(r2, t);
      if (!a || !b) return { t, gone: true };
      const next = D.nextTrip(r1, t.prev.d, a.i, a.k, D.today(), D.laParts().minutes);
      const walk = D.walkMin(a.d.stops[a.k], b.d.stops[b.i]);
      const next2 = next && D.nextTrip(r2, t.d, b.i, b.k, next.date, next.arr + walk);
      return { t, next, next2: next2 && next2.dayOffset === 0 ? next2 : null };
    });
    Promise.all(saved.map((t) => (t.prev ? twoLeg(t) : oneLeg(t)).catch(() => ({ t, gone: true })))).then((rows) => {
      list.innerHTML = rows.map(({ t, next, next2, gone }, n) => {
        let when;
        if (gone) when = "This trip isn't in the current schedule.";
        else if (!next) when = "No buses between these stops this week.";
        else if (t.prev) {
          when = `Next bus <strong>${dayWord(next)}${D.fmt(next.dep)}</strong> · ` + (next2
            ? `change to ${esc(t.label)} at ${esc(D.shortStop(t.fromName))} ${D.fmt(next2.dep)} · arrives ${D.fmt(next2.arr)}`
            : `no ${esc(t.label)} connection after it that day`);
        } else when = `Next bus <strong>${dayWord(next)}${D.fmt(next.dep)}</strong> · arrives ${D.fmt(next.arr)}`;
        const from = t.prev ? t.prev.fromName : t.fromName;
        const badges = t.prev
          ? `<span class="trip-badges"><span class="badge badge-lg">${esc(t.prev.badge)}</span><span class="badge badge-lg">${esc(t.badge)}</span></span>`
          : `<span class="badge badge-lg">${esc(t.badge)}</span>`;
        return `<li class="saved-trip${t.prev ? " is-transfer" : ""}">
          <a href="${D.tripHref(t)}"${t.prev ? ` aria-label="${esc(t.prev.label)} then ${esc(t.label)}: ${esc(D.shortStop(from))} to ${esc(D.shortStop(t.toName))}"` : ""}>${badges}
            <span class="labels"><span class="t-strong">${esc(D.shortStop(from))} <span aria-hidden="true">→</span><span class="sr-only">to</span> ${esc(D.shortStop(t.toName))}</span>
            <span class="t-small">${when}</span></span></a>
          <button class="trip-remove" type="button" data-n="${n}" aria-label="Remove ${esc(t.prev ? t.prev.label + " and " + t.label : t.label)} trip from My Trips"><img src="assets/icons/close.svg" width="12" height="12" alt=""></button>
        </li>`;
      }).join("");
    });
  }
  if (tripsWrap) {
    tripsWrap.addEventListener("click", (e) => {
      const b = e.target.closest(".trip-remove");
      if (!b) return;
      D.trips.remove(D.trips.get()[+b.dataset.n]);
      renderTrips();
    });
    renderTrips();
    setInterval(renderTrips, 60000); // keep "next bus" current
  }
})();
