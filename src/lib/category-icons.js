export function categoryIconFor(name) {
  const value = typeof name === 'string' ? name.toLowerCase() : '';
  if (/makan|kuliner|food|dining/.test(value)) return 'food';
  if (/belanja|shop/.test(value)) return 'shopping';
  if (/perjalanan|travel|transport|jalan/.test(value)) return 'travel';
  if (/acara|event/.test(value)) return 'event';
  if (/kerja|work|kantor/.test(value)) return 'work';
  return 'other';
}
