<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { ClipboardList, BookOpen, LogOut, Settings, Tags, UsersRound } from '@lucide/vue';
import { Button } from '@/components/ui/button';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from '@/components/ui/sidebar';

const props = defineProps({
  admin: { type: Object, required: true },
  activePath: { type: String, required: true },
});
const currentPath = ref(props.activePath);
const loggingOut = ref(false);
const logoutError = ref('');
const { isMobile, setOpenMobile, toggleSidebar } = useSidebar();
const sections = [
  {
    title: 'Katalog',
    items: [
      { title: 'Layanan', href: '/admin/layanan', icon: Tags },
      { title: 'Talent', href: '/admin/mitra', icon: UsersRound },
      { title: 'Pendaftaran Talent', href: '/admin/pendaftaran-talent', icon: ClipboardList },
    ],
  },
  {
    title: 'Operasional',
    items: [
      { title: 'Pesanan', href: '/admin/pesanan', icon: ClipboardList },
      { title: 'Keuangan', href: '/admin/keuangan', icon: BookOpen },
      { title: 'Pengaturan Fee', href: '/admin/pengaturan-fee', icon: Settings },
    ],
  },
  {
    title: 'Akun',
    items: [
      { title: 'Customer', href: '/admin/customer', icon: UsersRound },
    ],
  },
];

function syncPath() {
  currentPath.value = window.location.pathname;
}

function navigate() {
  if (isMobile.value) setOpenMobile(false);
}

function handleSidebarToggle() {
  toggleSidebar();
}

async function logout() {
  if (loggingOut.value) return;
  loggingOut.value = true;
  logoutError.value = '';
  try {
    const response = await fetch('/api/auth/admin/logout', { method: 'POST' });
    if (response.ok) window.location.assign('/admin/login');
    else logoutError.value = 'Tidak dapat mengakhiri sesi. Coba lagi.';
  } catch {
    logoutError.value = 'Koneksi terputus. Coba lagi.';
  } finally {
    loggingOut.value = false;
  }
}

onMounted(() => {
  syncPath();
  window.addEventListener('popstate', syncPath);
  window.addEventListener('temenin:toggle-sidebar', handleSidebarToggle);
});

onBeforeUnmount(() => {
  window.removeEventListener('popstate', syncPath);
  window.removeEventListener('temenin:toggle-sidebar', handleSidebarToggle);
});
</script>

<template>
  <Sidebar id="admin-sidebar" collapsible="icon" variant="sidebar">
    <SidebarHeader class="p-2">
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton size="lg" class="cursor-default">
            <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
              <svg aria-hidden="true" class="size-4" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.9-10-9.3C.4 8.6 2.3 4.5 6.2 4.5c2.2 0 3.9 1.2 5.8 3.4 1.9-2.2 3.6-3.4 5.8-3.4 3.9 0 5.8 4.1 4.2 7.2C19.5 16.1 12 21 12 21z" /></svg>
            </span>
            <span class="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
              <span class="truncate font-semibold">Temenin</span>
              <span class="truncate text-xs text-muted-foreground">Admin Console</span>
            </span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarHeader>

    <SidebarSeparator />

    <SidebarContent>
      <SidebarGroup v-for="section in sections" :key="section.title">
        <SidebarGroupLabel>{{ section.title }}</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem v-for="item in section.items" :key="item.href">
              <SidebarMenuButton
                as="a"
                :href="item.href"
                :tooltip="item.title"
                :is-active="item.exact ? currentPath === item.href : currentPath === item.href || currentPath.startsWith(item.href + '/')"
                @click="navigate"
              >
                <component :is="item.icon" aria-hidden="true" />
                <span>{{ item.title }}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>

    <SidebarFooter class="border-t border-sidebar-border">
      <p v-if="logoutError" class="px-2 text-xs text-destructive" role="status">{{ logoutError }}</p>
      <div class="flex min-w-0 items-center gap-2">
        <SidebarMenu class="min-w-0 flex-1">
          <SidebarMenuItem>
            <SidebarMenuButton as="div" size="lg" class="h-auto cursor-default">
              <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-semibold">
                {{ (props.admin.name || props.admin.email).slice(0, 1).toUpperCase() }}
              </span>
              <span class="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                <span class="truncate font-medium">{{ props.admin.name || 'Admin' }}</span>
                <span class="truncate text-xs text-muted-foreground">{{ props.admin.email }}</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Keluar dari akun admin"
          :disabled="loggingOut"
          @click="logout"
        >
          <LogOut aria-hidden="true" />
        </Button>
      </div>
    </SidebarFooter>

    <SidebarRail />
  </Sidebar>
</template>
