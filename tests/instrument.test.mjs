import {
	recordNightStart,
	recordCardSeen,
	recordNightEnd,
	recordSessionStart,
	serialize,
	parse,
	summarize,
	recordComprehension,
	recordTowerPull,
	recordTowerCollapse,
	recordTowerRebuild,
	rebuildAfterCollapseMetric,
} from '../src/lib/instrument/session-counters.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
	if (ok) {
		pass++;
		console.log(`  ok  ${name}`);
	} else {
		fail++;
		console.log(`FAIL ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
	}
};

// ---- Test 1: fresh state from garbage input ----
{
	const state = parse('invalid json!!!');
	const result = summarize(state);
	check('fresh state: nightsStarted is 0', result.nightsStarted === 0, { got: result.nightsStarted });
	check('fresh state: nightsCompleted is 0', result.nightsCompleted === 0, { got: result.nightsCompleted });
	check('fresh state: lastCardReached is 0', result.lastCardReached === 0, { got: result.lastCardReached });
	check('fresh state: returningSessions is 0', result.returningSessions === 0, { got: result.returningSessions });
}

// ---- Test 2: parse null/undefined/empty ----
{
	const s1 = parse(null);
	check('parse null: valid state', s1.nightsStarted === 0, { got: s1 });

	const s2 = parse(undefined);
	check('parse undefined: valid state', s2.nightsStarted === 0, { got: s2 });

	const s3 = parse('');
	check('parse empty string: valid state', s3.nightsStarted === 0, { got: s3 });
}

// ---- Test 3: completed night ----
{
	let state = parse('{}');
	state = recordNightStart(1000, state);
	state = recordCardSeen(1, state);
	state = recordCardSeen(3, state);
	state = recordNightEnd('completed', state);

	const result = summarize(state);
	check('completed night: nightsCompleted is 1', result.nightsCompleted === 1, { got: result.nightsCompleted });
	check('completed night: lastCardReached is 3', result.lastCardReached === 3, { got: result.lastCardReached });
	check('completed night: nightsStarted is 1', result.nightsStarted === 1, { got: result.nightsStarted });
}

// ---- Test 4: abandoned night at card 3 ----
{
	let state = parse('{}');
	state = recordNightStart(1000, state);
	state = recordCardSeen(3, state);
	state = recordNightEnd('abandoned', state);

	const result = summarize(state);
	// nightsAbandoned is tracked in state but NOT in summarize return value
	check('abandoned night: state.nightsAbandoned is 1', state.nightsAbandoned === 1, { got: state.nightsAbandoned });
	check('abandoned night: lastCardReached is 3', result.lastCardReached === 3, { got: result.lastCardReached });
	check('abandoned night: nightsStarted is 1', result.nightsStarted === 1, { got: result.nightsStarted });
}

// ---- Test 5: second session counted as returning ----
{
	let state = parse('{}');
	// First session
	state = recordSessionStart(1000, state);
	state = recordNightStart(1000, state);
	state = recordCardSeen(2, state);
	state = recordNightEnd('completed', state);

	// Second session – should be returning
	state = recordSessionStart(2000, state);
	state = recordNightStart(2000, state);  // nightsStarted increments to 2
	check('returning session: returningSessions is 1', state.returningSessions === 1, {
		got: state.returningSessions,
	});
	check('returning session: nightsStarted is 2', state.nightsStarted === 2, {
		got: state.nightsStarted,
	});

	const result = summarize(state);
	check('returning session: nightsCompleted is 1', result.nightsCompleted === 1, {
		got: result.nightsCompleted,
	});
}

// ---- Test 6: summarize numbers add up ----
{
	let state = parse('{}');
	state = recordSessionStart(1000, state);
	state = recordNightStart(1000, state);
	state = recordCardSeen(1, state);
	state = recordCardSeen(2, state);
	state = recordNightEnd('completed', state);

	state = recordSessionStart(2000, state);
	state = recordNightStart(2000, state);
	state = recordCardSeen(3, state);
	state = recordNightEnd('abandoned', state);

	const result = summarize(state);
	check('summarize: nightsStarted is 2', result.nightsStarted === 2, { got: result.nightsStarted });
	check('summarize: nightsCompleted is 1', result.nightsCompleted === 1, { got: result.nightsCompleted });
	check('summarize: lastCardReached is 3', result.lastCardReached === 3, { got: result.lastCardReached });
	check('summarize: returningSessions is 1', result.returningSessions === 1, { got: result.returningSessions });
}

// ---- Test 7: serialize / parse round-trip ----
{
	const original = parse('{}');
	original.nightsStarted = 5;
	original.lastCardReached = 4;

	const serialized = serialize(original);
	const parsed = parse(serialized);

	check('serialize/parse round-trip: nightsStarted', parsed.nightsStarted === 5, {
		got: parsed.nightsStarted,
	});
	check('serialize/parse round-trip: lastCardReached', parsed.lastCardReached === 4, {
		got: parsed.lastCardReached,
	});
}

// ---- Test 8: summarize with fresh (garbage) state returns all zeros ----
{
	const state = parse('random garbage');
	const result = summarize(state);
	const allZero =
		result.nightsStarted === 0 &&
		result.nightsCompleted === 0 &&
		result.lastCardReached === 0 &&
		result.returningSessions === 0;
	check('summarize garbage: all zeros', allZero, { got: result });
}


// ---- Comprehension counters (2026-12-16): parse defaults + pure increments ----
{
	const legacy = parse(JSON.stringify({ nightsStarted: 3, nightsCompleted: 1, nightsAbandoned: 0, lastCardReached: 9, returningSessions: 2 }));
	check('legacy counters: comprehension fields default 0', legacy.coachSeen === 0 && legacy.strikeToggles === 0 && legacy.installAccepted === 0, { got: legacy });
	const bumped = recordComprehension('strikeToggles', recordComprehension('coachSeen', legacy));
	check('recordComprehension increments only its kind', bumped.coachSeen === 1 && bumped.strikeToggles === 1 && bumped.coachDismissed === 0 && bumped.nightsStarted === 3, { got: bumped });
	const round = parse(serialize(bumped));
	check('comprehension counters survive serialize round-trip', round.coachSeen === 1 && round.strikeToggles === 1, { got: round });
	check('summarize carries comprehension fields', summarize(bumped).coachSeen === 1 && summarize(bumped).installPromptShown === 0, { got: summarize(bumped) });
}


// ---- Tower counters: rebuild-after-collapse is THE playtest metric (v2 §4.2) ----
{
	let state = parse(null);
	check('tower: metric not estimable before any collapse', rebuildAfterCollapseMetric(state).metric === null, {
		got: rebuildAfterCollapseMetric(state),
	});

	state = recordTowerPull(recordTowerPull(state));
	check('tower: pulls counted', state.towerPulls === 2, { got: state.towerPulls });

	state = recordTowerCollapse(state);
	check('tower: collapse is den and arms pending', state.towerCollapses === 1 && state.collapsePending === true, {
		got: { collapses: state.towerCollapses, pending: state.collapsePending },
	});

	state = recordTowerRebuild(state);
	check('tower: first rebuild credits num once', state.towerRebuilds === 1 && state.collapsePending === false, {
		got: { rebuilds: state.towerRebuilds, pending: state.collapsePending },
	});

	state = recordTowerRebuild(state);
	check('tower: extra placements do not re-credit num', state.towerRebuilds === 1 && state.towerRebuildPlacements === 2, {
		got: { rebuilds: state.towerRebuilds, placements: state.towerRebuildPlacements },
	});

	const m = rebuildAfterCollapseMetric(state);
	check('tower: metric = num/den', m.num === 1 && m.den === 1 && m.metric === 1, { got: m });

	const round = parse(serialize(state));
	check('tower: counters survive serialize round-trip',
		round.towerPulls === 2 && round.towerCollapses === 1 && round.towerRebuilds === 1 && round.towerRebuildPlacements === 2,
		{ got: round });

	const garbage = parse('{"towerPulls":"x","towerCollapses":-1,"collapsePending":"yes"}');
	check('tower: garbage coerces safe',
		garbage.towerPulls === 0 && garbage.towerCollapses === 0 && garbage.collapsePending === false,
		{ got: garbage });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);