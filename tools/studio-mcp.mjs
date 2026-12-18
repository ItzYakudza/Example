// Small stdio client for the Roblox Studio MCP launcher included with Studio on Windows.
// node tools/studio-mcp.mjs list_roblox_studios
// node tools/studio-mcp.mjs --schema execute_luau
// node tools/studio-mcp.mjs get_studio_state '{"studio_id":"..."}'
// JSON arguments can also be supplied as @path/to/file.json or via stdin using -.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [tool = "--list", arg, imagePath] = process.argv.slice(2);
const params = tool.startsWith("--") || !arg ? {} : JSON.parse(
	(arg === "-" ? readFileSync(0, "utf8") : arg.startsWith("@") ? readFileSync(arg.slice(1), "utf8") : arg).replace(/^\uFEFF/, ""),
);
const child = spawn("cmd.exe", ["/d", "/c", ".\\mcp.bat"], {
	cwd: join(process.env.LOCALAPPDATA, "Roblox"),
	stdio: ["pipe", "pipe", "pipe"],
	windowsHide: true,
});
let diagnostics = "";
child.stderr.on("data", data => { diagnostics = (diagnostics + data).slice(-2000); });
const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
const send = msg => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
const timeout = setTimeout(() => {
	console.error("Studio MCP did not respond within 120s.");
	process.exitCode = 1;
	child.stdin.end();
}, 120000);
try {
	send({ id: 1, method: "initialize", params: {
		protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "AetherStudio", version: "1.0" },
	} });
	let received = false;
	let retries = 0;
	const queryStudios = () => send({ id: 3, method: "tools/call", params: { name: "list_roblox_studios", arguments: {} } });
	for await (const line of lines) {
		if (!line.startsWith("{")) continue;
		const reply = JSON.parse(line);
		if (reply.error) throw new Error(JSON.stringify(reply.error));
		if (reply.id === 1) {
			send({ method: "notifications/initialized" });
			if (tool.startsWith("--")) send({ id: 2, method: "tools/list", params: {} });
			else queryStudios();
		} else if (reply.id === 3) {
			const studios = reply.result.content?.[0]?.text;
			if (/"studios"\s*:\s*\[\s*\]/.test(studios) && retries++ < 15) {
				await new Promise(resolve => setTimeout(resolve, 750));
				queryStudios();
			} else if (tool === "list_roblox_studios") {
				console.log(studios);
				received = true;
				break;
			} else send({ id: 2, method: "tools/call", params: { name: tool, arguments: params } });
		} else if (reply.id === 2) {
			received = true;
			const result = reply.result;
			if (tool === "--list") console.log(result.tools.map(item => item.name).join("\n"));
			else if (tool === "--schema") console.log(JSON.stringify(result.tools.find(item => item.name === arg)));
			else {
				if (result.isError) process.exitCode = 1;
				for (const content of result.content ?? []) {
					if (content.type === "text") console.log(content.text);
					if (content.type === "image" && imagePath) {
						writeFileSync(imagePath, Buffer.from(content.data, "base64"));
						console.log("Saved " + imagePath);
					}
				}
			}
			break;
		}
	}
	if (!received) throw new Error("No response from Studio MCP. " + diagnostics);
} finally {
	clearTimeout(timeout);
	child.stdin.end();
}
