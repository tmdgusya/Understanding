// Where each map is open now, and what is looked at there. Adapted from Pi Roam's html-widgets plugin (`WidgetFrame`):
// each open map's page holds a `MapTab`, so a closed browser tab or a lost connection takes it out. Nothing is stored.
import {
	type Admit,
	allow,
	arr,
	constant,
	deny,
	type FacetHost,
	map,
	method,
	obj,
	type PiRoamPrincipal,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { callerKey, Gives } from "@earendil-works/pi-roam/v1/server";
import { MapId, MapKind, MapTab, OpenMap, Seen } from "./contract.ts";
import { understandingMapPlugin } from "./plugin.ts";

/** Every open map, by map. `key` is made of the map, the person and their tab, so nobody speaks for another's. */
export const OpenMaps = understandingMapPlugin.local("open-maps", {
	version: 1,
	params: {},
	members: {
		byMap: map(arr(OpenMap)),
		seen: method(obj({ key: str(), map: MapId, person: str(), name: str(), seen: Seen })),
		closed: method(obj({ key: str() })),
	},
});

type Row = { readonly map: MapId; readonly open: Static<typeof OpenMap> };
type Person = Extract<PiRoamPrincipal, { readonly kind: "person" }>;
const keyOf = (on: MapId, person: Person, tab: string) => JSON.stringify([on, callerKey(person), tab]);

export function serveTabs(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(OpenMaps, (_params, self) => {
		const rows = self.writable<ReadonlyMap<string, Row>>(new Map());
		const held = host.references(MapTab);
		self.on(held, ({ value }) => {
			const keys = new Set(
				value.map(({ params, principal }) =>
					principal?.kind === "person" ? keyOf(params.map, principal, params.tab) : "",
				),
			);
			const left = [...rows.value].filter(([key]) => keys.has(key));
			if (left.length !== rows.value.size) rows.set(new Map(left));
		});
		return {
			byMap: self.derive([rows], ([now]) => {
				const by: Record<string, Static<typeof OpenMap>[]> = {};
				for (const { map: on, open } of now.values()) by[on] = [...(by[on] ?? []), open];
				return by;
			}),
			seen: async ({ key, map: on, person, name, seen }) => {
				const at = Date.now();
				const since = rows.value.get(key)?.open.since ?? at;
				rows.set(new Map(rows.value).set(key, { map: on, open: { person, name, ...seen, since, changed: at } }));
				return null;
			},
			closed: async ({ key }) => {
				const left = new Map(rows.value);
				if (left.delete(key)) rows.set(left);
				return null;
			},
		};
	});
	host.serve(
		MapTab,
		({ map: on, tab }, principal, _admitted, self) => {
			const hub = self.get(OpenMaps, {});
			// admitted for people only (`reader`)
			const person = principal as Person;
			const key = keyOf(on, person, tab);
			return {
				seen: (seen, ctx) => hub.seen({ key, map: on, person: person.person, name: person.name, seen }, ctx),
				closed: (ctx) => hub.closed({ key }, ctx),
			};
		},
		{ admit: reader },
	);
}

const NO_READ = deny("understanding-map: no access to this map");
/** A person who may read the map where they see it, for as long as they may. */
const reader: Admit<typeof MapTab, PiRoamPrincipal> = ({ workspace, map: on }, principal, self) => {
	if (principal.kind !== "person") return constant(NO_READ);
	const { answers } = self.get(Gives, { workspace, callerKey: callerKey(principal) });
	return self.derive([answers], ([given]) => {
		const answer = Object.hasOwn(given, on) ? given[on] : undefined;
		return answer?.kind === MapKind.name && answer.ticks.includes("read") ? allow({}) : NO_READ;
	});
};
