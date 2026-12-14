<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { Button } from '../ui/button';
import CustomerAddressFields from './CustomerAddressFields.vue';

const props = defineProps({
  customer: { type: Object, required: true },
  profile: { type: Object, default: null },
  profileLoadFailed: { type: Boolean, default: false },
});

const profileData = ref(props.profile ? { ...props.profile } : null);
const profileUnavailable = ref(props.profileLoadFailed);
const form = ref(null);
const nameInput = ref(null);
const addressFields = ref(null);
const formVisible = ref(false);
const visiblePhotoSlots = ref(1);
const selectedPhotoFiles = ref([]);
const selectedKtpFile = ref(false);
const fileNames = reactive({});
const filePreviews = reactive({});
const checks = ref({ name: false, address: false, ktp: false, photos: false });
const profileMessage = ref('');
const retrying = ref(false);
const saving = ref(false);
let postalObserver;
let fullName = ref(profileData.value?.name || props.customer.name || '');

const addressValues = computed(() => ({
  full_address: profileData.value?.full_address || '',
  postal_code: profileData.value?.postal_code || '',
  province: profileData.value?.province || '',
  city: profileData.value?.city || '',
  district: profileData.value?.district || '',
  village: profileData.value?.village || '',
}));
const showProfileStatus = computed(() => profileUnavailable.value || profileData.value?.verified !== true);
const statusText = computed(() => profileUnavailable.value
  ? 'Status profil belum dapat dimuat. Coba muat ulang halaman.'
  : profileData.value?.profile_complete
    ? 'Data lengkap dan menunggu pemeriksaan admin.'
    : 'Lengkapi semua data dan dokumen untuk mengajukan verifikasi.');
const missingRequirements = computed(() => {
  const missing = [];
  if (!checks.value.name) missing.push('Nama sesuai identitas');
  if (!checks.value.address) missing.push('Alamat dan kodepos lengkap');
  if (!checks.value.ktp) missing.push('Foto KTP');
  if (!checks.value.photos) {
    missing.push(selectedPhotoFiles.value.length
      ? `Foto profil baru ${selectedPhotoFiles.value.length} dari 3`
      : `Foto profil ${Number(profileData.value?.photo_count) || 0} dari 3`);
  }
  return missing;
});
const requirementsText = computed(() => missingRequirements.value.length
  ? `Belum terpenuhi: ${missingRequirements.value.join(', ')}.`
  : 'Semua syarat verifikasi sudah terpenuhi.');
const submitDisabled = computed(() => profileUnavailable.value || missingRequirements.value.length > 0 || saving.value);

function selectedPhotos() {
  return [...(form.value?.querySelectorAll('input[name="photos"]') || [])]
    .flatMap((input) => [...input.files]);
}

function updateChecklist() {
  if (!form.value || !addressFields.value) return;
  selectedPhotoFiles.value = selectedPhotos();
  const locationReady = ['province', 'city', 'district', 'village']
    .every((field) => addressFields.value.getValue(field).trim());
  checks.value = {
    name: Boolean(fullName.value.trim()),
    address: Boolean(addressFields.value.getValue('full_address').trim())
      && /^\d{5}$/.test(addressFields.value.getPostalCode().trim())
      && locationReady,
    ktp: selectedKtpFile.value || profileData.value?.has_ktp === true,
    photos: selectedPhotoFiles.value.length
      ? selectedPhotoFiles.value.length === 3
      : Number(profileData.value?.photo_count) === 3,
  };
}

function fileButtonLabel(key, photoIndex) {
  if (!fileNames[key]) return key === 'ktp' ? 'Pilih file' : `Pilih foto ${photoIndex + 1}`;
  return key === 'ktp' ? 'Ganti file' : `Ganti foto ${photoIndex + 1}`;
}

