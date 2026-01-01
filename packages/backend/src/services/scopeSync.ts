import { RequestSpec, type Response } from "caido:utils";
import type { SDK } from "caido:plugin";

import type { DeepBountySettings, Result } from "../types";
import { defaultSettings } from "../types";
import type { createSettingsStore } from "./settingsStore";
import {
	mapMimeFromContentType,
	normalizeBaseUrl,
	parseJsonBody,
} from "../utils/http";
import { parseHostnameFromUrl } from "../utils/url";

/**
 * Internal state tracking the current scope configuration
 */
type ScopeState = {
	version: number; // Version number from DeepBounty server
	exactScopes: Set<string>; // Exact domain matches (e.g., "example.com")
	wildcardSuffixes: string[]; // Wildcard patterns (e.g., "example.com" for "*.example.com")
};

/**
 * Response structure from /scope endpoint
 */
type ScopeResponse = {
	version: number;
	subdomains: string[];
};

/**
 * Response structure from /scope/version endpoint
 */
type ScopeVersionResponse = {
	version: number;
};

/**
 * Processes scope data from server into optimized lookup structures
 * Separates exact matches from wildcard patterns for efficient checking
 *
 * @param scope - Raw scope response from DeepBounty server
 * @returns Optimized scope state for fast hostname matching
 */
const buildScopeState = (scope: ScopeResponse): ScopeState => {
	const exactScopes = new Set<string>();
	const wildcardSuffixes: string[] = [];

	for (const subdomain of scope.subdomains) {
		// Convert wildcard patterns (*.example.com) to suffix format (.example.com)
		if (subdomain.startsWith("*.")) {
			wildcardSuffixes.push(subdomain.slice(2));
			continue;
		}
		exactScopes.add(subdomain);
	}

	return {
		version: scope.version,
		exactScopes,
		wildcardSuffixes,
	};
};

/**
 * Creates the scope synchronization service that maintains an up-to-date
 * list of in-scope domains from the DeepBounty server
 */
