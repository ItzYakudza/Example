import { GuiService, UserInputService } from "@rbxts/services";

export type DeviceType = "Mobile" | "Desktop" | "Console";

/** Returns the current input device category for shared UI decisions. */
export function getDevice(): DeviceType {
	if (GuiService.IsTenFootInterface()) return "Console";
	if (UserInputService.TouchEnabled && !UserInputService.KeyboardEnabled) return "Mobile";
	return "Desktop";
}