function handleFileChange(event) {
  const input = event.currentTarget;
  const key = input.dataset.fileKey || input.name;
  for (const preview of filePreviews[key] || []) URL.revokeObjectURL(preview.src);
  const files = [...input.files];
  fileNames[key] = files.map((file) => file.name).join(', ');
  filePreviews[key] = files.map((file, index) => ({
    src: URL.createObjectURL(file),
    alt: `Pratinjau ${input.name === 'ktp' ? 'KTP' : `foto ${Number(input.dataset.photoIndex) + index + 1}`}`,
  }));
  if (input.name === 'ktp') selectedKtpFile.value = files.length > 0;
  updateChecklist();
}

async function toggleEditor() {
  if (formVisible.value) {
    window.location.reload();
    return;
  }
  formVisible.value = true;
  await nextTick();
  nameInput.value?.focus();
}

function addPhoto() {
  if (visiblePhotoSlots.value < 3) visiblePhotoSlots.value += 1;
}

function applyProfile(profile) {
  const current = profile || {};
  profileData.value = current;
  fullName.value = current.name || fullName.value;
  addressFields.value?.hydrate(current);
  selectedKtpFile.value = false;
  selectedPhotoFiles.value = [];
  profileUnavailable.value = false;
  profileMessage.value = '';
  updateChecklist();
}

async function retryProfile() {
  retrying.value = true;
  try {
    const response = await fetch('/api/customer/profile');
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) {
      window.location.assign('/login?next=profile');
      return;
    }
    if (!response.ok || !Object.hasOwn(result, 'profile')) throw new Error();
    applyProfile(result.profile);
  } catch {
    profileUnavailable.value = true;
  } finally {
    retrying.value = false;
  }
}

async function saveProfile() {
  if (!(await addressFields.value.ensureSelected())) {
    profileMessage.value = 'Cari kodepos dan pilih wilayah yang sesuai sebelum menyimpan.';
    return;
  }
  const photos = selectedPhotos();
  if (photos.length > 3) {
    profileMessage.value = 'Maksimal tiga foto customer.';
    return;
  }
  if (photos.length !== 0 && photos.length !== 3) {
    profileMessage.value = 'Pilih tepat tiga foto customer.';
    return;
  }
  saving.value = true;
  profileMessage.value = 'Menyimpan profil…';
  try {
    const response = await fetch('/api/customer/profile', {
      method: 'POST',
      body: new FormData(form.value),
    });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) {
      window.location.assign('/login?next=profile');
      return;
    }
    if (!response.ok) {
      throw new Error(
        result.error === 'upload_too_large'
          ? 'Ukuran setiap file maksimal 5 MB.'
          : result.error === 'ktp_locked'
            ? 'KTP tidak dapat diganti setelah profil disetujui.'
            : result.error === 'invalid_image'
              ? 'Gunakan file JPG, PNG, atau WebP yang valid.'
              : result.error === 'upload_unavailable'
                ? 'Penyimpanan file belum tersedia. Coba lagi nanti.'
                : 'Periksa nama, alamat, kodepos, KTP, dan jumlah foto.',
      );
    }
    profileMessage.value = profileData.value?.verified
      ? 'Profil diperbarui. Status verifikasi tetap aktif.'
      : 'Profil tersimpan dan menunggu verifikasi admin.';
    window.location.reload();
  } catch (error) {
    profileMessage.value = error.message || 'Koneksi gagal. Coba lagi.';
  } finally {
    saving.value = false;
  }
}

onMounted(() => {
  updateChecklist();
  const feedback = addressFields.value?.getFeedbackElement();
  if (feedback) {
    postalObserver = new MutationObserver(updateChecklist);
    postalObserver.observe(feedback, { childList: true, characterData: true, subtree: true });
  }
});

onBeforeUnmount(() => {
  postalObserver?.disconnect();
  Object.values(filePreviews).flat().forEach((preview) => URL.revokeObjectURL(preview.src));
});
</script>

