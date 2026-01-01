import { Classic } from "@caido/primevue";
import PrimeVue from "primevue/config";
import { createApp } from "vue";

import { SDKPlugin } from "./plugins/sdk";
import "./styles/index.css";
import type { FrontendSDK } from "./types";
import App from "./views/App.vue";

/**
 * Frontend plugin entry point
 * Initializes Vue app, configures UI components, and registers navigation
 *
 * @param sdk - Caido Frontend SDK instance
 */
export const init = (sdk: FrontendSDK) => {
	const app = createApp(App);

	// Configure PrimeVue component library with unstyled mode
	app.use(PrimeVue, {
		unstyled: true,
		pt: Classic,
	});

	// Inject the SDK for use in components
	app.use(SDKPlugin, sdk);

	// Create root element for the plugin UI
	const root = document.createElement("div");
	Object.assign(root.style, {
		height: "100%",
		width: "100%",
	});

	// Set unique ID to prevent styling conflicts with other plugins
	root.id = `plugin--deepbounty-caido`;

	// Mount Vue app to the root element
	app.mount(root);

	// Register page in Caido's navigation
	sdk.navigation.addPage("/deepbounty", {
		body: root,
		onEnter: () => {
			// Settings are loaded by App.vue on mount
		},
	});

	// Register sidebar item for easy access
	sdk.sidebar.registerItem("DeepBounty", "/deepbounty", {
		icon: "fas fa-bug",
	});
};
