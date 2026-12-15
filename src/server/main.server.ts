// server/main.server.ts
import { Connector } from "shared/Connector";
import { Network } from "shared/network/Network";
import { Bootstrap } from "shared/Bootstrap";

const lifecycle = new Connector();

// 1. Network remotes
Network.initialize();

// 2. Bootstrap services (Init → Start → PlayerAdded для уже сидящих)
const servicesFolder = script.Parent!.WaitForChild("services") as Folder;
Bootstrap.load(servicesFolder);

lifecycle.once(script.Destroying, () => {
	Bootstrap.stop();
	Network.shutdown();
	lifecycle.dispose();
});
