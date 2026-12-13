const hour = 60 * 60 * 1000;

export function orderRemainingSeconds(startedAt, durationHours, now = Date.now()) {
  const start = Date.parse(startedAt);
  if (!Number.isFinite(start) || !Number.isInteger(durationHours) || durationHours < 1 || durationHours > 24) return null;
  return Math.max(0, Math.ceil((start + durationHours * hour - now) / 1000));
}

export function orderScheduledDelaySeconds(serviceDate, startTime, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(serviceDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) return null;
  const scheduledStart = Date.parse(serviceDate + 'T' + startTime + ':00+07:00');
  if (!Number.isFinite(scheduledStart)) return null;
  return Math.max(0, Math.floor((now - scheduledStart) / 1000));
}

export function formatOrderCountdown(seconds) {
  if (!Number.isInteger(seconds) || seconds < 0) return null;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  return [hours, minutes, remainingSeconds].map((value) => String(value).padStart(2, '0')).join(':');
}

export function updateOrderCountdowns(root = document, now = Date.now()) {
  root.querySelectorAll('[data-order-countdown]').forEach((element) => {
    const seconds = orderRemainingSeconds(
      element.dataset.startedAt,
      Number(element.dataset.durationHours),
      now,
    );
    element.textContent = seconds === null
      ? 'Waktu mulai belum tersedia.'
      : seconds === 0
        ? 'Waktu layanan habis · menunggu admin menyelesaikan pesanan.'
        : 'Sisa waktu ' + formatOrderCountdown(seconds);
  });
  root.querySelectorAll('[data-order-start-wait]').forEach((element) => {
    const delay = orderScheduledDelaySeconds(
      element.dataset.serviceDate,
      element.dataset.startTime,
      now,
    );
    element.textContent = delay === null
      ? 'Menunggu sesi dimulai.'
      : delay === 0
        ? 'Menunggu jadwal mulai pukul ' + element.dataset.startTime + ' WIB.'
        : 'Jadwal lewat ' + formatOrderCountdown(delay) + ' · menunggu sesi dimulai.';
  });
}

export function startOrderCountdowns(root = document) {
  updateOrderCountdowns(root);
  const timer = window.setInterval(() => updateOrderCountdowns(root), 1000);
  return () => window.clearInterval(timer);
}
