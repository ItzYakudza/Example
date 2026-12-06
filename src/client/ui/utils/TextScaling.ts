import { cleanup } from "@rbxts/vide";

/**
 * Makes UI text fit its parent while preserving each label's authored TextSize
 * as the upper bound. Dynamically-created UI is handled through DescendantAdded.
 */
export function applyTextScaling(root: Instance) {
	const apply = (instance: Instance) => {
		if (!instance.IsA("TextLabel") && !instance.IsA("TextButton") && !instance.IsA("TextBox")) return;

		instance.TextScaled = true;
		if (instance.FindFirstChildOfClass("UITextSizeConstraint")) return;

		const constraint = new Instance("UITextSizeConstraint");
		constraint.MinTextSize = math.max(8, math.floor(instance.TextSize * 0.55));
		constraint.MaxTextSize = math.max(constraint.MinTextSize, instance.TextSize);
		constraint.Parent = instance;
	};

	for (const descendant of root.GetDescendants()) apply(descendant);
	const connection = root.DescendantAdded.Connect(apply);
	cleanup(() => connection.Disconnect());
}
