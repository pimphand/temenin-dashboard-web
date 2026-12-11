<script setup>
import { SidebarProvider } from '@/components/ui/sidebar';
import AdminSidebarContents from './AdminSidebarContents.vue';

defineProps({
  admin: { type: Object, required: true },
  activePath: { type: String, required: true },
});
</script>

<template>
  <SidebarProvider class="min-h-svh w-auto shrink-0">
    <AdminSidebarContents :admin="admin" :active-path="activePath" />
  </SidebarProvider>
</template>
