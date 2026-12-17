<script lang="ts">
  import type { PluginField, PluginReference } from '#lib/docs-model.js'
  import type { Lang } from '#lib/site.js'

  let { lang, plugin }: { lang: Lang; plugin: PluginReference } = $props()
  const labels = $derived(
    lang === 'en'
      ? {
          fallback: '',
          capabilities: 'Capabilities',
          config: 'Connection configuration',
          options: 'Topology options',
          field: 'Field',
          type: 'Type',
          description: 'Description',
          defaultValue: 'Default',
          required: 'required',
          secret: 'secret',
          none: 'None',
          source: 'Source',
        }
      : {
          fallback: 'フィールドの説明は英語のcanonical descriptorを表示しています。',
          capabilities: 'Capability',
          config: '接続設定',
          options: 'Topologyオプション',
          field: 'フィールド',
          type: '型',
          description: '説明',
          defaultValue: '既定値',
          required: '必須',
          secret: 'Secret',
          none: 'なし',
          source: 'ソース',
        },
  )
  const fieldDescription = (field: PluginField): string =>
    [field.help, field.warning, field.choices?.join(', ')].filter(Boolean).join(' ')
</script>

<article class="api-reference">
  <div class="api-heading">
    <div>
      <p class="eyebrow">{plugin.type}{plugin.version ? ` · ${plugin.version}` : ''}</p>
      <h1>{plugin.displayName}</h1>
    </div>
    <a href={plugin.source.url}>{labels.source}</a>
  </div>
  {#if labels.fallback}<p class="language-note">{labels.fallback}</p>{/if}
  {#if plugin.description}<p class="lead">{plugin.description}</p>{/if}
  <h2>{labels.capabilities}</h2>
  <p>{plugin.capabilities.length > 0 ? plugin.capabilities.join(' · ') : labels.none}</p>
  {#each [{ title: labels.config, fields: plugin.config }, { title: labels.options, fields: plugin.options }] as group (group.title)}
    <section>
      <h2>{group.title}</h2>
      {#if group.fields.length === 0}
        <p>{labels.none}</p>
      {:else}
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{labels.field}</th>
                <th>{labels.type}</th>
                <th>{labels.description}</th>
                <th>{labels.defaultValue}</th>
              </tr>
            </thead>
            <tbody>
              {#each group.fields as field (field.name)}
                <tr>
                  <td>
                    <code>{field.name}</code><br /><small>
                      {field.required ? labels.required : ''}{field.secret
                        ? ` · ${labels.secret}`
                        : ''}
                    </small>
                  </td>
                  <td><code>{field.type}</code></td>
                  <td><strong>{field.title}</strong><br />{fieldDescription(field)}</td>
                  <td><code>{field.defaultValue ?? '—'}</code></td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </section>
  {/each}
</article>
