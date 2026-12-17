<script lang="ts">
  import {
    ArrowsClockwiseIcon,
    BellIcon,
    ChartLineIcon,
    CheckIcon,
    CubeIcon,
    PackageIcon,
    PlusIcon,
    TrashIcon,
    TreeStructureIcon,
    UsersIcon,
    WarningIcon,
    XIcon,
  } from 'phosphor-svelte'
  import { onMount } from 'svelte'
  import { api, type PluginInfo } from '#lib/api.js'
  import { Button } from '#lib/components/ui/button/index.js'
  import * as Dialog from '#lib/components/ui/dialog/index.js'

  // State
  let plugins = $state<PluginInfo[]>([])
  let loading = $state(true)
  let error = $state<string | null>(null)
  let reloading = $state(false)

  // Modal state
  let showAddModal = $state(false)
  let addMethod = $state<'path' | 'url' | 'upload'>('url')
  let addPath = $state('')
  let addUrl = $state('')
  let addSubdirectory = $state('')
  let addFile = $state<File | null>(null)
  let addError = $state('')
  let addSubmitting = $state(false)

  // Confirm delete state
  let deletePlugin = $state<PluginInfo | null>(null)
  let deleteFiles = $state(false)
  let deleting = $state(false)

  // Derived
  let bundledPlugins = $derived(plugins.filter((p) => p.bundled))
  let externalPlugins = $derived(plugins.filter((p) => !p.bundled))

  onMount(async () => {
    await loadPlugins()
  })

  async function loadPlugins() {
    loading = true
    error = null
    try {
      plugins = await api.plugins.list()
    } catch (e) {
      error = e instanceof Error ? e.message : 'Failed to load plugins'
    } finally {
      loading = false
    }
  }

  async function handleReload() {
    reloading = true
    error = null
    try {
      // Re-scan external plugins on the server, then re-read the canonical full
      // list (bundled + external) — the same source as the initial load and the
      // add/remove/toggle handlers. Don't bind state to the action's own response:
      // it only carries what *it* reloaded (externals), which is how the
      // "Bundled Plugins" section used to vanish on reload.
      await api.plugins.reload()
      plugins = await api.plugins.list()
    } catch (e) {
      error = e instanceof Error ? e.message : 'Failed to reload plugins'
    } finally {
      reloading = false
    }
  }

  function openAddModal() {
    addMethod = 'url'
    addPath = ''
    addUrl = ''
    addSubdirectory = ''
    addFile = null
    addError = ''
    showAddModal = true
  }

  async function handleAdd() {
    addSubmitting = true
    addError = ''

    try {
      if (addMethod === 'url') {
        if (!addUrl.trim()) {
          addError = 'URL is required'
          return
        }
        await api.plugins.addByUrl(addUrl.trim(), addSubdirectory.trim() || undefined)
      } else if (addMethod === 'path') {
        if (!addPath.trim()) {
          addError = 'Path is required'
          return
        }
        await api.plugins.addByPath(addPath.trim())
      } else {
        if (!addFile) {
          addError = 'Please select a file'
          return
        }
        await api.plugins.uploadZip(addFile, addSubdirectory.trim() || undefined)
      }

      showAddModal = false
      await loadPlugins()
    } catch (e) {
      addError = e instanceof Error ? e.message : 'Failed to add plugin'
    } finally {
      addSubmitting = false
    }
  }

  async function handleToggleEnabled(plugin: PluginInfo) {
    try {
      await api.plugins.setEnabled(plugin.id, !plugin.enabled)
      await loadPlugins()
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to update plugin')
    }
  }

  function confirmDelete(plugin: PluginInfo) {
    deletePlugin = plugin
    deleteFiles = false
  }

  async function handleDelete() {
    if (!deletePlugin) return

    deleting = true
    try {
      await api.plugins.remove(deletePlugin.id, deleteFiles)
      deletePlugin = null
      await loadPlugins()
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to remove plugin')
    } finally {
      deleting = false
    }
  }

  function handleFileSelect(e: Event) {
    const input = e.target as HTMLInputElement
    if (input.files?.[0]) {
      addFile = input.files[0]
    }
  }

  function getCapabilityIcon(cap: string) {
    switch (cap) {
      case 'topology':
        return TreeStructureIcon
      case 'metrics':
        return ChartLineIcon
      case 'hosts':
        return UsersIcon
      case 'alerts':
        return BellIcon
      default:
        return CubeIcon
    }
  }

  function getCapabilityLabel(cap: string): string {
    switch (cap) {
      case 'topology':
        return 'Topology'
      case 'metrics':
        return 'Metrics'
      case 'hosts':
        return 'Hosts'
      case 'alerts':
        return 'Alerts'
      default:
        return cap
    }
  }
</script>

<svelte:head><title>Plugins - Shumoku</title></svelte:head>

