<script setup lang="ts">
import { showError } from '@devlusoft/veer'

showError({
  statusCode: 500,
  statusMessage: 'Server Error',
  message: 'Payment provider rejected the order',
  data: {
    orderId: 7
  }
})
</script>

<template>
  <h1>Unreachable</h1>
</template>