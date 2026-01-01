/**
 * Extracts hostname from a URL string with robust parsing
 * Handles various URL formats including:
 * - Full URLs with schemes (https://example.com)
 * - URLs with authentication (https://user:pass@example.com)
 * - IPv6 addresses ([::1])
 * - URLs with ports (example.com:8080)
 * - Relative URLs (example.com/path)
 *
 * @param url - URL string to parse
 * @returns Lowercase hostname or undefined if parsing fails
 */
export const parseHostnameFromUrl = (url: string): string | undefined => {
	const trimmed = url.trim();
	if (trimmed.length === 0) {
		return undefined;
	}

	// Isolate the authority component (host:port)
	let start = 0;
	const schemeIdx = trimmed.indexOf("://");
	if (schemeIdx >= 0) {
		// Skip past the scheme (http://, https://, etc.)
		start = schemeIdx + 3;
	}

	// Find the end of the authority (before the path)
	let end = trimmed.indexOf("/", start);
	if (end < 0) {
		end = trimmed.length;
	}

	let authority = trimmed.slice(start, end);

	// Remove userinfo (username:password@) if present
	const atIdx = authority.lastIndexOf("@");
	if (atIdx >= 0) {
		authority = authority.slice(atIdx + 1);
	}

	// Handle IPv6 addresses enclosed in brackets
	if (authority.startsWith("[")) {
		const closeIdx = authority.indexOf("]");
		if (closeIdx > 1) {
			return authority.slice(1, closeIdx).toLowerCase();
		}
		return undefined;
	}

	// Remove port if present
	const colonIdx = authority.indexOf(":");
	const host = (
		colonIdx >= 0 ? authority.slice(0, colonIdx) : authority
	).trim();

	if (host.length === 0) {
		return undefined;
	}

	return host.toLowerCase();
};
