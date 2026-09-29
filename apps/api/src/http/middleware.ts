import type { RequestHandler } from "express";
import type { Db } from "../db/index.js";
import { findSiteByPublicKey, findSiteBySecretKey } from "../repo.js";
import { HttpError } from "./errors.js";

/** Dashboard / server-to-server auth: `Authorization: Bearer sk_...`. */
export const requireSecretKey =
  (db: Db): RequestHandler =>
  async (req, _res, next) => {
    try {
      const token = req.header("authorization")?.match(/^Bearer\s+(sk_[\w-]+)$/)?.[1];
      if (!token) throw new HttpError(401, "Missing secret key. Send `Authorization: Bearer sk_...`");
      const site = await findSiteBySecretKey(db, token);
      if (!site) throw new HttpError(401, "Invalid secret key");
      req.site = site;
      next();
    } catch (err) {
      next(err);
    }
  };

/**
 * Widget auth: a publishable `pk_` key (safe to embed in HTML) plus an Origin allow-list,
 * so a copied key cannot be used from another website's browser.
 */
export const requirePublicKey =
  (db: Db): RequestHandler =>
  async (req, _res, next) => {
    try {
      const key = req.header("x-site-key") ?? (typeof req.query.key === "string" ? req.query.key : undefined);
      if (!key?.startsWith("pk_")) throw new HttpError(401, "Missing site key");
      const site = await findSiteByPublicKey(db, key);
      if (!site) throw new HttpError(401, "Invalid site key");
      const origin = req.header("origin");
      if (origin && site.allowedOrigins.length && !site.allowedOrigins.includes("*") && !site.allowedOrigins.includes(origin)) {
        throw new HttpError(403, `Origin ${origin} is not allowed for this site`);
      }
      req.site = site;
      next();
    } catch (err) {
      next(err);
    }
  };

/**
 * Fixed-window rate limiter keyed by site + client IP. In-memory is enough for a single instance;
 * swap the Map for Redis (INCR + EXPIRE) when running several replicas.
 */
export function rateLimit(limitPerMinute: number): RequestHandler {
  const windows = new Map<string, { count: number; resetAt: number }>();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
  }, 60_000);
  sweep.unref();

  return (req, res, next) => {
    const key = `${req.site?.id ?? "anon"}:${req.ip}`;
    const now = Date.now();
    let w = windows.get(key);
    if (!w || w.resetAt <= now) {
      w = { count: 0, resetAt: now + 60_000 };
      windows.set(key, w);
    }
    w.count++;
    res.setHeader("RateLimit-Limit", String(limitPerMinute));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, limitPerMinute - w.count)));
    if (w.count > limitPerMinute) {
      res.setHeader("Retry-After", String(Math.ceil((w.resetAt - now) / 1000)));
      next(new HttpError(429, "Too many messages. Please wait a minute and try again."));
      return;
    }
    next();
  };
}

/** Per-site daily message cap (UTC day). Protects a public demo's LLM budget. 0 disables it. */
export function dailyCap(limit: number): RequestHandler {
  const counts = new Map<string, number>();
  let day = new Date().toISOString().slice(0, 10);
  return (req, _res, next) => {
    if (!limit) return next();
    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) {
      counts.clear();
      day = today;
    }
    const key = req.site?.id ?? "anon";
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    if (n > limit) {
      next(new HttpError(429, "This assistant has reached its daily message limit. Please try again tomorrow."));
      return;
    }
    next();
  };
}
