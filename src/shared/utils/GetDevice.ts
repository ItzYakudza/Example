import { GuiService, UserInputService } from "@rbxts/services";

export type DeviceType = "Mobile" | "Desktop" | "Console";

/** Returns the current input device category for shared UI decisions. */
export function getDevice(): DeviceType {
	if (GuiService.IsTenFootInterface()) return "Console";

	// Use the runtime platform first: Android emulators may expose a keyboard as well as touch.
	const platform = (UserInputService as unknown as { GetPlatform?: () => { Name: string } }).GetPlatform?.().Name;
	if (platform === "Android" || platform === "IOS") return "Mobile";
	if (UserInputService.TouchEnabled && !UserInputService.KeyboardEnabled) return "Mobile";

	return "Desktop";
}
