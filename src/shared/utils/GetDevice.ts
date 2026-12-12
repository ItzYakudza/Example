import { GuiService, UserInputService } from "@rbxts/services";

export type DeviceType = "Mobile" | "Desktop" | "Console";

/** Returns the current input device category for shared UI decisions. */
export function getDevice(): DeviceType {
	if (GuiService.IsTenFootInterface()) return "Console";

	// Touch capability is available on mobile devices, including Android emulators with keyboards.
	if (UserInputService.TouchEnabled) return "Mobile";

	return "Desktop";
}
