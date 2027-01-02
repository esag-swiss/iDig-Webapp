<template>
  <q-dialog :model-value="true" @hide="$emit('close')">
    <q-card class="password-card">
      <q-form @submit="$emit('submit', password)">
        <q-card-section>
          <q-input
            v-model="password"
            autofocus
            data-test="profile-password"
            :label="$t('app.password_of', { username: profile.username })"
            type="password"
          />
          <div class="q-pt-sm text-caption">
            {{ profile.project }} – {{ profile.server }}
          </div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn v-close-popup flat no-caps :label="$t('app.close')" />
          <q-btn
            color="primary"
            data-test="profile-password-submit"
            :disable="!password"
            :label="$t('app.log_in')"
            no-caps
            type="submit"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref } from "vue";

defineProps({
  profile: { type: Object, required: true },
});
defineEmits(["submit", "close"]);

const password = ref("");
</script>

<style scoped>
.password-card {
  width: 350px;
}
</style>
