import type { DefineAPI, SDK } from "caido:plugin";

import { createSettingsStore } from "./services/settingsStore";
import { createScopeSync } from "./services/scopeSync";
import { createTrafficForwarder } from "./services/trafficForwarder";
import type { DeepBountySettings } from "./types";
import type { Result } from "./types";

export type { DeepBountySettings, Result } from "./types";

/**
 * Retrieves current DeepBounty settings
 */
const getSettings = async (
	sdk: SDK,
	store: ReturnType<typeof createSettingsStore>
): Promise<Result<DeepBountySettings>> => {
	return store.get(sdk);
};

/**
 * Updates DeepBounty settings
 */
const setSettings = async (
	sdk: SDK,
	store: ReturnType<typeof createSettingsStore>,
	settings: DeepBountySettings
): Promise<Result<void>> => {
	return store.set(sdk, settings);
};

/**
 * Public API exposed to the frontend
 */
export type API = DefineAPI<{
	getSettings: (sdk: SDK) => Promise<Result<DeepBountySettings>>;
	setSettings: (
		sdk: SDK,
		settings: DeepBountySettings
	) => Promise<Result<void>>;
}>;

/**
 * Plugin initialization entry point
 * Sets up services and registers API endpoints
 *
 * @param sdk - Caido SDK instance
 */
export function init(sdk: SDK<API>) {
	sdk.console.log("[DeepBounty] Initializing plugin...");

	// Initialize services
	const store = createSettingsStore();
	const scopeSync = createScopeSync(store);
	const forwarder = createTrafficForwarder(store, scopeSync);

	// Start background services
	scopeSync.start(sdk);
	forwarder.start(sdk);

	sdk.console.log("[DeepBounty] Plugin initialized successfully");

	// Register API endpoints for frontend

	sdk.api.register("getSettings", (sdkInstance: SDK) =>
		getSettings(sdkInstance, store)
	);
	sdk.api.register(
		"setSettings",
		(sdkInstance: SDK, settings: DeepBountySettings) =>
			setSettings(sdkInstance, store, settings)
	);
}
