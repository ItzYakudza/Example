import { MessagingService } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";

const TOPIC = "AdminAnnounceBus_v1";

interface AnnouncementPacket {
	AdminName?: string;
	Message?: string;
	SentAt?: number;
	OriginJobId?: string;
}

export const AnnounceService: ServiceModule = {
	Id: "AnnounceService",

	Init() {
		task.spawn(() => {
			while (true) {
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
					print("[AnnounceService] Global announcement channel connected.");
					break;
				}
				warn(`[AnnounceService] Subscribe failed: ${result}`);
				task.wait(15);
			}
		});
	},
};
