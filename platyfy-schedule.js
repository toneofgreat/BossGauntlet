// platyfy-schedule.js - play hours for every page on platyfy.
// Every HTML page loads this first, in <head>. Outside the hours below it covers the page with a
// "closed" screen. It uses the device's own clock, so it is a soft gate: a school filter's schedule
// (or the server) is what can truly enforce hours. Change the hours only in the constants below.
(function () {
  "use strict";

  // Days: 0 = Sunday ... 6 = Saturday. Times are minutes after midnight (device local time).
  // Every day: open from 2:00 PM until 8:00 AM the next morning.
  var OPEN_FROM = 14 * 60;      // 2:00 PM
  var OPEN_UNTIL = 8 * 60;      // 8:00 AM
  // Extra windows on school days. Weekends (Sat, Sun) are open all day.
  var SCHOOL_DAY_WINDOWS = {
    1: [[12 * 60 + 45, 13 * 60 + 30]],   // Monday:    12:45 PM - 1:30 PM (free time)
    3: [[11 * 60 + 55, 12 * 60 + 45]],   // Wednesday: 11:55 AM - 12:45 PM
    5: [[12 * 60 + 45, 13 * 60 + 30]]    // Friday:    12:45 PM - 1:30 PM (free time)
  };
  // Days with no school (snow days, holidays) as "YYYY-MM-DD": open all day.
  var NO_SCHOOL_DATES = [];

  function dateKey(d) {
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
  }

  function playOpenAt(d) {
    var day = d.getDay();
    if (day === 0 || day === 6) return true;                        // weekend: all day
    if (NO_SCHOOL_DATES.indexOf(dateKey(d)) !== -1) return true;    // no school: all day
    var t = d.getHours() * 60 + d.getMinutes();
    if (t >= OPEN_FROM || t < OPEN_UNTIL) return true;             // 2 PM to 8 AM
    var wins = SCHOOL_DAY_WINDOWS[day] || [];
    for (var i = 0; i < wins.length; i++) {
      if (t >= wins[i][0] && t < wins[i][1]) return true;
    }
    return false;
  }

  // The first moment after d when play opens again (scans minute by minute, up to 8 days).
  function nextOpenAfter(d) {
    var t = new Date(d.getTime());
    t.setSeconds(0, 0);
    for (var i = 0; i < 8 * 24 * 60; i++) {
      t = new Date(t.getTime() + 60000);
      if (playOpenAt(t)) return t;
    }
    return null;
  }

  var api = {
    playOpenAt: playOpenAt,
    nextOpenAfter: nextOpenAfter,
    NO_SCHOOL_DATES: NO_SCHOOL_DATES
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;   // for tests in node
  if (typeof document === "undefined") return;

  window.PlatyfySchedule = api;

  var overlay = null;

  function fmt(d) {
    return d.toLocaleString(undefined, { weekday: "long", hour: "numeric", minute: "2-digit" });
  }

  function showClosed(now) {
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "platyfy-closed";
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-label", "Platyfy is closed right now");
      overlay.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#0b0b1a;color:#fff;" +
        "display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;" +
        "padding:24px;box-sizing:border-box;font:18px/1.5 system-ui,-apple-system,sans-serif";
      var h = document.createElement("h1");
      h.textContent = "Platyfy is closed right now";
      h.style.cssText = "font-size:32px;margin:0 0 16px";
      var p1 = document.createElement("p");
      p1.id = "platyfy-closed-next";
      p1.style.cssText = "margin:0 0 16px;font-size:20px";
      var p2 = document.createElement("p");
      p2.textContent = "Play hours: 2:00 PM to 8:00 AM on school days, plus 12:45 to 1:30 PM on Mondays and Fridays " +
        "and 11:55 AM to 12:45 PM on Wednesdays. Open all day on weekends.";
      p2.style.cssText = "margin:0;max-width:560px;opacity:.8";
      overlay.appendChild(h);
      overlay.appendChild(p1);
      overlay.appendChild(p2);
      (document.body || document.documentElement).appendChild(overlay);
    }
    var next = nextOpenAfter(now);
    document.getElementById("platyfy-closed-next").textContent =
      next ? "It opens again " + fmt(next) + "." : "";
  }

  function hideClosed() {
    if (overlay) {
      overlay.parentNode && overlay.parentNode.removeChild(overlay);
      overlay = null;
    }
  }

  // While closed, keys go nowhere (so the game underneath cannot be played).
  window.addEventListener("keydown", function (e) {
    if (overlay) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);

  function check() {
    var now = new Date();
    if (playOpenAt(now)) hideClosed(); else showClosed(now);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", check);
  else check();
  setInterval(check, 15000);
})();
