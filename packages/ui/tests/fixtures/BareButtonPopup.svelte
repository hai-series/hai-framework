<script lang='ts'>
  import BareButton from '../../src/lib/components/primitives/BareButton.svelte'

  let expanded = $state<boolean>()

  export function reset() {
    expanded = undefined
  }
</script>

<BareButton
  ariaLabel='Toggle menu'
  ariaExpanded={expanded}
  ariaHasPopup={expanded === undefined
    ? undefined
    : 'menu'}
  onclick={() => {
    expanded = expanded === undefined
      ? false
      : !expanded
  }}
/>
