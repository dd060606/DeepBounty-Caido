import type { Response } from "caido:utils";
import type { Result } from "../types";

/**
 * Removes trailing slash from a URL for consistent endpoint construction
 * @param serverUrl - Base server URL
 * @returns Normalized URL without trailing slash
 */
export const normalizeBaseUrl = (serverUrl: string): string => {
	return serverUrl.endsWith("/") ? serverUrl.slice(0, -1) : serverUrl;
};

/**
 * Maps Content-Type header value to standardized MIME type identifier
 * @param contentType - Raw Content-Type header value
 * @returns Standardized MIME type string or undefined if not recognized
 */
export const mapMimeFromContentType = (
	contentType: string
): string | undefined => {
	const value = contentType.toLowerCase();
	if (value.includes("application/json")) return "JSON";
	if (value.includes("application/xml") || value.includes("text/xml"))
		return "XML";
	if (value.includes("text/html") || value.includes("application/xhtml+xml"))
		return "HTML";
	if (value.includes("javascript") || value.includes("ecmascript"))
		return "SCRIPT";
	if (value.includes("text/plain")) return "PLAIN_TEXT";
	return undefined;
};

/**
 * Safely parses JSON response body with error handling
 * @param response - HTTP response object
 * @returns Result containing parsed JSON or error message
 */
export const parseJsonBody = (response: Response): Result<unknown> => {
	const text = response.getBody()?.toText();
	if (text === undefined) {
		return { kind: "Error", error: "Empty response body" };
	}
	try {
		return { kind: "Ok", value: JSON.parse(text) };
	} catch {
		return { kind: "Error", error: "Invalid JSON response" };
	}
};

/**
 * Joins multiple header values into a single semicolon-separated string
 * @param values - Array of header values
 * @returns Joined string or undefined if values are undefined
 */
export const joinHeaderValues = (
	values: string[] | undefined
): string | undefined => {
	if (values === undefined) {
		return undefined;
	}
	return values.join("; ");
};

/**
 * Converts multi-value headers to single-value record for serialization
 * @param headers - Record of header names to value arrays
 * @returns Record of header names to semicolon-joined values
 */
export const mapHeaders = (
	headers: Record<string, string[]>
): Record<string, string> => {
	const out: Record<string, string> = {};
	for (const [name, values] of Object.entries(headers)) {
		out[name] = values.join("; ");
	}
	return out;
};
