export type Result<T> =
	| { kind: "Ok"; value: T }
	| { kind: "Error"; error: string };

export type DeepBountySettings = {
	serverUrl: string;
	apiKey: string;
};

export const defaultSettings: DeepBountySettings = {
	serverUrl: "",
	apiKey: "",
};