<div class="p-6">
  <!-- Header -->
  <div class="flex items-center justify-between mb-6">
    <div>
      <h1 class="text-2xl font-bold text-theme-text-emphasis">Plugins</h1>
      <p class="text-theme-text-muted mt-1">Manage data source plugins</p>
    </div>
    <div class="flex items-center gap-2">
      <Button variant="outline" onclick={handleReload} disabled={reloading}>
        <ArrowsClockwiseIcon size={20} class="mr-1 {reloading ? 'animate-spin' : ''}" />
        Reload
      </Button>
      <Button onclick={openAddModal}>
        <PlusIcon size={20} class="mr-1" />
        Add Plugin
      </Button>
    </div>
  </div>

  {#if loading}
    <div class="flex items-center justify-center py-12">
      <div
        class="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin"
      ></div>
    </div>
  {:else if error}
    <div class="card p-6 text-center">
      <p class="text-destructive">{error}</p>
      <Button variant="outline" class="mt-4" onclick={loadPlugins}>Retry</Button>
    </div>
  {:else}
    <!-- Bundled Plugins -->
    <div class="mb-8">
      <h2 class="text-lg font-semibold text-theme-text-emphasis mb-4">Bundled Plugins</h2>
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {#each bundledPlugins as plugin}
          <div class="card p-4">
            <div class="flex items-start gap-3">
              <div class="p-2 rounded-lg bg-primary/10">
                <PackageIcon size={24} class="text-primary" />
              </div>
              <div class="flex-1 min-w-0">
                <p class="font-medium text-theme-text-emphasis">{plugin.name}</p>
                <p class="text-xs text-theme-text-muted mt-0.5">Built-in</p>
                <div class="flex flex-wrap gap-1 mt-2">
                  {#each plugin.capabilities as cap}
                    {@const Icon = getCapabilityIcon(cap)}
                    <span
                      class="inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded bg-theme-bg text-theme-text-muted"
                      title={getCapabilityLabel(cap)}
                    >
                      <Icon size={12} />
                      {getCapabilityLabel(cap)}
                    </span>
                  {/each}
                </div>
              </div>
            </div>
          </div>
        {/each}
      </div>
    </div>

    <!-- External Plugins -->
    <div>
      <h2 class="text-lg font-semibold text-theme-text-emphasis mb-4">External Plugins</h2>
      {#if externalPlugins.length === 0}
        <div class="card p-12 text-center">
          <CubeIcon size={64} class="text-theme-text-muted mx-auto mb-4" />
          <h3 class="text-lg font-medium text-theme-text-emphasis mb-2">No external plugins</h3>
          <p class="text-theme-text-muted mb-4">Add an external plugin to extend functionality</p>
          <Button onclick={openAddModal}>Add Plugin</Button>
        </div>
      {:else}
        <div class="card">
          <table class="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Version</th>
                <th>Capabilities</th>
                <th>Status</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {#each externalPlugins as plugin}
                <tr>
                  <td>
                    <div>
                      <p class="font-medium text-theme-text-emphasis">{plugin.name}</p>
                      <p
                        class="text-xs text-theme-text-muted font-mono truncate max-w-[300px]"
                        title={plugin.path}
                      >
                        {plugin.path}
                      </p>
                    </div>
                  </td>
                  <td><span class="badge badge-info">{plugin.version}</span></td>
                  <td>
                    <div class="flex flex-wrap gap-1">
                      {#each plugin.capabilities as cap}
                        {@const Icon = getCapabilityIcon(cap)}
                        <span
                          class="inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded bg-theme-bg text-theme-text-muted"
                          title={getCapabilityLabel(cap)}
                        >
                          <Icon size={12} />
                        </span>
                      {/each}
                    </div>
                  </td>
                  <td>
                    {#if plugin.error}
                      <div class="flex items-center gap-1 text-destructive" title={plugin.error}>
                        <WarningIcon size={16} />
                        <span class="text-sm">Error</span>
                      </div>
                    {:else if plugin.enabled}
                      <div class="flex items-center gap-1 text-success">
                        <CheckIcon size={16} />
                        <span class="text-sm">Enabled</span>
                      </div>
                    {:else}
                      <div class="flex items-center gap-1 text-theme-text-muted">
                        <XIcon size={16} />
                        <span class="text-sm">Disabled</span>
                      </div>
                    {/if}
                  </td>
                  <td class="text-right">
                    <div class="flex items-center justify-end gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onclick={() => handleToggleEnabled(plugin)}
                      >
                        {plugin.enabled ? 'Disable' : 'Enable'}
                      </Button>
                      <Button variant="destructive" size="sm" onclick={() => confirmDelete(plugin)}>
                        <TrashIcon size={16} />
                      </Button>
                    </div>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>
  {/if}
</div>

<!-- Add Plugin Modal -->
<Dialog.Root bind:open={showAddModal}>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>Add External Plugin</Dialog.Title>
      <Dialog.Description>
        Add an external plugin from URL, local path, or by uploading a ZIP file.
      </Dialog.Description>
    </Dialog.Header>

    <Dialog.Body class="py-4 space-y-4">
      {#if addError}
        <div
          class="p-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm"
        >
          {addError}
        </div>
      {/if}

      <!-- Method Selection -->
      <div class="flex gap-2">
        <button
          type="button"
          class="flex-1 p-2 rounded-lg border transition-colors {addMethod === 'url'
            ? 'border-primary bg-primary/5'
            : 'border-theme-border hover:border-primary/50'}"
          onclick={() => (addMethod = 'url')}
        >
          <p class="font-medium text-theme-text-emphasis text-sm">URL</p>
          <p class="text-xs text-theme-text-muted mt-0.5">Download from URL</p>
        </button>
        <button
          type="button"
          class="flex-1 p-2 rounded-lg border transition-colors {addMethod === 'path'
            ? 'border-primary bg-primary/5'
            : 'border-theme-border hover:border-primary/50'}"
          onclick={() => (addMethod = 'path')}
        >
          <p class="font-medium text-theme-text-emphasis text-sm">Local Path</p>
          <p class="text-xs text-theme-text-muted mt-0.5">Server filesystem</p>
        </button>
        <button
          type="button"
          class="flex-1 p-2 rounded-lg border transition-colors {addMethod === 'upload'
            ? 'border-primary bg-primary/5'
            : 'border-theme-border hover:border-primary/50'}"
          onclick={() => (addMethod = 'upload')}
        >
          <p class="font-medium text-theme-text-emphasis text-sm">Upload</p>
          <p class="text-xs text-theme-text-muted mt-0.5">ZIP file</p>
        </button>
      </div>

      {#if addMethod === 'url'}
        <div class="space-y-3">
          <div>
            <label for="url" class="label">Plugin URL</label>
            <input
              type="url"
              id="url"
              class="input font-mono text-sm"
              placeholder="https://github.com/user/repo/archive/refs/heads/main.zip"
              bind:value={addUrl}
            />
            <p class="text-xs text-theme-text-muted mt-1">
              ZIP file URL, tar.gz URL, or Git repository URL
            </p>
          </div>
          <div>
            <label for="subdirectory-url" class="label">
              Subdirectory <span class="text-theme-text-muted">(optional)</span>
            </label>
            <input
              type="text"
              id="subdirectory-url"
              class="input font-mono text-sm"
              placeholder="shumoku-plugin"
              bind:value={addSubdirectory}
            />
            <p class="text-xs text-theme-text-muted mt-1">
              Path to plugin within the archive (if not at root)
            </p>
          </div>
        </div>
      {:else if addMethod === 'path'}
        <div>
          <label for="path" class="label">Plugin Path</label>
          <input
            type="text"
            id="path"
            class="input font-mono text-sm"
            placeholder="/path/to/plugin"
            bind:value={addPath}
          />
          <p class="text-xs text-theme-text-muted mt-1">
            Absolute path to the plugin directory on the server
          </p>
        </div>
      {:else}
        <div class="space-y-3">
          <div>
            <label for="file" class="label">Plugin ZIP File</label>
            <input type="file" id="file" class="input" accept=".zip" onchange={handleFileSelect} />
            {#if addFile}
              <p class="text-xs text-theme-text-muted mt-1">
                Selected: {addFile.name} ({Math.round(addFile.size / 1024)}
                KB)
              </p>
            {/if}
          </div>
          <div>
            <label for="subdirectory-upload" class="label">
              Subdirectory <span class="text-theme-text-muted">(optional)</span>
            </label>
            <input
              type="text"
              id="subdirectory-upload"
              class="input font-mono text-sm"
              placeholder="shumoku-plugin"
              bind:value={addSubdirectory}
            />
            <p class="text-xs text-theme-text-muted mt-1">
              Path to plugin within the ZIP (if not at root)
            </p>
          </div>
        </div>
      {/if}
    </Dialog.Body>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (showAddModal = false)}>Cancel</Button>
      <Button onclick={handleAdd} disabled={addSubmitting}>
        {#if addSubmitting}
          <span
            class="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin mr-2"
          ></span>
        {/if}
        Add Plugin
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<!-- Delete Confirmation Modal -->
<Dialog.Root
  open={deletePlugin !== null}
  onOpenChange={(open) => {
    if (!open) deletePlugin = null
  }}
>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Remove Plugin</Dialog.Title>
      <Dialog.Description>
        Are you sure you want to remove "{deletePlugin?.name}"?
      </Dialog.Description>
    </Dialog.Header>

    <Dialog.Body class="py-4">
      <label class="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          class="w-4 h-4 rounded border-theme-border"
          bind:checked={deleteFiles}
        />
        <span class="text-sm text-theme-text">Also delete plugin files from disk</span>
      </label>
    </Dialog.Body>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (deletePlugin = null)}>Cancel</Button>
      <Button variant="destructive" onclick={handleDelete} disabled={deleting}>
        {#if deleting}
          <span
            class="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin mr-2"
          ></span>
        {/if}
        Remove
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
