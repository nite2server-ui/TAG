const attempts = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  nowMs: number = Date.now(),
): { allowed: boolean; retryAfterSeconds: number } {
  const cutoff = nowMs - windowMs;
  const recent = (attempts.get(key) ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= maxRequests) {
    const oldest = recent[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - nowMs) / 1000),
    );
    attempts.set(key, recent);
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(nowMs);
  attempts.set(key, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function clearRateLimitStore(): void {
  attempts.clear();
}
