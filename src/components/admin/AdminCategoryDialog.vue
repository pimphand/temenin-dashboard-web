<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { adminRequest } from '@/lib/admin-ui.js'

type Category = { id: string, name: string, color: string, foreground: string, display_order: number }

const open = ref(false)
const editingId = ref('')
const saving = ref(false)
const errorMessage = ref('')
const values = ref({ id: '', name: '', color: '#EFF6FF', foreground: '#2563EB', display_order: '1' })

function resetForm() {
  editingId.value = ''
  values.value = { id: '', name: '', color: '#EFF6FF', foreground: '#2563EB', display_order: '1' }
  errorMessage.value = ''
}

function editCategory(event: Event) {
  const category = (event as CustomEvent<Category>).detail
  if (!category?.id) return
  editingId.value = category.id
  values.value = {
    id: category.id,
    name: category.name,
    color: category.color,
    foreground: category.foreground,
    display_order: String(category.display_order),
  }
  errorMessage.value = ''
  open.value = true
}

async function saveCategory() {
  if (saving.value) return
  saving.value = true
  errorMessage.value = ''
  const id = editingId.value
  try {
    await adminRequest(id ? `/api/admin/categories/${encodeURIComponent(id)}` : '/api/admin/categories', id ? 'PATCH' : 'POST', {
      ...values.value,
      display_order: Number(values.value.display_order),
    })
    open.value = false
    resetForm()
    window.dispatchEvent(new CustomEvent('temenin:category-saved'))
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Kategori belum tersimpan. Coba lagi.'
  } finally {
    saving.value = false
  }
}

onMounted(() => window.addEventListener('temenin:open-category', editCategory))
</script>

<template>
  <Dialog v-model:open="open">
    <DialogTrigger as-child>
      <Button type="button" @click="resetForm">Tambah kategori</Button>
    </DialogTrigger>
    <DialogContent class="max-h-[90vh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>{{ editingId ? 'Edit kategori' : 'Tambah kategori' }}</DialogTitle>
        <DialogDescription>Isi informasi kategori layanan.</DialogDescription>
      </DialogHeader>
      <form class="grid grid-cols-1 gap-4 sm:grid-cols-2" @submit.prevent="saveCategory">
        <label>ID kategori<input v-model="values.id" required maxlength="40" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="contoh: teman-makan" :disabled="Boolean(editingId)" /></label>
        <label>Nama<input v-model="values.name" required maxlength="80" /></label>
        <label>Warna latar<input v-model="values.color" type="color" required /></label>
        <label>Warna teks<input v-model="values.foreground" type="color" required /></label>
        <label>Urutan<input v-model="values.display_order" type="number" min="1" max="32767" required /></label>
        <p v-if="errorMessage" class="col-span-full text-sm text-destructive" role="alert">{{ errorMessage }}</p>
        <DialogFooter class="col-span-full">
          <DialogClose as-child>
            <Button type="button" variant="outline" :disabled="saving">Batal</Button>
          </DialogClose>
          <Button type="submit" :disabled="saving">{{ saving ? 'Menyimpan…' : 'Simpan kategori' }}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
