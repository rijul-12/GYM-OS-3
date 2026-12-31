// BGM Progress built-in exercise library. Ids are stable and must never be
// renamed: saved workouts point at them. Guidance is general and conservative;
// it is not medical advice and never suggests maximal attempts.

export const CATEGORIES = [
  { id: 'chest', label: 'Chest', group: 'Chest' },
  { id: 'back', label: 'Back', group: 'Back' },
  { id: 'shoulders', label: 'Shoulders', group: 'Shoulders' },
  { id: 'biceps', label: 'Biceps', group: 'Arms' },
  { id: 'triceps', label: 'Triceps', group: 'Arms' },
  { id: 'legs', label: 'Legs', group: 'Legs' },
  { id: 'core', label: 'Core', group: 'Core' },
  { id: 'forearms', label: 'Forearms', group: 'Arms' },
  { id: 'cardio', label: 'Cardio', group: null },
]
export const CATEGORY_IDS = CATEGORIES.map(c => c.id)
export const EQUIPMENT = { barbell: 'Barbell', dumbbell: 'Dumbbells', machine: 'Machine', cable: 'Cable', bodyweight: 'Bodyweight', 'cardio-machine': 'Cardio machine', other: 'Other' }

const SAFETY = {
  chest: ['Use a spotter or safety arms for heavy barbell pressing.', 'Keep your shoulder blades pulled back and down to protect the shoulders.'],
  back: ['Keep your spine neutral; avoid rounding your lower back under load.', 'Control the weight on the way down instead of letting it drop.'],
  shoulders: ['Shoulders are easy to strain: use moderate weights and a full, pain-free range.', 'Avoid shrugging up towards your ears unless the exercise is a shrug.'],
  biceps: ['Keep the movement controlled; swinging the weight shifts strain to the lower back.'],
  triceps: ['Keep elbows comfortable; stop if you feel sharp pain at the elbow.'],
  legs: ['Keep knees tracking in line with your toes.', 'Brace your core before each rep and use safety pins or a rack for heavy barbell work.'],
  core: ['Breathe steadily; don\u2019t hold your breath for long holds.', 'Stop if you feel pain in your lower back.'],
  forearms: ['Use light-to-moderate weights; wrists and grip tire quickly.'],
  cardio: ['Warm up for a few minutes and build intensity gradually.', 'Stay hydrated and stop if you feel dizzy, faint or chest discomfort.'],
}

