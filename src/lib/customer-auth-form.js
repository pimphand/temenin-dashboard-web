export function customerOtpRequestBody(mode, email, name) {
  if (mode === 'login') return { email };
  if (mode !== 'register' || typeof name !== 'string' || !name.trim()) return null;
  return { email, name: name.trim() };
}

export function customerOtpResendDelaySeconds(resendCount) {
  // Mirror the database backoff in the UI; the database remains authoritative.
  const delays = [60, 180, 300];
  const index = Number.isInteger(resendCount) ? Math.min(Math.max(resendCount, 0), 2) : 0;
  return delays[index];
}
