<script lang='ts'>
  import type { PageData } from './$types'
  import { Button, Drawer, IconButton, ui } from '@h-ai/ui'
  import ExternalSettingsList from '#lib/components/ExternalSettingsList.svelte'
  import ExternalSettingsUpdate from '#lib/components/ExternalSettingsUpdate.svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { findLoginCredentials, saveExternalSettings } from '#lib/services/external-settings.js'

  const { data }: { data: PageData } = $props()
  type Row = PageData['providers'][number]
  // 短字段按表格宽度伸缩，名称和连接地址按实际内容分享剩余空间。
  const columns = $derived([
    {
      key: 'label',
      label: m.provider_label(),
    },
    {
      key: 'kind',
      width: 'clamp(6rem, 10%, 10rem)',
      label: m.provider_kind(),
    },
    {
      key: 'address',
      label: m.provider_address(),
    },
    {
      key: 'credential',
      label: m.credential_id(),
    },
    {
      key: 'source',
      width: 'clamp(7rem, 13%, 12rem)',
      label: m.provider_source(),
    },
    {
      key: 'status',
      width: 'clamp(6rem, 9%, 9rem)',
      label: m.user_status(),
    },
  ])
  function address(row: Row) {
    return row.provider.kind === 'ldap'
      ? row.provider.url
      : row.provider.issuer
  }
  function searchText(row: Row) {
    return [
      row.provider.label,
      row.id,
      row.provider.kind,
      row.provider.credentialRef,
      address(row),
    ].join(' ')
  }
  let current = $state<Row>()
  let editing = $state(false)
  let saving = $state(false)
  let kind = $state('ldap')
  let id = $state('')
  let enabled = $state(true)
  let useTls = $state(false)
  let fields = $state<Record<string, string>>({})
  const inputs = $derived(kind === 'ldap'
    ? [
      [
        'url',
        m.provider_url(),
      ],
      [
        'searchBase',
        m.provider_base(),
      ],
      [
        'searchFilter',
        m.provider_filter(),
      ],
      [
        'usernameAttribute',
        m.provider_username(),
      ],
    ]
    : [
      [
        'issuer',
        m.provider_issuer(),
      ],
      [
        'authorizationEndpoint',
        m.provider_authorize(),
      ],
      [
        'tokenEndpoint',
        m.provider_token(),
      ],
      [
        'redirectUri',
        m.provider_redirect(),
      ],
      [
        'scope',
        m.provider_scope(),
      ],
      [
        'userInfoEndpoint',
        m.provider_profile(),
      ],
      [
        'jwksUri',
        m.provider_jwks(),
      ],
      [
        'subjectAttribute',
        m.provider_subject(),
      ],
      [
        'usernameAttribute',
        m.provider_username(),
      ],
      [
        'clientId',
        m.provider_client(),
      ],
    ])
  // 只提示可用于当前端点的凭证，实际范围和时效仍由服务端消费时校验。
  const target = $derived(kind === 'ldap'
    ? fields.url
    : fields.tokenEndpoint)
  let references = $state<Awaited<ReturnType<typeof findLoginCredentials>>>([])
  $effect(() => {
    references = []
    if (!editing || !data.canReadCredentials)
      return
    // 地址和检索词变化时取消旧请求，避免上一次的 LDAP 结果覆盖新的 OAuth2 提示。
    const service = kind
    const address = target?.trim() ?? ''
    const keyword = fields.credentialRef.trim()
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      const items = await findLoginCredentials(service, address, keyword, controller.signal)
      if (!controller.signal.aborted)
        references = items
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  })
  // 基于已生效配置展示表单。保存时仅提交覆盖字段，避免锁定未编辑的文件配置。
  function start(row?: Row) {
    current = row
    id = row?.id ?? ''
    kind = row?.provider.kind ?? 'ldap'
    enabled = row?.provider.enabled ?? true
    useTls = row?.provider.kind === 'ldap' && row.provider.useTls
    // 带默认值的双向绑定不能从 undefined 开始。切换协议时新出现的可选字段也要有空值。
    fields = {
      label: '',
      credentialRef: '',
      url: '',
      searchBase: '',
      searchFilter: '',
      usernameAttribute: '',
      issuer: '',
      authorizationEndpoint: '',
      tokenEndpoint: '',
      redirectUri: '',
      scope: '',
      userInfoEndpoint: '',
      jwksUri: '',
      subjectAttribute: '',
      clientId: '',
      ...Object.fromEntries(Object.entries(row?.provider ?? {}).filter((pair): pair is [string, string] => typeof pair[1] === 'string')),
    }
    editing = true
  }
  async function save(body: object) {
    if (saving)
      return
    saving = true
    try {
      if (await saveExternalSettings('iam.providers.update', body))
        editing = false
    }
    finally { saving = false }
  }
  function submit(event: SubmitEvent) {
    event.preventDefault()
    const input: Record<string, unknown> = {
      kind,
      enabled,
      label: fields.label,
      credentialRef: fields.credentialRef || undefined,
    }
    for (const [key] of inputs) {
      if (key)
        input[key] = fields[key]?.trim() || undefined
    }
    if (kind === 'ldap') {
      input.identityAttribute = fields.identityAttribute || 'entryUUID'
      input.useTls = useTls
    }
    else {
      input.clientAuth = fields.clientAuth || 'basic'
    }
    // 只保存改过的文件字段，未修改字段仍随文件生效。
    const previous: Record<string, unknown> = { ...current?.provider }
    const settings: Record<string, unknown> = { ...current?.override }
    for (const [key, value] of Object.entries(input)) {
      if (value !== previous[key])
        settings[key] = value
    }
    return save({ id, settings })
  }
  async function remove(row: Row) {
    if (await ui.messageBox.confirm({
      title: row.fromFile
        ? m.provider_restore()
        : m.provider_remove(),
      message: m.provider_remove_confirm({ name: row.provider.label }),
      confirmText: m.action_confirm(),
    })) {
      await save({ id: row.id })
    }
  }