<template>
  <section class="profile-page" aria-labelledby="profile-title">
    <div class="profile-heading">
      <div>
        <p class="eyebrow">AKUN CUSTOMER</p>
        <h1 id="profile-title">Profil</h1>
      </div>
      <Button class="theme-toggle" data-theme-toggle type="button" variant="ghost" size="icon" aria-label="Aktifkan tema gelap">
        <svg class="theme-icon-moon" aria-hidden="true" viewBox="0 0 24 24"><path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.5 8.5 0 1 0 20.5 15.2Z" /></svg>
        <svg class="theme-icon-sun" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></svg>
      </Button>
    </div>

    <div v-if="showProfileStatus" class="profile-status" id="profile-status" role="status">
      <p id="profile-status-text">{{ statusText }}</p>
      <Button v-if="profileUnavailable" id="profile-retry" type="button" variant="outline" :disabled="retrying" @click="retryProfile">
        {{ retrying ? 'Memuat…' : 'Coba lagi' }}
      </Button>
    </div>

    <div class="profile-edit-action">
      <Button id="profile-edit-button" type="button" variant="outline" :disabled="profileUnavailable" @click="toggleEditor">
        {{ formVisible ? 'Batalkan' : profileData?.profile_complete ? 'Update profil' : 'Lengkapi profil' }}
      </Button>
    </div>

    <section v-if="!formVisible" id="profile-summary" class="profile-summary mt-20" aria-label="Ringkasan profil">
      <div>
        <span class="profile-label">Nama</span>
        <span data-profile-summary="name">{{ profileData?.name || props.customer.name }}</span>
      </div>
      <div>
        <span class="profile-label">Email akun</span>
        <span>{{ props.customer.email }}</span>
      </div>
      <div>
        <span class="profile-label">Alamat sesuai identitas</span>
        <span data-profile-summary="full_address">{{ profileData?.full_address || 'Belum dilengkapi' }}</span>
      </div>
      <div>
        <span class="profile-label">Wilayah</span>
        <span data-profile-summary="location">
          {{ [profileData?.village, profileData?.district, profileData?.city, profileData?.province, profileData?.postal_code].filter(Boolean).join(', ') || 'Belum dilengkapi' }}
        </span>
      </div>
      <div>
        <span class="profile-label">Foto KTP</span>
        <span data-profile-summary="ktp">{{ profileData?.has_ktp ? 'Sudah tersimpan' : 'Belum diunggah' }}</span>
      </div>
      <div>
        <span class="profile-label">Tiga foto customer</span>
        <div id="profile-saved-photos" class="saved-photos" aria-live="polite">
          <a v-for="index in Number(profileData?.photo_count) === 3 ? 3 : 0" :key="index" :href="`/api/customer/profile/photo?index=${index - 1}`" target="_blank" rel="noreferrer" :aria-label="`Buka foto customer ${index}`">
            <img :src="`/api/customer/profile/photo?index=${index - 1}`" :alt="`Foto customer ${index}`" loading="lazy" />
          </a>
        </div>
        <p v-if="Number(profileData?.photo_count) !== 3" id="profile-no-saved-photos" class="file-help">Belum ada foto tersimpan.</p>
      </div>
    </section>

    <form
      ref="form"
      id="profile-form"
      class="profile-details"
      enctype="multipart/form-data"
      :hidden="!formVisible"
      :data-has-ktp="Boolean(profileData?.has_ktp)"
      :data-photo-count="Number(profileData?.photo_count) || 0"
      :data-verified="Boolean(profileData?.verified)"
      :data-profile-unavailable="profileUnavailable"
      @input="updateChecklist"
      @change="updateChecklist"
      @submit.prevent="saveProfile"
    >
      <label for="profile-name">Nama sesuai identitas</label>
      <input id="profile-name" ref="nameInput" v-model="fullName" name="name" autocomplete="name" maxlength="120" required />
      <div>
        <span class="profile-label">Email akun</span>
        <span class="profile-email">{{ props.customer.email }}</span>
      </div>
      <CustomerAddressFields ref="addressFields" :values="addressValues" />

      <section class="profile-files" aria-labelledby="profile-files-title">
        <h2 id="profile-files-title">KTP dan foto</h2>
        <p v-if="profileData?.verified" id="profile-ktp-locked" class="file-help">KTP tidak dapat diganti setelah profil disetujui.</p>
        <div class="file-field" data-ktp-field :hidden="profileData?.verified">
          <span class="file-label">Foto KTP</span>
          <div class="file-picker-row">
            <Button as="label" for="profile-ktp" class="file-picker-button" variant="outline">{{ fileButtonLabel('ktp', 0) }}</Button>
            <input id="profile-ktp" class="profile-file-input" name="ktp" type="file" accept="image/jpeg,image/png,image/webp" :disabled="profileData?.verified" :required="!profileData?.has_ktp" @change="handleFileChange" />
            <span class="file-name" data-file-name="ktp">{{ fileNames.ktp || 'Belum ada file dipilih' }}</span>
          </div>
          <div class="file-preview" data-file-preview="ktp" :hidden="!filePreviews.ktp?.length">
            <img v-for="preview in filePreviews.ktp || []" :key="preview.src" class="file-preview-image" :src="preview.src" :alt="preview.alt" />
          </div>
          <p class="file-help" data-file-help="ktp">{{ profileData?.has_ktp ? 'KTP sudah tersimpan. Unggah file baru hanya jika ingin menggantinya.' : 'Wajib diunggah.' }}</p>
        </div>
        <div class="file-field">
          <span class="file-label">Tiga foto customer</span>
          <div id="profile-photo-inputs">
            <div v-for="index in 3" :key="index" class="photo-input-slot" :data-photo-slot="index - 1" :hidden="index > visiblePhotoSlots">
              <div class="file-picker-row">
                <Button as="label" :for="`profile-photo-${index - 1}`" class="file-picker-button" variant="outline">{{ fileButtonLabel(`photo-${index - 1}`, index - 1) }}</Button>
                <input :id="`profile-photo-${index - 1}`" class="profile-file-input" :data-file-key="`photo-${index - 1}`" :data-photo-index="index - 1" name="photos" type="file" accept="image/jpeg,image/png,image/webp" @change="handleFileChange" />
                <span class="file-name" :data-file-name="`photo-${index - 1}`">{{ fileNames[`photo-${index - 1}`] || 'Belum ada file dipilih' }}</span>
              </div>
              <div class="file-preview" :data-file-preview="`photo-${index - 1}`" :hidden="!filePreviews[`photo-${index - 1}`]?.length">
                <img v-for="preview in filePreviews[`photo-${index - 1}`] || []" :key="preview.src" class="file-preview-image" :src="preview.src" :alt="preview.alt" />
              </div>
            </div>
          </div>
          <Button id="profile-add-photo" type="button" variant="outline" :hidden="visiblePhotoSlots >= 3" @click="addPhoto">Tambah foto</Button>
          <p class="file-help" data-file-help="photos">{{ Number(profileData?.photo_count) === 3 ? 'Tiga foto sudah tersimpan. Unggah tepat tiga foto baru untuk menggantinya.' : 'Wajib mengunggah tepat tiga foto.' }}</p>
        </div>
        <p class="file-help">JPG, PNG, atau WebP; maksimal 5 MB per file. Dokumen disimpan terenkripsi dan hanya dapat ditinjau admin.</p>
      </section>

      <ul id="profile-checklist" class="profile-checklist" aria-label="Syarat verifikasi">
        <li data-check="name" :class="{ complete: checks.name }">Nama sesuai identitas</li>
        <li data-check="address" :class="{ complete: checks.address }">Alamat dan kodepos lengkap</li>
        <li data-check="ktp" :class="{ complete: checks.ktp }">Foto KTP</li>
        <li data-check="photos" :class="{ complete: checks.photos }">Foto profil 3 dari 3</li>
      </ul>
      <Button type="submit" class="h-11 w-full rounded-full" :disabled="submitDisabled">
        {{ saving ? 'Menyimpan…' : 'Simpan dan ajukan verifikasi' }}
      </Button>
      <p id="profile-requirements" class="file-help" role="status" aria-live="polite">{{ requirementsText }}</p>
      <p id="profile-message" role="status" aria-live="polite">{{ profileMessage }}</p>
    </form>
  </section>
</template>

<style scoped src="../../styles/customer-profile.css"></style>
