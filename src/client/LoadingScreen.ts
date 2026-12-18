import { ContentProvider, Players } from "@rbxts/services";

const BACKGROUND = Color3.fromRGB(13, 18, 35);
const PANEL = Color3.fromRGB(25, 33, 59);
const ACCENT = Color3.fromRGB(72, 190, 255);

function isPreloadable(instance: Instance): boolean {
	return (
		instance.IsA("ImageLabel") ||
		instance.IsA("ImageButton") ||
		instance.IsA("Decal") ||
		instance.IsA("Texture") ||
		instance.IsA("Sound") ||
		instance.IsA("MeshPart") ||
		instance.IsA("SpecialMesh") ||
		instance.IsA("Animation") ||
		instance.IsA("ParticleEmitter") ||
		instance.IsA("Trail") ||
		instance.IsA("Beam") ||
		instance.IsA("SurfaceAppearance") ||
		instance.IsA("VideoFrame")
	);
}

export function startLoadingScreen(onFinished: () => void): () => void {
	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
	const gui = new Instance("ScreenGui");
	gui.Name = "GameLoadingScreen";
	gui.IgnoreGuiInset = true;
	gui.ResetOnSpawn = false;
	gui.DisplayOrder = 10000;
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;

	const background = new Instance("Frame");
	background.Name = "Background";
	background.Size = UDim2.fromScale(1, 1);
	background.BackgroundColor3 = BACKGROUND;
	background.BorderSizePixel = 0;
	background.Parent = gui;

	const panel = new Instance("Frame");
	panel.Name = "LoadingPanel";
	panel.AnchorPoint = new Vector2(0.5, 0.5);
	panel.Position = UDim2.fromScale(0.5, 0.58);
	panel.Size = new UDim2(0, 420, 0, 190);
	panel.BackgroundColor3 = PANEL;
	panel.BorderSizePixel = 0;
	panel.Parent = background;
	const panelCorner = new Instance("UICorner");
	panelCorner.CornerRadius = new UDim(0, 18);
	panelCorner.Parent = panel;
	const panelStroke = new Instance("UIStroke");
	panelStroke.Color = Color3.fromRGB(65, 83, 125);
	panelStroke.Thickness = 2;
	panelStroke.Parent = panel;

	const title = new Instance("TextLabel");
	title.Name = "Title";
	title.BackgroundTransparency = 1;
	title.Position = UDim2.fromOffset(24, 20);
	title.Size = UDim2.new(1, -48, 0, 38);
	title.Font = Enum.Font.GothamBlack;
	title.Text = "LOADING GAME";
	title.TextColor3 = Color3.fromRGB(255, 255, 255);
	title.TextSize = 25;
	title.TextXAlignment = Enum.TextXAlignment.Left;
	title.Parent = panel;

	const status = new Instance("TextLabel");
	status.Name = "Status";
	status.BackgroundTransparency = 1;
	status.Position = UDim2.fromOffset(24, 68);
	status.Size = UDim2.new(1, -48, 0, 24);
	status.Font = Enum.Font.GothamMedium;
	status.Text = "Preparing game...";
	status.TextColor3 = Color3.fromRGB(190, 204, 232);
	status.TextSize = 14;
	status.TextXAlignment = Enum.TextXAlignment.Left;
	status.Parent = panel;

	const track = new Instance("Frame");
	track.Name = "ProgressTrack";
	track.Position = UDim2.fromOffset(24, 108);
	track.Size = UDim2.new(1, -48, 0, 10);
	track.BackgroundColor3 = Color3.fromRGB(11, 16, 31);
	track.BorderSizePixel = 0;
	track.Parent = panel;
	const trackCorner = new Instance("UICorner");
	trackCorner.CornerRadius = new UDim(1, 0);
	trackCorner.Parent = track;

	const fill = new Instance("Frame");
	fill.Name = "Progress";
	fill.Size = UDim2.fromScale(0, 1);
	fill.BackgroundColor3 = ACCENT;
	fill.BorderSizePixel = 0;
	fill.Parent = track;
	const fillCorner = new Instance("UICorner");
	fillCorner.CornerRadius = new UDim(1, 0);
	fillCorner.Parent = fill;

	const percentage = new Instance("TextLabel");
	percentage.Name = "Percentage";
	percentage.BackgroundTransparency = 1;
	percentage.Position = UDim2.fromOffset(24, 126);
	percentage.Size = UDim2.fromOffset(100, 22);
	percentage.Font = Enum.Font.GothamBold;
	percentage.Text = "0%";
	percentage.TextColor3 = Color3.fromRGB(255, 255, 255);
	percentage.TextSize = 13;
	percentage.TextXAlignment = Enum.TextXAlignment.Left;
	percentage.Parent = panel;

	const skip = new Instance("TextButton");
	skip.Name = "Skip";
	skip.AnchorPoint = new Vector2(1, 0);
	skip.Position = UDim2.new(1, -24, 0, 126);
	skip.Size = UDim2.fromOffset(104, 30);
	skip.BackgroundColor3 = Color3.fromRGB(55, 75, 119);
	skip.BorderSizePixel = 0;
	skip.Font = Enum.Font.GothamBold;
	skip.Text = "SKIP";
	skip.TextColor3 = Color3.fromRGB(255, 255, 255);
	skip.TextSize = 13;
	skip.AutoButtonColor = true;
	skip.Parent = panel;
	const skipCorner = new Instance("UICorner");
	skipCorner.CornerRadius = new UDim(0, 8);
	skipCorner.Parent = skip;

	const hint = new Instance("TextLabel");
	hint.Name = "Hint";
	hint.BackgroundTransparency = 1;
	hint.Position = UDim2.fromOffset(24, 160);
	hint.Size = UDim2.new(1, -48, 0, 18);
	hint.Font = Enum.Font.Gotham;
	hint.Text = "Loading game assets for a smoother experience";
	hint.TextColor3 = Color3.fromRGB(133, 149, 181);
	hint.TextSize = 11;
	hint.TextXAlignment = Enum.TextXAlignment.Left;
	hint.Parent = panel;

	gui.Parent = playerGui;

	let finished = false;
	const finish = () => {
		if (finished) return;
		finished = true;
		gui.Destroy();
		onFinished();
	};
	const skipConnection = skip.Activated.Connect(finish);

	const assets = game.GetDescendants().filter(isPreloadable);
	const total = assets.size();
	status.Text = total > 0 ? `Loading ${total} assets...` : "Finishing up...";
	if (total === 0) {
		fill.Size = UDim2.fromScale(1, 1);
		percentage.Text = "100%";
		task.defer(finish);
	} else {
		task.spawn(() => {
			let loaded = 0;
			const [success, err] = pcall(() => {
				ContentProvider.PreloadAsync(assets, (assetId, fetchStatus) => {
					loaded++;
					if (finished) return;
					const progress = math.clamp(loaded / total, 0, 1);
					fill.Size = UDim2.fromScale(progress, 1);
					percentage.Text = `${math.floor(progress * 100)}%`;
					status.Text = fetchStatus === Enum.AssetFetchStatus.Failure
						? "Some assets could not be loaded..."
						: `Loading assets... (${loaded}/${total})`;
				});
			});
			if (!success) warn(`[LoadingScreen] Preload failed: ${err}`);
			if (!finished) {
				fill.Size = UDim2.fromScale(1, 1);
				percentage.Text = "100%";
				status.Text = "Ready!";
				task.wait(0.2);
				finish();
			}
		});
	}

	return () => {
		skipConnection.Disconnect();
		if (!finished) {
			finished = true;
			gui.Destroy();
		}
	};
}
