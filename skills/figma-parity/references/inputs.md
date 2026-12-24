# Input files

All paths are relative to the project root and must stay inside it. Keep the MCP answers unchanged.

## Manifest: `figma-parity/<component>.json`

```json
{
  "component": "PlanCard",
  "node": "https://www.figma.com/design/KEY/name?node-id=1-2",
  "mode": "light",
  "code": ["components/plan-card.tsx"],
  "context": "figma-parity/plan-card.context.txt",
  "variables": "figma-parity/plan-card.variables.json",
  "metadata": "figma-parity/plan-card.metadata.xml"
}
```

`code` is required, plus at least one of `context`, `variables`, `metadata`. `node` is a note for people; the script does not read it. A `.json` file in the folder without a `code` list is treated as data, not as a manifest.

## `context`: `get_design_context`

Call it with `disableCodeConnect: true`. For a component with Code Connect the default answer is only a snippet such as `<CodeConnectSnippet ...><StatusBadge /></CodeConnectSnippet>`, which holds no class, so nothing can be compared (exit 3). The reference code. The script reads its class strings, for example `gap-[var(--spacing\/component\/md,12px)]`, `p-[16px]`, `bg-[var(--bg\/weak,#f4f4f6)]`.

A real answer with `disableCodeConnect: true` (Create UI Status Badge, shortened):

```tsx
return <div className={className || "bg-[var(--bg\\/primary\\/solid,#5165e7)] rounded-[var(--radius\\/full,9999px)] size-[8px]"} data-node-id="4395:34456" />;
```

## `variables`: `get_variable_defs`

A flat JSON object, variable name to value:

```json
{ "bg/primary/solid": "#5165e7", "on-strong/solid": "#ffffff", "radius/full": "9999", "Body/sm": "Font(...)" }
```

Read: hex colors, and numbers whose name contains `radius`, `spacing`, `space`, `gap` or `padding`. Other entries (text styles, effects) are ignored.

## `metadata`: `get_metadata` of the component set

Variant properties come from the `name` of `<symbol>` elements, for example `<symbol name="🎛️ | Variant=Primary, 📐 | Size=md">` (emoji and symbols in a property name are ignored when matching).

These shapes can change with the Figma MCP server version. If no value can be read, the script says so and exits 3.
