<script lang="ts">
  // Generic, schema-driven config form. Renders any plugin `configSchema` /
  // `optionsSchema` (PluginConfigSchema), nested objects included.
  import type { PluginConfigSchema } from '@shumoku/plugin-sdk'
  import SchemaFields from './SchemaFields.svelte'

  let {
    schema,
    value = $bindable(),
    disabled = false,
    getOptions,
    onChange,
  }: {
    schema: PluginConfigSchema
    value: Record<string, unknown>
    disabled?: boolean
    /** Fetch dynamic candidates for an `optionsSource` key (connection-backed). */
    getOptions?: ((key: string) => Promise<{ value: string; label: string }[]>) | undefined
    /** Called after any field mutation — for save-on-change consumers. */
    onChange?: (() => void) | undefined
  } = $props()
</script>

{#snippet nested(childSchema: PluginConfigSchema, childValue: Record<string, unknown>)}
  <SchemaFields
    schema={childSchema}
    value={childValue}
    {disabled}
    {getOptions}
    {onChange}
    {nested}
  />
{/snippet}

<SchemaFields {schema} bind:value {disabled} {getOptions} {onChange} {nested} />
