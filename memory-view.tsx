// What the learner understood, as a map of islands (memory-map.ts), with what a place on it says beside it. Everything
// on the map is reached from the side too: what is worth recalling, the search, a topic's concepts and their links.
import { NeurologyIcon, type ThingViewProps, useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import type { MemoryKind } from "./contract.ts";
import { settled } from "./memory-layout.ts";
import { type Chart, chart } from "./memory-map.ts";
import { DAY, daysAgo, dueAt, linkKey, type Relation } from "./memory-rules.ts";
import { css } from "./style.ts";
import { en } from "./words.ts";

export const MEMORY_READ = ["memory"] as const;

const NAMES: Record<Relation, string> = {
	basis: "바탕",
	same: "같은 원리",
	contrast: "대비",
	part: "부분",
	kind: "한 종류",
};
/** What the other end is to the chosen concept: when the link leaves it, and when it arrives. */
const SEEN: Record<Relation, readonly [leaves: string, arrives: string]> = {
	basis: ["이것을 바탕으로", "이것의 바탕"],
	same: ["같은 원리", "같은 원리"],
	contrast: ["대비", "대비"],
	part: ["이것이 속한 전체", "이것의 부분"],
	kind: ["이것은 한 종류", "이것의 한 종류"],
};
const FOUND = 20;
/** How many concepts to offer for recalling at once: a long list would only discourage. */
const OFFERED = 3;

export function MemoryScreen({ held }: ThingViewProps<typeof MemoryKind, typeof MEMORY_READ>) {
	// a concept always has a place: the server gives it one, this only covers one it has not
	const memory = settled(held.data.memory);
	const action = useAction(held);
	const [failed, setFailed] = useState("");
	const [chosen, setChosen] = useState("");
	const [island, setIsland] = useState("");
	const [query, setQuery] = useState("");
	useEffect(() => {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(css);
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
		return () => {
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
		};
	}, []);

	const now = Date.now();
	const all = Object.entries(memory.concepts).sort(([, a], [, b]) => a.learned - b.learned);
	const concepts = all.filter(([, c]) => !c.whole);
	const links = Object.values(memory.links);
	const empty = concepts.length === 0;
	const korean = all.length
		? all.some(([, c]) => /[가-힣]/.test(c.topic + c.title))
		: navigator.language.startsWith("ko");
	const t = (words: string, ...values: (string | number)[]) => {
		let i = 0;
		return (korean ? words : (en[words] ?? words)).replace(/\{\}/g, () => String(values[i++]));
	};
	const change = async (run: Parameters<typeof action.overlap>[0]) => {
		setFailed("");
		const result = await action.overlap(run);
		if (result.kind === "failed") setFailed(t("저장하지 못했어요. {}", result.error));
		return result.kind !== "failed";
	};
	const choose = (id: string) => {
		setChosen(id);
		setIsland("");
		setQuery("");
	};
	const visit = (topic: string) => {
		choose("");
		setIsland(topic);
		map.current?.fit(topic);
	};
	const forget = async (id: string) => {
		if (await change((ctx) => held.can.read!.forget({ ids: [id] }, ctx))) choose("");
	};
	/** Where a village was just dropped, shown until its saved place (`was`) changes or the save fails. */
	const [dropped, setDropped] = useState<Record<string, { x: number; y: number; was: string }>>({});
	const saved = (id: string) => JSON.stringify(memory.spots[id]);
	const spotOf = (id: string) => {
		const put = dropped[id];
		return put?.was === saved(id) ? { x: put.x, y: put.y } : memory.spots[id]!;
	};
	const move = async (id: string, x: number, y: number) => {
		setDropped((all) => ({ ...all, [id]: { x, y, was: saved(id) } }));
		if (await change((ctx) => held.can.read!.move({ id, x, y }, ctx))) return;
		setDropped(({ [id]: _, ...rest }) => rest);
	};

	// ── the map ──
	const canvas = useRef<HTMLCanvasElement>(null);
	const map = useRef<Chart>(undefined);
	const calls = useRef({ choose, visit, move });
	calls.current = { choose, visit, move };
	useEffect(() => {
		if (empty) return;
		const made = chart(canvas.current!, {
			village: (id) => calls.current.choose(id),
			topic: (name) => calls.current.visit(name),
			sea: () => calls.current.choose(""),
			moved: (...to) => void calls.current.move(...to),
		});
		map.current = made;
		return () => {
			map.current = undefined;
			made.destroy();
		};
	}, [empty]);
	// drawn from what changed, not from every keystroke in the search
	const shown = JSON.stringify({
		villages: concepts.map(([id, c]) => ({
			id,
			topic: c.topic,
			title: c.title,
			headline: c.headline,
			strength: c.strength,
			due: dueAt(c) <= now,
			...spotOf(id),
		})),
		links,
	});
	useEffect(() => {
		if (empty) return;
		const says = (rel: Relation) => (korean ? NAMES[rel] : (en[NAMES[rel]] ?? rel));
		map.current?.draw(JSON.parse(shown), chosen, says);
	}, [empty, shown, chosen, korean]);

	const picked = Object.hasOwn(memory.concepts, chosen) ? memory.concepts[chosen] : undefined;
	const here = concepts.filter(([, c]) => c.topic === island);
	const recap = all.find(([, c]) => c.whole && c.topic === island)?.[1];
	const wanted = query.trim().toLowerCase();
	const found = wanted
		? concepts.filter(([, c]) => `${c.title} ${c.topic} ${c.headline}`.toLowerCase().includes(wanted))
		: [];
	const due = concepts.filter(([, c]) => dueAt(c) <= now).sort(([, a], [, b]) => dueAt(a) - dueAt(b));
	const last = picked ? daysAgo(picked.at, now) : 0;
	const wait = picked ? Math.ceil((dueAt(picked) - now) / DAY) : 0;
	const joined = links.flatMap((l) => {
		const other = l.from === chosen ? l.to : l.to === chosen ? l.from : undefined;
		const c = other === undefined ? undefined : memory.concepts[other];
		return other !== undefined && c ? [{ l, other, c, seen: SEEN[l.rel][l.from === chosen ? 0 : 1] }] : [];
	});
	const row = (id: string, title: string, under: string) => (
		<li key={id}>
			<button type="button" onClick={() => choose(id)}>
				<b>{title}</b>
				<span>{under}</span>
			</button>
		</li>
	);

	return (
		<div className="um">
			<div className={`um-isles${empty ? " um-none" : ""}`}>
				<header>
					<h1>
						<NeurologyIcon aria-hidden="true" />
						{t("내가 배운 것")}
					</h1>
					<div className="um-mute" aria-live="polite">
						{failed ||
							(empty
								? t("아직 기억해 둔 것이 없어요. 지도에서 내 말로 설명해 확인받으면 여기에 남아요.")
								: t("개념 {}개 중 {}개가 또렷해요.", concepts.length, concepts.length - due.length))}
					</div>
					{!empty && (
						<input
							type="search"
							value={query}
							aria-label={t("개념 찾기")}
							placeholder={t("개념 찾기")}
							onChange={(event) => setQuery(event.target.value)}
						/>
					)}
				</header>
				{!empty && (
					<div className="um-board">
						<canvas ref={canvas} role="img" aria-label={t("기억 지도. 옆의 목록에서도 모두 열 수 있어요.")} />
						<div className="um-zoom">
							<button type="button" aria-label={t("작게 보기")} onClick={() => map.current?.zoom(1 / 1.4)}>
								−
							</button>
							<button type="button" aria-label={t("크게 보기")} onClick={() => map.current?.zoom(1.4)}>
								+
							</button>
							<button
								type="button"
								onClick={() => {
									choose("");
									map.current?.fit();
								}}
							>
								{t("전체 보기")}
							</button>
						</div>
					</div>
				)}
				{!empty && (
					<section className="um-side" aria-live="polite">
						{wanted ? (
							<>
								<p className="um-mute">{t("찾은 개념 {}개", found.length)}</p>
								<ul>{found.slice(0, FOUND).map(([id, c]) => row(id, c.title, c.topic))}</ul>
								{found.length > FOUND && (
									<p className="um-mute">{t("더 있어요. 조금 더 자세히 적어 보세요.")}</p>
								)}
							</>
						) : picked ? (
							<>
								<div className="um-top">
									<button type="button" className="um-plain" onClick={() => visit(picked.topic)}>
										{picked.topic}
									</button>
									<button type="button" onClick={() => choose("")}>
										{t("닫기")}
									</button>
								</div>
								<h2>{picked.title}</h2>
								<p>{picked.headline}</p>
								{picked.words && (
									<>
										<p className="um-mute">{t("내가 한 말")}</p>
										<p className="um-said">{picked.words}</p>
									</>
								)}
								<p className="um-mute">
									{last ? t("마지막으로 떠올린 때: {}일 전", last) : t("마지막으로 떠올린 때: 오늘")}
									{" · "}
									{wait <= 0 ? t("지금 떠올리면 좋아요") : t("{}일 뒤에 다시", wait)}
								</p>
								<h3>{t("이어진 개념")}</h3>
								{joined.length ? (
									<ul>
										{joined.map(({ l, other, c, seen }) => (
											<li key={linkKey(l.from, l.to)}>
												<button type="button" onClick={() => choose(other)}>
													<small>{t(seen)}</small>
													<b>{c.title}</b>
													<span>{l.why}</span>
												</button>
												{l.words && <p className="um-said">{l.words}</p>}
											</li>
										))}
									</ul>
								) : (
									<p className="um-mute">{t("아직 이어진 개념이 없어요.")}</p>
								)}
								<div className="um-row">
									<button
										type="button"
										aria-label={`${t("지우기")}: ${picked.title}`}
										onClick={() => void forget(chosen)}
									>
										{t("지우기")}
									</button>
								</div>
							</>
						) : here.length ? (
							<>
								<div className="um-top">
									<h2>{island}</h2>
									<button type="button" onClick={() => choose("")}>
										{t("닫기")}
									</button>
								</div>
								{recap?.words && (
									<>
										<p className="um-mute">{t("이 주제 전체를 설명한 말")}</p>
										<p className="um-said">{recap.words}</p>
									</>
								)}
								<ul>{here.map(([id, c]) => row(id, c.title, c.headline))}</ul>
							</>
						) : (
							<>
								{due.length > 0 && (
									<>
										<h3>{t("안개가 끼기 시작한 곳")}</h3>
										<ul>{due.slice(0, OFFERED).map(([id, c]) => row(id, c.title, c.topic))}</ul>
									</>
								)}
								<h3>{t("읽는 법")}</h3>
								<p>{t("주제는 섬, 개념은 마을이에요. 다른 섬과 이어진 관계는 뱃길로 보여요.")}</p>
								<p>{t("안개가 낀 마을은 희미해진 기억, 나무가 자란 마을은 오래 남은 기억이에요.")}</p>
								<p className="um-mute">{t("마을을 끌면 자리를 옮길 수 있어요. 옮긴 자리는 그대로 남아요.")}</p>
							</>
						)}
					</section>
				)}
			</div>
		</div>
	);
}
