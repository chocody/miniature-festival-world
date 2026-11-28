/** Technical: the largest Retry-After the client honours, in seconds. It is the browser setTimeout ceiling (2^31 − 1 ms) in whole seconds, not a product limit. */
export const RETRY_AFTER_MAX_SECONDS = 2_147_483;
