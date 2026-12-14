/**
 * Universal time formatter (input = seconds, may be fractional).
 *
 * Formats:
 * - "hms"      → 00:00:00 or 00:00:00:00 (centiseconds optional)
 * - "secMs"   → 00:00.99  (MM:SS.cc)
 * - "units"   → 00d 00h 00m 00s
 */

export type TimeFormatStyle = "hms" | "secMs" | "units";

export interface FormatTimeOptions {
	/** hms (default) | secMs | units */
	style?: TimeFormatStyle;
	/** Include milliseconds in hms as :mmm (default false). */
	milliseconds?: boolean;
	/** Pad units with leading zeros (default true). */
	pad?: boolean;
	/** Hide zero leading units in "units" style (default false). */
	trimLeadingZeros?: boolean;
	/** Total width of fractional-second digits (default 2). */
	msDigits?: number;
}

function pad2(n: number, pad: boolean): string {
	const s = tostring(math.floor(n));
	if (!pad) return s;
	return s.size() < 2 ? "0" + s : s;
}

function padN(n: number, width: number): string {
	let s = tostring(math.floor(n));
	while (s.size() < width) {
		s = "0" + s;
	}
	return s;
}

/**
 * Format duration in seconds.
 * Defaults → hms without ms: 01:23:45
 */
export function formatTime(totalSeconds: number, options: FormatTimeOptions = {}): string {
	if (totalSeconds !== totalSeconds || totalSeconds < 0) {
		totalSeconds = 0;
	}

	const style = options.style ?? "hms";
	const useMs = options.milliseconds ?? false;
	const pad = options.pad ?? true;
	const trimLeading = options.trimLeadingZeros ?? false;
	const msDigits = options.msDigits ?? 2;

	const whole = math.floor(totalSeconds);
	const frac = totalSeconds - whole;
	const ms = math.floor(frac * 10 ** msDigits + 1e-6);

	const days = math.floor(whole / 86400);
	const hours = math.floor((whole % 86400) / 3600);
	const minutes = math.floor((whole % 3600) / 60);
	const seconds = whole % 60;

	if (style === "secMs") {
		const totalMin = math.floor(whole / 60);
		const sec = whole % 60;
		return `${pad2(totalMin, pad)}:${pad2(sec, pad)}.${padN(ms, msDigits)}`;
	}

	if (style === "units") {
		const parts: string[] = [];
		const push = (value: number, unit: string) => {
			if (trimLeading && value === 0 && parts.size() === 0) return;
			parts.push(`${pad2(value, pad)}${unit}`);
		};
		push(days, "d");
		push(hours, "h");
		push(minutes, "m");
		push(seconds, "s");
		if (parts.size() === 0) {
			parts.push(`${pad2(0, pad)}s`);
		}
		return parts.join(" ");
	}

	// hms
	const totalHours = math.floor(whole / 3600);
	const mm = math.floor((whole % 3600) / 60);
	const ss = whole % 60;

	let out = `${pad2(totalHours, pad)}:${pad2(mm, pad)}:${pad2(ss, pad)}`;
	if (useMs) {
		out = `${out}:${padN(ms, msDigits)}`;
	}
	return out;
}

/** Preset: 01:23:45 */
export function formatHms(seconds: number, milliseconds = false): string {
	return formatTime(seconds, { style: "hms", milliseconds });
}

/** Preset: 00:12.34 */
export function formatSecMs(seconds: number): string {
	return formatTime(seconds, { style: "secMs" });
}

/** Preset: 01d 02h 03m 04s */
export function formatUnits(seconds: number, trimLeadingZeros = false): string {
	return formatTime(seconds, { style: "units", trimLeadingZeros });
}