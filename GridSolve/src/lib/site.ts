// Canonical site URL and shared metadata. Set NEXT_PUBLIC_SITE_URL in production
// (e.g. https://grid-solve.com). On Vercel, VERCEL_URL is used as a fallback.
export const siteConfig = {
  name: "GridSolve",
  title: "GridSolve — Withdrawal-Adjusted Interconnection Queue",
  description:
    "Discount the U.S. generation interconnection queue by each region's observed withdrawal rate. Adjusted megawatts, historical upgrade cost, and a regional check on the survival model.",
  tagline: "The queue, after withdrawals",
} as const;

/** Primary and long-tail keywords for metadata and content targeting. */
export const seoKeywords = [
  "interconnection queue",
  "interconnection queue prediction",
  "data center interconnection",
  "data center interconnection queue",
  "grid interconnection",
  "grid interconnection queue",
  "interconnection queue withdrawal",
  "withdrawal-adjusted interconnection capacity",
  "interconnection queue analysis",
  "data center site selection",
  "hosting capacity map",
  "interconnection queue data",
  "substations interconnection capacity",
  "ISO interconnection queue",
  "RTO interconnection queue",
] as const;

export type FaqItem = { question: string; answer: string };

/** Shared FAQ content — reused for on-page copy and FAQPage structured data. */
export const siteFaqs: FaqItem[] = [
  {
    question: "What is the interconnection queue?",
    answer:
      "The interconnection queue is the backlog of generation and storage projects waiting to connect to the electric grid. Each ISO and RTO maintains its own queue. Projects must complete feasibility, system impact, and facility studies before they can operate. Most proposed capacity in U.S. interconnection queues never reaches commercial operation.",
  },
  {
    question: "What is interconnection queue prediction?",
    answer:
      "The megawatts on the map use each region's observed withdrawal rate, applied to the generation projects active at that substation. A separate Cox survival model estimates which project traits raise or lower withdrawal odds. Its concordance is published by region, because that check is stronger in some regions than others. The rate on the map is observed history, not that model's output.",
  },
  {
    question: "How does GridSolve help data center developers?",
    answer:
      "GridSolve shows, at 4,600+ substations, how much of the active generation queue the regional withdrawal rate leaves in place, plus the historical network-upgrade cost where a study exists and a county-level hazard score. That is a screen of the generation queue. A data-center load connects under a separate utility process, and this product does not show hosting capacity.",
  },
  {
    question: "Does GridSolve predict data center interconnection requests?",
    answer:
      "No. GridSolve covers generation and storage requests in the interconnection queue. Large-load and data-center requests follow separate utility tariffs and are not in this model. Adjusted megawatts are generation the withdrawal rate leaves in the queue.",
  },
  {
    question: "What is withdrawal-adjusted interconnection capacity?",
    answer:
      "Withdrawal-adjusted megawatts equal the active queued generation at a substation minus that queue times the observed withdrawal rate. The rate comes from resolved projects in the same region. The result is a smaller queue total. It is not hosting capacity and not megawatts a utility has offered to a new load.",
  },
  {
    question: "What data sources does GridSolve use?",
    answer:
      "GridSolve combines ISO/RTO interconnection queue data from Lawrence Berkeley National Laboratory's Queued Up dataset with LBNL interconnection cost studies. Withdrawal rates are computed empirically within each region from resolved projects; the survival model validates against regional concordance metrics.",
  },
];

export const pageMetadata = {
  home: {
    title: {
      absolute: siteConfig.title,
    },
    description: siteConfig.description,
    alternates: { canonical: "/" },
  },
  interconnectionQueue: {
    title: "Interconnection Queue Prediction & Grid Interconnection Data",
    description:
      "How the U.S. generation interconnection queue is discounted by observed regional withdrawal rates, and how GridSolve's survival model is checked by ISO and RTO.",
    alternates: { canonical: "/interconnection-queue" },
  },
  faqs: {
    title: "FAQs — Interconnection Queue Prediction",
    description:
      "Answers on the interconnection queue, withdrawal-adjusted capacity, what GridSolve models, and the data behind the scores.",
    alternates: { canonical: "/faqs" },
  },
  methodology: {
    title: "Interconnection Queue Model & Withdrawal Prediction Methodology",
    description:
      "How GridSolve applies observed regional withdrawal rates, checks a Cox survival model by ISO and RTO, and computes withdrawal-adjusted queue megawatts at 4,600+ substations.",
    alternates: { canonical: "/methodology" },
  },
  about: {
    title: "About GridSolve and DeepSlate Labs LLC",
    description:
      "GridSolve is built and operated by DeepSlate Labs LLC. Who we are, what we build, and how to reach us.",
    alternates: { canonical: "/about" },
  },
  pricing: {
    title: "Pricing — Sample, Screening, and Diligence License",
    description:
      "GridSolve commercial access: a six-site sample, a $3,000/month screening seat for a live siting sprint, and a $30,000/year diligence license with Risk, Combined, compare, print, and CSV.",
    alternates: { canonical: "/pricing" },
  },
} as const;

