// A learner's send: delivered to the main agent of the session the map lives in, as that person's message. Adapted from
// Pi Roam's html-widgets plugin: the sender is the call's principal, and their Send on the agent is held meanwhile.
import {
	type Ctx,
	forbidden,
	type Host,
	invalid,
	type KindName,
	type PiRoamPrincipal,
	sessionOf,
	until,
	type Watchable,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { type MapId, MapSend, type MapSendData } from "./contract.ts";

type Target = {
	readonly host: Pick<Host<PiRoamPrincipal>, "root">;
	readonly workspace: WorkspaceId;
	readonly map: MapId;
	readonly given: Watchable<Readonly<Record<string, { readonly depth: number; readonly name: string }>>>;
	readonly place: Watchable<KindName | null>;
};

const escaped = (text: string) =>
	text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export async function sent(
	{ host, workspace, map, given, place }: Target,
	{ json, requestId }: { readonly json: string; readonly requestId: string },
	ctx: Ctx<PiRoamPrincipal>,
): Promise<null> {
	const principal = ctx.principal;
	if (principal?.kind !== "person") throw forbidden("understanding-map: only a person sends");
	let value: string;
	try {
		value = JSON.stringify(JSON.parse(json));
	} catch {
		throw invalid("args", "understanding-map: a send is JSON");
	}
	const answers = await until(given, () => true, ctx);
	const answer = Object.hasOwn(answers, map) ? answers[map] : undefined;
	if (answer?.depth !== 0 || (await until(place, () => true, ctx)) !== SessionWorkspace.name) {
		throw invalid("args", "understanding-map: this map lives in no session seen here");
	}
	const session = sessionOf(workspace);
	const access = await ctx.get(SessionAccess, { session, callerKey: callerKey(principal) });
	const lost = new AbortController();
	const watching = new AbortController();
	try {
		const sends = (now: { readonly ticks: readonly string[] } | null) => now?.ticks.includes("send") === true;
		if (!sends(await until(access.answer, (now) => now !== undefined, ctx))) {
			throw forbidden("understanding-map: you may not send to this session's agent");
		}
		void until(access.answer, (now) => !sends(now), withAbortSignal(watching.signal, ctx)).then(
			() => lost.abort(),
			() => {
				if (!watching.signal.aborted) lost.abort();
			},
		);
		const data: MapSendData = { map, name: answer.name, json: value };
		const body = value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
		await host.root(
			async (root) =>
				(await root.get(SessionControl, { session })).send(
					{
						text: `<map-send map="${escaped(map)}" name="${escaped(answer.name)}">${body}</map-send>`,
						author: { kind: "person", person: principal.person, name: principal.name },
						entry: { kind: MapSend.kind, data },
						requestId: `${map}:${requestId}`,
						whenBusy: "followUp",
					},
					root,
				),
			withAbortSignal(lost.signal, ctx),
		);
	} finally {
		watching.abort();
		access.release();
	}
	return null;
}
