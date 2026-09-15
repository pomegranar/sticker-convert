import os from "node:os";
import pLimit from "p-limit";

// Bounds how many CPU-bound conversions run at once, regardless of how many
// HTTP requests are in flight, so 100 concurrent users can't thrash the box.
const CONCURRENCY = Math.max(2, os.cpus().length * 2);

export const conversionLimit = pLimit(CONCURRENCY);
