<script lang='ts'>
  import type { PageData } from './$types'
  import { goto } from '$app/navigation'
  import { resolve } from '$app/paths'
  import { Button, Drawer, IconButton, ui } from '@h-ai/ui'
  import CredentialKeys from '#lib/components/CredentialKeys.svelte'
  import ExternalSettingsList from '#lib/components/ExternalSettingsList.svelte'
  import ExternalSettingsUpdate from '#lib/components/ExternalSettingsUpdate.svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { getLocale } from '#lib/paraglide/runtime.js'
  import { saveExternalSettings } from '#lib/services/external-settings.js'

  const { data }: { data: PageData } = $props()
  const { hasPerm } = ui.usePermission()
  type Entry = PageData['entries']['items'][number]
  const types = $derived([
    {
      value: 'password',
      label: m.credential_password(),
    },
    {
      value: 'usernameToken',
      label: m.credential_username_token(),
    },
    {
      value: 'token',
      label: m.credential_token(),
    },
    {
      value: 'clientSecret',
      label: m.credential_client(),
    },
    {
      value: 'key',
      label: m.credential_key(),
    },
    {
      value: 'keyPair',
      label: m.credential_pair(),
    },
  ])
  const fields = $derived<Record<string, string>>({
    username: m.credential_username(),
    password: m.credential_secret(),
    token: m.credential_token(),
    clientId: 'Client ID',
    clientSecret: 'Client Secret',
    key: m.credential_key(),
    privateKey: m.credential_private(),
    publicKey: m.credential_public(),
    passphrase: m.credential_passphrase(),
  })
  const parts: Record<string, string[]> = {
    password: ['username', 'password'],
    usernameToken: ['username', 'token'],
    clientSecret: ['clientId', 'clientSecret'],
    token: ['token'],
    key: ['key'],
    keyPair: ['privateKey', 'publicKey', 'passphrase'],
  }
  let mode = $state<'create' | 'rotate'>()
  let current = $state<Entry>()
  let kind = $state('password')
  let versionId = $state('')
  const history = $derived(data.entries.items.find(item => item.id === versionId))
  // 短字段按表格宽度伸缩，名称和连接地址按实际内容分享剩余空间。
  const columns = $derived([
    {
      key: 'name',
      label: m.credential_name(),
    },
    {
      key: 'service',
      width: 'clamp(6rem, 10%, 10rem)',
      label: m.credential_service(),
    },
    {
      key: 'type',
      width: 'clamp(7rem, 14%, 14rem)',
      label: m.credential_type(),
    },
    {
      key: 'target',
      label: m.credential_target(),
    },
    {
      key: 'purpose',
      width: 'clamp(5rem, 9%, 10rem)',
      label: m.credential_purpose(),
    },
    {
      key: 'status',
      width: 'clamp(6rem, 9%, 9rem)',
      label: m.user_status(),
    },
    {
      key: 'authorization',
      width: 'clamp(6rem, 11%, 10rem)',
      label: m.credential_authorization(),
    },
  ])
  let saving = $state(false)
  let now = $state(0)
  let effectiveVersion = $state(0)
  $effect(() => {
    const entry = history
    if (!entry)
      return

    // 版本按编号倒序。首个已到生效时间的版本即为判定依据，即使过期或吊销也不会退回旧版本。
    // 只在抽屉打开时为下一次状态变化设定定时器。更早的历史版本不再影响选择。
    let timer: ReturnType<typeof setTimeout> | undefined
    function refresh(versions: Entry['versions']) {
      const time = Date.now()
      let deadline = Infinity
      let selected = 0
      for (const version of versions) {
        if (version.validFrom > time) {
          deadline = Math.min(deadline, version.validFrom)
          continue
        }
        selected = version.version
        if (version.revokedAt === null && version.expiresAt !== null && version.expiresAt > time)
          deadline = Math.min(deadline, version.expiresAt)
        break
      }
      now = time
      effectiveVersion = selected
      // 浏览器的单次延迟上限约为 24.8 天，远期轮换分段等待。
      if (Number.isFinite(deadline))
        timer = setTimeout(refresh, Math.min(deadline - time, 2_147_483_647), versions)
    }
    refresh(entry.versions)
    return () => clearTimeout(timer)
  })
  const filters = $derived([
    {
      id: 'service',
      type: 'text',
      label: m.credential_service(),
    },
    {
      id: 'type',
      type: 'select',
      label: m.credential_type(),
      options: types,
    },
    {
      id: 'purpose',
      type: 'text',
      label: m.credential_purpose(),
    },
    {
      id: 'enabled',
      type: 'select',
      label: m.user_status(),
      options: [
        {
          value: true,
          label: m.user_enabled(),
        },
        {
          value: false,
          label: m.user_disabled(),
        },
      ],
    },
    {
      id: 'authorized',
      type: 'select',
      label: m.credential_authorization(),
      options: [
        {
          value: true,
          label: m.credential_allowed(),
        },
        {
          value: false,
          label: m.credential_pending(),
        },
      ],
    },
    {
      id: 'status',
      type: 'select',
      label: m.credential_version_status(),
      options: [
        {
          value: 'active',
          label: m.credential_active(),
        },
        {
          value: 'pending',
          label: m.credential_future(),
        },
        {
          value: 'expired',
          label: m.credential_expired(),
        },
        {
          value: 'revoked',
          label: m.credential_revoked(),
        },
      ],
    },
  ])
  function submitQuery(params: URLSearchParams) {
    // 服务和用途沿用凭证标识规则，拦截无效草稿以保留当前表格和筛选面板。
    for (const key of ['service', 'purpose']) {
      const field = params.get(key)
      if (field && !/^[a-z0-9][a-z0-9._-]{0,95}$/u.test(field)) {
        ui.toast.error(m.credential_filter_id())
        return
      }
    }
    void goto(resolve(`admin/credentials?${params}`))
  }
  function start(entry?: Entry) {
    kind = entry?.type ?? 'password'
    current = entry
    mode = entry ? 'rotate' : 'create'
  }
  function status(v: Entry['versions'][number]) {
    if (v.revokedAt !== null)
      return m.credential_revoked()
    if (v.version < effectiveVersion)
      return m.credential_past()
    if (v.validFrom > now)
      return m.credential_future()
    return v.expiresAt && v.expiresAt <= now
      ? m.credential_expired()
      : m.credential_current()
  }
  async function change(item: Entry, action: string, version?: number) {
    if (saving)
      return
    const name = version
      ? `${item.name} · v${version}`
      : item.name
    if (!await ui.messageBox.confirm({
      title: m.action_confirm(),
      message: version
        ? m.credential_revoke_confirm({ name })
        : m.credential_confirm({ name }),
      confirmText: m.action_confirm(),
    })) {
      return
    }
    saving = true
    try {
      const update = action === 'enable'
        ? { enabled: !item.enabled }
        : action === 'authorize'
        ? { authorized: !item.authorized }
        : { version }
      await saveExternalSettings(`credential.${action}`, { action, id: item.id, ...update })
    }
    finally { saving = false }
  }
  // 明文仅在提交时从当前表单提取，切换类型或关闭表单即销毁输入节点。
  async function submit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault()
    if (!mode || saving)
      return
    const form = new FormData(event.currentTarget)
    const text = (key: string) => String(form.get(key) ?? '')
    const time = (key: string) => text(key)
      ? new Date(text(key)).getTime()
      : undefined
    const value: Record<string, string> = { type: kind }
    for (const key of parts[kind] ?? []) {
      if (text(key))
        value[key] = text(key)
    }
    const entry = current
      ? { id: current.id }
      : {
        id: text('id'),
        name: text('name'),
        service: text('service'),
        purpose: text('purpose'),
        target: text('target'),
      }
    saving = true
    try {
      if (await saveExternalSettings(`credential.${mode}`, {
        action: mode,
        ...entry,
        value,
        validFrom: time('validFrom'),
        expiresAt: time('expiresAt'),
      })) {
        mode = undefined
      }
    }
    finally { saving = false }
  }
