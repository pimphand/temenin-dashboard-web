<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const current = ref(null);
const open = ref(false);

function finish(confirmed) {
  if (!current.value) return;
  const { id } = current.value;
  current.value = null;
  open.value = false;
  window.dispatchEvent(new CustomEvent('temenin:delete-confirmed', { detail: { id, confirmed } }));
}

function requestConfirmation(event) {
  const next = event.detail;
  if (!next || typeof next.id !== 'string' || typeof next.title !== 'string' || typeof next.description !== 'string') return;
  finish(false);
  current.value = next;
  open.value = true;
}

function onOpenChange(value) {
  open.value = value;
  if (!value) finish(false);
}

function confirm() {
  finish(true);
}

onMounted(() => {
  window.addEventListener('temenin:request-delete-confirm', requestConfirmation);
  window.temeninDeleteConfirmReady = true;
  window.dispatchEvent(new Event('temenin:delete-confirm-ready'));
});
onBeforeUnmount(() => {
  window.removeEventListener('temenin:request-delete-confirm', requestConfirmation);
  finish(false);
});
</script>

<template>
  <AlertDialog :open="open" @update:open="onOpenChange">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ current?.title || 'Konfirmasi penghapusan' }}</AlertDialogTitle>
        <AlertDialogDescription>{{ current?.description || 'Tindakan ini tidak dapat dibatalkan.' }}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Batal</AlertDialogCancel>
        <AlertDialogAction variant="destructive" @select="confirm">Hapus</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