export const createScopeSync = (
	store: ReturnType<typeof createSettingsStore>
) => {
	let state: ScopeState = {
		version: -1,
		exactScopes: new Set<string>(),
		wildcardSuffixes: [],
	};

	/**
	 * Checks if a hostname matches any scope rule (exact or wildcard)
	 * @param host - Hostname to check (e.g., "api.example.com")
	 * @returns true if hostname is in scope
	 */
	const isHostInScope = (host: string): boolean => {
		// Check exact matches first (faster)
		if (state.exactScopes.has(host)) {
			return true;
		}

		// Check wildcard patterns (e.g., *.example.com matches api.example.com)
		for (const suffix of state.wildcardSuffixes) {
			if (host === suffix) {
				return true;
			}
			if (host.endsWith(`.${suffix}`)) {
				return true;
			}
		}
		return false;
	};

	/**
	 * Checks if a full URL's hostname is in scope
	 * @param url - Full URL to check
	 * @returns true if URL's hostname is in scope
	 */
	const isUrlInScope = (url: string): boolean => {
		const host = parseHostnameFromUrl(url);
		if (host === undefined) {
			return false;
		}
		return isHostInScope(host);
	};

	/**
	 * Retrieves current settings from store, falling back to defaults on error
	 * @param sdk - Caido SDK instance
	 * @returns Current or default settings
	 */
	const getSettingsOrDefault = async (
		sdk: SDK
	): Promise<DeepBountySettings> => {
		const res = await store.get(sdk);
		if (res.kind === "Error") {
			return defaultSettings;
		}
		return res.value;
	};

	/**
	 * Fetches the current scope version from the DeepBounty server
	 * Used to determine if local scope cache needs updating
	 *
	 * @param sdk - Caido SDK instance
	 * @param settings - Current DeepBounty settings
	 * @returns Result containing version number or error
	 */
	const getRemoteScopeVersion = async (
		sdk: SDK,
		settings: DeepBountySettings
	): Promise<Result<number>> => {
		const base = normalizeBaseUrl(settings.serverUrl);
		const spec = new RequestSpec(`${base}/scope/version`);
		spec.setMethod("GET");
		spec.setHeader("Authorization", `Bearer ${settings.apiKey}`);

		let resp: Response;
		try {
			const result = await sdk.requests.send(spec);
			resp = result.response;
		} catch (err) {
			sdk.console.error(
				`[ScopeSync] Failed to fetch scope version: ${String(err)}`
			);
			return { kind: "Error", error: "Failed to fetch scope version" };
		}

		if (resp.getCode() !== 200) {
			sdk.console.error(
				`[ScopeSync] Scope version request failed with status ${resp.getCode()}`
			);
			return {
				kind: "Error",
				error: `Scope version request failed (${resp.getCode()})`,
			};
		}

		const body = parseJsonBody(resp);
		if (body.kind === "Error") {
			sdk.console.error(
				`[ScopeSync] Failed to parse scope version response: ${body.error}`
			);
			return body;
		}

		const parsed = body.value as Partial<ScopeVersionResponse>;
		if (typeof parsed.version !== "number") {
			sdk.console.error(
				`[ScopeSync] Invalid scope version response format`
			);
			return { kind: "Error", error: "Invalid scope version response" };
		}

		return { kind: "Ok", value: parsed.version };
	};

	/**
	 * Fetches the complete scope list from DeepBounty server and updates local state
	 *
	 * @param sdk - Caido SDK instance
	 * @param settings - Current DeepBounty settings
	 * @returns Result indicating success or error
	 */
	const fetchAndUpdateScope = async (
		sdk: SDK,
		settings: DeepBountySettings
	): Promise<Result<void>> => {
		const base = normalizeBaseUrl(settings.serverUrl);
		const spec = new RequestSpec(`${base}/scope`);
		spec.setMethod("GET");
		spec.setHeader("Authorization", `Bearer ${settings.apiKey}`);

		let resp: Response;
		try {
			const result = await sdk.requests.send(spec);
			resp = result.response;
		} catch (err) {
			sdk.console.error(
				`[ScopeSync] Failed to fetch scope: ${String(err)}`
			);
			return { kind: "Error", error: "Failed to fetch scope" };
		}

		if (resp.getCode() !== 200) {
			return {
				kind: "Error",
				error: `Scope request failed (${resp.getCode()})`,
			};
		}

		const contentType = resp.getHeader("content-type")?.join(";") ?? "";
		const inferred = mapMimeFromContentType(contentType);
		if (inferred !== "JSON") {
			// Still try to parse; but avoid treating HTML error pages as valid.
			if (contentType.trim().length > 0) {
				return { kind: "Error", error: "Scope response is not JSON" };
			}
		}

		const body = parseJsonBody(resp);
		if (body.kind === "Error") {
			return body;
		}

		const parsed = body.value as Partial<ScopeResponse>;
		if (
			typeof parsed.version !== "number" ||
			!Array.isArray(parsed.subdomains)
		) {
			return { kind: "Error", error: "Invalid scope response" };
		}

		const subdomains = parsed.subdomains.filter(
			(x): x is string => typeof x === "string"
		);
		sdk.console.log(
			`[ScopeSync] Updated scope: ${subdomains.length} domains, version ${parsed.version}`
		);
		state = buildScopeState({ version: parsed.version, subdomains });
		return { kind: "Ok", value: undefined };
	};

	/**
	 * Checks if scope has changed on server and updates if needed
	 * Compares version numbers to avoid unnecessary full scope fetches
	 *
	 * @param sdk - Caido SDK instance
	 */
	const checkAndUpdateScope = async (sdk: SDK): Promise<void> => {
		const settings = await getSettingsOrDefault(sdk);

		// Don't attempt to sync if configuration is incomplete
		if (settings.serverUrl.trim().length === 0) {
			return;
		}
		if (settings.apiKey.trim().length === 0) {
			return;
		}

		// Check if remote version differs from local
		const versionResult = await getRemoteScopeVersion(sdk, settings);
		if (versionResult.kind === "Error") {
			sdk.console.warn(`[ScopeSync] ${versionResult.error}`);
			return;
		}

		// Only fetch full scope if version has changed
		if (versionResult.value > state.version) {
			sdk.console.log(
				`[ScopeSync] Scope version changed (${state.version} -> ${versionResult.value}), updating...`
			);
			const updateResult = await fetchAndUpdateScope(sdk, settings);
			if (updateResult.kind === "Error") {
				sdk.console.warn(`[ScopeSync] ${updateResult.error}`);
			}
		}
	};

	/**
	 * Initializes scope synchronization with periodic updates
	 * Checks for scope changes every 10 seconds
	 *
	 * @param sdk - Caido SDK instance
	 */
	const start = (sdk: SDK) => {
		sdk.console.log(`[ScopeSync] Starting scope synchronization service`);
		// Check for updates every 10 seconds
		setInterval(() => {
			void checkAndUpdateScope(sdk);
		}, 10_000);
	};

	return {
		start,
		isUrlInScope,
		isHostInScope,
		getState: () => state,
	};
};
