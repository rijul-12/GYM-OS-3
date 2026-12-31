import test from 'node:test'
import assert from 'node:assert/strict'
import { toKg, fromKg, parseDuration, formatDuration } from '../../lib/domain/progress/units.js'
import { estimate1RM, normalizeSet, normalizeWorkout, computeRecords, newAchievements, achievementStillValid, exerciseSeries, exerciseInsights, overviewStats, weekKey } from '../../lib/domain/progress/engine.js'

const sess = (id, date, sets, exerciseId = 'bench', createdAt = date) => ({ id, date, createdAt, entries: [{ exerciseId, sets: sets.map((s, i) => ({ id: `${id}-${i}`, ...s })) }] })

test('units convert and round sensibly', () => {
  assert.ok(Math.abs(toKg(100, 'lb') - 45.359237) < 1e-9)
  assert.equal(fromKg(45.359237, 'lb'), 100)
  assert.equal(fromKg(17.4, 'kg'), 17.5)
  assert.equal(parseDuration('1:30'), 90)
  assert.equal(parseDuration('1:02:03'), 3723)
  assert.ok(Number.isNaN(parseDuration('1:xx')))
  assert.equal(formatDuration(3723), '1:02:03')
  assert.equal(formatDuration(90), '1:30')
})

test('estimated 1RM only from 1–12 reps', () => {
  assert.equal(estimate1RM(100, 1), 100)
  assert.equal(estimate1RM(100, 10), 133.3)
  assert.equal(estimate1RM(100, 13), null)
  assert.equal(estimate1RM(0, 5), null)
})

test('set validation per exercise type', () => {
  assert.deepEqual(normalizeSet('weight', { weight: '60', reps: '8' }).set.weightKg, 60)
  assert.match(normalizeSet('weight', { weight: '-5', reps: '8' }).error, /negative/)
  assert.match(normalizeSet('weight', { weight: '60', reps: '8.5' }).error, /whole number/)
  assert.match(normalizeSet('weight', { weight: '60', reps: '' }).error, /reps/)
  assert.match(normalizeSet('weight', { weight: '5000', reps: '1' }).error, /too high/)
  assert.ok(Math.abs(normalizeSet('weight', { weight: '100', reps: '5' }, { weight: 'lb' }).set.weightKg - 45.359) < 0.001)
  const bw = normalizeSet('bodyweight', { reps: '10', added: '' }).set
  assert.equal(bw.reps, 10); assert.equal(bw.addedKg, null)
  assert.equal(normalizeSet('assisted', { assist: '20', reps: '8' }).set.assistKg, 20)
  assert.match(normalizeSet('assisted', { reps: '8' }).error, /assistance/)
  assert.equal(normalizeSet('time', { duration: '1:30' }).set.durationSec, 90)
  assert.match(normalizeSet('time', { duration: '' }).error, /time/)
  const c = normalizeSet('cardio', { duration: '20:00', distance: '3.2' }).set
  assert.equal(c.durationSec, 1200); assert.equal(c.distanceM, 3200)
  assert.match(normalizeSet('weight', { weight: '60', reps: '8', rpe: '11' }).error, /RPE/)
})

