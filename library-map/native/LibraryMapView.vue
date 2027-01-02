<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Permission } from "@bookorbit/types";
import { usePermissions } from "@/features/auth/composables/usePermissions";
import { api, onAuthRecovered } from "@/lib/api";
import { createDiscoverySource } from "./native-adapter.mjs";
import { mountLibraryMap, type LibraryMapController } from "./widget.mjs";

const { hasPermission } = usePermissions();
const host = ref<HTMLElement | null>(null);
const route = useRoute();
const router = useRouter();
let focusedId: number | string | undefined;
let controller: LibraryMapController | undefined;
let stopRecovery: (() => void) | undefined;

function queryBook(): number | undefined {
  const id = Number(route.query.book);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

function showDetails(id: number): void {
  void router.push({ name: "book-detail", params: { bookId: id } });
}

function focusBook(id: number | string): void {
  focusedId = id;
  if (typeof id === "string") {
    if (route.query.book !== undefined) {
      const query = { ...route.query };
      delete query.book;
      void router.replace({ query });
    }
    return;
  }
  if (queryBook() !== id)
    void router.replace({ query: { ...route.query, book: String(id) } });
}

function mount(): void {
  controller?.dispose();
  if (!host.value) return;
  controller = mountLibraryMap(host.value, {
    source: createDiscoverySource(api, {
      allowExternal: hasPermission(Permission.DiscoverExternal),
    }),
    initialId: queryBook(),
    onDetails: showDetails,
    onFocus: focusBook,
  });
}

onMounted(() => {
  mount();
  stopRecovery = onAuthRecovered(mount);
});

watch(
  () => route.query.book,
  (value, previous) => {
    if (value !== previous && queryBook() && queryBook() !== focusedId)
      controller?.select(queryBook()!, false);
  },
);

onBeforeUnmount(() => {
  stopRecovery?.();
  controller?.dispose();
});
</script>

<template>
  <section ref="host" class="min-w-0 flex-1" aria-label="Library Map" />
</template>
