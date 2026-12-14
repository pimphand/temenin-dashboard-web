<script setup>
import { onMounted, ref } from 'vue';
import { Button } from '../ui/button';
import {
  ensureAddressSelected,
  hydrateAddressFields,
  initAddressFields,
} from '../../lib/address-fields.js';

const props = defineProps({
  values: { type: Object, default: () => ({}) },
});

const fields = ref(null);

function hydrate(values) {
  hydrateAddressFields(fields.value, values);
}

function ensureSelected() {
  return ensureAddressSelected(fields.value);
}

function getValue(field) {
  return fields.value?.querySelector(`[data-address-field="${field}"]`)?.value || '';
}

function getPostalCode() {
  return fields.value?.querySelector('[data-postal-code]')?.value || '';
}

function getFeedbackElement() {
  return fields.value?.querySelector('[data-postal-code-feedback]') || null;
}

defineExpose({ ensureSelected, getFeedbackElement, getPostalCode, getValue, hydrate });

onMounted(() => {
  initAddressFields(fields.value);
  hydrate(props.values);
});
</script>

<template>
  <fieldset ref="fields" class="address-fields" data-address-fields data-lookup-url="/api/customer/postal-code">
    <legend>Alamat sesuai identitas</legend>
    <label for="profile-address-full-address">
      Alamat lengkap
      <textarea
        id="profile-address-full-address"
        name="full_address"
        data-address-field="full_address"
        rows="3"
        maxlength="500"
        autocomplete="street-address"
        placeholder="Nama jalan, nomor rumah, RT/RW, dan patokan"
        required
      >{{ props.values.full_address || '' }}</textarea>
    </label>
    <div class="postal-code-row">
      <label for="profile-address-postal-code">
        Kodepos
        <input
          id="profile-address-postal-code"
          name="postal_code"
          data-postal-code
          type="text"
          inputmode="numeric"
          pattern="[0-9]{5}"
          maxlength="5"
          autocomplete="postal-code"
          placeholder="63117"
          :value="props.values.postal_code || ''"
          required
        />
      </label>
      <Button id="profile-address-postal-code-lookup" data-postal-code-lookup type="button" variant="outline">
        Cari wilayah
      </Button>
    </div>
    <label data-village-choice-field hidden>
      Pilih kelurahan sesuai alamat
      <select data-village-choice>
        <option value="">Pilih kelurahan</option>
      </select>
    </label>
    <div class="location-fields">
      <label v-for="field in ['province', 'city', 'district', 'village']" :key="field" :for="`profile-address-${field}`">
        {{ field === 'province' ? 'Provinsi' : field === 'city' ? 'Kota/Kabupaten' : field === 'district' ? 'Kecamatan' : 'Kelurahan' }}
        <input
          :id="`profile-address-${field}`"
          :name="field"
          :data-address-field="field"
          type="text"
          :value="props.values[field] || ''"
          readonly
          required
        />
      </label>
    </div>
    <p class="helper" data-postal-code-feedback role="status" aria-live="polite"></p>
  </fieldset>
</template>

<style scoped>
.address-fields {
  display: grid;
  grid-column: 1 / -1;
  gap: 12px;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--muted);
}
.address-fields legend { margin-left: 6px; padding: 0 8px; background: var(--muted); font-size: var(--type-body-lg); font-weight: 700; line-height: 1.35; }
.address-fields label { display: grid; gap: 7px; font-size: var(--type-label); font-weight: 700; }
.address-fields input,
.address-fields textarea,
.address-fields select {
  width: 100%;
  min-height: 46px;
  padding: 10px 12px;
  border: 1px solid var(--input);
  border-radius: 10px;
  background: var(--background);
  color: var(--foreground);
  font: inherit;
}
.address-fields textarea { resize: vertical; }
.address-fields input[readonly] { border-color: var(--border); color: var(--muted-foreground); background: var(--secondary); cursor: not-allowed; }
.postal-code-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: 10px;
}
.postal-code-row :deep(button) { min-height: 46px; }
.location-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.helper { font-size: var(--type-meta); font-weight: 400; line-height: 1.45; }
@media (max-width: 540px) {
  .postal-code-row, .location-fields { grid-template-columns: 1fr; }
  .postal-code-row :deep(button) { justify-self: start; }
}
</style>
