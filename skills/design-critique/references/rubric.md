# Critique rubric

Six criteria, 0 to 4 points each. Every score needs proof of the stated kind: `file:line` for code, or "screen:" plus what you saw and at which width. No proof means `not scored`.

Script caps: where a criterion lists a rule, one finding of that rule caps the score at 2 and two or more cap it at 1. An exception does not cap. No finding does not earn points by itself.

## 1. Focal point (hierarchy)
Proof: screen, or file:line of the elements that compete. Rule: `design-critique/focal-point` (manual). Test: name what you notice first, second, third, then compare with the user's task.
- 4: the first thing noticed is what the task needs, the second and third follow the task order
- 3: the first is right, the order after it is unclear
- 2: two elements tie for first
- 1: something unrelated to the task is first
- 0: nothing stands out; all elements have the same weight

## 2. Heading scale (hierarchy)
Proof: file:line of each heading with its size. Rule: `design-critique/inverted-hierarchy`.
- 4: each level is visibly smaller or lighter than the one above, and body text is below all of them
- 3: order holds, but two adjacent levels look the same
- 2: one level is larger than a higher one
- 1: several levels are out of order
- 0: no heading marks any section of a page that has sections

## 3. Emphasis
Proof: file:line of each high emphasis element. Rules: `design-critique/primary-competition`, `design-critique/emphasis` (manual, for filled badges, banners, accent colors and bold runs).
- 4: one primary action, and every other accent marks a status or a selection
- 3: one primary action, one decorative accent
- 2: two elements ask to be clicked first, or accents have no meaning
- 1: three or more do
- 0: the primary action cannot be found

## 4. Rhythm and grouping
Proof: file:line of the spacing classes, or screen. Rules: `design-critique/gap-variety`, `design-critique/grouping` (manual). Test: blur your eyes; the blocks you see should be the real groups. The script's limit of 4 gap steps (per token tier in Create UI) is a starting value, not measured.
- 4: space inside a group is always smaller than space between groups, and equal relations use equal space
- 3: one relation breaks it
- 2: several do, or boxes and dividers do the grouping that space should do
- 1: groups can only be found by reading
- 0: items sit closer to the wrong group than to their own

## 5. Type restraint
The size and weight counts below are starting values, not measured.
Proof: the list of sizes and weights with file:line. Rule: `design-critique/type-variety`.
- 4: at most 4 sizes and 2 weights, each with one job
- 3: 5 sizes or 3 weights, each with one job
- 2: two styles do the same job
- 1: several pairs do
- 0: size and weight follow no pattern

## 6. Alignment and composition
Proof: screen at both widths, or file:line of the layout classes. Rule: `design-critique/alignment` (manual).
- 4: elements share a few edges or one center axis at both widths
- 3: one element is off the shared edges
- 2: a region mixes centered and edge aligned blocks without a reason
- 1: most blocks have their own edge
- 0: elements overlap, clip or scroll sideways