</script>
<svelte:head><title>{m.provider_title()} · {m.app_title()}</title></svelte:head>

<ExternalSettingsList rows={data.providers} {columns} preferencesKey='admin-external-providers'
                      searchPlaceholder={m.provider_search()} {searchText} oncreate={() => start()}>
  {#snippet cell(row, key)}
    {@const provider = row.provider}
    {#if key === 'label'}
      <button type='button' class='block max-w-full truncate text-left font-medium text-primary hover:underline' onclick={() => start(row)}>{provider.label}</button>
      <span class='block truncate font-mono text-xs text-base-content/60'>{row.id}</span>
    {:else if key === 'kind'}
      {provider.kind === 'ldap'
        ? 'LDAP'
        : 'OAuth2'}
    {:else if key === 'address'}
      <span class='block truncate' title={address(row)}>{address(row)}</span>
    {:else if key === 'credential'}
      <span class='block truncate font-mono'>{provider.credentialRef ?? '—'}</span>
    {:else if key === 'source'}
      {row.fromFile
        ? row.override
          ? m.provider_override()
          : m.provider_file()
        : m.provider_database()}
    {:else if key === 'status'}
      <span class='inline-flex items-center gap-1.5'><span class='size-1.5 rounded-full {provider.enabled ? 'bg-success' : 'bg-base-content/35'}'></span>
        {provider.enabled
          ? m.user_enabled()
          : m.user_disabled()}</span>
    {/if}
  {/snippet}
  {#snippet actions(row)}
    <IconButton size='xs' variant='ghost' tooltip={m.action_edit()} onclick={() => start(row)}>
      <span class='icon-[tabler--edit] size-3.5' aria-hidden='true'></span>
    </IconButton>
    <IconButton size='xs' variant='ghost' disabled={saving} tooltip={row.provider.enabled
      ? m.credential_disable()
      : m.credential_enable()}
                onclick={() => save({
                  id: row.id,
                  settings: { ...row.override, enabled: !row.provider.enabled },
                })}>
      <span class={row.provider.enabled ? 'icon-[tabler--ban] size-3.5' : 'icon-[tabler--player-play] size-3.5'} aria-hidden='true'></span>
    </IconButton>
    {#if row.override}
      <IconButton size='xs' variant='ghost' disabled={saving} tooltip={row.fromFile
        ? m.provider_restore()
        : m.provider_remove()} onclick={() => remove(row)}>
        <span class={row.fromFile ? 'icon-[tabler--restore] size-3.5' : 'icon-[tabler--trash] size-3.5 text-error'} aria-hidden='true'></span>
      </IconButton>
    {/if}
  {/snippet}
</ExternalSettingsList>

<Drawer open={editing} title={current
  ? m.provider_edit()
  : m.provider_create()} width='44rem' class='h-dvh flex-nowrap overflow-hidden'
        closeOnBackdrop={false} closeOnEscape={!saving} showClose={!saving} onclose={() => editing = false}>
  {#if editing}
    <form id='providers-edit' class='min-h-0 flex-1 space-y-5 overflow-y-auto p-1' onsubmit={submit}>
      <div class='space-y-1'>
        <p class='text-sm text-base-content/70'>{m.provider_hint()}</p>
        {#if current}<ExternalSettingsUpdate record={current} />{/if}
      </div>
      <div class='grid grid-cols-1 gap-4 sm:grid-cols-2'>
        <FormField for='provider-id' label={m.provider_id()}><Input id='provider-id' bind:value={id} required disabled={!!current} /></FormField>
        <FormField for='provider-kind' label={m.provider_kind()}><Select id='provider-kind' bind:value={kind} disabled={!!current} options={[
          { value: 'ldap', label: 'LDAP' },
          { value: 'oauth2', label: 'OAuth2' },
        ]} /></FormField>
        <FormField for='provider-label' label={m.provider_label()}><Input id='provider-label' bind:value={fields.label} required /></FormField>
        <FormField for='provider-ref' label={m.credential_id()}><Input id='provider-ref' bind:value={fields.credentialRef} required={kind === 'ldap'} list='credential-refs' autocomplete='off' /></FormField>
        <datalist id='credential-refs'>{#each references as option (option.id)}<option value={option.id}>{option.name} · {option.target}</option>{/each}</datalist>
        {#each inputs as field (field[0])}
          <FormField for={`provider-${field[0]}`} label={field[1] ?? ''}>
            <Input id={`provider-${field[0]}`} bind:value={fields[field[0] ?? '']} required={[
              'url',
              'searchBase',
              'issuer',
              'authorizationEndpoint',
              'tokenEndpoint',
              'redirectUri',
            ].includes(field[0] ?? '')} />
          </FormField>
        {/each}
        {#if kind === 'ldap'}
          <FormField for='provider-identity' label={m.provider_subject()}>
            <Select id='provider-identity' bind:value={fields.identityAttribute} placeholder='entryUUID' options={['entryUUID', 'objectGUID'].map(value => ({ value, label: value }))} />
          </FormField>
          <label class='flex items-center gap-2 text-sm'><input type='checkbox' class='checkbox checkbox-sm' bind:checked={useTls} />StartTLS</label>
        {:else}
          <FormField for='provider-auth' label={m.provider_auth()}><Select id='provider-auth' placeholder='client_secret_basic' bind:value={fields.clientAuth} options={['basic', 'post'].map(value => ({ value, label: `client_secret_${value}` }))} /></FormField>
        {/if}
      </div>
      <label class='flex items-center gap-2 text-sm'><input class='checkbox checkbox-sm' type='checkbox' bind:checked={enabled} />{m.provider_enabled()}</label>
    </form>
    <!-- 仅表单内容滚动。在窄屏或字段较多时，操作栏仍跟随抽屉显示。 -->
    <div class='hai-drawer-actions flex shrink-0 justify-end gap-2 border-t border-base-content/10 pt-3'>
      <Button size='sm' variant='ghost' type='button' disabled={saving} onclick={() => editing = false}>{m.action_cancel()}</Button>
      <Button size='sm' variant='primary' type='submit' form='providers-edit' submitHint loading={saving}>{m.action_save()}</Button>
    </div>
  {/if}
</Drawer>
