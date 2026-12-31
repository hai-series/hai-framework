<script lang='ts'>
  import type { PageProps } from './$types'
  import DocumentPage from '#lib/components/DocumentPage.svelte'

  const { data }: PageProps = $props()
</script>

<DocumentPage data={data.page} navigation={data.navigation} />
