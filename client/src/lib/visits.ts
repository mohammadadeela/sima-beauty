// Tells the server which store page was opened and, on arrival, where the shopper came
// from (see server/visitors.ts). The admin's Visitors page is built from these.
//
// Not sent: the admin panel, a browser that has been used for the admin panel (staff),
// and automated browsers. Fire-and-forget: it never throws and never waits.

const VISITOR_KEY = "sima-visitor";
const STAFF_KEY = "sima-staff";
const CLICK_IDS = ["fbclid", "gclid", "gbraid", "wbraid", "ttclid", "igshid", "sccid", "msclkid"];

let firstHitSent = false;
let lastPath = "";

/** A random id kept in this browser, only to tell a new visitor from a returning one. */
function visitorId(): string {
  let id = localStorage.getItem(VISITOR_KEY);
  if (!id) {
    id = typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(VISITOR_KEY, id);
  }
  return id;
}

export function trackVisit(path: string): void {
  try {
    if (path.startsWith("/admin")) {
      // The shop owner is not a customer: this browser is left out from now on.
      localStorage.setItem(STAFF_KEY, "1");
      return;
    }
    if (localStorage.getItem(STAFF_KEY) === "1" || navigator.webdriver) return;
    if (path === lastPath) return;
    lastPath = path;

    const body: Record<string, unknown> = { vid: visitorId(), path };
    if (!firstHitSent) {
      firstHitSent = true;
      const params = new URLSearchParams(window.location.search);
      body.first = true;
      body.ref = document.referrer || "";
      body.utmSource = params.get("utm_source") || "";
      body.utmMedium = params.get("utm_medium") || "";
      body.utmCampaign = params.get("utm_campaign") || "";
      body.clickIds = CLICK_IDS.filter((id) => params.has(id));
    }

    fetch("/api/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* private mode or storage blocked: tracking must never break the store */
  }
}
