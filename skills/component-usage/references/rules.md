# component-usage rules

Rule ids are stable once published. A removed rule becomes `deprecated`; its id is never reused.

## component/hand-rolled

Signals (script, JSX opening tags, multi-line safe, comments ignored). The library files themselves (the `ui` directory) are never scanned.

| Signal | Create UI replacement | Notes |
|---|---|---|
| `role="tablist"` | `Tabs` (+ `TabsList`, `TabsTrigger`, `TabsContent`) when panels swap in place; `TabMenu` + `TabMenuItem` for routed or link navigation | `TabMenu` is the bar only; render the panel yourself |
| `role="switch"` | `Switch` | |
| `role="dialog"`, `role="alertdialog"` | `Modal` (or `Drawer` for a side sheet) | |
| `role="progressbar"` | `Progress` | |
| `<button>` | `Button` | Loading state is the `loading` prop; never a hand-built spinner button |
| `<select>` | `Select` | Options are `Select.Item` (or `SelectItem`); `Select.Group` is optional, for grouping |
| `<textarea>` | `Textarea` | |
| `<input>` text-like | `Input` | Wrap with `Field` / `FieldGroup` |
| `<input type="checkbox">` | `Checkbox` | |
| `<input type="radio">` | `Radio` / `RadioGroup` | |
| `<table>` | `Table` (pro tier: `warn`) | |
| `<hr>` | `Separator` | |

Skipped `<input>` types: `hidden`, `file`, `image`, `submit`, `reset`, `button`, `range`, `color`.

Model-only judgments (no script signal): tab bar made of divs, callout `div`, tag as a styled `span` (`Badge`, `Chip` for removable), option toggle as a row of buttons (`SegmentedControl`), avatar initials (`Avatar` + `AvatarText`; `AvatarFallback` does not exist), placeholder logo (`PlaceholderLogo`), loading (`Spinner`), menu (`DropdownMenu` family), notification (`toast()` with one `<Toaster />`).

## component/not-installed

`import { X } from "@/components/ui/x"` where the alias comes from `components.json` `aliases.ui` and no `x` file or folder exists in that directory. Fix: `npx @create-ui/cli add x`, then import. Never create the file by hand and never import a component that has not been added.

## component/unknown-prop-value

Only for names imported from the `ui` alias, only for string-literal values (`variant="outline"` or `variant={"outline"}`), and only when the component reference lists the prop as a closed set of values. The accepted set is the Free and the Pro values together; a value that only the Pro version has is marked `(pro)` in `expected` and is not a violation. Typical hits: `variant="outline"` (outline is `appearance="outline"`), `variant="destructive"` (it is `variant="danger"`).

## component/deprecated-prop-value

A value that was removed in 2.0 but still works (warn, exit stays 0). `expected` names the exact replacement, read from the CLI deprecation tables (`migrate sizes|variants|props`), never guessed: `size="xl"` becomes `lg`; `variant="inverse-solid"` becomes `on-color`; `variant="inverse-light"` becomes `on-color` and `appearance="soft"` when the appearance is solid or unset; `placement="left"` becomes `start`; `variant="danger"` on `RadioGroup` becomes the boolean `invalid`. Where a value has no safe automatic replacement (Checkbox `variant="inverse"`) the finding says so and repeats the advice. Change the value and keep the look, except where the finding carries a note saying the look changes (Stepper `variant="neutral-light"` becomes `neutral-solid`, a little stronger): then follow the note.

## component/deprecated-prop

A prop the 2.0 API renamed that still works (warn, exit stays 0), read from the CLI `migrate props` table: `variant` became `layout` on `Tabs`, `TabMenu`, `Pagination`, `InputStepper`, `FilterBar` and `width` on `Select` (`default` > `fill`, `compact` > `hug`). `expected` names the new prop; it gives a value only on an exact match (the CLI value map, or the same value is a current value of the new prop), for example `<Tabs variant="horizontal-line">` > `layout="horizontal-line"`. A value that is not a value of the new prop (`variant="line"`) gets the prop name and the accepted values, never a guessed value. A note that carries `unless` (Tabs and TabMenu `horizontal-line` draws a bottom line unless `indicator` is set) is dropped when the element sets that prop.

## Meta rules (written by the script for exception markers)

- `meta/invalid-exception` (error): unknown rule, code outside the closed list, or empty note.
- `meta/unused-exception` (warn): the marker covers no finding of this skill.

## Icons on Button (not a script rule)

Both forms exist in the current Create UI code: `leading` / `trailing` slots on `Button`, and the older icon child beside `<ButtonLabel>`. The script flags neither. When a team requires one form, decide from the installed `button.tsx`.
