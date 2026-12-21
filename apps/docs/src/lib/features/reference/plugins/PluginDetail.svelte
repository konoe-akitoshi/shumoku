<script lang="ts">
  import type { PluginReference } from '#lib/domain/reference.js'
  import type { Lang } from '#lib/domain/site.js'
  import {
    pluginDetailLabels,
    pluginFieldDescription,
  } from '#lib/features/reference/plugins/plugins.js'

  let { lang, plugin }: { lang: Lang; plugin: PluginReference } = $props()
  const labels = $derived(pluginDetailLabels(lang))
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
                  <td><strong>{field.title}</strong><br />{pluginFieldDescription(field)}</td>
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
