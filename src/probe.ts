export type CacheDirectives = {
  maxAge: number | null;
  sMaxAge: number | null;
  staleWhileRevalidate: number | null;
  noStore: boolean;
  noCache: boolean;
  mustRevalidate: boolean;
  tokens: string[];
};

export type Validators = {
  etag: string | null;
  lastModified: string | null;
  ageSeconds: number | null;
  expires: string | null;
};

export type ProbeResult = {
  url: string;
  method: string;
  status: number;
  ok: boolean;
  ttlSeconds: number | null;
  directives: CacheDirectives;
  validators: Validators;
  error: string | null;
};

export type FetchLike = (
  url: string,
  init: { method: string; redirect: "follow"; signal: AbortSignal },
) => Promise<Response>;

export type ProbeOptions = {
  method?: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
};

const NUMERIC = new Set(["max-age", "s-maxage", "stale-while-revalidate"]);

export function emptyDirectives(): CacheDirectives {
  return {
    maxAge: null,
    sMaxAge: null,
    staleWhileRevalidate: null,
    noStore: false,
    noCache: false,
    mustRevalidate: false,
    tokens: [],
  };
}

function toSeconds(value: string): number | null {
  if (!/^\d+$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function parseCacheControl(header: string | null): CacheDirectives {
  const directives = emptyDirectives();
  if (header === null || header.trim() === "") {
    return directives;
  }
  for (const chunk of header.split(",")) {
    const token = chunk.trim().toLowerCase();
    if (token === "") {
      continue;
    }
    directives.tokens.push(token);
    const split = token.indexOf("=");
    const name = split === -1 ? token : token.slice(0, split);
    const value = split === -1 ? "" : token.slice(split + 1).replace(/^"|"$/g, "");
    if (name === "no-store") {
      directives.noStore = true;
    } else if (name === "no-cache") {
      directives.noCache = true;
    } else if (name === "must-revalidate") {
      directives.mustRevalidate = true;
    } else if (NUMERIC.has(name)) {
      const seconds = toSeconds(value);
      if (name === "max-age") {
        directives.maxAge = seconds;
      } else if (name === "s-maxage") {
        directives.sMaxAge = seconds;
      } else {
        directives.staleWhileRevalidate = seconds;
      }
    }
  }
  return directives;
}

export function parseValidators(headers: Headers): Validators {
  const age = headers.get("age");
  return {
    etag: headers.get("etag"),
    lastModified: headers.get("last-modified"),
    ageSeconds: age === null ? null : toSeconds(age.trim()),
    expires: headers.get("expires"),
  };
}

export function computeTtl(directives: CacheDirectives, validators: Validators): number | null {
  if (directives.noStore) {
    return 0;
  }
  const lifetime = directives.sMaxAge ?? directives.maxAge;
  if (lifetime === null) {
    return null;
  }
  const age = validators.ageSeconds ?? 0;
  return Math.max(0, lifetime - age);
}

export function parseUrlList(text: string): string[] {
  const urls: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) {
      continue;
    }
    urls.push(trimmed);
  }
  return urls;
}

export async function probeUrl(url: string, options: ProbeOptions = {}): Promise<ProbeResult> {
  const method = (options.method ?? "HEAD").toUpperCase();
  const timeoutMs = options.timeoutMs ?? 5000;
  const fetchImpl: FetchLike = options.fetchImpl ?? ((target, init) => fetch(target, init));
  const blank: ProbeResult = {
    url,
    method,
    status: 0,
    ok: false,
    ttlSeconds: null,
    directives: emptyDirectives(),
    validators: { etag: null, lastModified: null, ageSeconds: null, expires: null },
    error: null,
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { method, redirect: "follow", signal: controller.signal });
    const directives = parseCacheControl(response.headers.get("cache-control"));
    const validators = parseValidators(response.headers);
    return {
      ...blank,
      status: response.status,
      ok: response.ok,
      ttlSeconds: computeTtl(directives, validators),
      directives,
      validators,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ...blank, error: message };
  } finally {
    clearTimeout(timer);
  }
}

export function toJsonl(rows: ProbeResult[]): string {
  return rows.map((row) => JSON.stringify(row)).join("\n");
}
