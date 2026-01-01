import { RequestSpec, type Request, type Response } from "caido:utils";
import type { SDK } from "caido:plugin";

import type { DeepBountySettings } from "../types";
import type { createSettingsStore } from "./settingsStore";
import type { createScopeSync } from "./scopeSync";
import {
	joinHeaderValues,
	mapHeaders,
	mapMimeFromContentType,
	normalizeBaseUrl,
} from "../utils/http";

/**
 * Classifies the MIME type of an HTTP response based on Content-Type header
 * @param response - HTTP response to classify
 * @returns Standardized MIME type or undefined if not recognized
 */
const classifyMimeType = (response: Response): string | undefined => {
	const contentType = joinHeaderValues(response.getHeader("content-type"));
	if (contentType === undefined) {
		return undefined;
	}
	return mapMimeFromContentType(contentType);
};

/**
 * Checks if a MIME type should be forwarded to DeepBounty
 * Only text-based content types that can be analyzed are allowed
 *
 * @param mime - MIME type string to check
 * @returns true if MIME type should be forwarded
 */
const isAllowedMime = (mime: string | undefined): boolean => {
	return (
		mime === "JSON" ||
		mime === "XML" ||
		mime === "HTML" ||
		mime === "SCRIPT" ||
		mime === "PLAIN_TEXT"
	);
};

/**
 * Payload structure sent to DeepBounty server for traffic analysis
 */
type TrafficPayload = {
	url: string;
	method: string;
	statusCode: number;
	requestHeaders: Record<string, string>;
	responseHeaders: Record<string, string>;
	requestBody: string;
	responseBody: string;
	mimeType: string;
};

/**
 * Constructs a traffic payload from request/response pair for forwarding
 *
 * @param request - HTTP request object
 * @param response - HTTP response object
 * @param mimeType - Classified MIME type
 * @returns Serializable payload for DeepBounty
 */
const buildTrafficPayload = (
	request: Request,
	response: Response,
	mimeType: string
): TrafficPayload => {
	return {
		url: request.getUrl(),
		method: request.getMethod(),
		statusCode: response.getCode(),
		requestHeaders: mapHeaders(request.getHeaders()),
		responseHeaders: mapHeaders(response.getHeaders()),
		requestBody: request.getBody()?.toText() ?? "",
		responseBody: response.getBody()?.toText() ?? "",
		mimeType,
	};
};

/**
 * Determines if traffic should be forwarded based on configuration and scope
 * Checks:
 * - Server URL is configured
 * - API key is configured
 * - Response MIME type is allowed
 * - URL is within scope
 *
 * @param settings - Current DeepBounty settings
 * @param request - HTTP request object
 * @param response - HTTP response object
 * @param isUrlInScope - Function to check if URL is in scope
 * @returns Decision with MIME type if should forward
 */
const shouldForward = (
	settings: DeepBountySettings,
	request: Request,
	response: Response,
	isUrlInScope: (url: string) => boolean,
	sdk: SDK
): { should: boolean; mimeType?: string } => {
	const url = request.getUrl();

	if (settings.serverUrl.trim().length === 0) {
		return { should: false };
	}

	if (settings.apiKey.trim().length === 0) {
		return { should: false };
	}

	const mimeType = classifyMimeType(response);
	if (!isAllowedMime(mimeType)) {
		return { should: false };
	}

	if (!isUrlInScope(url)) {
		return { should: false };
	}

	return { should: true, mimeType };
};

/**
 * Creates the traffic forwarding service that sends HTTP traffic to DeepBounty
 * for analysis and processing
 */
export const createTrafficForwarder = (
	store: ReturnType<typeof createSettingsStore>,
	scopeSync: ReturnType<typeof createScopeSync>
) => {
	/**
	 * Forwards a traffic payload to the DeepBounty server
	 * Errors are logged but don't block request processing
	 *
	 * @param sdk - Caido SDK instance
	 * @param settings - Current DeepBounty settings
	 * @param payload - Traffic data to forward
	 */
	const forward = (
		sdk: SDK,
		settings: DeepBountySettings,
		payload: TrafficPayload
	) => {
		const base = normalizeBaseUrl(settings.serverUrl);
		const spec = new RequestSpec(`${base}/ingest`);
		spec.setMethod("POST");
		spec.setHeader("Content-Type", "application/json");
		spec.setHeader("Authorization", `Bearer ${settings.apiKey}`);
		spec.setBody(JSON.stringify(payload), { updateContentLength: true });

		sdk.requests.send(spec).catch((err) => {
			sdk.console.error(
				`[TrafficForwarder] Forward failed for ${payload.url}: ${String(
					err
				)}`
			);
		});
	};

	/**
	 * Initializes traffic forwarding by registering intercept handler
	 * Automatically forwards all in-scope traffic with allowed MIME types
	 *
	 * @param sdk - Caido SDK instance
	 */
	const start = (sdk: SDK) => {
		sdk.console.log(
			`[TrafficForwarder] Starting traffic forwarding service`
		);
		// Intercept all responses and forward if conditions are met
		sdk.events.onInterceptResponse((sdkInstance, request, response) => {
			void store.get(sdkInstance).then((res) => {
				if (res.kind === "Error") {
					sdkInstance.console.warn(
						`[TrafficForwarder] Failed to get settings: ${res.error}`
					);
					return;
				}

				sdkInstance.console.log(
					`[TrafficForwarder] Checking traffic for ${request.getUrl()}`
				);

				const decision = shouldForward(
					res.value,
					request,
					response,
					scopeSync.isUrlInScope,
					sdkInstance
				);
				if (
					decision.should !== true ||
					decision.mimeType === undefined
				) {
					sdkInstance.console.log(
						`[TrafficForwarder] Not forwarding ${request.getUrl()}: decision = ${JSON.stringify(
							decision
						)}, mimeType = ${decision.mimeType}`
					);
					return;
				}

				const payload = buildTrafficPayload(
					request,
					response,
					decision.mimeType
				);
				forward(sdkInstance, res.value, payload);
			});
		});
	};

	return { start };
};
