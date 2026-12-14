<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { Button } from '../ui/button';
import { connectOrderLive } from '../../lib/order-live.js';
import {
  formatOrderCountdown,
  orderRemainingSeconds,
  orderScheduledDelaySeconds,
} from '../../lib/order-countdown.js';
import { finalOrderStatuses, orderStatusLabels } from '../../lib/order-status.js';
import 'leaflet/dist/leaflet.css';

const props = defineProps({
  orderEligibility: { type: Object, default: null },
  partners: { type: Array, default: () => [] },
  partnerLoadFailed: { type: Boolean, default: false },
  orders: { type: Array, default: () => [] },
  ordersLoadFailed: { type: Boolean, default: false },
  selectedPartner: { type: String, default: '' },
});

const orders = ref([...props.orders]);
const ordersLoadFailed = ref(props.ordersLoadFailed);
const ordersLoading = ref(false);
const activeOrder = computed(() => orders.value.find((order) => !finalOrderStatuses.includes(order.status)) ?? null);
const dateFormat = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const booking = reactive({
  partner_id: props.selectedPartner,
  service_request: '',
  service_date: '',
  start_time: '',
  duration_hours: 2,
  meeting_place: '',
  note: '',
});
const minimumServiceDate = ref('');
const bookingSaving = ref(false);
const bookingMessage = ref('');
const bookingMessageError = ref(false);
const cancelMessage = ref('');
const cancelingOrderId = ref(null);
const savingStartOrderId = ref(null);
const startMessages = reactive({});
const currentTime = ref(0);
const locationMapElement = ref(null);
const locationMapVisible = ref(false);
const locationLoading = ref(false);
const locationStatus = ref('');
const locationStatusError = ref(false);
let locationMap;
let locationMarker;
let leaflet;
let reverseGeocodeRequest = 0;
let countdownTimer;
let disconnectOrders;

function formatDate(date) {
  return dateFormat.format(new Date(`${date}T00:00:00`));
}

function formatTime(time) {
  return String(time).slice(0, 5);
}

function countdownMessage(order) {
  if (!currentTime.value) return 'Menghitung sisa waktu…';
  const seconds = orderRemainingSeconds(order.started_at, Number(order.duration_hours), currentTime.value);
  return seconds === null
    ? 'Waktu mulai belum tersedia.'
    : seconds === 0
      ? 'Waktu layanan habis · menunggu admin menyelesaikan pesanan.'
      : `Sisa waktu ${formatOrderCountdown(seconds)}`;
}

function startWaitMessage(order) {
  if (!currentTime.value) return '';
  const delay = orderScheduledDelaySeconds(order.service_date, formatTime(order.start_time), currentTime.value);
  return delay === null
    ? 'Menunggu sesi dimulai.'
    : delay === 0
      ? `Menunggu jadwal mulai pukul ${formatTime(order.start_time)} WIB.`
      : `Jadwal lewat ${formatOrderCountdown(delay)} · menunggu sesi dimulai.`;
}

function loginForOrders() {
  window.location.assign('/login?next=orders');
}

async function retryOrders() {
  ordersLoading.value = true;
  try {
    const response = await fetch('/api/customer/orders');
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) {
      loginForOrders();
      return;
    }
    if (!response.ok || !Array.isArray(result.orders)) throw new Error();
    orders.value = result.orders;
    ordersLoadFailed.value = false;
  } catch {
    ordersLoadFailed.value = true;
  } finally {
    ordersLoading.value = false;
  }
}

