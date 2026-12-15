import { MessagingService } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import { Connector } from "shared/Connector";

const TOPIC = "AdminAnnounceBus_v1";

interface AnnouncementPacket {
	AdminName?: string;
	Message?: string;
	SentAt?: number;
	OriginJobId?: string;
}

let lifecycle = new Connector();

export const AnnounceService: ServiceModule = {
	Id: "AnnounceService",

	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		lifecycle.spawn(() => {
			while (lifecycle.isConnected()) {
				const [ok, result] = pcall(() =>
					MessagingService.SubscribeAsync(TOPIC, (message) => {
						const packet = message.Data as AnnouncementPacket;
						if (!typeIs(packet, "table") || packet.OriginJobId === game.JobId ||
							!typeIs(packet.AdminName, "string") ||
							!typeIs(packet.Message, "string")) return;
						const [adminName] = string.gsub(string.sub(packet.AdminName, 1, 48), "[%c]", "");
						const [text] = string.gsub(string.sub(packet.Message, 1, 180), "[%c]", " ");
						if (adminName.size() === 0 || text.size() === 0) return;
						Network.fireAllClients("Announce", adminName, text);
					}),
				);
				if (ok) {
					lifecycle.own(result as RBXScriptConnection);
					print("[AnnounceService] Global announcement channel connected.");
					break;
				}
				warn(`[AnnounceService] Subscribe failed: ${result}`);
				task.wait(15);
			}
		});
	},

	Destroy() {
		lifecycle.dispose();
		lifecycle = new Connector();
	},
};
