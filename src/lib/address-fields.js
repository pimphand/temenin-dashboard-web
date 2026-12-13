const controllers = new WeakMap();
const LOCATION_FIELDS = ['province', 'city', 'district', 'village'];

export function initAddressFields(root = document) {
  const fields = root.matches?.('[data-address-fields]')
    ? [root]
    : root.querySelectorAll('[data-address-fields]');
  for (const element of fields) {
    if (controllers.has(element)) continue;
    const postalCode = element.querySelector('[data-postal-code]');
    const lookupButton = element.querySelector('[data-postal-code-lookup]');
    const feedback = element.querySelector('[data-postal-code-feedback]');
    const villageField = element.querySelector('[data-village-choice-field]');
    const villageChoice = element.querySelector('[data-village-choice]');
    const addressInputs = Object.fromEntries(
      LOCATION_FIELDS.map((field) => [field, element.querySelector(`[data-address-field="${field}"]`)]),
    );
    let locations = [];
    let selectedLocation = null;
    let controller = null;
    let lookupTimer;

    function clearLocation() {
      selectedLocation = null;
      for (const input of Object.values(addressInputs)) input.value = '';
      villageField.hidden = true;
      villageChoice.required = false;
      villageChoice.replaceChildren(new Option('Pilih kelurahan', ''));
      postalCode.setCustomValidity('');
    }

    function selectLocation(location) {
      selectedLocation = location;
      for (const field of LOCATION_FIELDS) addressInputs[field].value = location[field];
      postalCode.setCustomValidity('');
    }

    async function lookup() {
      const code = postalCode.value.trim();
      if (!/^\d{5}$/.test(code)) {
        postalCode.setCustomValidity('Masukkan kodepos 5 digit.');
        postalCode.reportValidity();
        return;
      }
      controller?.abort();
      const current = new AbortController();
      controller = current;
      locations = [];
      clearLocation();
      villageField.hidden = true;
      feedback.textContent = 'Mencari wilayah…';
      lookupButton.disabled = true;
      try {
        const response = await fetch(element.dataset.lookupUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ postal_code: code }),
          signal: current.signal,
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || postalCode.value.trim() !== code) {
          if (!current.signal.aborted) throw new Error('postal_code_unavailable');
          return;
        }
        locations = Array.isArray(result.locations) ? result.locations : [];
        if (!locations.length) {
          postalCode.setCustomValidity('Kodepos tidak ditemukan. Periksa kembali kodepos.');
          feedback.textContent = 'Wilayah untuk kodepos ini tidak ditemukan.';
        } else if (locations.length === 1) {
          selectLocation(locations[0]);
          feedback.textContent = 'Wilayah ditemukan dan terisi otomatis.';
        } else {
          villageChoice.replaceChildren(new Option('Pilih kelurahan', ''));
          locations.forEach((location, index) => {
            villageChoice.add(new Option(
              `${location.village} — ${location.district}, ${location.city}, ${location.province}`,
              String(index),
            ));
          });
          villageField.hidden = false;
          villageChoice.required = true;
          feedback.textContent = `Ditemukan ${locations.length} wilayah. Pilih kelurahan yang sesuai.`;
        }
      } catch {
        if (!current.signal.aborted) {
          feedback.textContent = 'Pencarian kodepos gagal. Coba lagi.';
          postalCode.setCustomValidity('Cari wilayah untuk kodepos ini sebelum mengirim formulir.');
        }
      } finally {
        if (controller === current) {
          controller = null;
          lookupButton.disabled = false;
        }
      }
    }

    function hydrate(values = {}) {
      clearTimeout(lookupTimer);
      controller?.abort();
      controller = null;
      lookupButton.disabled = false;
      locations = [];
      for (const [field, input] of Object.entries(addressInputs)) {
        input.value = typeof values[field] === 'string' ? values[field] : '';
      }
      element.querySelector('[data-address-field="full_address"]').value = values.full_address || '';
      postalCode.value = typeof values.postal_code === 'string' ? values.postal_code : '';
      const complete = LOCATION_FIELDS.every((field) => addressInputs[field].value);
      selectedLocation = complete ? {
        postal_code: postalCode.value,
        ...Object.fromEntries(LOCATION_FIELDS.map((field) => [field, addressInputs[field].value])),
      } : null;
      villageField.hidden = true;
      villageChoice.required = false;
      postalCode.setCustomValidity('');
      feedback.textContent = '';
    }

    async function ensureSelected() {
      if (selectedLocation && selectedLocation.postal_code === postalCode.value.trim()) return true;
      if (locations.length > 1) {
        villageChoice.reportValidity();
        return false;
      }
      await lookup();
      if (!selectedLocation) {
        if (locations.length > 1) villageChoice.reportValidity();
        else postalCode.reportValidity();
      }
      return Boolean(selectedLocation);
    }

    postalCode.addEventListener('input', () => {
      postalCode.value = postalCode.value.replace(/\D/g, '').slice(0, 5);
      clearTimeout(lookupTimer);
      controller?.abort();
      controller = null;
      lookupButton.disabled = false;
      locations = [];
      clearLocation();
      feedback.textContent = '';
      if (/^\d{5}$/.test(postalCode.value)) lookupTimer = setTimeout(lookup, 350);
    });
    lookupButton.addEventListener('click', lookup);
    villageChoice.addEventListener('change', () => {
      const location = locations[Number(villageChoice.value)];
      if (location) {
        selectLocation(location);
        feedback.textContent = 'Wilayah dipilih.';
      } else clearLocation();
    });
    element.addEventListener('temenin:address-hydrate', (event) => hydrate(event.detail));
    controllers.set(element, { hydrate, ensureSelected });
  }
}

export function hydrateAddressFields(root, values) {
  controllers.get(root)?.hydrate(values);
}

export function ensureAddressSelected(root) {
  return controllers.get(root)?.ensureSelected() ?? Promise.resolve(false);
}