async function respondToStart(order, confirmed) {
  if (savingStartOrderId.value) return;
  savingStartOrderId.value = order.id;
  startMessages[order.id] = 'Menyimpan…';
  try {
    const response = await fetch(`/api/customer/orders/${encodeURIComponent(order.id)}/start-response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmed }),
    });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) {
      loginForOrders();
      return;
    }
    if (!response.ok) {
      throw new Error(result.error === 'order_start_not_requested'
        ? 'Permintaan mulai sudah berubah. Muat ulang halaman.'
        : 'Konfirmasi belum tersimpan. Coba lagi.');
    }
    window.location.reload();
  } catch (error) {
    startMessages[order.id] = error.message || 'Koneksi gagal. Coba lagi.';
    savingStartOrderId.value = null;
  }
}

async function cancelOrder(order) {
  if (cancelingOrderId.value || !window.confirm('Batalkan pesanan ini? Status pesanan yang dibatalkan tidak dapat diubah kembali.')) return;
  cancelingOrderId.value = order.id;
  cancelMessage.value = '';
  try {
    const response = await fetch(`/api/customer/orders/${encodeURIComponent(order.id)}/cancel`, { method: 'POST' });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) {
      loginForOrders();
      return;
    }
    if (['customer_profile_incomplete', 'customer_profile_unverified'].includes(result.error)) {
      window.location.assign('/customer/profile');
      return;
    }
    if (!response.ok) {
      throw new Error(result.error === 'order_not_cancellable'
        ? 'Pesanan sudah tidak dapat dibatalkan.'
        : 'Pesanan belum dapat dibatalkan. Coba lagi.');
    }
    window.location.reload();
  } catch (error) {
    cancelMessage.value = error.message || 'Koneksi gagal. Coba lagi.';
    cancelingOrderId.value = null;
  }
}

function setLocationStatus(message, error = false) {
  locationStatus.value = message;
  locationStatusError.value = error;
}

async function updateMeetingPlace(latitude, longitude, accuracy) {
  const request = ++reverseGeocodeRequest;
  booking.meeting_place = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
  setLocationStatus('Mencari alamat untuk titik ini…');
  try {
    const response = await fetch('/api/customer/reverse-geocode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ latitude, longitude }),
    });
    const result = await response.json().catch(() => ({}));
    if (request !== reverseGeocodeRequest) return;
    if (!response.ok || !result.address) throw new Error('address_unavailable');
    booking.meeting_place = result.address;
    setLocationStatus(accuracy
      ? `Alamat terdeteksi (akurasi ±${Math.round(accuracy)} m). Geser pin untuk menyesuaikan.`
      : 'Lokasi diperbarui. Geser pin untuk menyesuaikan titik.');
  } catch {
    if (request !== reverseGeocodeRequest) return;
    setLocationStatus('Alamat tidak ditemukan; koordinat dipakai.', true);
  }
}

async function showLocationMap(latitude, longitude) {
  locationMapVisible.value = true;
  await nextTick();
  if (!leaflet) leaflet = (await import('leaflet')).default;
  if (!locationMap) {
    locationMap = leaflet.map(locationMapElement.value).setView([latitude, longitude], 16);
    leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    }).addTo(locationMap);
    locationMarker = leaflet.marker([latitude, longitude], {
      draggable: true,
      title: 'Geser pin untuk mengatur lokasi pertemuan',
    }).addTo(locationMap);
    locationMarker.on('dragend', () => {
      const position = locationMarker.getLatLng();
      void updateMeetingPlace(position.lat, position.lng);
    });
  } else {
    locationMap.setView([latitude, longitude], 16);
    locationMarker.setLatLng([latitude, longitude]);
  }
  requestAnimationFrame(() => locationMap?.invalidateSize());
}

function useCurrentLocation() {
  if (!('geolocation' in navigator)) {
    setLocationStatus('Browser ini tidak mendukung lokasi otomatis. Isi lokasi manual.', true);
    return;
  }
  locationLoading.value = true;
  setLocationStatus('Mengambil lokasi…');
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    try {
      await showLocationMap(coords.latitude, coords.longitude);
      await updateMeetingPlace(coords.latitude, coords.longitude, coords.accuracy);
    } catch {
      setLocationStatus('Peta lokasi belum bisa dimuat. Isi lokasi manual.', true);
    } finally {
      locationLoading.value = false;
    }
  }, (error) => {
    const messages = {
      1: 'Izin lokasi ditolak. Aktifkan izin lokasi di browser atau isi manual.',
      2: 'Lokasi tidak tersedia saat ini. Coba lagi atau isi manual.',
      3: 'Pengambilan lokasi terlalu lama. Coba lagi atau isi manual.',
    };
    setLocationStatus(messages[error.code] || 'Lokasi belum bisa diambil. Isi manual.', true);
    locationLoading.value = false;
  }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
}

async function submitBooking() {
  bookingSaving.value = true;
  bookingMessageError.value = false;
  bookingMessage.value = 'Mengirim pesanan…';
  try {
    const response = await fetch('/api/customer/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...booking,
        partner_id: Number(booking.partner_id),
        duration_hours: Number(booking.duration_hours),
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) {
      loginForOrders();
      return;
    }
    if (!response.ok) {
      const error = result.error === 'partner_unavailable'
        ? 'Talent tidak tersedia lagi. Muat ulang halaman dan pilih talent lain.'
        : result.error === 'talent_cannot_order'
          ? 'Akun talent hanya dapat melihat pesanan yang masuk.'
          : result.error === 'schedule_conflict'
            ? 'Jadwal talent berbenturan atau jedanya terlalu dekat. Pilih waktu lain.'
            : result.error === 'order_pending'
              ? 'Masih ada pesanan aktif. Selesaikan atau batalkan pesanan itu dulu.'
              : result.error === 'invalid_input'
                ? 'Periksa kembali detail dan tanggal pesanan.'
                : 'Pesanan belum dapat dibuat. Coba lagi nanti.';
      throw new Error(error);
    }
    window.location.hash = 'riwayat';
    window.location.reload();
  } catch (error) {
    bookingMessage.value = error.message || 'Koneksi gagal. Coba lagi.';
    bookingMessageError.value = true;
    bookingSaving.value = false;
  }
}

onMounted(() => {
  const today = new Date();
  today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
  minimumServiceDate.value = today.toISOString().slice(0, 10);
  currentTime.value = Date.now();
  countdownTimer = window.setInterval(() => { currentTime.value = Date.now(); }, 1000);
  disconnectOrders = connectOrderLive('customer', () => window.location.reload());
});

onBeforeUnmount(() => {
  window.clearInterval(countdownTimer);
  disconnectOrders?.();
  locationMap?.remove();
});
</script>

<template>
  <div class="orders-page">
    <section class="section" id="orders" aria-labelledby="booking-title">
      <div class="section-head">
        <h1 id="booking-title">Pesan jasa</h1>
      </div>
      <div v-if="!props.orderEligibility" class="empty-state compact" role="status">
        <h2>Status profil belum dapat dimuat</h2>
        <p>Coba muat ulang halaman sebelum membuat pesanan.</p>
      </div>
      <div v-else-if="!props.orderEligibility.profileComplete" class="empty-state compact" role="status">
        <h2>Lengkapi profil sebelum memesan</h2>
        <p>Isi alamat dan unggah KTP serta tiga foto. Pesanan tersedia setelah admin memverifikasi data.</p>
        <a class="profile-completion-link" href="/customer/profile">Lengkapi profil</a>
      </div>
      <div v-else-if="!props.orderEligibility.verified" class="empty-state compact" role="status">
        <h2>Profil menunggu verifikasi</h2>
        <p>Admin akan memeriksa data dan dokumen. Kamu bisa memesan setelah profil terverifikasi.</p>
        <a class="profile-completion-link" href="/customer/profile">Lihat status profil</a>
      </div>
      <div v-else-if="activeOrder" class="empty-state compact" role="status">
        <h2>Masih ada pesanan aktif</h2>
        <p>Pesanan “{{ activeOrder.service_request }}” belum selesai. Ajukan pesanan baru setelah pesanan itu selesai, ditolak admin, atau dibatalkan.</p>
      </div>
      <details v-else-if="props.partners.length" class="booking-disclosure" :open="Boolean(props.selectedPartner)">
        <summary class="booking-trigger">Tambah pesanan</summary>
        <form id="booking-form" class="booking-form" @submit.prevent="submitBooking">
          <label>
            Talent
            <select v-model="booking.partner_id" name="partner_id" required>
              <option value="" disabled>Pilih talent</option>
              <option v-for="partner in props.partners" :key="partner.id" :value="String(partner.id)">
                {{ partner.name }} · {{ partner.city }}
              </option>
            </select>
          </label>
          <label>
            Jasa atau aktivitas
            <input v-model="booking.service_request" name="service_request" maxlength="500" placeholder="Contoh: ditemani ke acara" required />
          </label>
          <div class="booking-fields">
            <label>
              Tanggal
              <input v-model="booking.service_date" name="service_date" type="date" :min="minimumServiceDate" required />
            </label>
            <label>
              Janjian
              <input v-model="booking.start_time" name="start_time" type="time" required />
            </label>
            <label>
              Lama waktu (jam)
              <input v-model.number="booking.duration_hours" name="duration_hours" type="number" min="1" max="24" step="1" required />
            </label>
            <div class="booking-wide">
              <label for="booking-meeting-place">
                Lokasi pertemuan
                <input id="booking-meeting-place" v-model="booking.meeting_place" name="meeting_place" maxlength="500" required @input="reverseGeocodeRequest += 1" />
              </label>
              <div class="location-actions">
                <button type="button" class="location-button" :disabled="locationLoading" @click="useCurrentLocation">
                  {{ locationLoading ? 'Mengambil lokasi…' : 'Gunakan lokasi saya' }}
                </button>
                <span class="location-status" :class="{ error: locationStatusError }" role="status" aria-live="polite">{{ locationStatus }}</span>
              </div>
              <div ref="locationMapElement" class="location-map" role="region" aria-label="Peta lokasi pertemuan" :hidden="!locationMapVisible"></div>
            </div>
          </div>
          <label>
            Catatan (opsional)
            <textarea v-model="booking.note" name="note" maxlength="2000" rows="3"></textarea>
          </label>
          <p class="booking-help">Pesanan akan menunggu konfirmasi admin. Pembayaran belum diproses di halaman ini.</p>
          <Button type="submit" class="h-11 w-full rounded-full" :disabled="bookingSaving">
            {{ bookingSaving ? 'Mengirim pesanan…' : 'Ajukan pesanan' }}
          </Button>
          <p class="booking-message" :class="{ error: bookingMessageError }" role="status" aria-live="polite">{{ bookingMessage }}</p>
        </form>
      </details>
      <div v-else class="empty-state compact" role="status">
        <h2>{{ props.partnerLoadFailed ? 'Talent belum dapat dimuat' : 'Belum ada talent aktif' }}</h2>
        <p>{{ props.partnerLoadFailed ? 'Coba lagi beberapa saat lagi.' : 'Pesanan bisa dibuat setelah talent tersedia.' }}</p>
      </div>
    </section>

    <section class="section" id="riwayat" aria-labelledby="orders-title">
      <div class="section-head">
        <h2 id="orders-title">Pesanan Saya</h2>
      </div>
      <div id="orders-results">
        <div v-if="ordersLoadFailed" class="empty-state compact" role="status">
          <p>Pesanan belum dapat dimuat. Coba muat ulang halaman.</p>
          <Button id="orders-retry" type="button" class="mt-2" variant="outline" :disabled="ordersLoading" @click="retryOrders">
            {{ ordersLoading ? 'Memuat…' : 'Coba lagi' }}
          </Button>
        </div>
        <div v-else-if="orders.length" class="customer-orders">
          <article v-for="order in orders" :key="order.id" class="customer-order">
            <div class="customer-order-heading">
              <h3>{{ order.service_request }}</h3>
              <span class="order-status-badge">{{ orderStatusLabels[order.status] || 'Status tidak dikenal' }}</span>
            </div>
            <p>{{ order.partner_name }} · {{ formatDate(order.service_date) }} · {{ formatTime(order.start_time) }} · {{ order.duration_hours }} jam</p>
            <p class="customer-order-place">{{ order.meeting_place }}</p>
            <p v-if="order.status === 'berjalan' && order.started_at" class="order-countdown" aria-live="off">{{ countdownMessage(order) }}</p>
            <template v-if="order.status === 'dikonfirmasi_admin'">
              <div v-if="order.start_requested_at" class="order-session-action">
                <p class="order-session-message" aria-live="off">{{ startWaitMessage(order) }}</p>
                <p>Talent mengajukan mulai sesi. Countdown baru berjalan setelah kamu mengonfirmasi.</p>
                <div>
                  <button type="button" :disabled="savingStartOrderId === order.id" @click="respondToStart(order, true)">Konfirmasi mulai</button>
                  <button type="button" class="secondary" :disabled="savingStartOrderId === order.id" @click="respondToStart(order, false)">Belum siap</button>
                </div>
                <p role="status" aria-live="polite">{{ startMessages[order.id] }}</p>
              </div>
              <template v-else>
                <p class="order-session-message" aria-live="off">{{ startWaitMessage(order) }}</p>
                <p class="order-session-message">Countdown dimulai setelah sesi siap dan dikonfirmasi.</p>
              </template>
            </template>
            <details class="customer-order-details">
              <summary>Detail pesanan</summary>
              <dl>
                <div><dt>Nomor pesanan</dt><dd>{{ order.id }}</dd></div>
                <div><dt>Talent</dt><dd>{{ order.partner_name }}</dd></div>
                <div><dt>Permintaan</dt><dd>{{ order.service_request }}</dd></div>
                <div><dt>Jadwal</dt><dd>{{ formatDate(order.service_date) }} · {{ formatTime(order.start_time) }} · {{ order.duration_hours }} jam</dd></div>
                <div><dt>Lokasi pertemuan</dt><dd>{{ order.meeting_place }}</dd></div>
                <div><dt>Catatan</dt><dd>{{ order.note || 'Tidak ada catatan' }}</dd></div>
                <div><dt>Dibuat</dt><dd>{{ dateFormat.format(new Date(order.created_at)) }}</dd></div>
              </dl>
            </details>
            <Button v-if="order.status === 'menunggu_admin'" class="mt-2 h-11" type="button" variant="destructive" :disabled="cancelingOrderId === order.id" @click="cancelOrder(order)">
              {{ cancelingOrderId === order.id ? 'Membatalkan…' : 'Batalkan pesanan' }}
            </Button>
          </article>
        </div>
        <div v-else class="empty-state compact">
          <p>Belum ada pesanan.</p>
        </div>
      </div>
      <p id="order-cancel-message" class="customer-order-message" role="status" aria-live="polite">{{ cancelMessage }}</p>
    </section>
  </div>
</template>

<style scoped src="../../styles/customer-orders.css"></style>