test('workout validation rejects future dates, empty and unknown exercises', () => {
  const lib = { bench: { id: 'bench', name: 'Bench', category: 'chest', type: 'weight', loadMode: 'barbell' } }
  const resolve = (id) => lib[id] || null
  const ok = normalizeWorkout({ date: '2026-12-30', entries: [{ exerciseId: 'bench', sets: [{ weight: 60, reps: 8 }] }] }, { resolve, todayKey: '2026-12-31' })
  assert.equal(ok.workout.entries[0].sets[0].weightKg, 60)
  assert.equal(ok.workout.entries[0].exercise.name, 'Bench')
  assert.match(normalizeWorkout({ date: '2027-01-02', entries: [] }, { resolve, todayKey: '2026-12-31' }).error, /future/)
  assert.match(normalizeWorkout({ date: '2026-12-30', entries: [] }, { resolve, todayKey: '2026-12-31' }).error, /at least one exercise/)
  assert.match(normalizeWorkout({ date: '2026-12-30', entries: [{ exerciseId: 'nope', sets: [{}] }] }, { resolve, todayKey: '2026-12-31' }).error, /wasn't found/)
  assert.match(normalizeWorkout({ date: '2026-12-30', entries: [{ exerciseId: 'bench', sets: [] }] }, { resolve, todayKey: '2026-12-31' }).error, /at least one set/)
})

test('personal records come from saved sets; warm-ups and ties do not count', () => {
  const sessions = [
    sess('a', '2026-12-01', [{ weightKg: 60, reps: 8 }, { weightKg: 100, reps: 1, warmup: true }]),
    sess('b', '2026-12-08', [{ weightKg: 62.5, reps: 6 }, { weightKg: 60, reps: 10 }]),
    sess('c', '2026-12-15', [{ weightKg: 62.5, reps: 6 }]),
  ]
  const r = computeRecords('weight', 'bench', sessions)
  assert.equal(r.max_weight.value, 62.5)
  assert.equal(r.max_weight.sessionId, 'b') // tie in c does not move it
  assert.equal(r.reps_at_weight['60'].value, 10)
  assert.equal(r.e1rm.value, 80) // 60 × (1 + 10/30)
  assert.equal(r.e1rm.sessionId, 'b')
})

test('new achievements only beat an earlier record; first log is not a PB', () => {
  const s1 = [sess('a', '2026-12-01', [{ weightKg: 60, reps: 8 }])]
  const first = newAchievements({}, computeRecords('weight', 'bench', s1), 'a')
  assert.equal(first.length, 0)
  const s2 = [...s1, sess('b', '2026-12-08', [{ weightKg: 65, reps: 5 }])]
  const got = newAchievements(computeRecords('weight', 'bench', s1), computeRecords('weight', 'bench', s2), 'b')
  const w = got.find(a => a.kind === 'max_weight')
  assert.equal(w.previous, 60); assert.equal(w.value, 65)
})

test('assisted record: less assistance is better and needs 5+ reps', () => {
  const s = [sess('a', '2026-12-01', [{ assistKg: 30, reps: 8 }], 'ap'), sess('b', '2026-12-05', [{ assistKg: 10, reps: 3 }], 'ap'), sess('c', '2026-12-09', [{ assistKg: 20, reps: 6 }], 'ap')]
  const r = computeRecords('assisted', 'ap', s)
  assert.equal(r.least_assist.value, 20)
})

test('editing or deleting the source set voids an achievement', () => {
  const a = { kind: 'max_weight', exerciseId: 'bench', sessionId: 'b', setId: 'b-0', value: 65 }
  assert.equal(achievementStillValid(a, [sess('b', '2026-12-08', [{ weightKg: 65, reps: 5 }])]), true)
  assert.equal(achievementStillValid(a, [sess('b', '2026-12-08', [{ weightKg: 60, reps: 5 }])]), false)
  assert.equal(achievementStillValid(a, []), false)
})

test('series keeps one point per day and never mixes exercises', () => {
  const s = [sess('a', '2026-12-01', [{ weightKg: 60, reps: 8 }]), sess('b', '2026-12-01', [{ weightKg: 62.5, reps: 5 }], 'bench', '2026-12-01T2'), sess('x', '2026-12-02', [{ weightKg: 200, reps: 5 }], 'squat')]
  const pts = exerciseSeries('bench', s)
  assert.equal(pts.length, 1)
  assert.equal(pts[0].topWeight, 62.5)
  assert.equal(pts[0].sets, 2)
})

test('insights are backed by records', () => {
  const s = [sess('a', '2026-12-01', [{ weightKg: 60, reps: 6 }]), sess('b', '2026-12-08', [{ weightKg: 60, reps: 7 }]), sess('c', '2026-12-15', [{ weightKg: 60, reps: 8 }])]
  const out = exerciseInsights('weight', exerciseSeries('bench', s), { todayKey: '2026-12-16' })
  assert.ok(out.some(o => /reps rose from 6 to 8/.test(o.text)))
  const flat = [sess('a', '2026-12-01', [{ weightKg: 60, reps: 8 }]), sess('b', '2026-12-08', [{ weightKg: 60, reps: 8 }]), sess('c', '2026-12-15', [{ weightKg: 60, reps: 8 }])]
  assert.ok(exerciseInsights('weight', exerciseSeries('bench', flat), { todayKey: '2026-12-16' }).some(o => /stayed at 60 kg/.test(o.text)))
  const old = exerciseInsights('weight', exerciseSeries('bench', [sess('a', '2026-11-01', [{ weightKg: 60, reps: 8 }])]), { todayKey: '2026-12-16' })
  assert.ok(old.some(o => /45 days ago/.test(o.text)))
  assert.deepEqual(exerciseInsights('weight', [], { todayKey: '2026-12-16' }), [])
})

test('overview: weekly counts and streak', () => {
  assert.equal(weekKey('2026-12-31'), '2026-12-28') // Thursday → Monday
  const s = [sess('a', '2026-12-29', []), sess('b', '2026-12-22', []), sess('c', '2026-12-15', []), sess('d', '2026-12-01', [])]
  const o = overviewStats(s, [{ exerciseId: 'bench', date: '2026-12-20' }, { exerciseId: 'bench', date: '2026-12-21', voided: true }], { todayKey: '2026-12-31' })
  assert.equal(o.workouts, 4); assert.equal(o.thisWeek, 1); assert.equal(o.streakWeeks, 3); assert.equal(o.personalBests, 1)
})

test('achievement history is rebuilt from saved workouts', async () => {
  const { achievementHistory } = await import('../../lib/domain/progress/engine.js')
  const A = sess('a', '2026-12-01', [{ weightKg: 60, reps: 8 }])
  const B = sess('b', '2026-12-08', [{ weightKg: 65, reps: 5 }])
  const C = sess('c', '2026-12-15', [{ weightKg: 70, reps: 3 }])
  let h = achievementHistory('weight', 'bench', [A, B, C]).filter(x => x.kind === 'max_weight')
  assert.deepEqual(h.map(x => [x.sessionId, x.previous, x.value]), [['b', 60, 65], ['c', 65, 70]])
  // Editing A up to 72 kg: B and C are no longer bests.
  const A2 = sess('a', '2026-12-01', [{ weightKg: 72, reps: 2 }])
  h = achievementHistory('weight', 'bench', [A2, B, C]).filter(x => x.kind === 'max_weight')
  assert.equal(h.length, 0)
  // Deleting B: C now improves on A directly.
  h = achievementHistory('weight', 'bench', [A, C]).filter(x => x.kind === 'max_weight')
  assert.deepEqual(h.map(x => [x.sessionId, x.previous, x.value]), [['c', 60, 70]])
})

test('quick PB: summary picks the right number per type and marks quick saves', async () => {
  const { quickSummary, normalizeWorkout } = await import('../../lib/domain/progress/engine.js')
  const bench = { id: 'chest.barbell-bench-press', type: 'weight' }
  const s = (date, kg, reps = 1) => ({ id: date, date, entries: [{ exerciseId: bench.id, sets: [{ weightKg: kg, reps }] }] })
  const q = quickSummary(bench, [s('2026-01-01', 50), s('2026-02-01', 55, 3), s('2026-03-01', 52.5)])
  assert.equal(q.best.value, 55); assert.equal(q.best.reps, 3); assert.equal(q.points.length, 3); assert.equal(q.change, 2.5)
  const pull = { id: 'back.assisted-pull-ups', type: 'assisted' }
  const a = (date, kg) => ({ id: date, date, entries: [{ exerciseId: pull.id, sets: [{ assistKg: kg, reps: 6 }] }] })
  assert.equal(quickSummary(pull, [a('2026-01-01', 30), a('2026-02-01', 20)]).best.value, 20, 'less assistance is better')
  assert.equal(quickSummary(bench, []), null)
  const resolve = () => ({ id: bench.id, name: 'Bench', category: 'chest', type: 'weight' })
  const one = normalizeWorkout({ date: '2026-03-01', quick: true, entries: [{ exerciseId: bench.id, sets: [{ weight: '60', reps: '1' }] }] }, { resolve, todayKey: '2026-03-02' })
  assert.equal(one.workout.quick, true)
  const two = normalizeWorkout({ date: '2026-03-01', quick: true, entries: [{ exerciseId: bench.id, sets: [{ weight: '60', reps: '1' }, { weight: '50', reps: '5' }] }] }, { resolve, todayKey: '2026-03-02' })
  assert.equal(two.workout.quick, undefined, 'only a single set counts as a quick PB')
})