const CANONICAL_PRODUCTION_URL = "https://grid-solve.com";

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname === "::1"
  );
}

export function getSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    const url = configured.replace(/\/$/, "");
    try {
      if (
        process.env.NODE_ENV === "production" &&
        isLoopbackHost(new URL(url).hostname)
      ) {
        return CANONICAL_PRODUCTION_URL;
      }
    } catch {
      /* use as-is */
    }
    return url;
  }

  const vercel = process.env.VERCEL_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/$/, "")}`;

  if (process.env.NODE_ENV === "production") return CANONICAL_PRODUCTION_URL;

  return "http://localhost:3000";
}

/** Origin for auth emails and redirectTo — never a loopback host in production. */
export function authCallbackUrl(next = "/explorer"): string {
  const path = next.startsWith("/") && !next.startsWith("//") ? next : "/explorer";
  return `${getSiteUrl()}/auth/callback?next=${encodeURIComponent(path)}`;
}

export function nextPathFromAuthRedirect(
  type: string,
  redirectTo: string | undefined
): string {
  if (type === "recovery") return "/reset-password";
  try {
    if (redirectTo) {
      const url = new URL(redirectTo, getSiteUrl());
      const next = url.searchParams.get("next");
      if (next?.startsWith("/") && !next.startsWith("//")) return next;
      if (url.pathname.startsWith("/reset-password")) return "/reset-password";
      if (url.pathname.startsWith("/signup")) return "/signup";
    }
  } catch {
    /* fall through */
  }
  if (type === "signup" || type === "invite") return "/signup";
  return "/explorer";
}

/** App-hosted confirmation link so emails never inherit Supabase's localhost Site URL. */
export function authConfirmationUrl(
  tokenHash: string,
  type: string,
  redirectTo: string | undefined
): string {
  const next = nextPathFromAuthRedirect(type, redirectTo);
  const params = new URLSearchParams({
    token_hash: tokenHash,
    type,
    next,
  });
  return `${getSiteUrl()}/auth/callback?${params.toString()}`;
}

/** Host shown in authenticator apps (never localhost). */
export function totpIssuerHost(): string {
  try {
    const host = new URL(getSiteUrl()).hostname.replace(/^www\./, "");
    if (host && host !== "localhost" && host !== "127.0.0.1") return host;
  } catch {
    /* fall through */
  }
  return "grid-solve.com";
}

export function brandedTotpUri(originalUri: string, email?: string | null): string {
  const issuer = totpIssuerHost();
  let secret = "";
  let account = email?.trim() || "account";
  const prefix = "otpauth://totp/";
  if (originalUri.startsWith(prefix)) {
    const rest = originalUri.slice(prefix.length);
    const q = rest.indexOf("?");
    const label = decodeURIComponent(q === -1 ? rest : rest.slice(0, q));
    const query = q === -1 ? "" : rest.slice(q + 1);
    secret = new URLSearchParams(query).get("secret") ?? "";
    const colon = label.lastIndexOf(":");
    if (colon >= 0 && label.slice(colon + 1)) account = label.slice(colon + 1);
    else if (label) account = label;
  }
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?${params.toString()}`;
}

/** Public routes that should appear in the sitemap and be indexed. */
export const publicRoutes = [
  { path: "/", changeFrequency: "weekly" as const, priority: 1 },
  {
    path: "/interconnection-queue",
    changeFrequency: "weekly" as const,
    priority: 0.95,
  },
  { path: "/about", changeFrequency: "monthly" as const, priority: 0.6 },
  { path: "/faqs", changeFrequency: "monthly" as const, priority: 0.7 },
  { path: "/methodology", changeFrequency: "monthly" as const, priority: 0.85 },
  { path: "/pricing", changeFrequency: "monthly" as const, priority: 0.8 },
  { path: "/terms", changeFrequency: "yearly" as const, priority: 0.3 },
  { path: "/privacy", changeFrequency: "yearly" as const, priority: 0.3 },
  { path: "/cookies", changeFrequency: "yearly" as const, priority: 0.2 },
  { path: "/refunds", changeFrequency: "yearly" as const, priority: 0.2 },
  {
    path: "/privacy/requests",
    changeFrequency: "yearly" as const,
    priority: 0.2,
  },
  { path: "/dmca", changeFrequency: "yearly" as const, priority: 0.2 },
  { path: "/unsubscribe", changeFrequency: "yearly" as const, priority: 0.1 },
];

/** Routes that require auth or handle credentials — keep out of search indexes. */
export const privateRoutePrefixes = [
  "/explorer",
  "/login",
  "/signup",
  "/reset-password",
  "/auth",
  "/accept-terms",
  "/account",
];
