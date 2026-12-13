import { buttonVariants } from '../components/ui/button';
import { toast } from 'vue-sonner';

export async function adminRequest(path, method = 'GET', body) {
  const multipart = typeof FormData !== 'undefined' && body instanceof FormData;
  const response = await fetch(path, {
    method,
    ...(body ? { ...(!multipart ? { headers: { 'Content-Type': 'application/json' } } : {}), body: multipart ? body : JSON.stringify(body) } : {}),
  });
  if (response.status === 401) {
    window.location.assign('/admin/login');
    throw new Error('Sesi admin berakhir. Silakan masuk kembali.');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (result.error === 'image_too_large') throw new Error('Ukuran gambar maksimal 5 MB.');
    if (result.error === 'invalid_image') throw new Error('Pilih gambar JPG atau WebP yang valid.');
    if (result.error === 'upload_unavailable') throw new Error('Penyimpanan gambar sedang tidak tersedia.');
    if (result.error === 'status_locked') throw new Error('Status akhir tidak bisa diubah. Muat ulang daftar untuk melihat status terbaru.');
    if (result.error === 'category_update_failed') throw new Error('Talent tersimpan, tetapi kategori layanan gagal disimpan. Coba simpan ulang.');
    if (response.status === 413) throw new Error('Ukuran gambar maksimal 5 MB.');
    if (response.status === 409) throw new Error('Data masih digunakan oleh relasi atau pesanan.');
    if (response.status === 503) throw new Error('Data belum dapat dimuat. Periksa koneksi PostgREST atau status migrasi database.');
    throw new Error(response.status === 404 ? 'Data tidak ditemukan.' : 'Data tidak valid atau tidak dapat disimpan.');
  }
  return result;
}

export function setAdminNotice(text, error = false) {
  if (!text) {
    if (activeAdminToast) toast.dismiss(activeAdminToast);
    activeAdminToast = undefined;
    return;
  }

  if (activeAdminToast) toast.dismiss(activeAdminToast);
  activeAdminToast = /^(Memuat|Menyimpan)/i.test(text)
    ? toast.loading(text, { duration: Infinity })
    : error
      ? toast.error(text)
      : toast.success(text);
}

let activeAdminToast;

export function adminCell(value) {
  const cell = document.createElement('td');
  cell.className = 'p-2 align-middle whitespace-nowrap';
  cell.textContent = value == null || value === '' ? '—' : String(value);
  return cell;
}

export function adminEmptyRow(target, columns, text) {
  const row = document.createElement('tr');
  const cell = adminCell(text);
  cell.colSpan = columns;
  cell.className = 'p-8 text-center text-muted-foreground';
  row.append(cell);
  target.replaceChildren(row);
}

const loadingTableRows = new WeakMap();

export function adminTableLoading(target) {
  if (!loadingTableRows.has(target)) {
    loadingTableRows.set(target, [...target.children].map((row) => row.cloneNode(true)));
  }
  target.setAttribute('aria-busy', 'true');
  target.replaceChildren(...loadingTableRows.get(target).map((row) => row.cloneNode(true)));
}

export function adminTableError(target, columns, text, retry) {
  target.setAttribute('aria-busy', 'false');
  const row = document.createElement('tr');
  const cell = document.createElement('td');
  cell.colSpan = columns;
  cell.className = 'p-8 text-center';
  const message = document.createElement('p');
  message.className = 'mb-3 text-sm text-muted-foreground';
  message.textContent = text;
  const button = adminAction('Coba lagi', 'outline', () => retry().catch(() => {}));
  button.classList.add('table-retry');
  cell.append(message, button);
  row.append(cell);
  target.replaceChildren(row);
}

export function adminAction(label, variant, callback) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = buttonVariants({ variant, size: 'sm' });
  button.dataset.slot = 'button';
  button.dataset.variant = variant;
  button.textContent = label;
  button.addEventListener('click', callback);
  return button;
}

let confirmReady = typeof window !== 'undefined' && window.temeninDeleteConfirmReady === true;
let pendingConfirm = null;
const confirmQueue = [];

function showNextConfirm() {
  if (!confirmReady || pendingConfirm || !confirmQueue.length) return;
  pendingConfirm = confirmQueue.shift();
  const { id, title, description } = pendingConfirm;
  window.dispatchEvent(new CustomEvent('temenin:request-delete-confirm', { detail: { id, title, description } }));
}

if (typeof window !== 'undefined') {
  window.addEventListener('temenin:delete-confirm-ready', () => {
    confirmReady = true;
    showNextConfirm();
  });
  window.addEventListener('temenin:delete-confirmed', (event) => {
    if (!pendingConfirm || event.detail?.id !== pendingConfirm.id) return;
    const { resolve } = pendingConfirm;
    pendingConfirm = null;
    resolve(event.detail.confirmed === true);
    showNextConfirm();
  });
}

export function confirmAdminDelete(title, description) {
  return new Promise((resolve) => {
    confirmQueue.push({ id: crypto.randomUUID(), title, description, resolve });
    showNextConfirm();
  });
}