</script>
<svelte:head><title>{m.credential_title()} · {m.app_title()}</title></svelte:head>

{#if !data.ready}
  <div class='flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-base-300 bg-base-100 p-6 text-center text-sm'>
    <span class='icon-[tabler--lock] size-6 text-base-content/50' aria-hidden='true'></span>
    {m.credential_off()}
  </div>
{:else}
  <ExternalSettingsList rows={data.entries.items} {columns} preferencesKey='admin-credentials'
                        remote={{
                          query: data.query,
                          total: data.entries.total,
                          fields: filters,
                          submit: submitQuery,
                        }}
                        searchPlaceholder={m.credential_search()} oncreate={hasPerm('credential:write')
                          ? () => start()
                          : undefined}>
    {#snippet tools()}
      <CredentialKeys canReencrypt={hasPerm('credential:reencrypt')} />
    {/snippet}
    {#snippet cell(item, key)}
      {#if key === 'name'}
        <button type='button' class='block max-w-full truncate text-left font-medium text-primary hover:underline' onclick={() => versionId = item.id}>{item.name}</button>
        <span class='block truncate font-mono text-xs text-base-content/60'>{item.id}</span>
      {:else if key === 'type'}
        {types.find(option => option.value === item.type)?.label}
      {:else if key === 'service'}
        {item.service}
      {:else if key === 'purpose'}
        {item.purpose}
      {:else if key === 'target'}
        <span class='block truncate' title={item.target}>{item.target}</span>
      {:else if key === 'status'}
        <span class='inline-flex items-center gap-1.5'><span class='size-1.5 rounded-full {item.enabled ? 'bg-success' : 'bg-base-content/35'}'></span>
          {item.enabled
            ? m.user_enabled()
            : m.user_disabled()}</span>
      {:else if key === 'authorization'}
        {item.authorized
          ? m.credential_allowed()
          : m.credential_pending()}
      {/if}
    {/snippet}
    {#snippet actions(item)}
      <IconButton size='xs' variant='ghost' tooltip={m.credential_versions()} onclick={() => versionId = item.id}>
        <span class='icon-[tabler--history] size-3.5' aria-hidden='true'></span>
      </IconButton>
      {#if hasPerm('credential:authorize')}
        <IconButton size='xs' variant='ghost' disabled={saving} tooltip={item.authorized
          ? m.credential_deny()
          : m.credential_allow()} onclick={() => change(item, 'authorize')}>
          <span class={item.authorized ? 'icon-[tabler--shield-x] size-3.5' : 'icon-[tabler--shield-check] size-3.5'} aria-hidden='true'></span>
        </IconButton>
      {/if}
      {#if hasPerm('credential:rotate')}
        <IconButton size='xs' variant='ghost' tooltip={m.credential_rotate()} onclick={() => start(item)}>
          <span class='icon-[tabler--refresh] size-3.5' aria-hidden='true'></span>
        </IconButton>
      {/if}
      {#if hasPerm('credential:write')}
        <IconButton size='xs' variant='ghost' disabled={saving} tooltip={item.enabled
          ? m.credential_disable()
          : m.credential_enable()} onclick={() => change(item, 'enable')}>
          <span class={item.enabled ? 'icon-[tabler--ban] size-3.5' : 'icon-[tabler--player-play] size-3.5'} aria-hidden='true'></span>
        </IconButton>
      {/if}
    {/snippet}
  </ExternalSettingsList>
{/if}

<Drawer open={!!mode} title={current
  ? `${m.credential_rotate()} · ${current.name}`
  : m.credential_create()} width='44rem' class='h-dvh flex-nowrap overflow-hidden'
        closeOnBackdrop={false} closeOnEscape={!saving} showClose={!saving} onclose={() => mode = undefined}>
  {#if mode}
    <form id='credentials-edit' class='min-h-0 flex-1 space-y-5 overflow-y-auto p-1' onsubmit={submit} autocomplete='off'>
      <p class='text-sm text-base-content/70'>{current
        ? current.target
        : m.credential_hint()}</p>
      <div class='grid grid-cols-1 gap-4 sm:grid-cols-2'>
        {#if !current}
          <FormField label={m.credential_id()} for='cred-id'><Input id='cred-id' name='id' pattern='[a-z0-9][a-z0-9._\-]*' required /></FormField>
          <FormField label={m.credential_name()} for='cred-name'><Input id='cred-name' name='name' required /></FormField>
          <FormField label={m.credential_service()} for='cred-service'><Input id='cred-service' name='service' placeholder='ldap / oauth2 / postgresql / gitlab' required /></FormField>
          <FormField label={m.credential_purpose()} for='cred-purpose'><Input id='cred-purpose' name='purpose' placeholder='login' required /></FormField>
          <div class='sm:col-span-2'>
            <FormField label={m.credential_target()} for='cred-target'><Input id='cred-target' name='target' required /></FormField>
            <p class='mt-1 text-xs text-base-content/70'>{m.credential_target_hint()}</p>
          </div>
          <FormField label={m.credential_type()} for='cred-kind'><Select id='cred-kind' options={types} bind:value={kind} /></FormField>
        {/if}
        {#key kind}
          {#each parts[kind] ?? [] as key (key)}
            <FormField label={fields[key] ?? key} for={`cred-${key}`}>
              {#if key === 'privateKey' || key === 'publicKey'}
                <Textarea id={`cred-${key}`} name={key} rows={4} required={key === 'privateKey'} />
              {:else}
                <Input id={`cred-${key}`} name={key} type={['username', 'clientId'].includes(key)
                  ? 'text'
                  : 'password'} autocomplete='new-password' required={key !== 'passphrase'} />
              {/if}
            </FormField>
          {/each}
        {/key}
        <FormField label={m.credential_start()} for='cred-start'><Input id='cred-start' type='datetime-local' name='validFrom' /></FormField>
        <FormField label={m.credential_expiry()} for='cred-end'><Input id='cred-end' type='datetime-local' name='expiresAt' /></FormField>
      </div>
    </form>
    <!-- 仅表单内容滚动。在窄屏或字段较多时，操作栏仍跟随抽屉显示。 -->
    <div class='hai-drawer-actions flex shrink-0 justify-end gap-2 border-t border-base-content/10 pt-3'>
      <Button size='sm' variant='ghost' type='button' onclick={() => mode = undefined} disabled={saving}>{m.action_cancel()}</Button>
      <Button size='sm' type='submit' form='credentials-edit' submitHint variant='primary' loading={saving}>{m.action_save()}</Button>
    </div>
  {/if}
</Drawer>

<Drawer open={!!history} title={m.credential_versions()} width='36rem' onclose={() => versionId = ''}>
  {#if history}
    <div class='min-w-0 space-y-4'>
      <div class='space-y-1 text-sm'>
        <h4 class='wrap-anywhere font-semibold'>{history.name} · {history.id}</h4>
        <p class='wrap-anywhere text-base-content/70'>{history.target}</p>
        <ExternalSettingsUpdate record={history} />
        {#if history.references.length}<p>{m.credential_consumers()} · {history.references.join(', ')}</p>{/if}
      </div>
      <div class='divide-y divide-base-content/10 rounded-xl border border-base-content/10 bg-base-100'>
        {#each history.versions as version (version.version)}
          <div class='flex flex-wrap items-center gap-3 p-4 text-sm' data-testid={`credential-version-${version.version}`}>
            <div class='min-w-0 flex-1 space-y-1'>
              <p><strong class='mr-2'>v{version.version}</strong>{status(version)}</p>
              <p class='wrap-anywhere text-xs text-base-content/70'>{m.credential_key_id()} · <span class='font-mono'>{version.keyId}</span></p>
              <p class='text-xs tabular-nums text-base-content/70'>{new Date(version.validFrom).toLocaleString(getLocale())} – {version.expiresAt
                ? new Date(version.expiresAt).toLocaleString(getLocale())
                : m.credential_never()}</p>
              <ExternalSettingsUpdate record={version} />
            </div>
            {#if !version.revokedAt && hasPerm('credential:revoke')}
              <Button variant='ghost' size='sm' class='text-error' disabled={saving} onclick={() => history && change(history, 'revoke', version.version)}>{m.credential_revoke()}</Button>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {/if}
</Drawer>
