import { RunService, UserInputService, Workspace } from "@rbxts/services";

let connections: RBXScriptConnection[] = [];
let camera: Camera | undefined;
let previousType: Enum.CameraType | undefined;
let previousSubject: Instance | undefined;
let previousCFrame: CFrame | undefined;
let previousFov = 70;
let position = new Vector3(1300, -500, -5000);
let yaw = 0;
let pitch = 0;
let rotating = false;
const keys = new Set<Enum.KeyCode>();

function disconnect() {
 for (const connection of connections) connection.Disconnect();
 connections = [];
 keys.clear();
 rotating = false;
 UserInputService.MouseBehavior = Enum.MouseBehavior.Default;
}

function updateCamera() {
 if (!camera) return;
 const direction = new Vector3(math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch));
 const right = new Vector3(math.cos(yaw), 0, -math.sin(yaw));
 const up = direction.Cross(right);
 camera.CFrame = CFrame.lookAt(position, position.add(direction), up);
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
 yaw = 0;
 pitch = 0;
 camera.CameraType = Enum.CameraType.Scriptable;
 camera.FieldOfView = 35;
 updateCamera();

 connections.push(UserInputService.InputBegan.Connect((input, processed) => {
  if (processed) return;
  if (input.UserInputType === Enum.UserInputType.MouseButton2) {
   rotating = true;
   UserInputService.MouseBehavior = Enum.MouseBehavior.LockCurrentPosition;
  } else if (input.UserInputType === Enum.UserInputType.Keyboard) {
   keys.add(input.KeyCode);
  }
 }));

 connections.push(UserInputService.InputEnded.Connect((input) => {
  if (input.UserInputType === Enum.UserInputType.MouseButton2) {
   rotating = false;
   UserInputService.MouseBehavior = Enum.MouseBehavior.Default;
  } else if (input.UserInputType === Enum.UserInputType.Keyboard) {
   keys.delete(input.KeyCode);
  }
 }));

 connections.push(UserInputService.InputChanged.Connect((input) => {
  if (!camera) return;
  if (input.UserInputType === Enum.UserInputType.MouseMovement && rotating) {
   yaw -= input.Delta.X * 0.0035;
   pitch = math.clamp(pitch - input.Delta.Y * 0.0035, math.rad(-80), math.rad(80));
  } else if (input.UserInputType === Enum.UserInputType.MouseWheel) {
   const zoom = input.Position.Z * 260;
   position = position.sub(camera.CFrame.LookVector.mul(zoom));
   position = new Vector3(position.X, position.Y, math.clamp(position.Z, -12000, -350));
  }
 }));

 connections.push(RunService.RenderStepped.Connect((dt) => {
  if (!camera) return;
  const direction = new Vector3(math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch));
  const right = new Vector3(math.cos(yaw), 0, -math.sin(yaw));
  const speed = math.max(120, math.abs(position.Z) * 0.25) * dt;
  let movement = new Vector3(0, 0, 0);
  if (keys.has(Enum.KeyCode.W)) movement = movement.add(direction);
  if (keys.has(Enum.KeyCode.S)) movement = movement.sub(direction);
  if (keys.has(Enum.KeyCode.D)) movement = movement.add(right);
  if (keys.has(Enum.KeyCode.A)) movement = movement.sub(right);
  if (keys.has(Enum.KeyCode.Space) || keys.has(Enum.KeyCode.E)) movement = movement.add(new Vector3(0, 1, 0));
  if (keys.has(Enum.KeyCode.LeftControl) || keys.has(Enum.KeyCode.Q)) movement = movement.sub(new Vector3(0, 1, 0));
  if (movement.Magnitude > 0) {
   position = position.add(movement.Unit.mul(speed));
   position = new Vector3(
    math.clamp(position.X, -5000, 5000),
    math.clamp(position.Y, -5000, 5000),
    math.clamp(position.Z, -12000, -350),
   );
  }
  updateCamera();
 }));
}
