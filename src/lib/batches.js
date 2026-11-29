/**
 * Request sizes shared by ingestion (ingest.js) and event grouping
 * (events.js). They live here, not in either module, because each of those
 * modules imports the other's constants: a value one of them defined and
 * the other read while loading would be read before it was set.
 */

/** story lookups per request: guids are often long links, and `.in()` puts them all in the URL. */
export const GUID_BATCH = 50;
