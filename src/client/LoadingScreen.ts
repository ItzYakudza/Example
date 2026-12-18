import { ContentProvider, Players } from "@rbxts/services";
import { create, mount, source } from "@rbxts/vide";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { ProgressBar } from "client/ui/components/ProgressBar";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { computeUiScale, useViewportSize } from "client/ui/utils/UiScale";
import { usePulse } from "client/ui/utils/pulse";
import { Connector } from "shared/Connector";

const CENTER = new Vector2(0.5, 0.5);
const WHITE = Color3.fromRGB(255, 255, 255);
const FUR = Color3.fromRGB(255, 194, 84);
const PINK = Color3.fromRGB(255, 123, 123);
const WIDTH = 540;
const HEIGHT = 460;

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

function Kitten() {
	const bob = usePulse(2.8, 1);
	const ear = (side: number) => create("Frame")({
		Name: "Ear",
		AnchorPoint: CENTER,
		Position: UDim2.fromOffset(94 + side * 57, 34),
		Size: UDim2.fromOffset(61, 65),
		Rotation: side * 18,
		BackgroundColor3: FUR,
		BorderSizePixel: 0,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 15) }),
		[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.sizes.strokeStrong }),
		[2]: create("Frame")({
			AnchorPoint: CENTER,
			Position: UDim2.fromScale(0.5, 0.5),
			Size: UDim2.fromScale(0.62, 0.62),
			BackgroundColor3: PINK,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 9) }),
		}),
	});

	const eye = (side: number) => create("Frame")({
		Name: "Eye",
		AnchorPoint: CENTER,
		Position: UDim2.fromOffset(94 + side * 44, 64),
		Size: UDim2.fromOffset(24, 33),
		BackgroundColor3: Theme.colors.outline,
		[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		[1]: create("Frame")({
			Position: UDim2.fromOffset(5, 5),
			Size: UDim2.fromOffset(10, 10),
			BackgroundColor3: WHITE,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		}),
		[2]: create("Frame")({
			AnchorPoint: CENTER,
			Position: UDim2.fromOffset(12 + side * 12, 44),
			Size: UDim2.fromOffset(28, 12),
			BackgroundColor3: PINK,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		}),
	});

	return create("Frame")({
		Name: "Kitten",
		AnchorPoint: CENTER,
		Position: () => UDim2.fromOffset(WIDTH / 2, 109 + (bob() - 1) * 7),
		Rotation: () => -5 + (bob() - 1) * 3,
		Size: UDim2.fromOffset(188, 162),
		BackgroundTransparency: 1,
		[0]: ear(-1),
		[1]: ear(1),
		[2]: create("Frame")({
			Name: "Face",
			Position: UDim2.fromOffset(0, 30),
			Size: UDim2.fromOffset(188, 132),
			BackgroundColor3: WHITE,
			ZIndex: 2,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 45) }),
			[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.sizes.strokeStrong }),
			[2]: create("UIGradient")({ Color: new ColorSequence(FUR, Color3.fromRGB(255, 235, 174)), Rotation: 90 }),
			[3]: eye(-1),
			[4]: eye(1),
			[5]: create("TextLabel")({
				Name: "Smile",
				AnchorPoint: CENTER,
				Position: UDim2.fromOffset(94, 83),
				Size: UDim2.fromOffset(54, 44),
				BackgroundTransparency: 1,
				FontFace: Theme.fonts.display,
				Text: "w",
				TextSize: 41,
				TextColor3: Theme.colors.outline,
			}),
		}),
	});
}

