<script setup lang="ts">
import Button from "primevue/button";
import Card from "primevue/card";
import Checkbox from "primevue/checkbox";
import InputText from "primevue/inputtext";
import { computed, onMounted, ref } from "vue";

import { useSDK } from "@/plugins/sdk";
import type { DeepBountySettings } from "backend";

// Get SDK instance for backend communication
const sdk = useSDK();

// UI state
const isLoading = ref(true);

// Settings form fields
const serverUrl = ref("http://localhost:3000");
const apiKey = ref("");

// Validate that required fields are filled
const canSave = computed(() => {
	return serverUrl.value.trim().length > 0;
});

/**
 * Loads current settings from backend
 */
const loadSettings = async (): Promise<void> => {
	isLoading.value = true;
	const result = await sdk.backend.getSettings();
	if (result.kind === "Error") {
		sdk.window.showToast(result.error, { variant: "error" });
		isLoading.value = false;
		return;
	}

	serverUrl.value = result.value.serverUrl;
	apiKey.value = result.value.apiKey;
	isLoading.value = false;
};

/**
 * Saves current form values to backend
 */
const onSave = async (): Promise<void> => {
	const settings: DeepBountySettings = {
		serverUrl: serverUrl.value,
		apiKey: apiKey.value,
	};

	const result = await sdk.backend.setSettings(settings);
	if (result.kind === "Error") {
		sdk.window.showToast(result.error, { variant: "error" });
		return;
	}

	sdk.window.showToast("Settings saved", { variant: "success" });
};

// Load settings when component mounts
onMounted(() => {
	void loadSettings();
});
</script>

<template>
	<div class="h-full p-4">
		<Card
			class="h-full"
			:pt="{
				body: { class: 'h-full p-0' },
				content: { class: 'h-full flex flex-col p-4 gap-4' },
			}"
		>
			<template #content>
				<div class="flex flex-col gap-2 max-w-2xl">
					<label class="text-sm text-surface-300">Server URL</label>
					<InputText
						v-model="serverUrl"
						:disabled="isLoading"
						placeholder="https://deepbounty.mydomain.com"
					/>
					<div class="text-xs text-surface-500">
						Used for `/scope`, `/scope/version`, and `/ingest`.
					</div>
				</div>

				<div class="flex flex-col gap-2 max-w-2xl">
					<label class="text-sm text-surface-300">API Key</label>
					<InputText
						v-model="apiKey"
						:disabled="isLoading"
						type="password"
						placeholder="Bearer token"
					/>
					<div class="text-xs text-surface-500">
						Sent as `Authorization: Bearer &lt;key&gt;`.
					</div>
				</div>

				<div class="flex gap-2">
					<Button
						label="Save"
						:disabled="isLoading || !canSave"
						@click="onSave"
					/>
					<Button
						label="Reload"
						severity="secondary"
						:disabled="isLoading"
						@click="loadSettings"
					/>
				</div>
			</template>
		</Card>
	</div>
</template>
