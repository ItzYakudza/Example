import { RunService, UserInputService, Workspace } from "@rbxts/services";

let connections: RBXScriptConnection[] = [];
let camera: Camera | undefined;
let previousType: Enum.CameraType | undefined;
let previousSubject: Instance | undefined;
let previousCFrame: CFrame | undefined;
let previousFov = 70;
let position = new Vector3(1300, -500, -2600);
let mouseDown = false;
let panning = false;
let dragStartPosition = Vector2.zero;
let lastMousePosition = Vector2.zero;
const keys = new Set<Enum.KeyCode>();

function disconnect() {
 for (const connection of connections) connection.Disconnect();
 connections = [];
 keys.clear();
 mouseDown = false;
 panning = false;
}

function updateCamera() {
 if (!camera) return;
 camera.CFrame = CFrame.lookAt(position, position.add(new Vector3(0, 0, 1)), new Vector3(0, 1, 0));
}

export function stopUpgradeCamera() {
 disconnect();
 if (camera) {
  if (previousType !== undefined) camera.CameraType = previousType;
  if (previousSubject) camera.CameraSubject = previousSubject as Humanoid;
  if (previousCFrame) camera.CFrame = previousCFrame;
  camera.FieldOfView = previousFov;
 }
 camera = undefined;
 previousType = undefined;
 previousSubject = undefined;
 previousCFrame = undefined;
}

export function startUpgradeCamera(center: Vector3, distance = 2600) {
 stopUpgradeCamera();
 camera = Workspace.CurrentCamera;
 if (!camera) return;

 previousType = camera.CameraType;
 previousSubject = camera.CameraSubject;
 previousCFrame = camera.CFrame;
 previousFov = camera.FieldOfView;

 position = center.add(new Vector3(0, 0, -distance));
 camera.CameraType = Enum.CameraType.Scriptable;
 camera.FieldOfView = 35;
 updateCamera();

 connections.push(UserInputService.InputBegan.Connect((input, processed) => {
  if (input.UserInputType === Enum.UserInputType.MouseButton1) {
   mouseDown = true;
   panning = false;
   dragStartPosition = UserInputService.GetMouseLocation();
   lastMousePosition = dragStartPosition;
   return;
  }
  if (processed) return;
  if (input.UserInputType === Enum.UserInputType.Keyboard) keys.add(input.KeyCode);
 }));

 connections.push(UserInputService.InputEnded.Connect((input) => {
  if (input.UserInputType === Enum.UserInputType.MouseButton1) {
   mouseDown = false;
   panning = false;
  } else if (input.UserInputType === Enum.UserInputType.Keyboard) {
   keys.delete(input.KeyCode);
  }
 }));

 connections.push(UserInputService.WindowFocusReleased.Connect(() => {
  mouseDown = false;
  panning = false;
  keys.clear();
 }));

 connections.push(UserInputService.InputChanged.Connect((input) => {
  if (!camera) return;
  if (input.UserInputType === Enum.UserInputType.MouseWheel) {
   const zoom = input.Position.Z * math.max(100, math.abs(position.Z) * 0.12);
   position = new Vector3(position.X, position.Y, math.clamp(position.Z + zoom, -12000, -350));
   updateCamera();
  }
 }));

 connections.push(RunService.RenderStepped.Connect((dt) => {
  if (!camera) return;

  if (mouseDown) {
   const mousePosition = UserInputService.GetMouseLocation();
   const deltaFromStart = mousePosition.sub(dragStartPosition);

   if (!panning && deltaFromStart.Magnitude >= 4) {
    panning = true;
    lastMousePosition = dragStartPosition;
   }

   if (panning) {
    const delta = mousePosition.sub(lastMousePosition);
    lastMousePosition = mousePosition;

    if (delta.Magnitude > 0) {
     const unitsPerPixel = (2 * math.abs(position.Z) * math.tan(math.rad(camera.FieldOfView / 2))) / math.max(camera.ViewportSize.Y, 1);
     position = position.add(new Vector3(-delta.X * unitsPerPixel, delta.Y * unitsPerPixel, 0));
     updateCamera();
    }
   }
   return;
  }

  const speed = math.max(120, math.abs(position.Z) * 0.25) * dt;
  let movement = new Vector3(0, 0, 0);
  if (keys.has(Enum.KeyCode.W)) movement = movement.add(new Vector3(0, 1, 0));
  if (keys.has(Enum.KeyCode.S)) movement = movement.add(new Vector3(0, -1, 0));
  if (keys.has(Enum.KeyCode.D)) movement = movement.add(new Vector3(1, 0, 0));
  if (keys.has(Enum.KeyCode.A)) movement = movement.add(new Vector3(-1, 0, 0));
  if (keys.has(Enum.KeyCode.Space) || keys.has(Enum.KeyCode.E)) movement = movement.add(new Vector3(0, 0, 1));
  if (keys.has(Enum.KeyCode.LeftControl) || keys.has(Enum.KeyCode.Q)) movement = movement.add(new Vector3(0, 0, -1));
  if (movement.Magnitude > 0) {
   position = position.add(movement.Unit.mul(speed));
   position = new Vector3(
    math.clamp(position.X, -12000, 12000),
    math.clamp(position.Y, -12000, 12000),
    math.clamp(position.Z, -12000, -350),
   );
   updateCamera();
  }
 }));
}
