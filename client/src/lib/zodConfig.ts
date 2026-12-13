import { config } from 'zod';

/*
 * Zod 4 compiles object parsers with `new Function` when it can. Our CSP has no 'unsafe-eval'
 * (NFR-SEC-4), so the browser blocks the attempt and logs a CSP issue on every page, which
 * also costs Lighthouse Best Practices points (NFR-PERF-1). Zod then uses its normal parser
 * anyway, so turn the compiler off up front.
 *
 * Zod decides this when each schema is created, so `main.tsx` imports this file first,
 * before anything that builds a schema.
 */
config({ jitless: true });
