/* go.js: tags every store, booking and enquiry click with the page it came from.
   Canonical copy: seo-playbook-vaultaire/runner/assets/go.js. Sites keep an exact copy at /go.js.
   Where the counts show up:
   - App Store links: pt + ct campaign -> App Store Connect > Analytics > Sources > Campaigns.
   - Google Play links: UTM referrer -> Play Console > Grow users > Store analysis > UTM campaigns.
   - Links to the site's own /contact/, /book/, /early-access/ pages get ?from=<page>; /go/ and /buy/ get ?src=<page>.
   - Forms that post get a hidden "Came from" field, so every enquiry email names the page.
   - mailto links with no body get a "Sent from <page>" line.
   No cookies, nothing stored, nothing sent anywhere by this script. */
(function () {
  var PT = "128595248";
  var el = document.currentScript;
  var site = (el && el.getAttribute("data-site")) ||
    location.hostname.replace(/^www\./, "").split(".")[0];
  var path = location.pathname.replace(/index\.html$/, "");
  var slug = path.replace(/^\/+|\/+$/g, "").split("/").pop() || "home";
  var here = new URLSearchParams(location.search);
  var src = here.get("src") || here.get("from");
  var tag = (src && /^tiktok|^ig|^x-|^yt/.test(src)) ? src : slug;
  var INTERNAL = /^\/(contact|book|booking|enquire|enquiry|early-access|go|download|buy|get)(\/|$)/;

  function tagLink(a) {
    var href = a.getAttribute("href");
    if (!href || a.getAttribute("data-go") === "done") return;
    try {
      if (/^mailto:/i.test(href)) {
        if (!/[?&]body=/i.test(href)) {
          a.setAttribute("href", href + (href.indexOf("?") > -1 ? "&" : "?") +
            "body=" + encodeURIComponent("\n\n\nSent from " + location.host + path));
        }
      } else {
        var u = new URL(href, location.href);
        if (/(^|\.)apps\.apple\.com$/.test(u.hostname)) {
          if (!u.searchParams.get("ct")) {
            u.searchParams.set("pt", PT);
            u.searchParams.set("ct", ("w-" + site + "-" + tag).slice(0, 40));
          }
        } else if (u.hostname === "play.google.com") {
          if (!u.searchParams.get("referrer")) {
            u.searchParams.set("referrer", "utm_source=" + location.hostname.replace(/^www\./, "") +
              "&utm_medium=web&utm_campaign=" + tag);
          }
        } else if (u.host === location.host && INTERNAL.test(u.pathname)) {
          if (!u.searchParams.get("from") && !u.searchParams.get("src")) {
            u.searchParams.set(/^\/(go|buy)(\/|$)/.test(u.pathname) ? "src" : "from", tag);
          }
        } else {
          return;
        }
        a.setAttribute("href", u.toString());
      }
      a.setAttribute("data-go", "done");
    } catch (e) {}
  }

  function onClick(e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (a) tagLink(a);
  }
  document.addEventListener("click", onClick, true);
  document.addEventListener("auxclick", onClick, true);
  document.addEventListener("contextmenu", onClick, true);

  function tagForms() {
    var from = here.get("from") || here.get("src") || "";
    var ref = "";
    try { if (document.referrer && new URL(document.referrer).host === location.host) ref = new URL(document.referrer).pathname; } catch (e) {}
    var value = [from, ref || path].filter(Boolean).join(" | ");
    var forms = document.querySelectorAll("form");
    for (var i = 0; i < forms.length; i++) {
      var f = forms[i];
      if ((f.getAttribute("method") || "").toLowerCase() !== "post" && !f.getAttribute("data-endpoint")) continue;
      if (f.querySelector('input[name="Came from"]')) continue;
      var h = document.createElement("input");
      h.type = "hidden"; h.name = "Came from"; h.value = value;
      f.appendChild(h);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tagForms);
  else tagForms();
})();
