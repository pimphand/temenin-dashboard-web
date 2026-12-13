<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { adminOrderStatuses, isFinalOrderStatus, orderStatusLabels } from '@/lib/order-status.js'
import { adminRequest } from '@/lib/admin-ui.js'

type OrderStatusRequest = { id: string, status: string }
type StatusDialogWindow = Window & {
  temeninOrderStatusDialogReady?: boolean,
  temeninPendingOrderStatus?: OrderStatusRequest,
}

const open = ref(false)
const order = ref<OrderStatusRequest | null>(null)
const status = ref('')
const saving = ref(false)
const errorMessage = ref('')
const availableStatuses = computed(() => order.value?.status === 'berjalan'
  ? adminOrderStatuses.filter((value) => ['selesai', 'ditolak_admin'].includes(value))
  : adminOrderStatuses)

function handleOpen(event: Event) {
  const detail = (event as CustomEvent<OrderStatusRequest>).detail
  if (!detail?.id || isFinalOrderStatus(detail.status)) return
  order.value = { id: detail.id, status: detail.status }
  status.value = detail.status
  errorMessage.value = ''
  open.value = true
}

async function saveStatus() {
  if (!order.value || saving.value || status.value === order.value.status) return
  saving.value = true
  errorMessage.value = ''
  try {
    await adminRequest('/api/admin/orders/' + encodeURIComponent(order.value.id), 'PATCH', { status: status.value })
    window.dispatchEvent(new CustomEvent('temenin:order-status-saved', {
      detail: { id: order.value.id, status: status.value },
    }))
    open.value = false
  } catch (error) {
    errorMessage.value = error instanceof Error && error.message !== 'Failed to fetch'
      ? error.message
      : 'Status belum tersimpan. Periksa koneksi lalu coba lagi.'
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  window.addEventListener('temenin:open-order-status', handleOpen)
  const appWindow = window as StatusDialogWindow
  appWindow.temeninOrderStatusDialogReady = true
  if (appWindow.temeninPendingOrderStatus) {
    handleOpen(new CustomEvent('temenin:open-order-status', { detail: appWindow.temeninPendingOrderStatus }))
    appWindow.temeninPendingOrderStatus = undefined
  }
})
onBeforeUnmount(() => {
  window.removeEventListener('temenin:open-order-status', handleOpen)
  const appWindow = window as StatusDialogWindow
  appWindow.temeninOrderStatusDialogReady = false
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Ubah status pesanan</DialogTitle>
        <DialogDescription v-if="order">Pesanan {{ order.id }} · saat ini {{ orderStatusLabels[order.status] || 'Status tidak dikenal' }}</DialogDescription>
      </DialogHeader>
      <form class="grid gap-4" @submit.prevent="saveStatus">
        <label for="new-order-status" class="grid gap-2 text-sm font-medium">
          Status baru
          <select id="new-order-status" v-model="status" :disabled="saving" class="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm">
            <option v-if="order?.status === 'berjalan'" value="berjalan" disabled>Berjalan · menunggu admin menyelesaikan</option>
            <option v-for="value in availableStatuses" :key="value" :value="value">{{ orderStatusLabels[value] }}</option>
          </select>
        </label>
        <p class="text-sm text-muted-foreground">Status selesai, ditolak, dan dibatalkan bersifat final.</p>
        <p v-if="errorMessage" class="text-sm text-destructive" role="alert">{{ errorMessage }}</p>
        <DialogFooter>
          <DialogClose as-child>
            <Button type="button" variant="outline" class="min-h-11" :disabled="saving">Batal</Button>
          </DialogClose>
          <Button type="submit" class="min-h-11" :disabled="saving || status === order?.status">
            {{ saving ? 'Menyimpan…' : 'Simpan status' }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