// [id, name, equipment, type, loadMode, primary, secondary, steps, mistakes, tips]
const RAW = {
  chest: [
    ['barbell-bench-press', 'Barbell Bench Press', 'barbell', 'weight', 'barbell', ['Chest'], ['Front shoulders', 'Triceps'], ['Lie with eyes under the bar, feet flat.', 'Grip slightly wider than shoulders; unrack with straight arms.', 'Lower the bar to mid-chest under control.', 'Press back up to straight arms.'], ['Bouncing the bar off the chest', 'Flaring elbows straight out to the sides', 'Lifting hips off the bench'], ['Keep elbows about 45–70° from your body.', 'Drive your feet into the floor for a stable base.']],
    ['incline-barbell-bench-press', 'Incline Barbell Bench Press', 'barbell', 'weight', 'barbell', ['Upper chest'], ['Front shoulders', 'Triceps'], ['Set the bench to about 30°.', 'Lower the bar to your upper chest.', 'Press up and slightly back over your shoulders.'], ['Bench set too steep (turns it into a shoulder press)', 'Losing upper-back tightness'], ['A lower incline (15–30°) keeps the work on the chest.']],
    ['dumbbell-bench-press', 'Dumbbell Bench Press', 'dumbbell', 'weight', 'dumbbell', ['Chest'], ['Front shoulders', 'Triceps'], ['Sit with dumbbells on your thighs, then lie back and bring them to chest level.', 'Press up until arms are straight, dumbbells close together.', 'Lower slowly to a comfortable stretch.'], ['Dropping the dumbbells too low', 'Clashing the weights at the top'], ['Log the weight of one dumbbell; BGM shows the combined weight too.']],
    ['incline-dumbbell-press', 'Incline Dumbbell Press', 'dumbbell', 'weight', 'dumbbell', ['Upper chest'], ['Front shoulders', 'Triceps'], ['Set the bench to about 30°.', 'Press the dumbbells up over your upper chest.', 'Lower under control to chest level.'], ['Arching the lower back to turn it into a flat press'], ['Pause briefly at the bottom to avoid bouncing.']],
    ['decline-bench-press', 'Decline Bench Press', 'barbell', 'weight', 'barbell', ['Lower chest'], ['Triceps', 'Front shoulders'], ['Secure your legs on a decline bench.', 'Lower the bar to your lower chest.', 'Press back up.'], ['Using a decline that is too steep'], ['Always use a spotter: getting out of a decline bench is awkward.']],
    ['dumbbell-fly', 'Dumbbell Fly', 'dumbbell', 'weight', 'dumbbell', ['Chest'], ['Front shoulders'], ['Lie on a bench with dumbbells above your chest, elbows slightly bent.', 'Open your arms in a wide arc until you feel a stretch.', 'Bring them back together along the same arc.'], ['Straightening the arms fully', 'Going too heavy and too deep'], ['Think of hugging a large tree; keep the elbow bend fixed.']],
    ['cable-crossover', 'Cable Crossover', 'cable', 'weight', 'cable', ['Chest'], ['Front shoulders'], ['Set pulleys high, take a handle in each hand and step forward.', 'With a slight elbow bend, bring the handles down and together.', 'Return slowly.'], ['Pulling with the arms instead of the chest', 'Leaning too far forward'], ['Squeeze for a second where the hands meet.']],
    ['pec-deck-fly', 'Pec Deck Fly', 'machine', 'weight', 'machine', ['Chest'], ['Front shoulders'], ['Adjust the seat so handles are at chest height.', 'Bring the pads or handles together in front of you.', 'Open slowly to a comfortable stretch.'], ['Letting the weight stack slam between reps'], ['Keep your back against the pad.']],
    ['chest-press-machine', 'Chest Press Machine', 'machine', 'weight', 'machine', ['Chest'], ['Triceps', 'Front shoulders'], ['Adjust the seat so handles line up with mid-chest.', 'Press forward to straight arms without locking hard.', 'Return slowly.'], ['Seat too high or low', 'Shoulders rolling forward'], ['A good choice for learning the pressing motion safely.']],
    ['push-ups', 'Push-ups', 'bodyweight', 'bodyweight', null, ['Chest'], ['Triceps', 'Front shoulders', 'Core'], ['Hands slightly wider than shoulders, body in a straight line.', 'Lower your chest towards the floor.', 'Push back up.'], ['Sagging hips', 'Only going halfway down'], ['If full push-ups are hard, start with incline push-ups.']],
    ['incline-push-ups', 'Incline Push-ups', 'bodyweight', 'bodyweight', null, ['Chest'], ['Triceps', 'Front shoulders'], ['Place hands on a bench or box.', 'Keep the body straight and lower your chest to the edge.', 'Push back up.'], ['Bending at the hips'], ['Use a lower surface over time to make it harder.']],
    ['decline-push-ups', 'Decline Push-ups', 'bodyweight', 'bodyweight', null, ['Upper chest'], ['Front shoulders', 'Triceps'], ['Feet on a bench, hands on the floor.', 'Lower your chest towards the floor.', 'Push back up.'], ['Letting the lower back sag'], ['Harder than regular push-ups; build up gradually.']],
  ],
  back: [
    ['lat-pulldown', 'Lat Pulldown', 'cable', 'weight', 'cable', ['Lats'], ['Biceps', 'Rear shoulders'], ['Sit with thighs under the pads, grip slightly wider than shoulders.', 'Pull the bar to your upper chest, leading with the elbows.', 'Return slowly to straight arms.'], ['Leaning far back and yanking', 'Pulling the bar behind the neck'], ['Think of pulling your elbows down into your back pockets.']],
    ['wide-grip-lat-pulldown', 'Wide Grip Lat Pulldown', 'cable', 'weight', 'cable', ['Lats'], ['Upper back', 'Biceps'], ['Take a grip well outside shoulder width.', 'Pull to the upper chest.', 'Control the return.'], ['Shortening the range to move more weight'], ['A slightly lighter weight than regular pulldown is normal.']],
    ['close-grip-lat-pulldown', 'Close Grip Lat Pulldown', 'cable', 'weight', 'cable', ['Lats'], ['Biceps', 'Mid back'], ['Use a narrow V-handle.', 'Pull the handle to your upper chest.', 'Return under control.'], ['Rounding forward at the top'], ['Keep your chest up throughout.']],
    ['pull-ups', 'Pull-ups', 'bodyweight', 'bodyweight', null, ['Lats'], ['Biceps', 'Upper back'], ['Hang from the bar with an overhand grip.', 'Pull until your chin passes the bar.', 'Lower to straight arms under control.'], ['Kicking or swinging', 'Half reps'], ['Log extra weight in “added” when you use a belt or vest.']],
    ['assisted-pull-ups', 'Assisted Pull-ups', 'machine', 'assisted', 'machine', ['Lats'], ['Biceps', 'Upper back'], ['Set the assistance weight and kneel or stand on the pad.', 'Pull until your chin passes the bar.', 'Lower slowly.'], ['Using so much assistance that it feels effortless'], ['Less assistance means more of your bodyweight: lowering it over time is progress.']],
    ['barbell-row', 'Barbell Row', 'barbell', 'weight', 'barbell', ['Mid back', 'Lats'], ['Rear shoulders', 'Biceps', 'Lower back'], ['Hinge forward with a flat back, bar hanging at arm’s length.', 'Row the bar to your lower ribs.', 'Lower under control.'], ['Standing up more each rep', 'Rounding the lower back'], ['Keep your torso angle the same on every rep.']],
    ['dumbbell-row', 'Dumbbell Row', 'dumbbell', 'weight', 'dumbbell', ['Lats', 'Mid back'], ['Biceps', 'Rear shoulders'], ['Support one hand and knee on a bench.', 'Row the dumbbell towards your hip.', 'Lower to a full stretch.'], ['Twisting the torso to lift'], ['Log the weight of the one dumbbell you’re rowing.']],
    ['seated-cable-row', 'Seated Cable Row', 'cable', 'weight', 'cable', ['Mid back'], ['Lats', 'Biceps'], ['Sit tall with knees slightly bent.', 'Pull the handle to your stomach, squeezing shoulder blades together.', 'Return slowly without rounding.'], ['Rocking back and forth'], ['Pause for a second with the handle at your stomach.']],
    ['t-bar-row', 'T-Bar Row', 'barbell', 'weight', 'barbell', ['Mid back'], ['Lats', 'Rear shoulders'], ['Straddle the bar, hinge forward with a flat back.', 'Row the handle to your chest.', 'Lower under control.'], ['Rounding the back as weight goes up'], ['Record the plates you load (the bar itself is usually not counted on T-bar machines; be consistent).']],
    ['straight-arm-pulldown', 'Straight Arm Pulldown', 'cable', 'weight', 'cable', ['Lats'], ['Triceps (long head)', 'Core'], ['Face a high cable, arms nearly straight.', 'Sweep the bar down to your thighs.', 'Return slowly.'], ['Bending the elbows into a pushdown'], ['Use a light weight and feel the lats work.']],
    ['deadlift', 'Deadlift', 'barbell', 'weight', 'barbell', ['Hamstrings', 'Glutes', 'Lower back'], ['Upper back', 'Grip', 'Quads'], ['Feet hip-width, bar over mid-foot.', 'Grip the bar, flatten your back and brace.', 'Stand up by pushing the floor away.', 'Lower the bar along your legs.'], ['Rounding the back', 'Bar drifting away from the legs', 'Jerking the bar off the floor'], ['Ask a trainer to check your setup before adding weight.']],
    ['face-pull', 'Face Pull', 'cable', 'weight', 'cable', ['Rear shoulders'], ['Upper back', 'Rotator cuff'], ['Set a rope at face height.', 'Pull the rope towards your face, hands moving apart.', 'Return slowly.'], ['Going too heavy and leaning back'], ['Great for shoulder health; keep it light and controlled.']],
  ],
  shoulders: [
    ['overhead-barbell-press', 'Overhead Barbell Press', 'barbell', 'weight', 'barbell', ['Front shoulders'], ['Triceps', 'Upper chest', 'Core'], ['Start with the bar on your upper chest, grip just outside shoulders.', 'Press overhead, moving your head back slightly to clear the bar.', 'Lower to the start.'], ['Arching the lower back', 'Pressing the bar forward instead of straight up'], ['Squeeze glutes and brace to keep your back neutral.']],
    ['dumbbell-shoulder-press', 'Dumbbell Shoulder Press', 'dumbbell', 'weight', 'dumbbell', ['Front shoulders'], ['Side shoulders', 'Triceps'], ['Sit upright with dumbbells at shoulder height.', 'Press up until arms are straight.', 'Lower under control.'], ['Arching away from the backrest'], ['Log the weight of one dumbbell.']],
    ['arnold-press', 'Arnold Press', 'dumbbell', 'weight', 'dumbbell', ['Front shoulders'], ['Side shoulders', 'Triceps'], ['Start with palms facing you at shoulder height.', 'Rotate palms forward as you press up.', 'Reverse on the way down.'], ['Rushing the rotation'], ['Use lighter weights than a standard press.']],
    ['lateral-raise', 'Lateral Raise', 'dumbbell', 'weight', 'dumbbell', ['Side shoulders'], ['Upper traps'], ['Stand with dumbbells at your sides.', 'Raise arms out to the sides to shoulder height, elbows soft.', 'Lower slowly.'], ['Swinging the weights', 'Shrugging'], ['Light weights and strict form work best here.']],
    ['cable-lateral-raise', 'Cable Lateral Raise', 'cable', 'weight', 'cable', ['Side shoulders'], ['Upper traps'], ['Stand side-on to a low cable.', 'Raise the handle out to shoulder height.', 'Lower slowly.'], ['Leaning away to cheat'], ['The cable keeps tension even at the bottom.']],
    ['front-raise', 'Front Raise', 'dumbbell', 'weight', 'dumbbell', ['Front shoulders'], ['Upper chest'], ['Hold dumbbells in front of your thighs.', 'Raise to shoulder height in front of you.', 'Lower slowly.'], ['Using momentum'], ['Pressing exercises already train the front shoulders; keep these light.']],
    ['rear-delt-fly', 'Rear Delt Fly', 'dumbbell', 'weight', 'dumbbell', ['Rear shoulders'], ['Upper back'], ['Hinge forward with a flat back.', 'Raise the dumbbells out to the sides.', 'Lower slowly.'], ['Squeezing shoulder blades so hard the back takes over'], ['Lead with the elbows, not the hands.']],
    ['reverse-pec-deck', 'Reverse Pec Deck', 'machine', 'weight', 'machine', ['Rear shoulders'], ['Upper back'], ['Sit facing the pad, handles at shoulder height.', 'Sweep the handles back and out.', 'Return slowly.'], ['Seat too high'], ['Pause briefly at the back.']],
    ['upright-row', 'Upright Row', 'barbell', 'weight', 'barbell', ['Side shoulders', 'Traps'], ['Biceps'], ['Hold the bar in front of your thighs, hands shoulder-width.', 'Pull it up towards your chest, elbows leading.', 'Lower slowly.'], ['Narrow grip and pulling too high (can irritate shoulders)'], ['Stop at lower-chest height if your shoulders feel pinched.']],
    ['shrugs', 'Shrugs', 'dumbbell', 'weight', 'dumbbell', ['Upper traps'], ['Grip'], ['Hold dumbbells at your sides.', 'Lift your shoulders straight up towards your ears.', 'Lower slowly.'], ['Rolling the shoulders in circles'], ['Hold the top for a second.']],
  ],
  biceps: [
    ['barbell-curl', 'Barbell Curl', 'barbell', 'weight', 'barbell', ['Biceps'], ['Forearms'], ['Hold the bar with palms up, shoulder-width.', 'Curl it up keeping elbows at your sides.', 'Lower slowly.'], ['Swinging the body', 'Elbows drifting forward'], ['Lower for about 2 seconds every rep.']],
    ['dumbbell-curl', 'Dumbbell Curl', 'dumbbell', 'weight', 'dumbbell', ['Biceps'], ['Forearms'], ['Hold dumbbells at your sides, palms forward.', 'Curl up without moving the elbows.', 'Lower slowly.'], ['Using momentum'], ['Log the weight of one dumbbell.']],
    ['hammer-curl', 'Hammer Curl', 'dumbbell', 'weight', 'dumbbell', ['Brachialis', 'Biceps'], ['Forearms'], ['Hold dumbbells with palms facing each other.', 'Curl up keeping that grip.', 'Lower slowly.'], ['Swinging'], ['Good for forearm and arm thickness.']],
    ['incline-dumbbell-curl', 'Incline Dumbbell Curl', 'dumbbell', 'weight', 'dumbbell', ['Biceps (long head)'], ['Forearms'], ['Sit back on a bench at about 45°, arms hanging.', 'Curl up without moving the upper arms.', 'Lower to a full stretch.'], ['Lifting the shoulders forward'], ['Expect to use less weight than standing curls.']],
    ['preacher-curl', 'Preacher Curl', 'machine', 'weight', 'other', ['Biceps'], ['Forearms'], ['Rest the back of your upper arms on the pad.', 'Curl the weight up.', 'Lower slowly, stopping just short of locking out.'], ['Dropping fast into the bottom'], ['Control the bottom of the rep, where elbows are most exposed.']],
    ['concentration-curl', 'Concentration Curl', 'dumbbell', 'weight', 'dumbbell', ['Biceps'], [], ['Sit, brace your elbow against your inner thigh.', 'Curl the dumbbell up.', 'Lower slowly.'], ['Lifting the elbow off the thigh'], ['Squeeze at the top.']],
    ['cable-curl', 'Cable Curl', 'cable', 'weight', 'cable', ['Biceps'], ['Forearms'], ['Face a low cable with a straight bar.', 'Curl up keeping elbows at your sides.', 'Lower slowly.'], ['Leaning back'], ['Constant tension makes lighter weights effective.']],
    ['reverse-curl', 'Reverse Curl', 'barbell', 'weight', 'barbell', ['Brachioradialis'], ['Biceps', 'Forearms'], ['Hold the bar with palms down.', 'Curl up keeping wrists straight.', 'Lower slowly.'], ['Wrists bending back'], ['Use noticeably less weight than a regular curl.']],
  ],
  triceps: [
    ['triceps-pushdown', 'Triceps Pushdown', 'cable', 'weight', 'cable', ['Triceps'], [], ['Face a high cable with a straight bar.', 'Push down until arms are straight, elbows at your sides.', 'Return slowly to about 90°.'], ['Elbows flaring or moving forward', 'Leaning over the bar'], ['Keep your upper arms still.']],
    ['rope-pushdown', 'Rope Pushdown', 'cable', 'weight', 'cable', ['Triceps'], [], ['Grip a rope on a high cable.', 'Push down and spread the rope ends at the bottom.', 'Return slowly.'], ['Using the shoulders'], ['Pause with arms straight.']],
    ['overhead-cable-extension', 'Overhead Cable Extension', 'cable', 'weight', 'cable', ['Triceps (long head)'], [], ['Face away from a cable, rope held behind your head.', 'Straighten your arms overhead.', 'Lower slowly behind your head.'], ['Elbows flaring wide'], ['A staggered stance helps balance.']],
    ['skull-crusher', 'Skull Crusher', 'barbell', 'weight', 'barbell', ['Triceps'], [], ['Lie on a bench, bar held above your chest.', 'Bend your elbows to lower the bar towards your forehead.', 'Straighten your arms.'], ['Moving the upper arms', 'Going too heavy'], ['An EZ-bar is easier on the wrists.']],
    ['close-grip-bench-press', 'Close Grip Bench Press', 'barbell', 'weight', 'barbell', ['Triceps'], ['Chest', 'Front shoulders'], ['Grip the bar about shoulder-width.', 'Lower to your lower chest, elbows close to your body.', 'Press up.'], ['Grip so narrow that wrists hurt'], ['Use a spotter or safety arms.']],
    ['dumbbell-overhead-extension', 'Dumbbell Overhead Extension', 'dumbbell', 'weight', 'dumbbell', ['Triceps (long head)'], [], ['Hold one dumbbell overhead with both hands.', 'Lower it behind your head by bending your elbows.', 'Straighten your arms.'], ['Arching the lower back'], ['Log the weight of the dumbbell you hold.']],
    ['triceps-kickback', 'Triceps Kickback', 'dumbbell', 'weight', 'dumbbell', ['Triceps'], [], ['Hinge forward, upper arm parallel to the floor.', 'Straighten your arm backwards.', 'Return slowly.'], ['Swinging the upper arm'], ['Very light weights are enough.']],
    ['assisted-dips', 'Assisted Dips', 'machine', 'assisted', 'machine', ['Triceps'], ['Chest', 'Front shoulders'], ['Set the assistance weight and kneel on the pad.', 'Lower until elbows are about 90°.', 'Press back up.'], ['Going too deep for your shoulders'], ['Less assistance over time is progress.']],
  ],
  legs: [
    ['barbell-squat', 'Barbell Squat', 'barbell', 'weight', 'barbell', ['Quads', 'Glutes'], ['Hamstrings', 'Core', 'Lower back'], ['Bar on your upper back, feet about shoulder-width.', 'Brace and sit down and back between your hips.', 'Go as deep as you can with a neutral back.', 'Stand back up.'], ['Knees caving in', 'Heels lifting', 'Rounding the lower back'], ['Use the safety pins in a rack.', 'Ask a trainer to check your depth and form.']],
    ['goblet-squat', 'Goblet Squat', 'dumbbell', 'weight', 'other', ['Quads', 'Glutes'], ['Core'], ['Hold one dumbbell against your chest.', 'Squat down between your knees.', 'Stand back up.'], ['Leaning forward'], ['A great way to learn squatting.']],
    ['leg-press', 'Leg Press', 'machine', 'weight', 'machine', ['Quads', 'Glutes'], ['Hamstrings'], ['Sit with feet shoulder-width on the platform.', 'Lower until knees are about 90° (or as comfortable).', 'Press back without locking the knees.'], ['Lower back lifting off the seat', 'Locking out the knees hard'], ['Record the weight you load; machines differ, so compare on the same machine.']],
    ['leg-extension', 'Leg Extension', 'machine', 'weight', 'machine', ['Quads'], [], ['Adjust the pad to sit just above your ankles.', 'Straighten your legs.', 'Lower slowly.'], ['Kicking the weight up'], ['Pause at the top.']],
    ['leg-curl', 'Leg Curl', 'machine', 'weight', 'machine', ['Hamstrings'], ['Calves'], ['Line your knees up with the machine’s pivot.', 'Curl the pad towards you.', 'Return slowly.'], ['Hips lifting'], ['Control the return for best results.']],
    ['romanian-deadlift', 'Romanian Deadlift', 'barbell', 'weight', 'barbell', ['Hamstrings', 'Glutes'], ['Lower back'], ['Stand holding the bar, knees slightly bent.', 'Push your hips back and lower the bar along your legs.', 'Stop at a strong hamstring stretch, then stand up.'], ['Rounding the back', 'Bending the knees into a squat'], ['Keep the bar close to your legs.']],
    ['walking-lunges', 'Walking Lunges', 'dumbbell', 'weight', 'dumbbell', ['Quads', 'Glutes'], ['Hamstrings', 'Core'], ['Hold dumbbells at your sides.', 'Step forward and lower until both knees are about 90°.', 'Push through the front foot into the next step.'], ['Front knee collapsing inward', 'Short steps'], ['Count reps per leg and be consistent.']],
    ['bulgarian-split-squat', 'Bulgarian Split Squat', 'dumbbell', 'weight', 'dumbbell', ['Quads', 'Glutes'], ['Hamstrings'], ['Rest your back foot on a bench.', 'Lower straight down on the front leg.', 'Push back up.'], ['Front foot too close to the bench'], ['Log reps for one leg.']],
    ['hip-thrust', 'Hip Thrust', 'barbell', 'weight', 'barbell', ['Glutes'], ['Hamstrings'], ['Upper back against a bench, bar across your hips (use a pad).', 'Drive your hips up until your body is straight.', 'Lower slowly.'], ['Over-arching the lower back at the top'], ['Squeeze your glutes at the top.']],
    ['calf-raises', 'Calf Raises', 'machine', 'weight', 'machine', ['Calves'], [], ['Stand with the balls of your feet on a step.', 'Rise up as high as you can.', 'Lower to a full stretch.'], ['Bouncing'], ['Pause at the top and bottom.']],
    ['hack-squat', 'Hack Squat', 'machine', 'weight', 'machine', ['Quads'], ['Glutes'], ['Shoulders under the pads, feet on the platform.', 'Lower under control.', 'Press back up.'], ['Heels lifting'], ['Record the plates you load and be consistent.']],
    ['glute-bridge', 'Glute Bridge', 'bodyweight', 'bodyweight', null, ['Glutes'], ['Hamstrings'], ['Lie on your back, knees bent, feet flat.', 'Lift your hips until your body is straight.', 'Lower slowly.'], ['Pushing through the toes'], ['Log extra weight in “added” if you hold a plate.']],
  ],
  core: [
    ['plank', 'Plank', 'bodyweight', 'time', null, ['Abs'], ['Shoulders', 'Glutes'], ['Forearms on the floor under your shoulders.', 'Body straight from head to heels.', 'Hold, breathing steadily.'], ['Hips sagging or piking up'], ['Quality matters more than time; end the set when form slips.']],
    ['side-plank', 'Side Plank', 'bodyweight', 'time', null, ['Obliques'], ['Shoulders'], ['Lie on one side, forearm under your shoulder.', 'Lift your hips so your body is straight.', 'Hold.'], ['Hips dropping'], ['Log each side as its own set.']],
    ['crunches', 'Crunches', 'bodyweight', 'bodyweight', null, ['Abs'], [], ['Lie on your back, knees bent.', 'Curl your shoulders off the floor.', 'Lower slowly.'], ['Pulling on the neck'], ['Keep hands light behind the head or across your chest.']],
    ['cable-crunch', 'Cable Crunch', 'cable', 'weight', 'cable', ['Abs'], [], ['Kneel facing a high cable, rope by your head.', 'Crunch down, bringing elbows towards your knees.', 'Return slowly.'], ['Sitting back on the heels instead of crunching'], ['Move from the spine, not the hips.']],
    ['hanging-leg-raise', 'Hanging Leg Raise', 'bodyweight', 'bodyweight', null, ['Lower abs'], ['Hip flexors', 'Grip'], ['Hang from a bar.', 'Raise your legs in front of you.', 'Lower slowly without swinging.'], ['Swinging'], ['Bend the knees to make it easier.']],
    ['russian-twist', 'Russian Twist', 'bodyweight', 'bodyweight', null, ['Obliques'], ['Abs'], ['Sit leaning back slightly, feet on the floor or raised.', 'Rotate your torso side to side.'], ['Moving only the arms'], ['Count each side as one rep and be consistent.']],
    ['bicycle-crunch', 'Bicycle Crunch', 'bodyweight', 'bodyweight', null, ['Abs', 'Obliques'], [], ['Lie on your back, hands lightly by your head.', 'Bring opposite elbow and knee together, alternating.'], ['Rushing'], ['Slow and controlled beats fast and sloppy.']],
    ['ab-wheel-rollout', 'Ab Wheel Rollout', 'other', 'bodyweight', null, ['Abs'], ['Lats', 'Shoulders'], ['Kneel holding the wheel under your shoulders.', 'Roll forward as far as you can keep a flat back.', 'Pull back to the start.'], ['Lower back sagging'], ['Start with a short range and extend it over time.']],
  ],
  forearms: [
    ['wrist-curl', 'Wrist Curl', 'barbell', 'weight', 'barbell', ['Forearm flexors'], [], ['Rest forearms on your thighs, palms up.', 'Curl your wrists up.', 'Lower slowly.'], ['Going too heavy'], ['High reps with light weight work well.']],
    ['reverse-wrist-curl', 'Reverse Wrist Curl', 'barbell', 'weight', 'barbell', ['Forearm extensors'], [], ['Rest forearms on your thighs, palms down.', 'Lift the back of your hands.', 'Lower slowly.'], ['Using momentum'], ['Use a light weight.']],
    ['farmers-carry', "Farmer's Carry", 'dumbbell', 'distance', 'dumbbell', ['Grip', 'Forearms'], ['Traps', 'Core'], ['Pick up heavy dumbbells with a neutral back.', 'Walk tall with short, steady steps.', 'Set them down safely.'], ['Leaning or rounding'], ['Log the distance (and the weight per hand if you like).']],
    ['reverse-barbell-curl', 'Reverse Barbell Curl', 'barbell', 'weight', 'barbell', ['Forearms', 'Brachioradialis'], ['Biceps'], ['Hold the bar palms down.', 'Curl up with straight wrists.', 'Lower slowly.'], ['Wrists bending'], ['Lighter than a normal curl.']],
  ],
  cardio: [
    ['treadmill', 'Treadmill', 'cardio-machine', 'cardio', null, ['Heart and lungs'], ['Legs'], ['Start at a walk to warm up.', 'Increase speed or incline gradually.', 'Cool down with a slow walk.'], ['Holding the handrails while running'], ['Log time and distance from the machine display.']],
    ['cycling', 'Cycling', 'cardio-machine', 'cardio', null, ['Heart and lungs'], ['Quads', 'Glutes'], ['Set the seat so your knee is slightly bent at the bottom.', 'Start easy, then raise resistance.', 'Cool down.'], ['Seat too low'], ['Log time and distance.']],
    ['rowing-machine', 'Rowing Machine', 'cardio-machine', 'cardio', null, ['Heart and lungs'], ['Back', 'Legs'], ['Push with the legs, then lean back slightly, then pull the handle.', 'Return in reverse order.'], ['Pulling with the arms first'], ['Legs first, then body, then arms.']],
    ['elliptical', 'Elliptical', 'cardio-machine', 'cardio', null, ['Heart and lungs'], ['Legs'], ['Stand tall and stride smoothly.', 'Adjust resistance gradually.'], ['Leaning heavily on the handles'], ['Log time and distance.']],
    ['stair-climber', 'Stair Climber', 'cardio-machine', 'cardio', null, ['Heart and lungs'], ['Glutes', 'Calves'], ['Step at a steady pace.', 'Use the rails lightly for balance only.'], ['Hunching over the rails'], ['Log time (and distance if shown).']],
  ],
}

export const BUILTIN = []
for (const [category, list] of Object.entries(RAW)) {
  for (const [slug, name, equipment, type, loadMode, primary, secondary, steps, mistakes, tips] of list) {
    BUILTIN.push({ id: `${category}.${slug}`, name, category, equipment, type, loadMode, primary, secondary, steps, mistakes, tips, safety: SAFETY[category], builtin: true })
  }
}
export const BUILTIN_BY_ID = new Map(BUILTIN.map(e => [e.id, e]))

/** Library categories that match a schedule muscle group (Chest → chest; Arms → biceps, triceps, forearms). */
export function categoriesForGroup(group) {
  return CATEGORIES.filter(c => c.group && c.group.toLowerCase() === String(group || '').toLowerCase()).map(c => c.id)
}
