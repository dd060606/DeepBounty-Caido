import type { SDK } from "caido:plugin";

import {
	defaultSettings,
	type DeepBountySettings,
	type Result,
} from "../types";

// Key used to store settings in the database
const SETTINGS_KEY = "settings";

/**
 * Ensures the key-value table exists in the database
 * Creates table if it doesn't exist
 *
 * @param sdk - Caido SDK instance
 */
const ensureTable = async (sdk: SDK) => {
	const db = await sdk.meta.db();
	await db.exec(
		"CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
	);
};

/**
 * Safely deserializes settings JSON with validation and fallback to defaults
 *
 * @param raw - Raw JSON string from database
 * @returns Result containing validated settings or defaults
 */
const deserializeSettings = (raw: string): Result<DeepBountySettings> => {
	try {
		const parsed = JSON.parse(raw) as Partial<DeepBountySettings>;

		const serverUrl =
			typeof parsed.serverUrl === "string"
				? parsed.serverUrl
				: defaultSettings.serverUrl;
		const apiKey =
			typeof parsed.apiKey === "string"
				? parsed.apiKey
				: defaultSettings.apiKey;

		return { kind: "Ok", value: { serverUrl, apiKey } };
	} catch {
		return { kind: "Ok", value: defaultSettings };
	}
};

/**
 * Creates a persistent settings store using Caido's database
 * Provides get/set operations for DeepBounty configuration
 */
export const createSettingsStore = () => {
	/**
	 * Retrieves current settings from database
	 * Returns defaults if no settings are stored
	 *
	 * @param sdk - Caido SDK instance
	 * @returns Result containing settings
	 */
	const get = async (sdk: SDK): Promise<Result<DeepBountySettings>> => {
		await ensureTable(sdk);
		const db = await sdk.meta.db();
		const stmt = await db.prepare("SELECT value FROM kv WHERE key = ?");
		const row = await stmt.get<{ value: string }>(SETTINGS_KEY);
		if (row === undefined) {
			return { kind: "Ok", value: defaultSettings };
		}
		const result = deserializeSettings(row.value);
		return result;
	};

	/**
	 * Saves settings to database with validation
	 * Requires server URL to be non-empty
	 *
	 * @param sdk - Caido SDK instance
	 * @param settings - Settings to save
	 * @returns Result indicating success or validation error
	 */
	const set = async (
		sdk: SDK,
		settings: DeepBountySettings
	): Promise<Result<void>> => {
		const normalized: DeepBountySettings = {
			serverUrl: settings.serverUrl,
			apiKey: settings.apiKey,
		};

		if (normalized.serverUrl.trim().length === 0) {
			sdk.console.warn(
				`[SettingsStore] Cannot save - server URL is required`
			);
			return { kind: "Error", error: "Server URL is required" };
		}

		await ensureTable(sdk);
		const db = await sdk.meta.db();
		const stmt = await db.prepare(
			"INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
		);
		await stmt.run(SETTINGS_KEY, JSON.stringify(normalized));
		return { kind: "Ok", value: undefined };
	};

	return { get, set };
};