function LoadingScreen(progress: () => number, status: () => string, finish: () => void) {
	const viewport = useViewportSize();
	const sparkle = usePulse(3.6, 0.15);
	const star = (x: number, y: number, size: number, angle: number) => create("ImageLabel")({
		Name: "Sparkle",
		AnchorPoint: CENTER,
		Position: UDim2.fromOffset(x, y),
		Size: UDim2.fromOffset(size, size),
		Rotation: angle,
		BackgroundTransparency: 1,
		Image: Assets.shinyStar,
		[0]: create("UIScale")({ Scale: sparkle }),
	});

	return create("ScreenGui")({
		Name: "GameLoadingScreen",
		ScreenInsets: Enum.ScreenInsets.None,
		ResetOnSpawn: false,
		DisplayOrder: 10000,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		[0]: create("Frame")({
			Name: "Sky",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: WHITE,
			BorderSizePixel: 0,
			Active: true,
			[0]: create("UIGradient")({
				Rotation: 80,
				Color: new ColorSequence([
					new ColorSequenceKeypoint(0, Color3.fromRGB(40, 207, 240)),
					new ColorSequenceKeypoint(0.55, Color3.fromRGB(51, 114, 223)),
					new ColorSequenceKeypoint(1, Color3.fromRGB(69, 40, 154)),
				]),
			}),
			[1]: create("ImageLabel")({
				Name: "Pattern",
				BackgroundTransparency: 1,
				Size: UDim2.fromScale(1, 1),
				Image: Assets.pattern,
				ImageTransparency: 0.92,
				ScaleType: Enum.ScaleType.Tile,
				TileSize: UDim2.fromOffset(320, 320),
			}),
			[2]: create("Frame")({
				Name: "Content",
				AnchorPoint: CENTER,
				Position: UDim2.fromScale(0.5, 0.5),
				Size: UDim2.fromOffset(WIDTH, HEIGHT),
				BackgroundTransparency: 1,
				ZIndex: 2,
				[0]: create("UIScale")({
					Scale: () => {
						const size = viewport();
						const preferred = computeUiScale(size, { min: 0.9 });
						return math.min(preferred, size.X / (WIDTH + 48), size.Y / (HEIGHT + 32));
					},
				}),
				[1]: Kitten(),
				[2]: star(115, 81, 52, -15),
				[3]: star(142, 148, 26, 12),
				[4]: star(408, 48, 28, -10),
				[5]: star(429, 120, 62, 18),
				[6]: create("TextLabel")({
					Name: "Title",
					AnchorPoint: CENTER,
					Position: UDim2.fromOffset(WIDTH / 2, 241),
					Size: UDim2.fromOffset(WIDTH, 80),
					BackgroundTransparency: 1,
					Text: () => progress() === 1 ? "Ready!" : "Loading...",
					FontFace: Theme.fonts.display,
					TextSize: 72,
					TextColor3: WHITE,
					[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: Theme.sizes.strokeStrong }),
					[1]: create("UIGradient")({ Color: Theme.gradients.gems, Rotation: 90 }),
				}),
				[7]: ProgressBar({
					fraction: progress,
					top: () => Color3.fromRGB(168, 255, 224),
					bottom: () => Color3.fromRGB(16, 215, 187),
					text: () => `${math.floor(progress() * 100)}%`,
					textSize: 26,
					size: UDim2.fromOffset(WIDTH, 40),
					position: UDim2.fromOffset(WIDTH / 2, 312),
					anchorPoint: CENTER,
				}),
				[8]: create("TextLabel")({
					Name: "Status",
					AnchorPoint: CENTER,
					Position: UDim2.fromOffset(WIDTH / 2, 361),
					Size: UDim2.fromOffset(WIDTH, 32),
					BackgroundTransparency: 1,
					Text: status,
					FontFace: Theme.fonts.bold,
					TextSize: 21,
					TextColor3: WHITE,
					[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 1.5 }),
				}),
				[9]: FeatureButton({
					name: "Skip",
					text: "Skip",
					size: UDim2.fromOffset(178, 60),
					position: UDim2.fromOffset(WIDTH / 2, 423),
					anchorPoint: CENTER,
					gradient: Theme.rarity.Legendary,
					visible: () => progress() < 1,
					onClick: finish,
				}),
			}),
		}),
	});
}

export function startLoadingScreen(onFinished: () => void): () => void {
	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
	const scope = new Connector();
	const progress = source(0);
	const status = source("Preparing game...");
	const finish = () => {
		if (!scope.isConnected()) return;
		scope.dispose();
		onFinished();
	};

	// Vide disposes reactive bindings, but the mounted ScreenGui stays in PlayerGui.
	scope.add(mount(() => scope.instance(LoadingScreen(progress, status, finish)), playerGui));
	scope.spawn(() => {
		const assets = game.GetDescendants().filter(isPreloadable);
		const total = assets.size();
		if (total === 0) {
			finish();
			return;
		}

		status("Loading game assets...");
		let loaded = 0;
		const [success, err] = pcall(() => {
			ContentProvider.PreloadAsync(assets, (_, fetchStatus) => {
				if (!scope.isConnected()) return;
				// Roblox reports content IDs, which need not map one-to-one to instances.
				loaded++;
				progress(math.min(loaded / total, 0.99));
				if (fetchStatus === Enum.AssetFetchStatus.Failure) status("Some assets could not be loaded...");
			});
		});
		if (!success) warn(`[LoadingScreen] Preload failed: ${err}`);
		if (!scope.isConnected()) return;
		progress(1);
		status("Entering game...");
		scope.delay(0.3, finish);
	});

	return () => scope.dispose();
}
